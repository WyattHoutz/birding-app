'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const scorecard = require(path.join(process.env.BIRDCHASER_WWW || path.join(__dirname, '..', 'www'), 'region-scorecard.js'));
const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'ebird-all-years.html'), 'utf8');

function parse(source) {
  const dom = new JSDOM('', { runScripts: 'outside-only' });
  try {
    dom.window.eval('var parseAllYears = ' + scorecard.parseAllYears.toString());
    return JSON.parse(JSON.stringify(dom.window.parseAllYears(source)));
  } finally { dom.window.close(); }
}

test('F1717 all-years source proves selected scope and complete counted categories without private detail', () => {
  const page = parse(html);
  assert.equal(scorecard.allYearsValid(page, 'US-WA', '2026-12-14'), true);
  assert.equal(page.declared, 3);
  assert.deepEqual(page.rows.map(row => row.code), ['comnig', 'gyrfal', 'motpar']);
  assert.equal(page.rows[1].date, '');
  assert.equal(page.rows[1].sensitive, true);
  assert.equal(page.source.updatedAt, '2026-12-13T05:31:55.000Z');
  assert.ok(page.rows.every(row => Object.keys(row).sort().join(',') === 'code,date,name,sensitive'));
  assert.doesNotMatch(JSON.stringify(page), /observer|private location|checklist|manduc/i);
  assert.equal(scorecard.allYearsValid(page, 'US-OR', '2026-12-14'), false);
  assert.equal(scorecard.allYearsValid(page, 'US-WA', '2026-12-11'), false);
  assert.equal(scorecard.allYearsValid(page, 'US-WA', 'invalid'), false);
  assert.equal(scorecard.allYearsValid({ ...page, rows: [null, ...page.rows.slice(1)] }, 'US-WA', '2026-12-14'), false);
  for (const source of [
    html.replace('All Years', 'This Year 2026'),
    html.replaceAll('/bird-list"', '/bird-list?yr=cur"'),
    html.replace('Last Observed', 'First Observed'),
    html.replaceAll('/bird-list"', '/bird-list?rank=lrec"'),
    html.replace('Provisional (1)', 'Provisional (2)'),
    html.replace('id="motpar"', 'id="comnig"'),
    html.replace('2026-12-12 08:00', '2026-02-30 08:00'),
    html.replaceAll('aria-current="true"', ''),
    html.replace('Bird List - Washington', 'Making sure you are not a bot - Washington'),
    html.replaceAll('/region/US-WA/', '/region/%ZZ/')
  ]) assert.equal(scorecard.allYearsValid(parse(source), 'US-WA', '2026-12-14'), false);
});

test('F1717 rolling regional estimate spans exactly 365 calendar dates across January and leap years', () => {
  for (const [asOf, start] of [
    ['2027-01-01', '2026-01-02'],
    ['2028-01-01', '2027-01-02'],
    ['2028-03-01', '2027-03-03'],
    ['2028-12-31', '2028-01-02']
  ]) {
    const previous = new Date(start + 'T12:00:00Z'); previous.setUTCDate(previous.getUTCDate() - 1);
    const rows = [
      { code: 'start', date: start }, { code: 'today', date: asOf },
      { code: 'old', date: previous.toISOString().slice(0, 10) },
      { code: 'withheld', date: asOf, sensitive: true }, { code: 'unknown', date: '' }
    ];
    const window = scorecard.windowRows(rows, asOf, 365);
    assert.equal(window.start, start);
    assert.deepEqual(window.rows.map(row => row.code), ['start', 'today']);
    assert.equal(window.unknown, 2);
    assert.equal((Date.parse(asOf) - Date.parse(start)) / 86400000 + 1, 365);
  }
  assert.throws(() => scorecard.windowRows([], '2028-02-30', 365));
});

test('F1718 curated merges preserve additional official groups and sort the full pool, not filtered matches', () => {
  const taxa = [
    { speciesCode: 'night', sciName: 'Synthetic night', category: 'species', taxonOrder: 1 },
    { speciesCode: 'swift', sciName: 'Synthetic swift', category: 'species', taxonOrder: 2 },
    { speciesCode: 'owl', sciName: 'Synthetic owl', category: 'species', taxonOrder: 3 },
    { speciesCode: 'cuckoo', sciName: 'Synthetic cuckoo', category: 'species', taxonOrder: 4 }
  ];
  const official = ['Nightjars', 'Swifts', 'Owls', 'Cuckoos'].map((groupName, index) => ({
    groupName, taxonOrderBounds: [[index + 1, index + 1]]
  }));
  const reference = scorecard.createGroups(taxa, official, '2026.0');
  const canonical = Object.fromEntries(taxa.map(row => [row.speciesCode, { sci: row.sciName, category: 'species' }]));
  const rows = taxa.map((row, index) => ({ code: row.speciesCode, seen: index % 2 === 0 }));
  rows.push({ code: 'unknown', seen: null });
  const catalog = scorecard.catalog(rows, reference, canonical);
  assert.deepEqual(catalog.map(group => group.label), ['Nightjars / Swifts', 'Cuckoos', 'Owls', 'Unclassified']);
  assert.deepEqual(catalog.map(group => group.rows.length), [2, 1, 1, 1]);
  assert.equal(catalog[0].rows.filter(row => row.seen).length, 1);
  assert.equal(catalog[0].rows.filter(row => !row.seen).length, 1);
  assert.equal(rows[3].officialGroup, 'Cuckoos');
  canonical.owl.sci = 'Different identity';
  assert.equal(scorecard.catalog(rows, reference, canonical).at(-1).rows.length, 2);
  assert.throws(() => scorecard.createGroups(taxa, official.concat(official[0]), '2026.0'));
  assert.throws(() => scorecard.createGroups(taxa, official.slice(1), '2026.0'));
  assert.throws(() => scorecard.createGroups(taxa, [{ ...official[0], groupName: 42 }, ...official.slice(1)], '2026.0'));
});

test('F1718 partial membership has a stable completion order across source permutations', () => {
  const rows = [
    { code: 'highseen', seen: true }, { code: 'highunseen', seen: false },
    { code: 'low', seen: false }, { code: 'partial', seen: null }
  ];
  const canonical = Object.fromEntries(rows.map(row => [row.code, { sci: row.code, category: 'species' }]));
  const reference = { byCode: Object.fromEntries(rows.map(row => [row.code, {
    sci: row.code, official: row.code, label: row.code.startsWith('high') ? 'Zebra' : row.code === 'low' ? 'Alpha' : 'Middle'
  }])) };
  for (const permutation of [rows, rows.slice().reverse(), [rows[2], rows[0], rows[3], rows[1]]]) {
    assert.deepEqual(scorecard.catalog(permutation, reference, canonical).map(group => group.label),
      ['Zebra', 'Alpha', 'Middle']);
  }
});
