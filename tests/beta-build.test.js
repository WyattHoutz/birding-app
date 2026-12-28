'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const { buildValidFixtureAt } = require('../assets/fixture-clock');

test('F1626 F1878 calendar fixtures allow undated cutoffs and respect historical packages', () => {
  for (const channel of ['sideload','testflight']) {
    const info = Object.freeze({channel,builtAt:'2026-12-07T06:00:00Z',expiresAt:'2027-01-06T06:00:00Z'});
    const later = Date.UTC(2028, 2, 5);
    assert.equal(buildValidFixtureAt({...info, expiresAt:null}, later), later);
    for (const preferred of [Date.UTC(2026,0,1),Date.UTC(2026,11,15),Date.UTC(2027,2,5)]) {
      const at = buildValidFixtureAt(info,preferred);
      assert.ok(at >= Date.parse(info.builtAt) && at < Date.parse(info.expiresAt),
        'calendar clock must remain inside the genuine build window');
    }
  }
  assert.throws(()=>buildValidFixtureAt({channel:'sideload',builtAt:null,expiresAt:null}),/genuine valid build dates/);
  assert.throws(()=>buildValidFixtureAt(null),/genuine valid build dates/);
});

test('F608 F1878 sideload packages and their tester guide impose no app deadline', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bird-beta-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const infoPath = path.join(temp, 'build-info.js');
  const ipaPath = path.join(temp, 'BirdChaser-unsigned.ipa');
  const guidePath = path.join(temp, 'BirdChaser-beta-guide.txt');
  fs.writeFileSync(ipaPath, 'synthetic ipa');
  const before = Date.now();
  childProcess.execFileSync(process.execPath, [
    path.join(ROOT, 'assets', 'stamp-build-info.js'),
    infoPath, 'sideload', '123.4',
  ], { cwd: ROOT });
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(infoPath, 'utf8'), sandbox);
  const info = sandbox.window.__BUILD_INFO__;
  assert.equal(info.channel, 'sideload');
  assert.equal(info.buildId, '123.4');
  assert.ok(Date.parse(info.builtAt) >= before);
  assert.equal(info.expiresAt, null);

  childProcess.execFileSync(process.execPath, [
    path.join(ROOT, 'assets', 'write-beta-guide.js'),
    ipaPath, infoPath, guidePath,
  ], { cwd: ROOT });
  const guide = fs.readFileSync(guidePath, 'utf8');
  const checksum = crypto.createHash('sha256')
    .update(fs.readFileSync(ipaPath)).digest('hex');
  assert.ok(guide.includes(checksum));
  assert.ok(guide.includes(info.buildId));
  assert.doesNotMatch(guide, /Bird Chaser beta expiry|when the beta expires|ordinary app use and network requests stop/i);
});

test('F608 native bridge shares ZIPs and captures screenshots only on request', () => {
  const swift = fs.readFileSync(
    path.join(ROOT, 'native', 'ios', 'ViewController.swift'), 'utf8');
  const workflow = fs.readFileSync(
    path.join(ROOT, '.github', 'workflows', 'ios-build.yml'), 'utf8');
  assert.match(swift, /CAPPluginMethod\(name: "captureDiagnosticScreenshot"/);
  assert.match(swift, /CAPPluginMethod\(name: "shareDiagnosticPackage"/);
  assert.match(swift, /Data\(base64Encoded: encoded\)/);
  assert.match(swift, /"completed": completed/);
  assert.match(swift,
    /call\.reject\("Unable to create the full report PDF:[\s\S]*?\r?\n        \}\r?\n    \}\r?\n\r?\n    @objc public func captureDiagnosticScreenshot/,
    'diagnostic bridge methods must be class-level, not nested inside shareReport');
  assert.match(workflow,
    /stamp-build-info\.js www\/build-info\.js sideload "\$BUILD_ID"\s*$/m);
  assert.match(workflow, /BirdChaser-beta-guide\.txt/);
});

test('F1266 native personal-list sharing uses a dedicated JSON file and cleans up on completion or missing presenter', () => {
  const source = fs.readFileSync(path.join(ROOT, 'native', 'ios', 'ViewController.swift'), 'utf8');
  assert.match(source, /CAPPluginMethod\(name: "sharePersonalLists"/);
  const method = source.slice(source.indexOf('@objc public func sharePersonalLists'),
    source.indexOf('@objc public func shareDiagnosticPackage'));
  assert.match(source, /JSONSerialization\.jsonObject/);
  assert.match(source, /"birdchaser-personal-lists"/);
  assert.match(method, /data\.write\(to: url, options: \.atomic\)/);
  assert.match(method, /\.json"/);
  assert.match(method, /UIActivityViewController\(activityItems: \[url\]/);
  assert.match(method, /guard let presenter[\s\S]*?removeItem\(at: url\)[\s\S]*?call\.reject/);
  assert.match(method, /completionWithItemsHandler[\s\S]*?removeItem\(at: url\)[\s\S]*?"completed": completed/);
  assert.doesNotMatch(method, /base64Encoded|application\/zip|localStorage|UserDefaults/);
});

test('F947 actual iPhone personal-list share bridge delegates versioned envelope admission', () => {
  const source=fs.readFileSync(path.join(ROOT,'native','ios','ViewController.swift'),'utf8');
  const method=source.slice(source.indexOf('@objc public func sharePersonalLists'),
    source.indexOf('@objc public func shareDiagnosticPackage'));
  assert.match(method,/PersonalListShareFormat\.accepts\(data\)/,
    'the actual native share method must use the versioned schema admission tested on macOS');
});
