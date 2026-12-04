'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const backup = require('../www/personal-list-backup.js');

const watch = [{ code: 'amerob', name: 'American Robin' }];
const favorite = { id: '47.5,-122.2', locId: '', locName: 'Synthetic waypoint',
  lat: '47.5', lng: '-122.2', region: 'US-WA' };

test('F1266 selected JSON round-trips exact identities and coordinate-only metadata', () => {
  const text = backup.encode({ watch, favorites: [favorite] }, { watch: true, favorites: true });
  const parsed = backup.parse(text);
  assert.deepEqual(backup.normalize('favorites', parsed.favorites), [favorite]);
  assert.deepEqual(parsed.watch, watch);
  const subset = backup.parse(backup.encode({ watch }, { watch: true }));
  assert.equal(Object.hasOwn(subset, 'favorites'), false);
  assert.throws(() => backup.parse('{"format":"birdchaser-personal-lists","version":2,"watch":[]}'));
  assert.throws(() => backup.parse('{"format":"birdchaser-personal-lists","version":1,"watch":[],"apiKey":"synthetic"}'));
});

test('F1266 merge preserves existing order and metadata while explicit replacement handles duplicates and empty lists', () => {
  const incoming = { watch: [{ code: 'AMEROB', name: 'Changed' },
    { code: 'chispa', name: 'Chipping Sparrow' }, { code: 'CHISPA', name: 'Duplicate' }] };
  const merge = backup.plan({ watch }, incoming, { watch: true }, 'merge');
  assert.deepEqual(merge.next.watch, watch.concat({ code: 'chispa', name: 'Chipping Sparrow' }));
  assert.equal(merge.stats.watch.duplicates, 1);
  assert.equal(merge.stats.watch.conflicts, 1);
  const replace = backup.plan({ watch }, { watch: [] }, { watch: true }, 'replace');
  assert.deepEqual(replace.next.watch, []);
  assert.equal(replace.stats.watch.removed, 1);
  assert.throws(() => backup.plan({ watch }, { favorites: [] }, { watch: true }, 'merge'));
  assert.throws(() => backup.plan({ watch }, incoming, { watch: true }, 'merge',
    () => { throw new Error('Unknown checked identity'); }), /Unknown checked identity/);
});

test('F1266 malformed identity, coordinates and extra fields cannot enter a restore plan', () => {
  for (const row of [{ ...favorite, lat: 91 }, { ...favorite, lat: '0x1' },
    { ...favorite, id: '1,2' }, { ...favorite, locId: 'L999' },
    { ...favorite, cookie: 'synthetic' }, { ...favorite, lat: false }]) {
    assert.throws(() => backup.normalize('favorites', [row]));
  }
  assert.throws(() => backup.normalize('watch', [{ code: '', name: '' }]));
  assert.throws(() => backup.normalize('watch', [{ code: 'amerob', name: 'Robin', history: [] }]));
  assert.deepEqual(backup.normalize('favorites', [{ ...favorite, id: 'l123', locId: 'l123' }]),
    [{ ...favorite, id: 'L123', locId: 'L123' }]);
});

test('F1596 favorite county metadata round-trips without admitting arbitrary or malformed fields', () => {
  const saved = { ...favorite, co: 'US-WA-061', county: 'US-WA-061',
    state: 'US-WA', country: 'US', subnational2Code: 'US-WA-061',
    subnational1Code: 'US-WA', countryCode: 'US' };
  const incoming = backup.parse(backup.encode({ favorites: [saved] }, { favorites: true }));
  assert.deepEqual(incoming.favorites, [saved]);
  assert.deepEqual(backup.plan({ favorites: [] }, incoming, { favorites: true }, 'merge').next.favorites,
    [saved]);
  for (const key of ['co', 'county', 'state', 'country', 'subnational2Code', 'subnational1Code', 'countryCode']) {
    assert.throws(() => backup.normalize('favorites', [{ ...saved, [key]: { invalid: true } }]),
      /invalid saved place metadata/);
  }
  assert.throws(() => backup.encode({ favorites: [{ ...saved, apiKey: 'synthetic' }] },
    { favorites: true }), /unsupported fields/);
});

function capturedContext(overrides = {}) {
  const at = new Date(Date.now() - 60000).toISOString();
  return { owner: `US-WA|${at.slice(0, 4)}|spp||0|Synthetic Owner`,
    history: { schema: 1, lastReadAt: at, people: { SyntheticBirder: [
      { species: 'American Robin', code: 'amerob', date: at.slice(0, 10),
        firstObservedAt: at, lastObservedAt: at },
      { species: 'Snowy Owl', date: at.slice(0, 10), firstObservedAt: at, lastObservedAt: at },
    ] } }, ...overrides };
}

test('F947 captured birds round-trip every bird and exact scope, independently of legacy lists', () => {
  const context = capturedContext();
  const parsed = backup.parse(backup.encode({ top100: [context] }, { top100: true }));
  assert.equal(parsed.version, 2);
  assert.deepEqual(parsed.top100, [context]);
  assert.deepEqual(Object.keys(parsed), ['format', 'version', 'top100']);
  assert.equal(backup.parse(backup.encode({ watch }, { watch: true })).version, 1);
  assert.throws(() => backup.parse(JSON.stringify({ ...parsed, version: 1 })), /Unsupported/);
  const plan = backup.plan({ top100: [] }, parsed, { top100: true }, 'merge');
  assert.equal(plan.stats.top100.after, 2, 'counts birds, not people or contexts');
  assert.deepEqual(JSON.parse(JSON.stringify(plan.next.top100)), [context]);
});

test('F947 captured-bird merge preserves distinct people/scopes, first observation and newer metadata', () => {
  const context = capturedContext();
  context.owner = context.owner.replace(/\|\d{4}\|/, '|AAAA|');
  const newer = structuredClone(context);
  const old = context.history.people.SyntheticBirder[0];
  old.firstObservedAt = new Date(Date.parse(old.firstObservedAt) - 86400000).toISOString();
  const robin = newer.history.people.SyntheticBirder[0];
  robin.date = new Date(Date.parse(robin.date) - 86400000).toISOString().slice(0, 10);
  robin.lastObservedAt = newer.history.lastReadAt = new Date(Date.parse(robin.lastObservedAt) + 1000).toISOString();
  newer.history.people.SecondBirder = [structuredClone(robin)];
  const otherScope = structuredClone(context);
  otherScope.owner = otherScope.owner.replace('|spp|', '|cl|');
  const plan = backup.plan({ top100: [context] }, { top100: [newer, otherScope, newer] }, { top100: true }, 'merge');
  assert.equal(plan.stats.top100.after, 5);
  const merged = plan.next.top100[0].history.people.SyntheticBirder[0];
  assert.equal(merged.firstObservedAt, old.firstObservedAt);
  assert.equal(merged.lastObservedAt, robin.lastObservedAt);
  assert.equal(merged.date, robin.date);
  assert.equal(plan.next.top100[1].owner, otherScope.owner);
  const repeated = backup.plan({ top100: plan.next.top100 }, { top100: [context] }, { top100: true }, 'merge');
  assert.deepEqual(repeated.next.top100, plan.next.top100, 'an older import cannot regress metadata');
  assert.deepEqual(backup.plan({ top100: [context] }, { top100: [] }, { top100: true }, 'replace').next.top100, []);
});

test('F947 captured-bird external schema rejects malformed identities, dates, ownership and extra payloads', () => {
  const context = capturedContext();
  const invalid = mutate => {
    const changed = structuredClone(context); mutate(changed);
    assert.throws(() => backup.normalize('top100', [changed]));
  };
  invalid(c => { c.apiKey = 'synthetic'; });
  invalid(c => { c.owner = 'bc_rankbirds_v1:arbitrary-key'; });
  invalid(c => { c.owner = c.owner.replace('|spp|', '|unknown|'); });
  invalid(c => { c.history.schema = 2; });
  invalid(c => { c.history.cookie = 'synthetic'; });
  invalid(c => { c.history.lastReadAt = new Date(Date.now() + 86400000).toISOString(); });
  invalid(c => { c.history.people.Bad = {}; });
  invalid(c => { c.history.people['not/a/profile'] = []; });
  invalid(c => { c.history.people.SyntheticBirder[0].extra = 'synthetic'; });
  invalid(c => { c.history.people.SyntheticBirder[0].date = '2026-02-30'; });
  invalid(c => { c.history.people.SyntheticBirder[0].firstObservedAt = 'not a date'; });
  invalid(c => { c.history.people.SyntheticBirder[0].lastObservedAt = new Date().toISOString(); });
  invalid(c => { c.history.people.SyntheticBirder[0].code = '../arbitrary'; });
  const prototype = JSON.parse(JSON.stringify(context));
  prototype.history.people = JSON.parse('{"__proto__":[]}');
  assert.throws(() => backup.normalize('top100', [prototype]), /invalid birder/);
  assert.throws(() => backup.normalize('unknown', []), /Unsupported backup category/);
});
