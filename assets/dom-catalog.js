'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SHARDS = 4;
const SALT = 84;
const declarations = [];

function shardFor(name) {
  return crypto.createHash('sha256').update(SALT + ':' + name).digest().readUInt32BE(0) % SHARDS;
}

function include(name, options = {}) {
  if (typeof name !== 'string' || !name) throw new Error('DOM control requires a stable name');
  if (process.env.BIRDCHASER_DOM_DISCOVERY === '1') {
    if (declarations.some(row => row.name === name)) throw new Error('Duplicate DOM control: ' + name);
    declarations.push({ name, skip: !!options.skip });
    return false;
  }
  const index = process.env.BIRDCHASER_DOM_SHARD;
  if (index === undefined) return true;
  if (!/^[0-3]$/.test(index)) throw new Error('Invalid isolated DOM shard');
  return shardFor(name) === Number(index);
}

function discover(root = path.join(__dirname, '..')) {
  const result = spawnSync(process.execPath, [__filename, 'discover'], {
    cwd: root, encoding: 'utf8', timeout: 30000,
    env: { ...process.env, BIRDCHASER_DOM_DISCOVERY: '1', BIRDCHASER_DOM_SHARD: '' },
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error('DOM discovery failed: ' + (result.stderr || result.error));
  const lines = result.stdout.split(/\r?\n/).filter(line => line.startsWith('DOM_CATALOG='));
  if (lines.length !== 1) throw new Error('Missing complete DOM discovery');
  const rows = JSON.parse(lines[0].slice('DOM_CATALOG='.length));
  if (!rows.length || new Set(rows.map(row => row.name)).size !== rows.length) {
    throw new Error('Empty or duplicate DOM inventory');
  }
  return rows;
}

module.exports = { SHARDS, SALT, shardFor, include, discover };

if (require.main === module) {
  if (process.argv[2] !== 'discover' || process.env.BIRDCHASER_DOM_DISCOVERY !== '1') {
    throw new Error('Discovery must be explicitly isolated');
  }
  require(path.resolve('tests', 'dom.test.js'));
  console.log('DOM_CATALOG=' + JSON.stringify(declarations));
}
