'use strict';

const fs = require('node:fs');

const [, , output, channel = 'production', buildId = ''] = process.argv;
if (!output || process.argv.length > 5 || !['production', 'sideload', 'testflight'].includes(channel)
    || (channel !== 'production' && !buildId)) {
  throw new Error('Usage: node assets/stamp-build-info.js <output> <channel> <build-id>');
}
const info = {
  channel,
  buildId: buildId || null,
  builtAt: new Date().toISOString(),
  expiresAt: null,
};
fs.writeFileSync(output, `window.__BUILD_INFO__ = ${JSON.stringify(info, null, 2)};\n`);
console.log(`${channel} build ${buildId || '(local)'}`);
