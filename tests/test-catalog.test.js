'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { SHARDS, shardFor, discover } = require('../assets/dom-catalog');
const { verify, inventory } = require('../assets/test-catalog');

const identity = { sha: 'a'.repeat(40), digest: 'b'.repeat(64), run: '123', attempt: '2', node: process.version };
const files = ['first.test.js', 'second.test.js'].map(name => path.join('tests', name))
  .concat(path.join('tests', 'dom.test.js')).sort();
const declarations = Array.from({ length: 64 }, (_, i) => ({ name: 'Isolated control ' + i, skip: false }));
function complete() {
  const worker = { schema: 1, identity, batch: 'current-execution', success: true };
  return { schema: 1, identity, batch: worker.batch, created_at: Date.now(), workers: [
    { ...worker, kind: 'unit', pid: 100, files: files.filter(file => !file.endsWith('dom.test.js')),
      tests: [{ name: 'Unit control', passed: true, skip: false }] },
    ...Array.from({ length: SHARDS }, (_, shard) => ({
      ...worker, kind: 'dom', shard, pid: 101 + shard, files: [path.join('tests', 'dom.test.js')],
      tests: declarations.filter(row => shardFor(row.name) === shard).map(row => ({ ...row, passed: true })),
    })),
  ] };
}

test('F1713 complete isolated union discovers actual imported DOM controls deterministically', () => {
  const first = discover(), second = discover();
  assert.deepEqual(first, second);
  for (const prefix of ['F1723 actual', 'F1724 actual', 'F1094 compact category']) {
    assert.ok(first.some(row => row.name.startsWith(prefix)), 'inventory includes actual and imported consumer ' + prefix);
  }
  assert.deepEqual(new Set(first.map(row => shardFor(row.name))), new Set([0, 1, 2, 3]));
  assert.ok(inventory().includes(path.join('tests', 'parse.test.js')));
  assert.deepEqual(verify(complete(), identity, files, declarations),
    { files: 3, domControls: declarations.length, shards: SHARDS });
});

test('F1713 missing duplicate failed cancelled skipped stale or mixed shards cannot certify complete coverage', () => {
  const changes = [
    proof => proof.workers.pop(),
    proof => { proof.created_at -= 86400000; },
    proof => { proof.created_at += 86400000; },
    proof => proof.workers.push(proof.workers[1]),
    proof => { proof.workers[1] = structuredClone(proof.workers[2]); },
    proof => { proof.workers[1].success = false; },
    proof => { proof.workers[1].pid = proof.workers[2].pid; },
    proof => { proof.workers[1].batch = 'older-execution'; },
    proof => { proof.workers[1].identity.attempt = '1'; },
    proof => { proof.workers[1].identity.sha = 'c'.repeat(40); },
    proof => { proof.identity.run = 'previous-run'; },
    proof => { proof.workers[1].tests[0].passed = false; },
    proof => { proof.workers[1].tests[0].skip = true; },
    proof => { proof.workers[1].tests.pop(); },
    proof => { proof.workers[1].tests[0] = proof.workers[1].tests[1]; },
    proof => { proof.workers[1].tests[0].name = 'Unassigned successful control'; },
    proof => { proof.workers[0].files.pop(); },
  ];
  for (const change of changes) {
    const proof = structuredClone(complete());
    // Keep each worker identity independent, just like separately decoded proof files.
    proof.workers.forEach(worker => { worker.identity = structuredClone(identity); });
    change(proof);
    assert.throws(() => verify(proof, identity, files, declarations));
  }
});

test('F1713 actual isolated worker cannot drop a failing file or turn an incomplete run into success', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-worker-control-'));
  t.after(() => {
    for (const name of fs.readdirSync(root)) fs.rmSync(path.join(root, name));
    fs.rmdirSync(root);
  });
  const first = path.join(root, 'first.cjs'), second = path.join(root, 'second.cjs');
  fs.writeFileSync(first, "require('node:test')('first control',()=>{});");
  fs.writeFileSync(second, "require('node:test')('second control',()=>{throw Error('intended worker failure')});");
  const output = path.join(root, 'proof.json'), plan = path.join(root, 'plan.json');
  fs.writeFileSync(plan, JSON.stringify({ identity, batch: 'worker-control', kind: 'unit',
    files: [first, second], output }));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const invoke = () => spawnSync(process.execPath, [path.join(__dirname, '..', 'assets', 'catalog-worker.js'), plan],
    { encoding: 'utf8', env, timeout: 30000 });
  const failed = invoke(), proof = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(failed.status, 1);
  assert.equal(proof.success, false);
  assert.deepEqual(proof.tests.map(row => row.name).sort(), ['first control', 'second control']);
  fs.writeFileSync(second, "require('node:test')('second control',()=>{});");
  assert.equal(invoke().status, 0);
  assert.equal(JSON.parse(fs.readFileSync(output, 'utf8')).success, true);
});
