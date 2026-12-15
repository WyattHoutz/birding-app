'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { run } = require('node:test');

async function execute(plan) {
  const controller = new AbortController();
  process.on('message', message => {
    if (message === 'abort') controller.abort();
  });
  const tests = [];
  let summary;
  const stream = run({ files: plan.files, concurrency: plan.kind === 'dom' ? 1 : 2,
    signal: controller.signal });
  for await (const event of stream) {
    const data = event.data;
    if ((event.type === 'test:pass' || event.type === 'test:fail') && data.nesting === 0) {
      tests.push({ name: data.name, skip: !!data.skip, passed: event.type === 'test:pass',
        duration_ms: data.details.duration_ms });
      if (event.type === 'test:fail') console.error(data.name, data.details.error);
    }
    if (event.type === 'test:summary' && !data.file) summary = data;
  }
  const proof = { schema: 1, identity: plan.identity, batch: plan.batch, kind: plan.kind,
    shard: plan.shard, files: plan.files, pid: process.pid, tests,
    success: summary?.success === true && summary.counts.failed === 0
      && summary.counts.cancelled === 0 && summary.counts.todo === 0 };
  fs.writeFileSync(plan.output, JSON.stringify(proof));
  console.log(`${plan.kind} ${plan.shard ?? ''}: ${tests.length} controls; ${proof.success ? 'PASS' : 'FAIL'}`);
  if (!proof.success) process.exitCode = 1;
  if (process.connected) process.disconnect();
}

if (require.main === module) {
  const plan = JSON.parse(fs.readFileSync(path.resolve(process.argv[2]), 'utf8'));
  execute(plan).catch(error => {
    console.error(error);
    process.exitCode = 1;
    if (process.connected) process.disconnect();
  });
}

module.exports = { execute };
