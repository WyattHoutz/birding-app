'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { fork, execFileSync } = require('node:child_process');
const { SHARDS, shardFor, discover } = require('./dom-catalog');

const ROOT = path.join(__dirname, '..');

function inventory(root = ROOT) {
  return fs.readdirSync(path.join(root, 'tests'), { withFileTypes: true })
    .filter(entry => entry.name.endsWith('.test.js')).sort((a, b) => a.name.localeCompare(b.name, 'en'))
    .map(entry => {
      if (!entry.isFile()) throw new Error('Catalog entry is not an ordinary test file');
      return path.join('tests', entry.name);
    });
}

function identity(root = ROOT) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const sha = git('rev-parse', 'HEAD');
  if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== sha) throw new Error('Catalog source differs from CI');
  const hash = crypto.createHash('sha256');
  for (const name of git('ls-files', '-z').split('\0').filter(name =>
    /^(tests|assets|www|\.github)\//.test(name) && /\.(?:js|cjs|json|html|css|yml)$/.test(name)
      || /^package(?:-lock)?\.json$/.test(name)).sort()) {
    hash.update(name + '\0').update(fs.readFileSync(path.join(root, name)));
  }
  // New controls/helpers are inputs even before the reviewed candidate is committed.
  for (const name of git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean).sort()) {
    hash.update(name + '\0').update(fs.readFileSync(path.join(root, name)));
  }
  return { sha, digest: hash.digest('hex'), run: process.env.GITHUB_RUN_ID || 'local',
    attempt: process.env.GITHUB_RUN_ATTEMPT || 'local', node: process.version };
}

function verify(proof, expectedIdentity, files, declarations, now = Date.now()) {
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (proof.schema !== 1 || !equal(proof.identity, expectedIdentity)
      || !Number.isFinite(proof.created_at) || now < proof.created_at || now - proof.created_at >= 86400000
      || typeof proof.batch !== 'string' || !proof.batch || !Array.isArray(proof.workers)
      || proof.workers.length !== SHARDS + 1) throw new Error('Stale or incomplete isolated catalog');
  const seen = new Set(), pids = new Set(), shards = new Set();
  let units = 0;
  for (const worker of proof.workers) {
    if (worker.schema !== 1 || !equal(worker.identity, expectedIdentity) || worker.batch !== proof.batch
        || worker.success !== true || !Number.isSafeInteger(worker.pid) || worker.pid <= 0
        || pids.has(worker.pid) || !Array.isArray(worker.tests) || !worker.tests.length
        || worker.tests.some(test => test.passed !== true)) throw new Error('Unsuccessful or mixed isolated worker');
    pids.add(worker.pid);
    if (worker.kind === 'unit') {
      if (++units !== 1 || !equal(worker.files, files.filter(file => file !== path.join('tests', 'dom.test.js')))) {
        throw new Error('Incomplete non-DOM catalog');
      }
    } else {
      if (worker.kind !== 'dom' || !Number.isInteger(worker.shard) || worker.shard < 0
          || worker.shard >= SHARDS || shards.has(worker.shard)
          || !equal(worker.files, [path.join('tests', 'dom.test.js')])) throw new Error('Missing or duplicate DOM shard');
      shards.add(worker.shard);
      const expected = declarations.filter(row => shardFor(row.name) === worker.shard);
      if (worker.tests.length !== expected.length) throw new Error('Incomplete DOM shard coverage');
      for (const test of worker.tests) {
        const declaration = expected.find(row => row.name === test.name);
        if (!declaration || seen.has(test.name) || test.skip !== declaration.skip) {
          throw new Error('Duplicate, skipped or unassigned DOM control');
        }
        seen.add(test.name);
      }
    }
  }
  if (units !== 1 || shards.size !== SHARDS || seen.size !== declarations.length) {
    throw new Error('Isolated DOM union differs from the complete inventory');
  }
  return { files: files.length, domControls: seen.size, shards: shards.size };
}

function receiptPath() {
  const gitPath = execFileSync('git', ['rev-parse', '--git-path', 'isolated-catalog.json'],
    { cwd: ROOT, encoding: 'utf8' }).trim();
  return path.resolve(ROOT, gitPath);
}

async function execute() {
  const files = inventory(), declarations = discover(), before = identity(), batch = crypto.randomUUID();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'birdchaser-catalog-'));
  const receipt = receiptPath();
  fs.rmSync(receipt, { force: true });
  const children = [];
  const abort = () => children.forEach(child => { if (child.connected) child.send('abort'); });
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  const started = Date.now();
  try {
    const plans = [{ kind: 'unit', files: files.filter(file => file !== path.join('tests', 'dom.test.js')) },
      ...Array.from({ length: SHARDS }, (_, shard) => ({ kind: 'dom', shard,
        files: [path.join('tests', 'dom.test.js')] }))];
    const results = await Promise.allSettled(plans.map((plan, index) => new Promise((resolve, reject) => {
      const input = path.join(directory, index + '-plan.json'), output = path.join(directory, index + '-proof.json');
      fs.writeFileSync(input, JSON.stringify({ ...plan, identity: before, batch, output }));
      const env = { ...process.env };
      delete env.BIRDCHASER_DOM_DISCOVERY;
      delete env.BIRDCHASER_DOM_SHARD;
      if (plan.kind === 'dom') env.BIRDCHASER_DOM_SHARD = String(plan.shard);
      const child = fork(path.join(__dirname, 'catalog-worker.js'), [input],
        { cwd: ROOT, env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      children.push(child);
      child.once('error', reject);
      child.once('exit', (code, signal) => {
        if (code !== 0 || signal || !fs.existsSync(output)) {
          abort();
          reject(new Error('Isolated catalog worker failed: ' + index));
        } else {
          try { resolve(JSON.parse(fs.readFileSync(output, 'utf8'))); }
          catch (error) { abort(); reject(error); }
        }
      });
    })));
    if (results.some(result => result.status !== 'fulfilled')) {
      throw new AggregateError(results.filter(result => result.status === 'rejected')
        .map(result => result.reason), 'Complete isolated catalog failed');
    }
    const workers = results.map(result => result.value);
    const proof = { schema: 1, identity: before, batch, workers,
      created_at: Date.now(), elapsed_ms: Date.now() - started };
    const result = verify(proof, identity(), inventory(), discover());
    fs.writeFileSync(receipt, JSON.stringify(proof));
    console.log('Complete isolated catalog:', JSON.stringify({ ...result, elapsed_ms: proof.elapsed_ms }));
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
    // Worker proofs are needed only until the complete union has been verified.
    for (const name of fs.readdirSync(directory)) fs.rmSync(path.join(directory, name));
    fs.rmdirSync(directory);
  }
}

module.exports = { inventory, identity, verify, execute };

if (require.main === module) {
  const command = process.argv[2];
  if (command === 'verify') {
    const proof = JSON.parse(fs.readFileSync(receiptPath(), 'utf8'));
    console.log('Verified complete isolated coverage:', verify(proof, identity(), inventory(), discover()));
  } else if (command === undefined) {
    execute().catch(error => { console.error(error); process.exitCode = 1; });
  } else throw new Error('Unknown catalog command');
}
