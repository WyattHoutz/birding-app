'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PUBLIC_ROOT = path.join(ROOT, 'www');
const bundleVerifierPath = path.join(ROOT, 'assets', 'verify-release-bundle.js');
const assetsVerifierPath = path.join(ROOT, 'assets', 'verify-release-assets.js');
const releaseContractPath = path.join(ROOT, 'assets', 'release-contract.json');

test('the release bundle contract requires the current progressive action label', () => {
  const contract = JSON.parse(fs.readFileSync(releaseContractPath, 'utf8'));
  const markers = contract.requiredText['controls-progressive.js'] || [];
  assert.ok(markers.includes('Load '),
    'the shipped bundle is not required to contain the visible Load-more label');
  assert.ok(!markers.includes('Show '),
    'the shipped bundle still requires the removed Show-more label');
});

test('the release bundle contract requires the current Stakeout distance label', () => {
  const contract = JSON.parse(fs.readFileSync(releaseContractPath, 'utf8'));
  const markers = contract.requiredText['index.html'] || [];
  assert.ok(markers.includes('Show places within 40 miles'),
    'the shipped bundle is not required to contain the current distance control');
  assert.ok(!markers.includes('Show places within the chase distance'),
    'the shipped bundle still requires the removed chase-distance label');
});

test('the checked-in public tree satisfies the release bundle contract', () => {
  const { verifyBundle } = require(bundleVerifierPath);
  const contract = JSON.parse(fs.readFileSync(releaseContractPath, 'utf8'));
  const version = require(path.join(ROOT, 'package.json')).version;
  assert.doesNotThrow(() => verifyBundle(PUBLIC_ROOT, version, contract));
});

test('F1703 the packaged bundle requires autosave and rejects the retired Save action', () => {
  const { verifyBundle } = require(bundleVerifierPath);
  const production = JSON.parse(fs.readFileSync(releaseContractPath, 'utf8'));
  const contract = {
    requiredText: { 'index.html': production.requiredText['index.html'] },
    forbiddenText: { 'index.html': production.forbiddenText['index.html'] },
  };
  const version = require(path.join(ROOT, 'package.json')).version;
  const source = fs.readFileSync(path.join(PUBLIC_ROOT, 'index.html'), 'utf8');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bird-debug-autosave-'));
  const file = path.join(root, 'index.html');
  try {
    fs.writeFileSync(file, source);
    assert.doesNotThrow(() => verifyBundle(root, version, contract));
    fs.writeFileSync(file, source.replace('function saveDebugConfig(value)', 'function retiredConfig(value)'));
    assert.throws(() => verifyBundle(root, version, contract), /Missing required text.*saveDebugConfig/);
    fs.writeFileSync(file, source + '<button id="dbgSaveConfig">Save</button>');
    assert.throws(() => verifyBundle(root, version, contract), /Found forbidden text.*dbgSaveConfig/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('F1672/F1673 the packaged bundle rejects restored Pro Patches names', () => {
  const { verifyBundle } = require(bundleVerifierPath);
  const production = JSON.parse(fs.readFileSync(releaseContractPath, 'utf8'));
  const contract = {
    requiredText: { 'index.html': production.requiredText['index.html'] },
    forbiddenText: { 'index.html': production.forbiddenText['index.html'] },
  };
  const version = require(path.join(ROOT, 'package.json')).version;
  const source = fs.readFileSync(path.join(PUBLIC_ROOT, 'index.html'), 'utf8');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bird-pro-names-'));
  const file = path.join(root, 'index.html');
  try {
    fs.writeFileSync(file, source);
    assert.doesNotThrow(() => verifyBundle(root, version, contract));
    for (const [current, retired] of [
      ['Popular Patches', 'Shared Pro Destinations'],
      ['Birder Patches', 'Personal Pro Patches'],
    ]) {
      fs.writeFileSync(file, source.replaceAll(current, retired));
      assert.throws(() => verifyBundle(root, version, contract),
        error => error.message.includes('Missing required text in index.html: ' + current));
      fs.writeFileSync(file, source + '\n' + retired);
      assert.throws(() => verifyBundle(root, version, contract),
        error => error.message.includes('Found forbidden text in index.html: ' + retired));
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('F1524 the bundle rejects missing checklist identity or totals and restored locality cues', () => {
  const { verifyBundle } = require(bundleVerifierPath);
  const production = JSON.parse(fs.readFileSync(releaseContractPath, 'utf8'));
  const contract = {
    requiredText: { 'index.html': production.requiredText['index.html'] },
    forbiddenText: { 'index.html': production.forbiddenText['index.html'] },
  };
  const version = require(path.join(ROOT, 'package.json')).version;
  const source = fs.readFileSync(path.join(PUBLIC_ROOT,'index.html'),'utf8');
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'bird-checklist-contract-'));
  const file = path.join(root,'index.html');
  try {
    fs.writeFileSync(file,source);
    assert.doesNotThrow(() => verifyBundle(root,version,contract));
    for (const marker of ["row.subId ? ' ' + checklistLink(row.subId)",
      "sp: row.numSpecies != null ? row.numSpecies : ''"]) {
      fs.writeFileSync(file,source.replace(marker,''));
      assert.throws(() => verifyBundle(root,version,contract),
        error => error.message.includes('Missing required text in index.html: '+marker));
    }
    fs.writeFileSync(file,source+'\n<span class="stakeoutPinCue">Locality 1</span>');
    assert.throws(() => verifyBundle(root,version,contract),/Found forbidden text.*stakeoutPinCue/);
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});

test('F1265 the shipped palette contract rejects either removed WATCH colour', () => {
  const { verifyBundle } = require(bundleVerifierPath);
  const colours = ['#009E73', '#D55E00'].map(colour =>
    `background: ${colour}; color: #000; border: 2px solid #000;`);
  const production = JSON.parse(fs.readFileSync(releaseContractPath, 'utf8'));
  for (const marker of colours) assert.ok(production.requiredText['index.html'].includes(marker));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-palette-contract-'));
  const contract = { requiredFiles: ['index.html'], requiredText: { 'index.html': colours } };
  try {
    for (const missing of colours) {
      fs.writeFileSync(path.join(root, 'index.html'),
        colours.filter(marker => marker !== missing).join('\n'));
      assert.throws(() => verifyBundle(root, '1.184.0', contract), /Missing required text/);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('F735 the packaged taxonomy module and script binding are mandatory', () => {
  const { verifyBundle, withVersion } = require(bundleVerifierPath);
  const contract = JSON.parse(fs.readFileSync(releaseContractPath, 'utf8'));
  const version = require(path.join(ROOT, 'package.json')).version;
  const marker = '<script src="taxonomy.js"></script>';
  assert.ok(contract.requiredFiles.includes('taxonomy.js'));
  assert.ok(contract.requiredText['index.html'].includes(marker));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'birdchaser-taxonomy-bundle-'));
  try {
    for (const relative of contract.requiredFiles) {
      const file = path.join(root, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, (contract.requiredText[relative] || [])
        .map((text) => withVersion(text, version)).join('\n'));
    }
    assert.doesNotThrow(() => verifyBundle(root, version, contract));
    fs.rmSync(path.join(root, 'taxonomy.js'));
    assert.throws(() => verifyBundle(root, version, contract), /required file.*taxonomy\.js/i);
    fs.writeFileSync(path.join(root, 'taxonomy.js'), '');
    const index = path.join(root, 'index.html');
    fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace(marker, ''));
    assert.throws(() => verifyBundle(root, version, contract), /required text.*taxonomy\.js/i);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('F340 the extracted release bundle contract fails closed on exact mutations', () => {
  assert.ok(fs.existsSync(bundleVerifierPath),
    'the release bundle verifier is missing');
  const { verifyBundle } = require(bundleVerifierPath);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'birdchaser-release-'));
  const contract = {
    requiredFiles: ['index.html', 'logic.js'],
    forbiddenFiles: ['.env'],
    requiredText: {
      'index.html': ["APP_VERSION = '${version}'", 'required-marker'],
    },
    forbiddenText: {
      'index.html': ['removed-marker'],
    },
  };
  try {
    fs.writeFileSync(path.join(root, 'index.html'),
      "APP_VERSION = '1.84.0';\nrequired-marker\n");
    fs.writeFileSync(path.join(root, 'logic.js'), "'use strict';\n");
    assert.doesNotThrow(() => verifyBundle(root, '1.84.0', contract));

    fs.rmSync(path.join(root, 'logic.js'));
    assert.throws(() => verifyBundle(root, '1.84.0', contract),
      /required file.*logic\.js/i);
    fs.writeFileSync(path.join(root, 'logic.js'), "'use strict';\n");

    assert.throws(() => verifyBundle(root, '9.9.9', contract),
      /required text.*APP_VERSION/i);
    fs.writeFileSync(path.join(root, 'index.html'),
      "APP_VERSION = '1.84.0';\nremoved-marker\n");
    assert.throws(() => verifyBundle(root, '1.84.0', contract),
      /missing required text.*required-marker/i);
    fs.writeFileSync(path.join(root, 'index.html'),
      "APP_VERSION = '1.84.0';\nrequired-marker\nremoved-marker\n");
    assert.throws(() => verifyBundle(root, '1.84.0', contract),
      /forbidden text.*removed-marker/i);
    fs.writeFileSync(path.join(root, '.env'), 'SECRET=no\n');
    assert.throws(() => verifyBundle(root, '1.84.0', contract),
      /forbidden file.*\.env/i);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('F340 release asset verification binds names, digest, tag, and commit', () => {
  assert.ok(fs.existsSync(assetsVerifierPath),
    'the release asset verifier is missing');
  const { verifyReleaseAssets } = require(assetsVerifierPath);
  const digest = 'sha256:' + 'a'.repeat(64);
  const release = {
    tagName: 'v1.84.0',
    targetCommitish: 'abc123',
    assets: [
      { name: 'BirdChaser-unsigned.ipa', size: 42, digest },
    ],
  };
  const options = {
    tag: 'v1.84.0',
    sha: 'abc123',
    required: ['BirdChaser-unsigned.ipa'],
    allowed: [
      'BirdChaser-unsigned.ipa',
      'BirdChaser-beta-guide.txt',
      'BirdChaser-mockups.zip',
    ],
  };
  assert.deepEqual(verifyReleaseAssets(release, options), {
    'BirdChaser-unsigned.ipa': digest,
  });
  assert.throws(() => verifyReleaseAssets(
    { ...release, tagName: 'v9.9.9' }, options), /tag/i);
  assert.throws(() => verifyReleaseAssets(
    { ...release, targetCommitish: 'wrong' }, options), /commit/i);
  assert.throws(() => verifyReleaseAssets(
    { ...release, assets: [] }, options), /required asset/i);
  assert.throws(() => verifyReleaseAssets({
    ...release,
    assets: release.assets.concat({ name: 'surprise.txt', size: 1, digest }),
  }, options), /unexpected asset/i);
  assert.doesNotThrow(() => verifyReleaseAssets({
    ...release,
    assets: release.assets.concat({
      name: 'BirdChaser-beta-guide.txt',
      size: 12,
      digest,
    }),
  }, options));
  assert.throws(() => verifyReleaseAssets({
    ...release,
    assets: [{ name: 'BirdChaser-unsigned.ipa', size: 42, digest: null }],
  }, options), /digest/i);
});
