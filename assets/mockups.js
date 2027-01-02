#!/usr/bin/env node
/**
 * Render the app's surfaces to PNGs at the real device viewport.
 *
 * Owner, 2026-08-29: *"I like these mock ups, can we generate them as part of
 * the release? It would be helpful to have recently generated mockups to
 * iterate ui bugs faster."*
 *
 * WHY THIS EXISTS RATHER THAN A SCREENSHOT FLAG
 * ---------------------------------------------
 * ⚠️ `chrome --headless --window-size=393,900 --screenshot` DOES NOT WORK for
 * this, and it fails in the most misleading way available: on this machine it
 * lays the page out at **500px** and merely CROPS the PNG to 393, so the image
 * looks like a real right-edge clip that is not there. Measured 2026-08-29,
 * and it is why F245's whole premise was wrong for weeks.
 *
 * So the page is rendered inside an IFRAME OF AN EXACT CSS WIDTH — the same
 * trick `assets/audit-overflow.js` uses — and captured with
 * `Page.captureScreenshot` over CDP with an explicit clip. The width in the
 * file name is therefore the width the browser really laid out at.
 *
 * Usage:
 *   node assets/mockups.js               # every shot, 402px, into mockups/
 *   node assets/mockups.js --width 414   # iPhone 11
 *   node assets/mockups.js --width 402
 *   node assets/mockups.js --width 402 --scale 1.75
 *   node assets/mockups.js --only menu,section-rankBtn
 *   node assets/mockups.js --out somewhere
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');
const prepareRankBirdReview = require('./rank-bird-review');

const ROOT = path.join(__dirname, '..');
const WWW = path.join(ROOT, 'www');
const CONTRACT = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'tests', 'fixtures', 'report-contract.json'), 'utf8'));
const WA_SEEN = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'tests', 'fixtures', 'wa-seen-2026-stub.json'), 'utf8'));
const MEGA_STAKEOUT = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'tests', 'fixtures', 'mega-stakeout.json'), 'utf8'));
const JARGON = JSON.parse(fs.readFileSync(path.join(WWW, 'birder-jargon.json'), 'utf8'));
const BIRD_ICON_DIR = path.join(WWW, 'assets', 'birds');
const BUNDLED_ICON_EXTENSIONS = {};
for (const ext of ['.jpg', '.png']) {
  for (const file of fs.readdirSync(BIRD_ICON_DIR).sort()) {
    if (path.extname(file).toLowerCase() !== ext) continue;
    const code = path.basename(file, ext);
    if (!BUNDLED_ICON_EXTENSIONS[code]) BUNDLED_ICON_EXTENSIONS[code] = ext;
  }
}

function fixtureIconPath(code, extensions = BUNDLED_ICON_EXTENSIONS) {
  const ext = extensions[code];
  if (!ext) throw new Error('no bundled fixture icon for ' + code);
  return 'assets/birds/' + code + ext;
}

function fixtureImageNeedsRefresh(img, src, baseURI) {
  if (!img || img.classList.contains('isfallback')) return true;
  const currentPath = new URL(img.currentSrc || img.src, baseURI).pathname;
  const expectedPath = new URL(src, baseURI).pathname;
  return currentPath !== expectedPath;
}

function isolateFixturePhotoSlot(slot) {
  const owned = slot.cloneNode(false);
  slot.replaceWith(owned);
  return owned;
}

async function decodeFixtureImage(img, src, resolveSource) {
  async function decodeOnce() {
    await img.decode();
    if (!img.naturalWidth) throw new Error('decode resolved with zero natural width');
  }
  try {
    await decodeOnce();
    return;
  } catch (firstError) {
    const retry = src + '?fixture-retry=1';
    img.src = resolveSource ? await resolveSource(retry) : retry;
    try {
      await decodeOnce();
    } catch (retryError) {
      throw new Error('initial decode failed (' + firstError.message
        + '); bounded retry failed (' + retryError.message + ')', { cause: retryError });
    }
  }
}

async function preparePersonalFixture(A, window, seen, taxa = [], includeLife = false) {
  const rows = new Map(seen.yearList.map(row => [row.code, {
    speciesCode: row.code, comName: row.name, sciName: '', category: 'species'
  }]));
  for (const row of taxa) rows.set(row.code, {
    speciesCode: row.code, comName: row.name, sciName: row.sci || '', category: row.category || 'species',
    ...(row.familySci ? {familySciName:row.familySci,familyComName:row.familyCom || row.familySci} : {}),
    ...(row.reportAs ? {reportAs:row.reportAs} : {}),
    bandingCodes: row.alpha ? [row.alpha] : []
  });
  for (const [code, name, sci] of [
    ['comter', 'Common Tern', 'Sterna hirundo'],
    ['shtsan', 'Sharp-tailed Sandpiper', 'Calidris acuminata'],
    ['solsan', 'Solitary Sandpiper', 'Tringa solitaria'],
    ['verfly', 'Vermilion Flycatcher', '']
  ]) rows.set(code, { speciesCode: code, comName: name, sciName: sci, category: 'species' });
  for (let index = 0; rows.size < 9000; index++) {
    const code = 'mocktaxon' + index;
    rows.set(code, { speciesCode: code, comName: 'Representative taxon ' + index,
      sciName: '', category: 'species' });
  }
  const rawTaxa=[...rows.values()], familyReference=taxa.some(row=>row.familySci);
  const model = window.BirdTaxonomy.create(rawTaxa, '2025.0');
  if(familyReference){
    const bytes=await window.crypto.subtle.digest('SHA-256',new window.TextEncoder().encode(JSON.stringify(rawTaxa)));
    model.referenceDigest=Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('');
  }
  await A.taxonomyStore('put', 'identity:2025.0', model);
  window.localStorage.setItem('bc_taxonomy_v1', JSON.stringify({
    edition: model.edition, checkedAt: window.Date.now(), previousEdition: '',
    ...(familyReference ? {referenceAt:window.Date.now(),referenceDigest:model.referenceDigest,
      referenceSchema:'identity-1/spuh-'+window.Spuh.SCHEMA} : {})
  }));
  if (!await A.restoreTaxonomyNames()) throw new Error('Representative taxonomy did not restore');
  if(familyReference)A.setSpuhModel(window.Spuh.create(window.Spuh.packTaxonomy(rawTaxa)));
  const owner = A.personalListOwner();
  if (owner.region !== 'US-WA' || owner.period !== 'year:2026') {
    throw new Error('Representative personal fixture has the wrong region or period');
  }
  if (taxa.length) window.localStorage.setItem(A.speciesCacheKey(owner.region), JSON.stringify({
    t: window.Date.now(), rows: taxa.map(row => ({
      code: row.code, name: row.name, sci: row.sci || '',
      alpha: row.alpha || '', bandingCodes: row.alpha || ''
    }))
  }));
  const url = A.personalListUrl(owner);
  const lifeScope = Object.assign({}, A.activeScope(), {targetPeriod:'all'});
  const lifeUrl = A.personalListUrl(A.personalListOwner(lifeScope));
  const html = '<!doctype html><html><head><title>Personal Life List - eBird</title>'
    + '<link rel="canonical" href="https://ebird.org/lifelist/US-WA"></head><body>'
    + '<header><button aria-label="Birder Sample Birder (fixture_login)">My Account</button></header>'
    + '<select name="time"><option value="year" selected>year</option></select>'
    + '<main><h1>Life List</h1><p>Species Total: ' + seen.yearList.length + '</p>'
    + seen.yearList.map(row => '<li><a href="/species/' + row.code + '">'
      + row.name + '</a></li>').join('') + '</main></body></html>';
  const originalFetch = window.fetch;
  const profileId = (A.getIdentityMeta() || {}).profileId;
  window.fetch = function (request, options) {
    return String(request) === 'https://ebird.org/profile' && profileId
      ? Promise.resolve({ ok: true, url: 'https://ebird.org/profile/' + profileId,
        text: () => Promise.resolve('<!doctype html><html><body></body></html>') })
      : String(request) === url
      ? Promise.resolve({ ok: true, text: () => Promise.resolve(html) })
      : includeLife && String(request) === lifeUrl
      ? Promise.resolve({ ok: true, text: () => Promise.resolve(html.replace(
        '<option value="year" selected>year</option>', '<option value="all" selected>all</option>')) })
      : originalFetch.call(window, request, options);
  };
  try {
    await A.ensurePersonalList(A.activeScope(), true);
    if (includeLife) await A.ensurePersonalList(lifeScope, true, null, {allowBrowser:false});
  } finally {
    window.fetch = originalFetch;
  }
  const evidence = A.personalListEvidence();
  if (!evidence.complete || evidence.count !== seen.yearList.length) {
    throw new Error('Representative exact personal membership did not qualify');
  }
  if (includeLife && !A.personalListEvidence(lifeScope, true).complete) {
    throw new Error('Representative independent Life membership did not qualify');
  }
}

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const WIDTH = Number(arg('width', 402));
const HEIGHT = Number(arg('height', 1400));
const SCALE = Number(arg('scale', 1));
const OUT = path.resolve(arg('out', path.join(ROOT, 'mockups')));
const ONLY = (arg('only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);

const CHROME = [process.env.CHROME_BIN,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium-browser',
].filter(Boolean).find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.ico': 'image/x-icon' };

// ---------------------------------------------------------------- the shots
//
// Each shot names a SURFACE and the state it needs. `prep` runs inside the
// app frame before capture and returns when the surface is painted.
//
// ⚠️ Everything here is OFFLINE — `fetch` is stubbed with fixtures below, for
// the same reason the audit is offline: a mockup that depends on the eBird
// token bucket takes minutes, varies run to run, and cannot be diffed against
// the last release. A mockup is for LAYOUT, and layout does not need live data.
const STUB_SPEC = {
  surgeBtn:       { kind: 'birdgen',       host: 'surgeResults' },
  massBtn:        { kind: 'events',        host: 'massResults',
    expects: ['#massResults [data-flock-code]', '#massResults .thumb',
      '#massResults .hslink'] },
  ppteBtn:        { kind: 'events',        host: 'ppteResults',
    expects: ['#ppteResults [data-ppte-event]', '#ppteResults .ppte-bird-composite',
      '#ppteResults [data-event-open]'] },
  wxBtn:          { kind: 'weather',       host: 'wxForecast' },
  rankBtn:        { kind: 'ranking',       host: 'rankResults' },
  scorecardBtn:   { kind: 'scorecard',     host: 'scorecardResults',
    expects:['#scorecardResults .scorecard-summary','#scorecardResults [data-scorecard-code]',
      '#scorecardUnseen'] },
  patchBtn:       { kind: 'patches',       host: 'patchResults',
    expects: ['#patchResults .proshared [data-pro-members]', '#patchResults .propersonal-list .patchwho'] },
  destBtn:        { kind: 'hotspot',       host: 'destResults', map: 'destMap',
    report: 'hi' },
  excBtn:         { kind: 'hotspot',       host: 'excResults', map: 'excMap',
    report: 'hi' },
  quickBtn:       { kind: 'hotspot',       host: 'quickResults', map: 'quickMap' },
  spLookupBtn:    { kind: 'stakeout-merged', host: 'sec-spLookupBtn',
    preserveHost: true, map: 'spLookupMap',
    expects: ['#spLookupQueryHelp:empty',
      '#spLookupResults.stakeoutSpeciesCard-details > li',
      '#spLookupResults .thumb',
      '#spLookupSortRow:not([hidden])',
      '#spLookupMap .mockmap',
      '#spLookupRecent .spLookupPlaceList > .hscard-md',
      '#spLookupRecent .stakeoutPlaceDetails .cklcard-sm',
      '#spLookupEvidenceDetails .stakeoutrarity[data-kind="mega"]',
      '#spLookupIdHelp .spuhpathsentence',
      '#spLookupIdHelp .spuhpathchip[data-spuh]',
      '#spLookupIdHelp .spuhtaxnav',
      '#spLookupIdHelp .spuhcompactpath .spuhtaxlink',
      '#spLookupIdHelp details.spuhdetails',
      '#spLookupIdHelp .spuhtaxlevel[data-rank="species"]'] },
  stakeHsBtn:     { kind: 'hotspot-search', host: 'stakeHsResults', map: 'stakeHsMap',
    expects: ['#stakeHsResults .hscard-lg', '#stakeHsResults #stakeHsMap',
      '#stakeHsResults .stakeHsIntroActions', '#stakeHsResults .stakeHsChecklistCards',
      '#stakeHsResults .rankhead b',
      '#stakeHsResults .stakeHsNearbyChecklists .cklcard-sm[data-ev-place="Synthetic nearby personal location"]',
      '#stakeHsResults .stakeHsNearbyChecklists .privateflag',
      '#stakeHsResults .stakeHsNearbyChecklists .rareflag'],
    requiredInCapture: [
      '#stakeHsResults .stakeHsNearbyChecklists',
      '#stakeHsResults .stakeHsNearbyChecklists .cklcard-sm[data-ev-place="Synthetic nearby personal location"]',
      '#stakeHsResults .stakeHsNearbyChecklists .privateflag',
      '#stakeHsResults .stakeHsNearbyChecklists .rareflag',
    ] },
  iconicBtn:      { kind: 'hotspot',       host: 'iconicResults' },
  hotBtn:         { kind: 'hotspot',       host: 'hotResults', map: 'hotMap' },
  coldBtn:        { kind: 'hotspot',       host: 'coldResults', map: 'coldMap' },
  refreshBtn:     { kind: 'bird',          host: 'results' },
  abaBtn:         { kind: 'mega-index',    host: 'abaResults',
    expects: ['#abaControls.raritycontrols > #abaViewPick.twitchviewbar',
      '#abaViewPick + #abaStatus', '#abaStatus + .abascoperow',
      '#abaViewPick [data-megaview="list"][aria-pressed="true"]',
      '#abaSortPick [data-abasort="date"]',
      '#abaSortPick [data-abasort="distance"]',
      '#abaResults li[data-mega-code][data-mega-view]',
      '#abaResults li[data-mega-code] .thumb', '#abaResults .megajump',
      '#abaResults .spmetric-age', '#abaResults .spmetric-distance'] },
  lastNewBtn:     { kind: 'bird',          host: 'lastNewResults' },
  foyBtn:         { kind: 'foy',           host: 'foyResults',
    expects: ['#foyResults li.twitchcard', '#foyResults .thumb'] },
  cklBtn:         { kind: 'checklists',    host: 'cklResults', map: 'cklMap' },
  recentBtn:      { kind: 'checklists',    host: 'recentResults', map: 'recentMap' },
  spuhReportBtn:  { kind: 'bird', host: 'spuhReportResults',
    expects: ['#spuhReportResults [data-spuh-report-id]',
      '#spuhReportResults .reportCandidates[open] .spuhcandidatecard',
      '#spuhReportTaxonomy [data-spuh-branch]', '#spuhReportResults .stakeoutFlatChecklists .cklcard-sm'] },
  convoyBtn:      { kind: 'checklists',    host: 'convoyResults' },
  favResults:     { kind: 'favorites', host: 'favResults', map: 'favMap', minControls: 2,
    expects: ['#favMap .leaflet-marker-icon',
      '#favResults .favoritecard > .name > .ntext',
      '#favResults .favoritecard > .name > .favctl > .favdel',
      '#favResults .favoritecard > .name > .favctl + .hsdist'] },
  easyBtn:        { kind: 'bird',          host: 'easyResults' },
  nvResults:      { kind: 'species-search', host: 'nvResults',
    allowDisabled: [] },
  bcBody:         { kind: 'birdcast',      host: 'bcBody' },
  todBtn:         { kind: 'bird',          host: 'todResults' },
  myYearBody:     { kind: 'bird',          host: 'myYearList' },
  settingsPanel:  { kind: 'static',        host: 'settingsPanel' },
  recordBody:     { kind: 'bird',          host: 'recordBody' },
  helpBody:       { kind: 'help',          host: 'helpBody' },
};

const SECTION_SHOTS = CONTRACT.menu.map((item) => {
  const spec = STUB_SPEC[item.at];
  const at = JSON.stringify(item.at);
  return {
    id: 'section-' + item.at,
    at: item.at,
    title: item.label + (item.sub ? ' — ' + item.sub : ''),
    freshApp: ['easyBtn','cklBtn','convoyBtn','refreshBtn','spuhReportBtn'].includes(item.at),
    kind: spec && spec.kind,
    host: item.at === 'rankBtn' ? 'sec-rankBtn' : spec && spec.host,
    fullPage: item.at === 'rankBtn' || item.at === 'stakeHsBtn' || item.at === 'spuhReportBtn',
    map: spec && spec.map,
    scrollTo: spec && spec.scrollTo,
    maxHostHeight: spec && spec.maxHostHeight,
    minControls: spec && spec.minControls,
    expects: (spec && spec.expects) || [],
    requiredInCapture: (spec && spec.requiredInCapture) || [],
    allowDisabled: (spec && spec.allowDisabled) || [],
    prepTimeoutMs: item.at === 'spLookupBtn' ? 45000 : undefined,
    prep: `var spec = ${JSON.stringify(spec || null)};
           A.setActiveReport((spec && spec.report) || 'wa');
           FIX.before(${at}, A, document);
           var anchor = document.getElementById(${at});
           var sec = anchor && anchor.closest ? anchor.closest('section') : null;
           if (!sec) throw new Error('no section for ' + ${at});
           A.showSection(sec.id, {load: !['easyBtn','cklBtn','convoyBtn','spuhReportBtn'].includes(${at})});
           return FIX.prepare(${at}, spec, A, document, sec,
             ${JSON.stringify(SCALE)});`,
  };
});

const EXTRA_SHOTS = [
  { id: 'f970-ticks-expanded', at: 'lastNewBtn',
    title: 'Leaderboard Ticks — mode-sorted contributors with source ages and NEW badges',
    host: 'lastNewResults', fullPage: true, freshApp: true,
    expects: ['#lastNewResults details.tickwho[open] > .tickcontributors',
      '#lastNewResults .tickrecenttotal', '#lastNewResults .ticktotal'],
    prep: `FIX.before('lastNewBtn', A, document);
           var sec = document.getElementById('lastNewBtn').closest('section');
           A.showSection(sec.id);
           await FIX.prepare('lastNewBtn', ${JSON.stringify(STUB_SPEC.lastNewBtn)},
             A, document, sec);
           var metric = document.querySelector('#lastNewResults [data-tick-metric="date"]');
           var age = metric && metric.querySelector('time strong');
           var count = metric && metric.querySelector('.spmetric-count strong');
           if (!age || !count || age.textContent !== 'Today'
               || parseFloat(getComputedStyle(age).fontSize) <= parseFloat(getComputedStyle(count).fontSize)) {
             throw new Error('F971 Date mode must emphasize board age above its smaller recent count');
           }
           var reference = document.getElementById('results');
           var photoControl = document.createElement('ul');
           photoControl.className = 'obs xl';
           photoControl.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:'
             + document.getElementById('lastNewResults').clientWidth + 'px';
           photoControl.innerHTML = A.birdReportListCard({
             code:'laplon',name:'Lapland Longspur',dateStr:A.todayStr(),distMi:2.5
           }, {});
           sec.appendChild(photoControl);
           var actualPhoto = document.querySelector('#lastNewResults > [data-sp] > .name > .thumb')
             .getBoundingClientRect();
           var standardTwitchPhoto = photoControl.querySelector('.thumb').getBoundingClientRect();
           photoControl.remove();
           if (actualPhoto.width <= 0 || standardTwitchPhoto.width <= 0
               || Math.abs(actualPhoto.width - standardTwitchPhoto.width) > 0.5
               || Math.abs(actualPhoto.height - standardTwitchPhoto.height) > 0.5) {
             throw new Error('F977 Ticks photo must match the standard Twitches medium photo: '
               + JSON.stringify({ticks:[actualPhoto.width,actualPhoto.height],
                 twitches:[standardTwitchPhoto.width,standardTwitchPhoto.height]}));
           }
           reference.innerHTML = A.birdReportMetric({dateStr:'2026-08-30',distMi:2.5}, 'date');
           var referenceMetrics = reference.querySelector('.spmetricstack').children;
           var datedMetric = document.querySelectorAll('#lastNewResults .spmetricstack')[1];
           Array.from(datedMetric.children).forEach(function(value,index) {
             var referenceValue = referenceMetrics[index];
             ['flexDirection','alignItems','gap'].forEach(function(property) {
               if (getComputedStyle(value)[property] !== getComputedStyle(referenceValue)[property]) {
                 throw new Error('F973 Ticks metric differs from Twitches: ' + property);
               }
             });
             ['strong','small'].forEach(function(tag) {
               var actual = value.querySelector(tag), expected = referenceValue.querySelector(tag);
               ['fontSize','fontWeight','lineHeight','marginTop'].forEach(function(property) {
                 if (index === 0 && tag === 'strong'
                     && (property === 'fontSize' || property === 'lineHeight')) return;
                 if (getComputedStyle(actual)[property] !== getComputedStyle(expected)[property]) {
                   throw new Error('F973 Ticks typography differs from Twitches: ' + tag + ' ' + property);
                 }
               });
               if (tag === 'small' && actual.getBoundingClientRect().top
                   < value.querySelector('strong').getBoundingClientRect().bottom - 0.5) {
                 throw new Error('F973 metric unit must start below its value');
               }
             });
           });
           if (parseFloat(getComputedStyle(age).fontSize)
               >= parseFloat(getComputedStyle(referenceMetrics[0].querySelector('strong')).fontSize)) {
             throw new Error('F975 Date age must be smaller than the Twitches primary value');
           }
           document.querySelector('#lastNewSort [data-ticksort="count"]').click();
           await document.getElementById('lastNewControlsHost')._lastNewSave;
           var countMetrics = Array.from(document.querySelectorAll('#lastNewResults [data-tick-metric]'));
           if (countMetrics.length !== 4 || countMetrics.some(function(node,index) {
             return node.dataset.tickMetric !== 'count' || !node.querySelector('time')
               || !node.firstElementChild.classList.contains('spmetric-count')
               || getComputedStyle(node.querySelector('time strong')).fontSize
                 !== getComputedStyle(referenceMetrics[1].querySelector('strong')).fontSize
               || Number(node.querySelector('strong').textContent) !== [11,10,6,5][index];
           })) throw new Error('F971 Count mode lost its prominent distinct recent count');
           document.querySelector('#lastNewSort [data-ticksort="date"]').click();
           await document.getElementById('lastNewControlsHost')._lastNewSave;
           await FIX.fillFixturePhotos(document.getElementById('lastNewResults'), document);
           var roster = document.querySelector('#lastNewResults details.tickwho');
           if (!roster || roster.open) throw new Error('F970 contributor lists must start collapsed');
           roster.querySelector('summary').click();
           if (!roster.open) throw new Error('F970 native summary did not expand its contributor list');
           var ranks = Array.from(roster.querySelectorAll('[data-tick-birder-rank]'),
             function(row) { return Number(row.dataset.tickBirderRank); });
           if (ranks.length !== 16 || ranks[0] !== 1 || ranks[1] !== 4
               || roster.querySelectorAll('[data-tick-recent="true"]').length !== 11
               || roster.querySelectorAll('[data-tick-recent="false"]').length !== 5) {
             throw new Error('F970 expanded contributors lost rank order or source-date scopes');
           }
           var rows = Array.from(roster.querySelectorAll('.tickcontributors > li'));
           rows.forEach(function(row,index) {
             var style = getComputedStyle(row), link = row.querySelector('a');
             if (style.paddingTop !== '0px' || style.paddingBottom !== '0px'
                 || link && getComputedStyle(link).marginTop !== '0px'
                 || index && row.getBoundingClientRect().top
                   - rows[index-1].getBoundingClientRect().bottom > 0.5) {
               throw new Error('F973 contributor list has extra vertical whitespace');
             }
           });
           if (roster.querySelectorAll('.tickcontributors .newflag').length !== 11
               || rows.some(function(row) { return !row.querySelector('time'); })) {
             throw new Error('F974 contributor source ages or NEW badges are missing');
           }
           return true;` },
  { id: 'megagroup', at: 'abaBtn', title: 'Mega — Group, shared large species cards',
    host: 'abaResults', fullPage: true, freshApp: true,
    expects: ['#abaViewPick [data-megaview="grouped"][aria-pressed="true"]',
      '#abaReportResults.card-lg > li > .hero',
      '#abaReportResults.card-lg > li > .hero img.birdpic',
      '#abaReportResults .bcheading .spprimary', '#abaReportResults .bcstatus',
      '#abaReportResults .birdreportplaces .cklcard-sm'],
    prep: `FIX.before('abaBtn', A, document);
           var sec = document.getElementById('abaBtn').closest('section');
           A.showSection(sec.id);
           return FIX.prepare('abaBtn', ${JSON.stringify(STUB_SPEC.abaBtn)},
             A, document, sec, ${JSON.stringify(SCALE)}).then(async function () {
               document.querySelector('#abaViewPick [data-megaview="grouped"]').click();
               await FIX.fillFixturePhotos(document.getElementById('abaReportResults'), document);
             });` },
  { id: 'twitchesgroup', at: 'refreshBtn', title: 'Twitches — Group, large species cards',
    host: 'results', fullPage: true, freshApp: true,
    expects: ['#todayView [data-twitchview="grouped"][aria-pressed="true"]',
      '#results.card-lg .bcheading .spprimary', '#results .bcstatus',
      '#results .birdreportplaces .cklcard-sm'],
    prep: `FIX.before('refreshBtn', A, document);
           var sec = document.getElementById('refreshBtn').closest('section');
           A.showSection(sec.id);
           return FIX.prepareTwitches(A, document, sec, true);` },
  { id: 'megalist', at: 'abaBtn',
    title: 'Mega — List, ' + (SCALE > 1.3 ? 'Huge text, large cards'
      : SCALE > 1 ? 'Large text, medium cards' : 'Standard text, medium cards'),
    host: 'abaResults', fullPage: true, freshApp: true,
    expects: ['#abaViewPick [data-megaview="list"][aria-pressed="true"]',
      '#abaReportResults > li[data-mega-code] .megajump',
      '#abaReportResults > li[data-mega-code] .spmetricstack',
      '#abaReportResults > li[data-mega-code] .rarewhere'],
    prep: `FIX.before('abaBtn', A, document);
           var sec = document.getElementById('abaBtn').closest('section');
           A.showSection(sec.id);
           return FIX.prepare('abaBtn', ${JSON.stringify(STUB_SPEC.abaBtn)},
             A, document, sec, ${JSON.stringify(SCALE)}).then(async function () {
               var host = document.getElementById('abaReportResults');
               await FIX.fillFixturePhotos(host, document);
               var rows = host.querySelectorAll(':scope > li[data-mega-code]');
               var huge = A.getDisplayProfile() === 'high-visibility';
               if (!rows.length || host.classList.contains('card-lg') !== huge
                   || host.querySelectorAll(':scope > li > .hero').length !== (huge ? rows.length : 0)
                   || host.querySelectorAll(':scope > li .megajump').length !== rows.length) {
                 throw new Error('Mega List profile, hero or separate-report contract failed');
               }
             });` },
  { id: 'twitcheslist', at: 'refreshBtn',
    title: 'Twitches — List, ' + (SCALE > 1.3 ? 'Huge text, large cards'
      : SCALE > 1 ? 'Large text, medium cards' : 'Standard text, medium cards'),
    host: 'results', fullPage: true, freshApp: true,
    expects: ['#todayView [data-twitchview="list"][aria-pressed="true"]',
      '#results > li.twitchcard .spmetricstack'],
    prep: `FIX.before('refreshBtn', A, document);
           var sec = document.getElementById('refreshBtn').closest('section');
           A.showSection(sec.id);
           return FIX.prepareTwitches(A, document, sec, false).then(function () {
             var host = document.getElementById('results');
             var rows = host.querySelectorAll(':scope > li.twitchcard');
             var huge = A.getDisplayProfile() === 'high-visibility';
             if (!rows.length || host.classList.contains('card-lg') !== huge
                 || host.querySelectorAll(':scope > li > .hero').length !== (huge ? rows.length : 0)
                 || document.querySelector('#todayView [data-twitchview="list"]')
                   .getAttribute('aria-pressed') !== 'true') {
               throw new Error('Twitches List profile, hero or mode contract failed');
             }
           });` },
  { id: 'spuhcompare', at: 'spLookupBtn',
    title: 'Stakeout bird — compare possible birds',
    host: 'sec-spLookupBtn',
    // This shot does a full Stakeout lookup, opens taxonomy details, types a
    // comparison bird, and waits for the shared Spuh result. On GitHub's
    // runner it can exceed the default prep budget after the mandatory gallery
    // has already rendered every other shot.
    freshApp: true,
    prepTimeoutMs: 45000,
    prep: `FIX.before('spLookupBtn', A, document);
           var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareCompare(A, document, sec);` },
  { id: 'stakeoutdetail', at: 'spLookupBtn',
    title: 'Stakeout bird — Sharp-tailed Sandpiper, Notes on',
    host: 'sec-spLookupBtn', fullPage: true, freshApp: true,
    prepTimeoutMs: 45000,
    expects: ['#spLookupResults.stakeoutSptsMock.stakeoutSpeciesCard-details',
      '#spLookupResults .bcbody .bcname',
      '#spLookupResults .bchero',
      '#spLookupEvidenceDetails .stakeoutrarity[data-kind="mega"]',
      '#spLookupEvidenceDetails .bcstats',
      '#spLookupEvidenceDetails .spreferences',
      '#spLookupRecent .stakeoutPlaceDetails .cklcard-sm',
      '#spLookupUnwatched .hscard-md',
      '#spLookupDetailsContent:not([hidden])'],
    prep: `FIX.before('spLookupBtn', A, document);
           var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareStakeoutSpts(A, document, sec, true);` },
  { id: 'stakeoutflat', at: 'spLookupBtn',
    title: 'Stakeout bird — timestamp-first checklist list',
    host: 'sec-spLookupBtn', fullPage: true, freshApp: true,
    prepTimeoutMs: 45000,
    expects: ['#spLookupRecent .stakeoutFlatChecklists .ckmain > .ckdate:first-child',
      '#spLookupRecent .cklid',
      '#spLookupClear', '#spLookupBtn'],
    prep: `FIX.before('spLookupBtn', A, document);
           var sec = document.getElementById('spLookupBtn').closest('section');
           A.showSection(sec.id);
           return FIX.prepareStakeoutSpts(A, document, sec, false).then(function () {
             A.setSpeciesLookupGrouped(false);
           });` },
  { id: 'ppte', at: 'surgeBtn',
    title: 'Bird Gen — Patagonia picnic table effect',
    host: 'surgeResults', fullPage: true, freshApp: true,
    expects: ['#surgeResults [data-alert-kind="ppte"]',
      '#surgeResults .ppte-event-link', '#surgeResults .surgealerttitle .splink',
      '#surgeResults .ppte-bird-composite'],
    prep: `FIX.before('surgeBtn', A, document);
           var sec = document.getElementById('surgeBtn').closest('section');
           A.showSection(sec.id);
           var date = new Date(A.todayStr() + 'T12:00:00'); date.setDate(date.getDate() - 2);
           var day = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0')
             + '-' + String(date.getDate()).padStart(2,'0');
           var rows = [];
           ['verfly','swaspa'].forEach(function(code, bird) {
             [0,1].forEach(function(person) {
               rows.push({kind:'Rarity', code:code,
                 name:bird ? 'Swamp Sparrow' : 'Vermilion Flycatcher',
                 obsId:'OBS-MOCK-P-' + bird + person, subId:'S' + (81001+person),
                 observer:'Sample reporter ' + person, dateStr:day + ' '
                   + String(9+person).padStart(2,'0') + ':00',
                 loc:person ? '123 Sample St SE' : 'Sample Street SE',
                 lat:47+person*.00018, lon:-122});
             });
           });
           var prior = new Date(date); prior.setDate(prior.getDate()-1);
           var priorDay = prior.getFullYear() + '-' + String(prior.getMonth()+1).padStart(2,'0')
             + '-' + String(prior.getDate()).padStart(2,'0');
           rows.push(Object.assign({}, rows[1], {obsId:'OBS-MOCK-P-support',subId:'S81003',
             observer:'Sample reporter 2',dateStr:day+' 11:00'}));
           rows.push(Object.assign({}, rows[0], {obsId:'OBS-MOCK-P-earlier',subId:'S81004',
             dateStr:priorDay+' 08:00'}));
           var publicRows = rows.map(function(row,i) {
             return Object.assign({}, row, {obsId:'OBS-MOCK-H-' + i,
               loc:'Example public patch', lat:47.7, lon:-122.3});
           });
           var qualified=A.ppteQualifiedRows(rows.concat(publicRows),rows.map(function(row){
             return {speciesCode:row.code,comName:row.name,obsDt:row.dateStr,subnational1Code:'US-WA'};
           }),'US-WA',document.defaultView.Date.now());
           var events = A.ppteEvents(qualified, {hotspots:[
             {locId:'L999999999',locName:'Example public patch',lat:47.7,lng:-122.3}
           ]});
           var speciesKey = A.speciesCacheKey(A.getObsRegion());
           var speciesIndex = A.cachedSpeciesIndex(A.getObsRegion()) || {rows:[]};
           [{code:'swaspa',name:'Swamp Sparrow',alpha:'SWSP'},
             {code:'verfly',name:'Vermilion Flycatcher',alpha:'VEFL'}].forEach(function(bird) {
             var existing = speciesIndex.rows.find(function(row) { return row.code === bird.code; });
             if (existing) existing.alpha = bird.alpha;
             else speciesIndex.rows.push(bird);
           });
           localStorage.setItem(speciesKey,JSON.stringify(speciesIndex));
           if (events.length !== 2) throw new Error('PPTE fixture must qualify two separate sites: '
             + JSON.stringify({today:A.todayStr(),day:day,events:events}));
           events.forEach(function(event) {
             if (event.species.map(function(bird) { return bird.reports; }).join(',') !== '2,3'
                 || event.anchorSightings !== 4) throw new Error('PPTE fixture inflated its supporting reports');
           });
           A.renderSurge([],[],[],[],[],{
             mega:'ok',observations:'ok',leaderboard:'notApplicable',hotspots:'notApplicable',
             favorites:'notApplicable',mass:'notApplicable',foy:'notApplicable',ppte:'ok',
             ppteRows:events
           });
           var result = document.getElementById('surgeResults');
           if (result.querySelector('[role="progressbar"]')) throw new Error('PPTE fixture sources did not settle');
           Array.from(result.querySelectorAll('[data-alert-kind="ppte"]')).forEach(function(card) {
             card.querySelector('[data-surge-details]').click();
             var evidence = document.querySelector('#appSheet .ppte-evidence');
             if (card.querySelector('.surgealerttitle .surgebirdtag')
                 || !evidence || !evidence.querySelector('time')) throw new Error('PPTE metadata missing or inline rarity tags restored');
             if (!evidence.querySelector('[data-ppte-distance-text]')) {
               throw new Error('PPTE known distance missing from qualification text');
             }
             document.querySelector('#appSheet .sheetclose').click();
             Array.from(card.querySelectorAll('.surgealerttitle a')).forEach(function(link) {
               if (document.defaultView.getComputedStyle(link).textDecorationLine !== 'none') {
                 throw new Error('PPTE title links must not be underlined');
               }
             });
             var headlineWeight = document.defaultView.getComputedStyle(
               card.querySelector('.surgealerttitle')).fontWeight;
             Array.from(card.querySelectorAll('.ppte-connector')).forEach(function(word) {
               var css = document.defaultView.getComputedStyle(word);
               if (css.fontWeight !== headlineWeight
                   || css.color !== document.defaultView.getComputedStyle(document.body).color) {
                 throw new Error('PPTE connectors must inherit headline weight and use ink text');
               }
             });
           });
           Array.from(result.querySelectorAll('[data-alert-kind="ppte"] .surgealerttitle a')).forEach(function(link) {
             var text = link.firstChild;
             var words = /[A-Za-z]+/g, match;
             while ((match = words.exec(text.textContent))) {
               var range = document.createRange();
               range.setStart(text, match.index);
               range.setEnd(text, match.index + match[0].length);
               if (range.getClientRects().length > 1) {
                 throw new Error('PPTE headline breaks inside a word: ' + match[0]);
               }
             }
           });
           Array.from(result.querySelectorAll('.ppte-bird-composite')).forEach(function(icon) {
             var outer = icon.getBoundingClientRect();
             Array.from(icon.children).filter(function(frame) { return frame.classList.contains('thumb'); })
               .forEach(function(frame) {
                 var rect = frame.getBoundingClientRect();
                 var css = document.defaultView.getComputedStyle(frame);
                 if (!(outer.width > 0 && outer.height > 0)
                     || Math.abs(rect.width - rect.height) > 0.2
                     || Math.abs(rect.width - outer.width * 2 / 3) > 0.2
                     || rect.left < outer.left - 0.2 || rect.right > outer.right + 0.2
                     || rect.top < outer.top - 0.2 || rect.bottom > outer.bottom + 0.2
                     || css.borderLeftWidth !== '1px' || css.borderLeftColor !== 'rgb(17, 17, 17)') {
                   throw new Error('PPTE composite frame escaped its diagonal slot: '
                     + JSON.stringify({outer:outer.toJSON(),frame:rect.toJSON(),border:css.borderLeft}));
                 }
               });
           });
           if (A.fgProgressReset) A.fgProgressReset();
           document.getElementById('surgeResults').setAttribute('data-mock-data','true');
           sec.dataset.mockAt = 'surgeBtn'; sec.dataset.mockReady = 'true';
           return true;` },
  { id: 'birdgenkey', at: 'surgeBtn',
    title: 'Bird Gen — alert-type key',
    host: 'appSheet',
    expects: ['#appSheet:not([hidden]) [data-alert-type-key]',
      '#appSheet [data-alert-key-kind="migration"]',
      '#appSheet [data-alert-key-kind="foy"]'],
    prep: `FIX.before('surgeBtn', A, document);
           var sec = document.getElementById('surgeBtn').closest('section');
           A.showSection(sec.id);
           A.renderSurge([], [], [], [], [], {
             mega:'notApplicable', observations:'ok', leaderboard:'notApplicable',
             hotspots:'notApplicable', favorites:'notApplicable', mass:'notApplicable',
             foy:'notApplicable'
           });
           await A.toggleSectionDoc(sec);
           var host = document.getElementById('appSheet');
           if (!host || host.hidden) throw new Error('Bird Gen alert key did not open');
           if (A.fgProgressReset) A.fgProgressReset();
           host.setAttribute('data-mock-data', 'true');
           sec.dataset.mockAt = 'surgeBtn';
           sec.dataset.mockReady = 'true';
           return true;` },
];

// Review-only states do not increase the derived mandatory release contract.
// They are available through --only when a change needs a focused image.
async function prepareSetupReview(A, document, state, personalFixture) {
  const w = document.defaultView, storage = w.localStorage;
  if (w.L && w.L.Map) w.L.Map.mergeOptions({ fadeAnimation: false });
  const later = ['seen', 'seen-waiting', 'seen-ready', 'seen-skip', 'summary'].includes(state);
  A.showMenu();
  storage.setItem('ebird_seen_meta', JSON.stringify({source:'csv',count:0,year:2026}));
  A.applyCapturedIdentity({ status: 'ok', displayName: 'Sample Birder' });
  storage.removeItem(A.homeKey('lat'));
  storage.removeItem(A.homeKey('lng'));
  storage.removeItem(A.homeKey('place'));
  storage.removeItem('bc_setup_home_draft_v1');
  if (state === 'account') {
    storage.removeItem('ebird_display_name');
    storage.removeItem('ebird_api_key');
  } else if (['connected', 'account-change', 'key', 'application'].includes(state)) storage.removeItem('ebird_api_key');
  else A.acceptWorkingKey('SYNTHETIC_PREVIEW_ONLY');
  if (['home', 'candidate', 'home-change'].includes(state)) storage.removeItem('ebird_report');
  if (['region', 'replacement'].includes(state)) {
    if (state === 'replacement') {
      storage.setItem(A.homeKey('lat'), '47.75');
      storage.setItem(A.homeKey('lng'), '-122.16');
    }
    storage.setItem('bc_setup_home_draft_v1', JSON.stringify({
      profile: A.bcProfile(),
      point: { lat: 47.6, lng: -122.3, label: 'Example Seattle location' },
      approved: true,
      region: { status: 'ok', code: 'US-WA', label: 'Washington', lat: 47.6, lng: -122.3 }
    }));
  }
  if (later) {
    storage.setItem(A.homeKey('lat'), '47.6');
    storage.setItem(A.homeKey('lng'), '-122.3');
    await personalFixture(A, w, { yearList: [
      { code: 'amerob', name: 'American Robin' }, { code: 'grycat', name: 'Gray Catbird' }
    ] });
    if (['seen-waiting', 'seen-skip'].includes(state)) {
      storage.removeItem(A.personalListKey(A.personalListOwner()));
      A.preparePersonalList(A.activeScope(), true).catch(() => {});
    }
  }
  const step = ['account', 'connected', 'account-change'].includes(state) ? 'account'
    : ['key', 'verified', 'key-retry', 'application'].includes(state) ? 'key'
      : later ? state === 'summary' ? 'summary' : 'seen'
        : ['region', 'replacement'].includes(state) ? 'region' : 'home';
  storage.setItem('bc_setup_step_v1', step);
  A.openSetupSheet();
  if (state === 'replacement') document.getElementById('setupNext').click();
  if (state === 'seen-ready') document.getElementById('setupContinue').click();
  if (state === 'seen-skip') document.getElementById('setupSkipSeen').click();
  if (['connected', 'account-change'].includes(state)) {
    document.getElementById('setupConnectEbird').click();
  }
  if (['verified', 'key-retry'].includes(state)) {
    document.getElementById('setupVerifyKey').click();
  }
  if (['candidate', 'home-change'].includes(state)) {
    Object.defineProperty(w.navigator, 'geolocation', { configurable: true, value: {
      getCurrentPosition(success) { success({ coords: { latitude: 47.6, longitude: -122.3 } }); }
    } });
    document.getElementById('setupHomeHere').click();
    const deadline = Date.now() + 5000;
    while (!document.getElementById('setupHomeApprove') && Date.now() < deadline)
      await new Promise(resolve => setTimeout(resolve, 20));
    if (!document.getElementById('setupHomeApprove')
      || !/Current location found/.test(document.getElementById('setupActionStatus').textContent))
      throw new Error('F1152 GPS preview did not reach actual unconfirmed success');
  }
  const confirmations = ['connected', 'account-change', 'verified', 'key-retry', 'candidate', 'home-change'];
  if (confirmations.includes(state)) {
    const sheet = document.getElementById('appSheet');
    const deadline = Date.now() + 5000;
    while ((sheet.hidden || !sheet.querySelector('[data-setup-confirm-continue]')) && Date.now() < deadline)
      await new Promise(resolve => setTimeout(resolve, 20));
    if (sheet.hidden || !sheet.querySelector('[data-setup-confirm-continue]'))
      throw new Error('Setup review did not show its result confirmation: ' + state);
    if (['account-change', 'key-retry', 'home-change'].includes(state))
      sheet.querySelector('[data-setup-confirm-back]').click();
  }
  const body = document.getElementById('setupSheetBody');
  if (body.dataset.setupStep !== (state === 'replacement' ? 'home' : step)
      || document.getElementById('setupSheet').hidden) {
    throw new Error('Setup review did not reach its real production step');
  }
  if (state === 'application') {
    document.getElementById('setupHelp').click();
    const help = document.getElementById('appSheet').querySelector('[data-birdchaser-api-help]');
    if (!help) throw new Error('First-time application guidance is missing');
    help.open = true;
  }
  if (state === 'verified' && document.getElementById('setupKeyHelp').textContent !== '✓ Validated') {
    throw new Error('Existing-key preview did not reach verified state');
  }
  if (state === 'candidate') {
    const map = document.getElementById('setupConfirmationMap');
    const deadline = w.performance.now() + 7000;
    const tilesReady = () => {
      const tiles = [...map.querySelectorAll('.leaflet-tile')];
      return tiles.length > 0 && tiles.every(tile => tile.complete && tile.naturalWidth
        && w.getComputedStyle(tile).opacity === '1');
    };
    while (!tilesReady() && w.performance.now() < deadline)
      await new Promise(resolve => setTimeout(resolve, 50));
    if (!tilesReady())
      throw new Error('Home preview tiles did not load: ' + JSON.stringify(
        [...map.querySelectorAll('.leaflet-tile')].map(tile => ({
          src: tile.src, complete: tile.complete, width: tile.naturalWidth,
          opacity: w.getComputedStyle(tile).opacity
        }))));
  }
  if (['seen', 'seen-ready', 'summary'].includes(state) && !A.personalListEvidence().complete)
    throw new Error('Seen preview is not ready');
  const notice = document.createElement('p');
  notice.className = 'hint';
  notice.textContent = 'PREVIEW - sample account and location.';
  if (state === 'application') {
    const help = document.getElementById('appSheet').querySelector('[data-birdchaser-api-help]');
    help.insertBefore(notice, help.querySelector('p'));
  } else if (['connected', 'verified', 'candidate', 'replacement', 'seen-ready', 'seen-skip'].includes(state)) {
    document.getElementById('appSheet').querySelector('.sheetbody').prepend(notice);
  } else body.prepend(notice);
  body.dataset.mockData = 'true';
  if (state === 'application') {
    const sheet = document.getElementById('appSheet').querySelector('.sheet');
    const help = sheet.querySelector('[data-birdchaser-api-help]');
    const header = sheet.querySelector('.sheethead');
    sheet.scrollTop += help.getBoundingClientRect().top
      - header.getBoundingClientRect().bottom - 12;
  }
}

async function prepareSetupLoadingReview(A, document, personalFixture, lower) {
  const w = document.defaultView, storage = w.localStorage;
  A.showMenu();
  storage.setItem('ebird_seen_meta', JSON.stringify({ source: 'csv', count: 0, year: 2026 }));
  A.applyCapturedIdentity({ status: 'ok', displayName: 'Sample Birder' });
  A.acceptWorkingKey('SYNTHETIC_PREVIEW_ONLY');
  storage.setItem(A.homeKey('lat'), '47.6');
  storage.setItem(A.homeKey('lng'), '-122.3');
  await personalFixture(A, w, { yearList: [
    { code: 'amerob', name: 'American Robin' }, { code: 'grycat', name: 'Gray Catbird' }
  ] });
  storage.setItem('bc_setup_step_v1', 'loading');
  const tasks = A.acquireInitialDatasetTasks(A.activeScope(), { current: () => true });
  if (!tasks.taxonomy.prepared || !tasks.personal.prepared)
    throw new Error('Loading preview lacks positively verified prior taxonomy/personal data');
  Object.keys(tasks).filter(key => !['taxonomy', 'personal'].includes(key)).forEach(key => {
    tasks[key].acquire = () => ['busy', 'cascades'].includes(key)
      ? new Promise(() => {})
      : { state: key === 'mass' ? 'partial' : key === 'favorites' ? 'notApplicable' : 'ready', value: {} };
  });
  A.startSetupPrefetch(tasks);
  A.openSetupSheet();
  const deadline = w.performance.now() + 5000;
  while (A.setupPrefetchEngine().states.cascades.state !== 'loading' && w.performance.now() < deadline)
    await new Promise(resolve => w.setTimeout(resolve, 10));
  if (A.setupPrefetchEngine().states.cascades.state !== 'loading')
    throw new Error('Representative source checks did not reach the requested loading state');
  const body = document.getElementById('setupSheetBody');
  if (body.querySelector('[data-source="taxonomy"], [data-source="personal"]'))
    throw new Error('Verified prior work still appears in the loading preview');
  if (body.firstElementChild.id !== 'setupPrefetchCount')
    throw new Error('The finished-check count must be first in Getting Ready');
  if (body.querySelector('.prefetch-group, .setupactivityheading, #setupActivityStage')
      || /Checking initial data|Independent checks|Dependent checks/.test(body.textContent))
    throw new Error('Getting Ready must use one source list without duplicate loading headings');
  const rows = document.getElementById('setupPrefetchRows');
  const estimate = document.getElementById('setupActivityEstimate');
  const count = document.getElementById('setupPrefetchCount');
  if (!estimate || !count.contains(estimate)
      || document.getElementById('setupPrefetchReady') || document.getElementById('setupActivityElapsed')
      || !/^\d+ of \d+ done\. Est:/.test(count.textContent))
    throw new Error('Getting Ready needs one actual done/total counter and a remaining-time estimate');
  const guidance = document.getElementById('setupPrefetchActivity');
  if (!guidance || !(rows.compareDocumentPosition(guidance) & w.Node.DOCUMENT_POSITION_FOLLOWING))
    throw new Error('Getting Ready guidance must follow the source list');
  if (body.querySelectorAll('.setupduration').length !== 1
      || body.querySelector('.setupduration') !== guidance
      || w.getComputedStyle(guidance).fontStyle !== 'italic')
    throw new Error('Duration guidance must share the single italic footer paragraph');
  const notice = document.createElement('p');
  notice.className = 'hint';
  notice.textContent = 'PREVIEW - sample account and source outcomes.';
  body.insertBefore(notice, rows);
  body.dataset.mockData = 'true';
  await document.fonts.ready;
  const button = document.getElementById('setupContinueAvailable');
  const rect = button.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > w.innerHeight + 0.5 || rect.height < 43.5)
    throw new Error('Loading preview action is clipped: ' + JSON.stringify({
      top: rect.top, bottom: rect.bottom, height: rect.height, viewport: w.innerHeight
    }));
  if (lower) body.scrollTop = body.scrollHeight;
  const header = document.getElementById('setupSheet').querySelector('.sheethead').getBoundingClientRect();
  const footer = document.getElementById('setupSheetActions').getBoundingClientRect();
  if (header.top < 0 || footer.bottom > w.innerHeight + 0.5)
    throw new Error('Scrolled loading geometry: ' + JSON.stringify({
      headerTop: header.top, footerBottom: footer.bottom, viewport: w.innerHeight,
      scroll: body.scrollTop, bodyHeight: body.clientHeight,
      viewportTop: w.visualViewport && w.visualViewport.offsetTop
    }));
}

const SETUP_REVIEW_SHOTS = [
  ['account', '1. Connect your eBird account'],
  ['connected', '1A. Confirm the connected account'],
  ['account-change', '1B. Back to switch account'],
  ['key', '2. Fetch API key, if automatic capture has not completed'],
  ['verified', '2A. Confirm the verified API key (simulated success)'],
  ['key-retry', '2B. Back to fetch again or enter a key'],
  ['application', '2C. Optional Help - first-time application examples'],
  ['home', '3. Use location or enter Home'],
  ['candidate', '3A. Confirm the selected Home'],
  ['home-change', '3B. Back to change Home'],
  ['region', '4. Confirm the derived region'],
  ['replacement', '3C. Explicitly approve a different saved Home'],
  ['seen-waiting', '5. Fetching automatically with Skip'],
  ['seen', '5. Exact seen list ready'],
  ['seen-ready', '5A. Review the matching seen list'],
  ['seen-skip', '5B. Deliberately continue without waiting'],
  ['summary', 'Setup summary']
].map(([state, title]) => ({
  id: 'f1083-setup-' + state, title, freshApp: true,
  viewportHeight: ['connected', 'verified', 'candidate', 'replacement', 'seen-ready', 'seen-skip'].includes(state) ? 844 : undefined,
  prep: `await (${prepareSetupReview.toString()})(A, document, ${JSON.stringify(state)},
    ${preparePersonalFixture.toString()});`
}));
SETUP_REVIEW_SHOTS.push(...[false, true].map(lower => ({
  id: 'f1288-setup-loading' + (lower ? '-more' : ''),
  title: lower ? 'Initial checks - remaining sources with fixed actions' : 'Initial checks - verified prior work omitted',
  freshApp: true, viewportHeight: 874,
  prep: `await (${prepareSetupLoadingReview.toString()})(A, document,
    ${preparePersonalFixture.toString()}, ${lower});`
})));

function assertBirdGenRecoveryLayout(document, host) {
  const width = document.documentElement.clientWidth;
  const elements = [host, ...host.querySelectorAll('p,h2,h3,button,li,[data-ppte-event],.surgecount,.surge-leading-tag')];
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    if (rect.left < -0.5 || rect.right > width + 0.5
        || element.clientWidth && element.scrollWidth > element.clientWidth + 1) {
      throw new Error('Bird Gen recovery layout overflow: ' + element.tagName + '.' + element.className
        + ' left=' + rect.left + ' right=' + rect.right + ' viewport=' + width);
    }
  }
}

const REVIEW_SHOTS = [
  ...SETUP_REVIEW_SHOTS,
  ...['default','temporary','candidate','unset'].map(state => ({
    id:'f1533-home-'+state,title:'Home - '+state+' saved-location state',
    at:'settingsPanel',host:'settingsPanel',freshApp:true,fullPage:true,minControls:2,
    expects:['#homeSettingsBubble'],
    prep:`
      A.cancelStalledWork();
      localStorage.removeItem('ebird_temp_home_v1');
      localStorage.setItem('ebird_home_migrated_v1','1');
      if (${JSON.stringify(state)}==='unset') {
        for (var field of ['lat','lng','place']) localStorage.removeItem(A.homeKey(field));
      } else {
        localStorage.setItem(A.homeKey('lat'),'47.75');
        localStorage.setItem(A.homeKey('lng'),'-122.16');
        localStorage.setItem(A.homeKey('place'),'Example Woodinville address');
      }
      if (${JSON.stringify(state)}==='temporary') localStorage.setItem('ebird_temp_home_v1',
        JSON.stringify({lat:48.43,lng:-123.37,label:'Example Victoria trip'}));
      A.openSavedLocationEditor(${JSON.stringify(state)}==='temporary'?'temp':'home');
      if (['default','temporary'].includes(${JSON.stringify(state)})) {
        document.getElementById(${JSON.stringify(state)}==='temporary'
          ? 'tempClearHomeBtn':'clearHomeBtn').click();
      }
      if (${JSON.stringify(state)}==='candidate') {
        document.getElementById('homePlace').value='47.61, -122.33';
        document.getElementById('geocodeBtn').click();
        for (var i=0;i<80 && document.getElementById('homeCandidateReview').hidden;i++)
          await new Promise(resolve=>setTimeout(resolve,25));
        if (document.getElementById('homeCandidateReview').hidden) throw new Error('Home candidate did not render');
      }
      var notice=document.createElement('p');
      notice.textContent='REPRESENTATIVE STUB DATA - example saved addresses.';
      notice.className='hint';
      document.getElementById('homeSettingsBubble').prepend(notice);
      document.getElementById('settingsPanel').setAttribute('data-mock-data','true');
      document.getElementById('settingsPanel').dataset.mockAt='settingsPanel';
      document.getElementById('settingsPanel').dataset.mockReady='true';
      return true;`
  })),
  {
    id:'f1191-source-health',title:'Loading errors separate from nonfatal coverage',
    at:'surgeBtn',host:'appSheet',freshApp:true,fullPage:true,minControls:1,
    expects:['#birdGenSourceStatus [data-sensitive-source-status]'],
    prep:`
      A.cancelStalledWork();
      var sec=document.getElementById('surgeBtn').closest('section');
      A.showSection(sec.id,{load:false});
      var month=A.todayStr().slice(0,7);
      A.renderSurge([],[],[],[],[],{
        mega:'ok',observations:'ok',leaderboard:'ok',hotspots:'ok',favorites:'notApplicable',
        mass:'partial',ppte:'partial',foy:'ok',pendingSources:{},suppressNotifications:true,
        massSource:{source:'highCountPage',sourceOwner:A.surgeRetainedContext(),
          sourceRegion:A.activeScope().effectiveRegion,sourceMonth:month,acquiredAt:document.defaultView.Date.now(),
          inventoryComplete:true,loadingErrors:[]},
        massCoverage:'One public location unresolved; nine arrivals unverified because history is unsurveyed.',
        ppteSource:{loadingErrors:[{stage:'acquisition',region:'US-WA-033',reason:'ANUBIS'},
          {stage:'qualification',region:'US-WA-061',reason:'Independent rarity qualification unavailable'}]}
      });
      A.showInfoSheet('bird-gen-feed',{});
      var host=document.getElementById('appSheet');
      host.querySelector('.surgesources').open=true;
      var note=document.createElement('p');note.textContent='REPRESENTATIVE STUB DATA - controlled source outcomes.';
      document.getElementById('birdGenSourceStatus').prepend(note);
      host.querySelector('a[href="#birdGenSourceStatus"]').click();
      var source=document.getElementById('birdGenSourceStatus'),viewport=host.querySelector('.sheet');
      if(viewport)viewport.scrollTop+=source.getBoundingClientRect().top-viewport.getBoundingClientRect().top-85;
      (${assertBirdGenRecoveryLayout.toString()})(document,host);
      host.dataset.mockData='true';sec.dataset.mockReady='true';sec.dataset.mockAt='surgeBtn';return true;`
  },
  ...['dedicated','full','recent'].map(surface=>({
    id:'f1376-'+surface,title:'Consolidated Patagonia episode - '+surface,
    at:surface==='dedicated'?'ppteBtn':surface==='full'?'surgeBtn':undefined,
    menuState:surface==='recent',host:surface==='dedicated'?'ppteResults':surface==='full'?'surgeResults':'recentBirdGenRows',
    freshApp:true,fullPage:true,minControls:1,
    prep:`
      A.cancelStalledWork();var day=A.todayStr(),prior=new Date(day+'T12:00:00Z');prior.setUTCDate(prior.getUTCDate()-1);
      var yesterday=prior.toISOString().slice(0,10),rows=[];
      ['verfly','swaspa'].forEach(function(code,bird){[yesterday,day].forEach(function(date){
        [0,1].forEach(function(person){rows.push({kind:'Rarity',code:code,
          name:bird?'Swamp Sparrow':'Vermilion Flycatcher',obsId:code+date+person,
          subId:'S'+(137600+rows.length),observer:'Sample reporter '+person,
          dateStr:date+' 0'+(7+person)+':02',locId:'L137600',loc:'Example public wetlands',lat:47.7,lon:-122.3,
          ppteSourceRegion:'US-WA',ppteRarity:{code:code,region:'US-WA',observedAt:date,at:document.defaultView.Date.now()}});});});});
      prior.setUTCDate(prior.getUTCDate()-1);rows.push(Object.assign({},rows[0],
        {obsId:'support',subId:'S137699',observer:'Sample reporter 3',dateStr:prior.toISOString().slice(0,10)+' 08:00'}));
      var events=A.ppteEvents(rows,{hotspots:[{locId:'L137600',locName:'Example public wetlands',lat:47.7,lng:-122.3}]});
      if(events.length!==1||events[0].qualifications.length!==2)throw new Error('Consolidated fixture must have two qualification days: '+JSON.stringify(events));
      var surface=${JSON.stringify(surface)},at=surface==='dedicated'?'ppteBtn':'surgeBtn';
      var sec=document.getElementById(at).closest('section');A.showSection(sec.id,{load:false});
      if(surface==='dedicated')A.renderEventFeed('ppte',{state:'ok',rows:events});
      else A.renderSurge([],[],[],[],[],{mega:'ok',mass:'notApplicable',observations:'ok',leaderboard:'ok',
        hotspots:'ok',favorites:'notApplicable',foy:'ok',pendingSources:{},ppte:'ok',ppteRows:events,suppressNotifications:true});
      if(surface==='recent')A.showMenu();
      var host=document.getElementById(surface==='dedicated'?'ppteResults':surface==='full'?'surgeResults':'recentBirdGenRows');
      var note=document.createElement('p');note.textContent='REPRESENTATIVE STUB DATA - one episode, two qualification days.';host.prepend(note);
      (${assertBirdGenRecoveryLayout.toString()})(document,host);
      host.dataset.mockData='true';sec.dataset.mockReady='true';sec.dataset.mockAt=at;return true;`
  })),
  {
    id: 'f1358-foy-recovery', title: 'F1358 annual-first failure with exact eBird recovery',
    at: 'foyBtn', host: 'foyResults', freshApp: true, fullPage: true, minControls: 1,
    prep: `
      A.cancelStalledWork();
      A.renderFoy({error:'Annual-first refresh failed: Timed out: the loaded eBird page did not verify the requested region, year and First Observed evidence. Try “View on eBird”.'});
      var host = document.getElementById('foyResults'), sec = host.closest('section');
      A.showSection(sec.id, {load:false});
      var link = host.querySelector('a');
      if (!link || link.href !== A.firstYearUrl(A.foyContext().region))
        throw new Error('Missing exact annual-first recovery link');
      var note = document.createElement('p');
      note.textContent = 'REPRESENTATIVE STUB DATA - controlled annual-first source failure.';
      host.prepend(note);
      host.dataset.mockData = 'true';
      sec.dataset.mockReady = 'true'; sec.dataset.mockAt = 'foyBtn';
      return true;`
  },
  {
    id: 'f1358-source-coverage', title: 'F1358 specific limited Mass coverage and failed annual-first source',
    at: 'surgeBtn', host: 'surgeResults', freshApp: true, fullPage: true, minControls: 1,
    prep: `
      A.cancelStalledWork();
      A.renderSurge([],[],[],[],[],{
        mega:'ok',birdcast:'ok',observations:'ok',leaderboard:'ok',hotspots:'ok',
        favorites:'ok',ppte:'ok',foy:'failed',mass:'partial',pendingSources:{},
        foyError:'Annual-first refresh failed: eBird needs website access (ANUBIS).',
        massCoverage:'Current-month high counts; 7 arrivals unverified (missing, capped or unsurveyed history); 1 location could not be resolved safely.',
        massSource:{source:'highCountPage'},
        suppressNotifications:true
      });
      var host = document.getElementById('surgeResults'), sec = host.closest('section');
      A.showSection(sec.id,{load:false});
      host.querySelector('.surgesources').open = true;
      var note = document.createElement('p');
      note.textContent = 'REPRESENTATIVE STUB DATA - controlled source coverage, not live flock evidence.';
      host.prepend(note);
      host.dataset.mockData = 'true';
      sec.dataset.mockReady = 'true'; sec.dataset.mockAt = 'surgeBtn';
      return true;`
  },
  ...['current', 'older', 'recent'].map(state => ({
    id: 'f1213-migration-' + state, title: 'Migration sentences - ' + state,
    at: state === 'recent' ? undefined : 'surgeBtn',
    kind: 'birdgen', host: state === 'recent' ? 'recentBirdGenRows' : 'surgeResults',
    freshApp: true, fullPage: true, minControls: 1,
    prep: `
      A.cancelStalledWork();
      var now = new document.defaultView.Date(), local = A.birdcastLocalParts(now, A.getReport());
      var date = new document.defaultView.Date(Date.UTC(local.year, local.month - 1, local.day))
        .toISOString().slice(0, 10);
      var night = new document.defaultView.Date(Date.UTC(local.year, local.month - 1,
        local.day - ${state === 'older' ? 4 : 1})).toISOString().slice(0, 10);
      A.setBirdcastSnapshot({ forecast: { level: 'Low', date: date }, fetchedAt: now.getTime(),
        count: { birds: 8400, night: night, countyLabel: 'King County' } });
      A.renderSurge([], [], [], [], [], {
        mega: 'notApplicable', observations: 'ok', leaderboard: 'notApplicable',
        hotspots: 'notApplicable', favorites: 'notApplicable', mass: 'notApplicable',
        foy: 'notApplicable'
      });
      A.updateRecentBirdGen();
      var host = document.getElementById(${JSON.stringify(state === 'recent' ? 'recentBirdGenRows' : 'surgeResults')});
      var sec = host.closest('section');
      ${state === 'recent' ? 'A.showMenu();' : "A.showSection(sec.id, { load: false });"}
      var title = host.querySelector('.surgealerttitle');
      if (!title || title.querySelector('br') || !title.textContent.includes(
        ${JSON.stringify(state === 'older' ? 'birds migrated on' : 'birds migrated last night.')}))
        throw new Error('Migration source-night qualification or inline formatting drifted');
      var note = document.createElement('p');
      note.textContent = 'REPRESENTATIVE STUB DATA - migration wording and independently dated counts.';
      host.prepend(note);
      host.dataset.mockData = 'true';
      if (sec) {
        sec.dataset.mockReady = 'true';
        sec.dataset.mockAt = 'surgeBtn';
      }
      return true;
    `
  })),
  { id: 'f928-watch-patches', at: 'destBtn',
    title: "Today's patches - screenshot-based WATCH-only examples",
    host: 'destResults', fullPage: true, freshApp: true,
    prep: `var sec = document.getElementById('destBtn').closest('section');
           A.showSection(sec.id);
           return FIX.prepareWatchPatches(A, document, sec);` },
  { id: 'nearby-competitors-f857', at: 'rankBtn',
    title: 'F857 — compact nearby competitors and target answers',
    host: 'sec-rankBtn', fullPage: true, freshApp: true,
    expects: ['.ranknearby', '.ranknearby [aria-current="true"]'],
    prep: `FIX.before('rankBtn', A, document);
      var sec=document.getElementById('rankBtn').closest('section');
      A.showSection(sec.id);
      return FIX.prepare('rankBtn',{kind:'ranking',host:'rankResults'},
        A,document,sec,1);` },
  { id: 'nuthatch-icons-f829', at: 'refreshBtn',
    title: 'F829 — Pygmy Nuthatch and Red-breasted Nuthatch icon control',
    host: 'results', scrollTo: '#results', freshApp: true, minControls: 0,
    expects: ['#results .card-sm img.birdpic', '#results .xl img.birdpic'],
    prep: `var w = document.defaultView;
           var sec=document.getElementById('refreshBtn').closest('section');
           A.showSection(sec.id);
           var host = document.getElementById('results');
           host.setAttribute('data-mock-data','true');
           sec.dataset.mockAt='refreshBtn';
           sec.dataset.mockReady='true';
           host.className = 'nuthatchIconReview';
           host.innerHTML = ['small', 'medium'].map(function (size) {
             var rows = [{code:'pygnut',name:'Pygmy Nuthatch'},
                     {code:'rebnut',name:'Red-breasted Nuthatch — unchanged control'}]
               .map(function (bird) {
                 return w.SpeciesCards[size]({
                   name:bird.name, code:bird.code,
                   icon:w.BirdIcons.photoSlot(bird.name,bird.code),
                   sub:'Bundled seed · ' + size + ' card'});
               });
             return '<li><h2>'+size+' card</h2>'
               +w.SpeciesCards.list(size,rows)+'</li>';
           }).join('');
           w.BirdIcons.hydratePhotos(host);
           for (var i=0;i<100;i++) {
             var imgs = host.querySelectorAll('img.birdpic');
             if (imgs.length === 4 && [].every.call(imgs,function(img) {
               return img.complete && img.naturalWidth > 0;
             })) break;
             await new Promise(function(r){setTimeout(r,50);});
           }
           [].forEach.call(host.querySelectorAll('.thumb'),function(slot) {
             var img=slot.querySelector('img.birdpic');
             if (!img || !img.currentSrc.endsWith(slot.dataset.code+'.jpg')
                 || !img.naturalWidth) throw new Error('F829 bundled seed not painted');
             var box=slot.getBoundingClientRect();
             console.log('F829 '+slot.dataset.code+' '+box.width+'x'+box.height);
           });` },
  { id: 'stakeoutreachable-f389', at: 'spLookupBtn',
    title: 'Stakeout bird — Reachable hides pelagic and other-island evidence',
    host: 'sec-spLookupBtn', scrollTo: '#spLookupResults',
    expects: ['#spLookupByDate[aria-pressed="true"]',
      '#spLookupRecent .spLookupPlaceList > .hscard-md'],
    prep: `var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareF389Stakeout(A, document, sec, 'date');` },
  { id: 'stakeoutdistance-f389', at: 'spLookupBtn',
    title: 'Stakeout bird — Distance retains all regional evidence',
    host: 'sec-spLookupBtn', scrollTo: '#spLookupResults',
    expects: ['#spLookupByDist[aria-pressed="true"]',
      '#spLookupRecent .spLookupPlaceList > .hscard-md'],
    prep: `var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareF389Stakeout(A, document, sec, 'dist');` },
  { id: 'stakeoutchecklists-progressive', at: 'spLookupBtn',
    title: 'Stakeout bird — progressive checklist cards',
    host: 'sec-spLookupBtn', scrollTo: '#spLookupResults',
    expects: ['#spLookupRecent.stakeoutChecklistMock',
      '#spLookupRecent .spLookupPlaceList .cklcard-sm'],
    prep: `var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareStakeoutChecklistProgressive(A, document, sec);` },
  { id: 'stakeoutmixed-f634', at: 'spLookupBtn',
    title: 'Stakeout bird — mixed privacy and nine checklist notes',
    host: 'sec-spLookupBtn', scrollTo: '#spLookupResults', fullPage: true,
    prepTimeoutMs: 45000,
    expects: ['#spLookupRecent.f634StakeoutMock',
      '#spLookupRecent [data-ev-place="Union Bay Natural Area"]',
      '#spLookupRecent [data-ev-place="UW farm"]',
      '#spLookupRecent .stakeoutPlaceChecklists .evnoterow blockquote'],
    prep: `var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareF634Stakeout(A, document, sec);` },
  { id: 'stakeoutpins-f837', at: 'spLookupBtn',
    title: 'Stakeout bird — checklist IDs retain their map associations',
    host: 'sec-spLookupBtn', scrollTo: '#spLookupRecent', fullPage: true,
    prepTimeoutMs: 45000,
    expects: ['#spLookupRecent .cklid', '#spLookupRecent .stakeoutFlatChecklists'],
    prep: `var sec = document.getElementById('spLookupBtn').closest('section');
           A.showSection(sec.id);
           await FIX.prepareF837(A, document, sec);` },
  { id: 'stakeoutspts-notes-off', at: 'spLookupBtn',
    title: 'Stakeout bird — Sharp-tailed Sandpiper, Notes off',
    host: 'sec-spLookupBtn', scrollTo: '#spLookupResults',
    expects: ['#spLookupResults.stakeoutSptsMock.stakeoutSpeciesCard-details',
      '#spLookupRecent .spLookupPlaceList .hscard-md',
      '#spLookupEvidenceDetails .stakeoutrarity[data-kind="mega"]',
      '#spLookupNotes[aria-pressed="false"]',
      '#spLookupDetailsContent:not([hidden])'],
    prep: `var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareStakeoutSpts(A, document, sec, false);` },
  { id: 'stakeoutspts-notes-on', at: 'spLookupBtn',
    title: 'Stakeout bird — Sharp-tailed Sandpiper, Notes on',
    host: 'sec-spLookupBtn', scrollTo: '#spLookupResults',
    expects: ['#spLookupResults.stakeoutSptsMock.stakeoutSpeciesCard-details',
      '#spLookupResults .bcbody .bcname',
      '#spLookupResults .bchero',
      '#spLookupNotes[aria-pressed="true"]',
      '#spLookupDetailsContent:not([hidden])',
      '#spLookupRecent .spLookupPlaceList .cklcard-sm',
      '#spLookupIdHelp .spuhtaxnav'],
    prep: `var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareStakeoutSpts(A, document, sec, true);` },
  { id: 'stakeoutnotes-popup', at: 'spLookupBtn',
    title: 'Stakeout bird — checklist comments',
    host: 'appSheet', fullPage: true, freshApp: true,
    expects: ['#appSheet:not([hidden]) .evnotecombined',
      '#appSheet .evnotecombined > .evnoteitem:nth-child(2)'],
    prep: `var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           await FIX.prepareStakeoutSpts(A, document, sec, true);
           var note = sec.querySelector('.cknote .evidbtn');
           if (!note) throw new Error('Stakeout checklist note button did not render');
           note.click();
           var sheet = document.getElementById('appSheet');
           if (!sheet || sheet.hidden) throw new Error('Checklist comments sheet did not open');
           sheet.setAttribute('data-mock-data', 'true');
           return true;` },
  { id: 'onboardingregion', menuState: true,
    title: 'First run — choose or find a region',
    prep: `localStorage.removeItem('ebird_display_name');
           localStorage.removeItem('ebird_api_key');
           localStorage.setItem('ebird_region_setup_v1', JSON.stringify({
             status: 'denied',
             message: 'Location permission is off.'
           }));
           A.setActiveReport('');
           A.renderKeyBanner();
           if (!document.getElementById('regionChooseBtn')) {
             throw new Error('missing region chooser');
           }
           return true;` },
  { id: 'onboardinghome',
    title: 'First run — set an owned Home',
    prep: `A.setActiveReport('wa');
           localStorage.removeItem(A.homeKey('lat'));
           localStorage.removeItem(A.homeKey('lng'));
           localStorage.removeItem(A.homeKey('place'));
           localStorage.removeItem('ebird_display_name');
           localStorage.removeItem('ebird_api_key');
           localStorage.removeItem('ebird_region_setup_v1');
           A.renderMenuIdentity();
           A.renderKeyBanner();
           if (!document.getElementById('homeHereBtn')) {
             throw new Error('missing owned-Home setup');
           }
           return true;` },
  { id: 'birdgenloading', at: 'surgeBtn',
    title: 'Bird Gen — Mega source loading',
    host: 'surgeResults',
    prep: `FIX.before('surgeBtn', A, document);
           var anchor = document.getElementById('surgeBtn');
           var sec = anchor.closest('section');
           localStorage.removeItem('ebird_api_key');
           A.showSection(sec.id);
           localStorage.removeItem('ebird_mega_snapshot_v1');
           A.renderSurge([], [], [], [], [], {
             mega: 'partial', observations: 'ok',
             leaderboard: 'loading', hotspots: 'loading'
           });
           var host = document.getElementById('surgeResults');
           host.setAttribute('data-mock-data', 'true');
           host.setAttribute('aria-label', 'Representative stub data for Bird Gen loading');
           sec.dataset.mockAt = 'surgeBtn';
           sec.dataset.mockReady = 'true';
           return true;` },
  { id: 'hawaiiemptybirdgen', at: 'surgeBtn',
    title: 'Bird Gen — empty Hawaii seen list',
    host: 'surgeResults',
    prep: `A.setActiveReport('hi');
           var anchor = document.getElementById('surgeBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           A.renderSurge([], [], [], [{
             code: 'sposan', name: 'Spotted Sandpiper',
             sightings: 3, nPlaces: 1,
             latestLocName: 'Pololu Valley',
             latestLocId: 'L-HI-SPOSAN',
             latestStr: '2026-08-22 15:20',
             latest: Date.parse('2026-08-22T15:20:00'),
             latestSubId: 'S-HI-SPOSAN'
           }], [], {
             mega: 'ok', observations: 'ok',
             leaderboard: 'ok', hotspots: 'ok'
           }, []);
           var host = document.getElementById('surgeResults');
           var spotted = host.querySelector('[data-species-code="sposan"]');
           if (!spotted || spotted.hidden || spotted.dataset.surgeSeen !== 'unseen') {
             throw new Error('empty Hawaii list did not keep Spotted Sandpiper unseen');
           }
           host.setAttribute('data-mock-data', 'true');
           host.setAttribute('aria-label', 'Empty Hawaii year-list Bird Gen control');
           sec.dataset.mockAt = 'surgeBtn';
           sec.dataset.mockReady = 'true';
           return true;` },
  { id: 'hawaiiemptyticks', at: 'myYearBody',
    title: 'My Ticks — empty Hawaii year list',
    host: 'myYearBody',
    prep: `A.setActiveReport('hi');
           var host = document.getElementById('myYearBody');
           var sec = host.closest('section');
           A.showSection(sec.id);
           A.updateMyYear();
           if (!/0 species in 2026/i.test(host.textContent)
               || /species logged/i.test(host.textContent)) {
             throw new Error('empty Hawaii list fell back to the combined sample total');
           }
           host.setAttribute('data-mock-data', 'true');
           host.setAttribute('aria-label', 'Empty Hawaii year-list My Ticks control');
           sec.dataset.mockAt = 'myYearBody';
           sec.dataset.mockReady = 'true';
           return true;` },
  { id: 'abayearrefresh', at: 'myYearBody',
    title: 'My Ticks — ABA year list refreshed',
    host: 'myYearExtras', scrollTo: '#myYearExtras',
    prep: `A.setActiveReport('aba');
           localStorage.setItem('ebird_own_seen:aba', JSON.stringify({
             rtbhum: { n: 'Ruby-throated Hummingbird', d: '10 Sep 2026',
               s: 'S-ABA-RTBHUM', l: 'Hawaiʻi', i: '', h: 0, x: '' },
             nazboo1: { n: 'Nazca Booby', d: '09 Sep 2026', s: 'S-ABA-NAZBOO',
               l: 'Washington', i: '', h: 0, x: '' },
             brnnod: { n: 'Brown Noddy', d: '08 Sep 2026', s: 'S-ABA-BRNNOD',
               l: 'Hawaiʻi', i: '', h: 0, x: '' },
             ruff: { n: 'Ruff', d: '07 Sep 2026', s: 'S-ABA-RUFF',
               l: 'Washington', i: '', h: 0, x: '' },
             sander: { n: 'Sanderling', d: '06 Sep 2026', s: 'S-ABA-SANDER',
               l: 'Hawaiʻi', i: '', h: 0, x: '' },
             shorebird: { n: 'shorebird sp.', d: '05 Sep 2026',
               s: 'S-ABA-SHOREBIRD', l: 'Hawaiʻi', i: '', h: 0, x: '' }
           }));
           var host = document.getElementById('myYearBody');
           var sec = host.closest('section');
           A.showSection(sec.id);
           A.updateMyYear();
           A.updateMyYear();
           A.updateMyYear();
           var freshness = document.createElement('div');
           freshness.className = 'hint';
           freshness.innerHTML = '<b>ABA year-list refresh complete.</b> '
             + 'Signed-in eBird year list · no county scan.';
           host.appendChild(freshness);
           if (!/ABA Area/i.test(host.textContent)
               || !/year-list refresh complete/i.test(host.textContent)
               || !/Ruby-throated Hummingbird/i.test(
                 document.getElementById('myYearList').textContent)) {
             throw new Error('ABA My Ticks review state is incomplete');
           }
           if (document.querySelectorAll('.myYearExtras').length !== 1
               || !/Additional taxa \\(1\\)/i.test(
                 document.querySelector('.myYearExtras').textContent)) {
             throw new Error('ABA My Ticks duplicated or omitted Additional taxa');
           }
           var extrasHost = document.getElementById('myYearExtras');
           extrasHost.setAttribute('data-mock-data', 'true');
           extrasHost.setAttribute('aria-label', 'Single Additional taxa block');
           host.setAttribute('data-mock-data', 'true');
           host.setAttribute('aria-label', 'Refreshed ABA year-list My Ticks control');
           sec.dataset.mockAt = 'myYearBody';
           sec.dataset.mockReady = 'true';
           return true;` },
  { id: 'favoritesregion', at: 'favResults',
    title: 'Favorite patches — current region only',
    host: 'favResults',
    allowDisabled: [],
    prep: `FIX.before('favResults', A, document);
           var spec = ${JSON.stringify(STUB_SPEC.favResults)};
           var host = document.getElementById('favResults');
           var sec = host.closest('section');
           A.showSection(sec.id);
           await FIX.prepare('favResults', spec, A, document, sec);
           A.setFavs([
             { id: 'wa-1', locId: 'L-WA-1', locName: 'Marymoor Park — Bird Loop',
               lat: 47.66, lng: -122.12, region: 'US-WA' },
             { id: 'hi-1', locId: 'L-HI-1', locName: 'Hawaii Volcanoes NP',
               lat: 19.42, lng: -155.29, region: 'US-HI' },
             { id: 'wa-2', locId: 'L-WA-2', locName: 'Cedar River Mouth',
               lat: 47.50, lng: -122.22, region: 'US-WA' }
           ]);
           A.renderFavs();
           host.setAttribute('data-mock-data', 'true');
           return true;` },
  { id: 'spuhcompact', at: 'spLookupBtn',
    title: 'Stakeout bird — peep sp. condensed',
    allowDisabled: ['#spLookupRefresh'],
    host: 'spLookupQueryHelp', scrollTo: '#spLookupQueryHelp',
    expects: ['#spLookupQueryHelp .spuhresulthero > .spuhresultcard',
      '#spLookupQueryHelp .spuhhierarchyhead > h3',
      '#spLookupQueryHelp .spuhhierarchyinfo',
      '#spLookupQueryHelp .spuhresultpath .spuhpathchip[data-spuh]',
      '#spLookupQueryHelp .spuhresultpath .spuhpatharrow',
      '#spLookupQueryHelp .spuhdetailslink',
      '#spLookupQueryHelp .spuhcandidatestatus'],
    prep: `FIX.before('spLookupBtn', A, document);
           var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           await FIX.prepareBirdSp(A, document, sec, 'calidr');
           var host = document.getElementById('spLookupQueryHelp');
           if (host.querySelector('.spuhcandidatecard, .spuhpathalternate, .thumb[data-bird]')) {
             throw new Error('bounded peep label must not invent exact members, equivalents or a representative');
           }
           if (A.fgProgressReset) A.fgProgressReset();
           host.setAttribute('data-mock-data', 'true');
           sec.dataset.mockAt = 'spLookupBtn';
           sec.dataset.mockReady = 'true';
           return true;` },
  { id: 'oldworldhierarchy', at: 'spLookupBtn',
    title: 'Stakeout bird — Old World warbler unresolved membership',
    host: 'spLookupQueryHelp',scrollTo:'#spLookupQueryHelp',
    allowDisabled: ['#spLookupRefresh'],
    expects:['#spLookupQueryHelp .spuhdetailslink','#spLookupQueryHelp .spuhcandidatestatus'],
    prep:`FIX.before('spLookupBtn',A,document);
      var sec=document.getElementById('spLookupBtn').closest('section');
      A.showSection(sec.id);
      await FIX.prepareBirdSp(A,document,sec,'olwwar1');
      if(A.fgProgressReset) A.fgProgressReset();
      return true;` },
  { id: 'birdspcompact', at: 'spLookupBtn',
    title: 'Stakeout bird — bird sp. condensed',
    allowDisabled: ['#spLookupRefresh'],
    host: 'spLookupQueryHelp', scrollTo: '#spLookupQueryHelp',
    expects: ['#spLookupQueryHelp .spuhsummaryname',
      '#spLookupQueryHelp .spuhhierarchyhead > h3',
      '#spLookupQueryHelp .spuhresultpath',
      '#spLookupQueryHelp .spuhcandidatestatus',
      '#spLookupQueryHelp .spuhcandidatecards > '
        + '.spuhcandidatecard[role="button"][tabindex="0"]',
      '#spLookupQueryHelp .spuhcandidatemore'],
    prep: `FIX.before('spLookupBtn', A, document);
           var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.setActiveReport('wa');
           A.showSection(sec.id);
           await FIX.prepareBirdSp(A, document, sec);
           return true;` },
  { id: 'birdspdetail', at: 'spLookupBtn',
    title: 'Stakeout bird — bird sp. detailed',
    allowDisabled: ['#spLookupRefresh'],
    host: 'spLookupQueryHelp', scrollTo: '#spLookupQueryHelp',
    expects: ['#spLookupQueryHelp .spuhresultdetails[open]',
    '#spLookupQueryHelp .spuhhierarchy',
    '#spLookupQueryHelp .spuhtaxsteps > .spuhtaxstep[data-rank="class"]'],
    prep: `FIX.before('spLookupBtn', A, document);
           var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.setActiveReport('wa');
           A.showSection(sec.id);
           await FIX.prepareBirdSp(A, document, sec);
           document.querySelector(
             '#spLookupQueryHelp .spuhdetailslink').click();
           FIX.assertDetailedHierarchyLayout(document);
           return true;` },
  { id: 'spuhdetail', at: 'spLookupBtn',
    title: 'Stakeout bird — peep sp. detailed',
    allowDisabled: ['#spLookupRefresh'],
    host: 'spLookupQueryHelp', scrollTo: '#spLookupQueryHelp',
    expects: ['#spLookupQueryHelp .spuhhierarchyhead > h3',
      '#spLookupQueryHelp .spuhhierarchyinfo',
      '#spLookupQueryHelp .spuhresultdetails[open]',
      '#spLookupQueryHelp .spuhtaxsteps > .spuhtaxstep[data-rank="class"]',
      '#spLookupQueryHelp .spuhtaxsteps > .spuhtaxstep[data-rank="order"]',
      '#spLookupQueryHelp .spuhtaxsteps > .spuhtaxstep[data-rank="family"]',
      '#spLookupQueryHelp .spuhtaxsteps > .spuhtaxstep[data-rank="genus"]',
      '#spLookupQueryHelp .spuhcandidatestatus'],
    prep: `FIX.before('spLookupBtn', A, document);
           var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           await FIX.prepareBirdSp(A, document, sec, 'calidr');
           document.querySelector(
             '#spLookupQueryHelp .spuhdetailslink').click();
           FIX.assertDetailedHierarchyLayout(document);
           if (A.fgProgressReset) A.fgProgressReset();
           document.getElementById('spLookupQueryHelp').setAttribute('data-mock-data', 'true');
           sec.dataset.mockAt = 'spLookupBtn';
           sec.dataset.mockReady = 'true';
           return true;` },
  { id: 'spuhinfo', at: 'spLookupBtn',
    title: 'Stakeout bird — taxonomic hierarchy information',
    host: 'appSheet',
    expects: ['#appSheet:not([hidden]) .sheettitle',
      '#appSheet:not([hidden]) .sheetsub',
      '#appSheet:not([hidden]) .sheetbody h4',
      '#appSheet:not([hidden]) .sheetbody p'],
    prep: `FIX.before('spLookupBtn', A, document);
           var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           await FIX.prepareBirdSp(A, document, sec, 'calidr');
           document.querySelector('#spLookupQueryHelp .spuhhierarchyinfo').click();
           var host = document.getElementById('appSheet');
           if (!host || host.hidden) throw new Error('hierarchy information sheet did not open');
           if (A.fgProgressReset) A.fgProgressReset();
           host.setAttribute('data-mock-data', 'true');
           sec.dataset.mockAt = 'spLookupBtn';
           sec.dataset.mockReady = 'true';
           return true;` },
  { id: 'stakeoutreports', at: 'spLookupBtn',
    title: 'Stakeout bird — lazy-expanded recent hotspots',
    host: 'sec-spLookupBtn', scrollTo: '#spLookupResults',
    prep: `FIX.before('spLookupBtn', A, document);
           var anchor = document.getElementById('spLookupBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareStakeoutReports(A, document, sec);` },
  { id: 'meganearest', at: 'abaBtn',
    title: 'Mega rarities — Washington, Nearest',
    host: 'abaResults',
    prep: `A.setActiveReport('wa');
           FIX.before('abaBtn', A, document);
           var spec = ${JSON.stringify(STUB_SPEC.abaBtn)};
           var anchor = document.getElementById('abaBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           await FIX.prepare('abaBtn', spec, A, document, sec);
           document.querySelector('#abaSortPick [data-abasort="distance"]').click();
           return true;` },
  { id: 'f629-nightly', at: 'bcBody',
    title: 'Migration — combine migrants and explain BirdCast destinations',
    host: 'bcBody', fullPage: true,
    prep: `var anchor = document.getElementById('bcBody');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareF629Nightly(A, document, sec);` },
  { id: 'f629-birdgen', at: 'surgeBtn',
    title: 'Bird Gen — separate high migration tonight and last night',
    host: 'surgeResults', fullPage: true,
    prep: `var anchor = document.getElementById('surgeBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           return FIX.prepareF629BirdGen(A, document, sec);` },
  { id: 'f630-birdgen-top', at: 'surgeBtn',
    title: 'Bird Gen — responsive Display profile layout',
    host: 'surgeResults', fullPage: true,
    prep: `var anchor = document.getElementById('surgeBtn');
           var sec = anchor.closest('section');
           A.showSection(sec.id);
           await FIX.prepareF629BirdGen(A, document, sec);
           return true;` },
  { id: 'f1110-sensitive', at: 'surgeBtn',
    title: 'Sensitive alert - source-region bird link and continuous headline (representative data)',
    host: 'surgeResults', fullPage: true, freshApp: true,
    expects: ['[data-alert-kind="sensitive"] .surgealerttitle a[href="https://ebird.org/species/grgowl/US-WA"]'],
    prep: `FIX.before('surgeBtn', A, document);
           A.setCountyView('');
           var W=document.defaultView, PreviousDate=W.Date;
           var october=PreviousDate.parse('2026-10-15T12:00:00-07:00');
           W.Date=class extends PreviousDate {
             constructor(...args){super(...(args.length?args:[october]));}
             static now(){return october;}
           };
           var sec=document.getElementById('surgeBtn').closest('section');
           A.showSection(sec.id,{load:false});
           var now=new document.defaultView.Date(), parts=A.birdcastLocalParts(now,A.getReport());
           var source={source:'highCountPage',sourceOwner:A.surgeRetainedContext(),
             sourceRegion:A.activeScope().effectiveRegion,
             sourceMonth:parts.year+'-'+String(parts.month).padStart(2,'0'),
             acquiredAt:now.getTime(),state:'ok',acquired:true,inventoryComplete:true,
             sensitiveRows:[{code:'grgowl',name:'Great Gray Owl',region:'US-WA'}]};
           await A.birdGenSensitiveJournalAsync(Object.assign({},source,{
             acquiredAt:now.getTime()-1,sensitiveRows:[]}),now);
           await A.birdGenSensitiveJournalAsync(source,now);
           A.renderSurge([],[],[],[],[],{massSource:source,mass:'ok',
             mega:'notApplicable',observations:'notApplicable',leaderboard:'notApplicable',
             hotspots:'notApplicable',favorites:'notApplicable',ppte:'notApplicable',
             foy:'notApplicable',suppressNotifications:true});
           var title=document.querySelector('[data-alert-kind="sensitive"] .surgealerttitle');
           if(!title || title.querySelector('a').textContent!=='Great Gray Owl'
               || / at eBird|this month/.test(title.textContent)) {
             throw new Error('F1110 representative headline is not the production correction: '
               +JSON.stringify({region:source.sourceRegion,month:source.sourceMonth,
                 title:title&&title.textContent,rows:A.birdGenSensitiveRows(now).length}));
           }
           sec.dataset.mockAt='surgeBtn';sec.dataset.mockReady='true';
           document.getElementById('surgeResults').dataset.mockData='true';
           document.querySelector('[data-count-kind="sensitive"]').click();
           return true;` },
  { id: 'f951-birdgen-all', at: 'surgeBtn',
    title: 'Bird Gen — every alert type, including a distant Cascade (representative data)',
    host: 'surgeResults', fullPage: true, freshApp: true,
    prep: `FIX.before('surgeBtn', A, document);
           await A.setFavs([{id:'LMOCKCELEB',locId:'LMOCKCELEB',
             locName:'Example public mudflats',region:A.getReport().stateCode}]);
           var sec = document.getElementById('surgeBtn').closest('section');
           A.showSection(sec.id);
           await FIX.prepare('surgeBtn', ${JSON.stringify(STUB_SPEC.surgeBtn)}, A, document, sec);
           var today = A.todayStr();
           var window = document.defaultView, originalFetch = window.fetch;
           var sourceMonth = new window.Date().toLocaleDateString('en-US', {
             month:'short',year:'numeric',timeZone:'America/Los_Angeles'
           });
           var sensitivePage = '<a class="StatsIcon"><span class="StatsIcon-label">This Month</span>'
             + '<span class="StatsIcon-secondary">'+sourceMonth+'</span></a>'
             + '<div class="BirdList"><section class="BirdList-list">'
             + '<h3>Native and Naturalized (1)</h3><ol>'
             + '<li class="BirdList-list-list-item countable"><div class="Obs">'
             + '<div class="Obs-species"><a href="https://ebird.org/species/grgowl/US-WA">'
             + '<span class="Species-common">Great Gray Owl</span></a></div>'
             + '<div class="Obs-count"># Count: 1</div>'
             + '<button class="Sensitive-badge">Sensitive</button>'
             + '</div></li></ol></section></div>';
           window.fetch = function(request, options) {
             return /bird-list\\?.*rank=hc/.test(String(request))
               ? Promise.resolve({ok:true,text:function() {return Promise.resolve(sensitivePage);}})
               : originalFetch.call(window,request,options);
           };
           A.fgCancelAll('Starting deterministic monthly Sensitive fixture');
           A.fgSchedReset(window.Date.now());
           var sensitiveNow = new window.Date();
           var sensitiveParts = A.birdcastLocalParts(sensitiveNow, A.getReport());
           window.localStorage.removeItem(A.sensitiveJournalKey());
           await A.birdGenSensitiveJournalAsync({
             source:'highCountPage',sourceOwner:A.surgeRetainedContext(),
             sourceRegion:A.activeScope().effectiveRegion,
             sourceMonth:sensitiveParts.year+'-'+String(sensitiveParts.month).padStart(2,'0'),
             acquiredAt:sensitiveNow.getTime()-1,state:'ok',acquired:true,
             inventoryComplete:true,sensitiveRows:[]
           }, sensitiveNow);
           var massSource;
           try { massSource = await A.loadMassFlockAlertSource(true,A.activeScope()); }
           finally { window.fetch = originalFetch; }
           if (massSource.state === 'failed' || massSource.sensitiveRows.length !== 1
               || massSource.rows.length !== 0) {
             throw new Error('Representative monthly Sensitive source did not qualify independently');
           }
           var at = function(time) { return today + ' ' + time; };
           var birders = Array.from({length:12}, function(_,i) {
             return {name:'Sample Top 100 birder '+(i+1),rank:i+1,
               date:i < 7 ? '2026-08-28' : today};
           });
           var favoriteRegion=A.getReport().stateCode;
           var directoryKey=A.bcReal('ebird_hotspots_v2:'+favoriteRegion);
           var directory=JSON.parse(window.localStorage.getItem(directoryKey) || '{"rows":[]}');
           directory.at=window.Date.now();
           directory.rows=directory.rows.filter(function(row) {return row.locId!=='LMOCKCELEB';});
           directory.rows.push({locId:'LMOCKCELEB',locName:'Example public mudflats',
             lat:47.75,lng:-122.16,locationPrivate:false});
           window.localStorage.setItem(directoryKey,JSON.stringify(directory));
           A.renderSurge(
             [{code:'tufpuf',name:'Tufted Puffin',observers:8,checklists:10,
               ratio:4,loc:'Example public waterfront',locId:'LMOCKCROWD',
               latest:at('17:46'),subId:'SMOCKCROWD',distMi:16}],
             [{species:'Chestnut-collared Longspur',code:'chclon',alpha:'CCLO',
               birders:birders,earliest:'2026-08-28',latest:today,locationState:'ok',
               recent:[{obsDt:at('15:30'),locName:'Example distant public marsh',
                 locId:'LMOCKCCLO',lat:48.82,lng:-122.14,subId:'SMOCKCCLO',howMany:1}]}],
             [{loc:'Example busy public patch',locId:'LHOT',observers:9,
               baseline:1.8,ratio:5,reason:'surge',latest:at('17:00')}],
             [{code:'amgplo',name:'American Golden-Plover',sightings:4,nPlaces:2,
               distMi:21.9,locName:'Example public mudflats',locId:'LMOCKCELEB',
               latestStr:at('16:00'),latestSubId:'SMOCKCELEB'}],
             [],
             {massSource:massSource,mega:'ok',observations:'ok',leaderboard:'ok',hotspots:'ok',
               favorites:'ok',mass:'ok',foy:'ok',ppte:'ok',deferPhotos:true,
               twitchRows:[{code:'verfly',name:'Vermilion Flycatcher',
                 firstAt:Date.parse(today+'T17:20:00'),reports:3,lowerBound:true,unreviewed:true,
                 latest:{dateStr:at('17:15'),loc:'Example new rarity public patch',
                   locId:'LMOCKTWITCH',subId:'SMOCKTWITCH',lat:47.75,lon:-122.16,count:1}}],
               foyRows:[{code:'amepip',name:'American Pipit',date:'2026-08-31',
                 observedAt:'2026-08-31 08:00',previousReadDate:'2026-08-30',
                 locName:'Example annual-first public field',locId:'LMOCKFOY',
                 learnedAt:new document.defaultView.Date().toISOString(),subId:'SMOCKFOY'}],
               ppteRows:[{id:'mock-ppte',day:today,latest:at('13:00'),
                 loc:'Example public picnic-table patch',
                 publicHotspot:{locId:'LMOCKPPTE',locName:'Example public picnic-table patch',
                   lat:47.7,lng:-122.3},
                 evidenceRows:[],species:[
                   {code:'verfly',name:'Vermilion Flycatcher',reports:4},
                   {code:'swaspa',name:'Swamp Sparrow',reports:2}]}]},
             [{locId:'LMOCKTOP',locName:'Example public shore',dist:8.4,
               band:'high yield',species:[{code:'shtsan',comName:'Sharp-tailed Sandpiper',
                 count:1,dateStr:at('16:45'),subId:'SMOCKTOP'},
                 {code:'semsan',comName:'Semipalmated Sandpiper',count:1,dateStr:at('16:30')},
                 {code:'whiwag',comName:'White Wagtail',count:1,dateStr:at('16:15')},
                 {code:'amgplo',comName:'American Golden-Plover',count:1,dateStr:at('16:00')}]}],
             [{code:'norwat',name:'Northern Waterthrush',locId:'LMOCKFAV',
               locName:'Example saved public patch',lat:47.75,lng:-122.16,
               count:1,when:at('14:15'),checklistId:'SMOCKFAV'}],
             [{code:'snogoo',name:'Snow Goose',minCount:350,maxCount:480,
               singleObservation:false,evidenceCount:3,distanceMi:12,insideChase:true,
               found:{day:today,since:'2026-08-03'},locId:'LMOCKMASS',
               locName:'Example public estuary',lat:47.8,lng:-122.2,
               when:at('17:30'),time:Date.parse(today+'T17:30:00'),checklistId:'SMOCKMASS'}]);
           var host = document.getElementById('surgeResults');
           var kinds = Object.keys(document.defaultView.BirdInfoDialogs.alertKinds);
           var sensitiveTarget = host.querySelector('[data-alert-kind="sensitive"] button.surge-leading-tag');
           var sensitiveChip = sensitiveTarget && sensitiveTarget.querySelector('.surgebadge-sensitive');
           var peerChip = host.querySelector('.surge-leading-tag.surgebadge:not(button)');
           if (!sensitiveTarget || !sensitiveChip || !peerChip
               || !sensitiveTarget.hasAttribute('data-surge-details')) {
             throw new Error('F1097 requires a compact badge inside its independent evidence button');
           }
           var chipStyle = document.defaultView.getComputedStyle(sensitiveChip);
           var peerStyle = document.defaultView.getComputedStyle(peerChip);
           var targetRect = sensitiveTarget.getBoundingClientRect();
           if (targetRect.width < 44 || targetRect.height < 44
               || Math.abs(sensitiveChip.getBoundingClientRect().height
                 - peerChip.getBoundingClientRect().height) > 1
               || ['fontSize','fontWeight','lineHeight','paddingTop','paddingRight',
                 'paddingBottom','paddingLeft'].some(function(property) {
                 return chipStyle[property] !== peerStyle[property];
               })) {
             throw new Error('F1097 painted badge must match peers without shrinking its 44px target');
           }
           if (host.querySelector('[data-alert-kind="favorite"]')) {
             throw new Error('All-alert mockup retained a retired standalone Favorite card');
           }
           kinds.forEach(function(kind) {
             if (!host.querySelector('[data-alert-kind="'+kind+'"]')) {
               throw new Error('All-alert mockup is missing '+kind);
             }
           });
           if (!host.textContent.includes('Outside chase area')) {
             throw new Error('All-alert mockup lost distant Cascade context');
           }
           if (/taxonomy unknown/i.test(host.textContent)) {
             throw new Error('All-alert mockup has incomplete species identities: '
               + Array.from(host.querySelectorAll('#surgeFeed > li')).filter(function(card) {
                 return /taxonomy unknown/i.test(card.textContent);
               }).map(function(card) { return card.dataset.speciesCode; }).join(','));
           }
           if (host.querySelector('[data-alert-kind="mass"] .surgealerttitle').textContent
               !== 'Flock of Snow Goose at Example public estuary') {
             throw new Error('F954 flock headline must include its plain-text place');
           }
           var busy = host.querySelector('[data-alert-kind="hotspot"]');
           var patchBirds = host.querySelectorAll('[data-alert-kind="patch"] .surgepatchgrid > .thumb');
           if (patchBirds.length !== 4
               || new Set(Array.from(patchBirds,function(tile) {return tile.dataset.code;})).size !== 4) {
             throw new Error('F956 Top Patch must show four distinct birds from its own patch fixture');
           }
           var patchRects = Array.from(patchBirds,function(tile) {return tile.getBoundingClientRect();});
           var patchFrame = patchBirds[0].closest('.surgepatchthumb').getBoundingClientRect();
           if (Math.abs(patchRects[0].top-patchRects[1].top) > .5
               || Math.abs(patchRects[0].left-patchRects[2].left) > .5
               || patchRects[1].left <= patchRects[0].left
               || patchRects[2].top <= patchRects[0].top
               || patchRects.some(function(rect) {
                 return rect.width <= 0 || rect.height <= 0 || rect.left < patchFrame.left-.5
                   || rect.right > patchFrame.right+.5 || rect.bottom > patchFrame.bottom+.5;
               })) throw new Error('F956 patch images must form a contained two-by-two grid: '
                 + JSON.stringify({frame:patchFrame,tiles:patchRects}));
           if (busy.querySelector('.surgebadge').textContent !== 'BUSY PATCH'
               || busy.querySelectorAll(':scope > .name > .surgehotspotthumb .surgehotspotpeople > span').length !== 9
               || busy.querySelectorAll('.surgekindtile .busyPatchLogo .surgehotspotpeople > span').length !== 9
               || busy.querySelector('.surgehotspotmult').textContent !== '5×'
               || !/9 estimated parties.*7\.2 above usual 1\.8/.test(busy.textContent)) {
             throw new Error('F1219/F1232 BUSY PATCH must show its multiplier, party count and measured excess');
           }
           var foyCard = host.querySelector('[data-alert-kind="foy"]');
           if (foyCard.querySelector('details')
               || !/First of the year American Pipit/.test(foyCard.querySelector('.surgealerttitle').textContent)
               || foyCard.querySelector('.surgealerttitle .hslink').dataset.loc !== 'LMOCKFOY') {
             throw new Error('F962 FOY must retain the annual-first public place');
           }
           var megaTitles = Array.from(host.querySelectorAll('[data-alert-kind="mega"] .surgealerttitle'));
           if (!megaTitles.length || megaTitles.some(function(title) {
             return !title.firstChild || title.firstChild.textContent !== 'Mega rarity ';
           })) throw new Error('F963 Mega headlines must begin with Mega rarity');
           if (host.querySelector('[data-alert-kind="need"] .surgealerttitle').textContent
               !== 'Celebrity bird American Golden-Plover recently at Example public mudflats') {
             throw new Error('F954 Celebrity headlines must retain the requested prefix and place');
           }
           [['crowd','Crowding to see '],['cascade','Leaderboard has 12 ticks for ']].forEach(function(entry) {
             if (host.querySelector('[data-alert-kind="'+entry[0]+'"] .surgealerttitle')
                 .firstChild.textContent !== entry[1]) {
               throw new Error('F954 '+entry[0]+' headline lost its requested wording');
             }
           });
           if (host.querySelector('[data-alert-kind="cascade"] .surgetickcount').textContent !== '12\\u2714')
             throw new Error('F1442 Cascade mockup must show twelve ticks over the bird icon');
           var favoriteContext=host.querySelector('[data-alert-kind="need"] .surge-favorite-context');
           if (!favoriteContext || !favoriteContext.textContent.includes('At your favorite patch')
               || favoriteContext.querySelector('.hslink').dataset.loc!=='LMOCKCELEB') {
             throw new Error('F1642 Full needs exact saved-patch context on independently qualifying Celebrity news');
           }
           host.querySelectorAll('.birdcast-flight-label').forEach(function(label) {
             var sky = label.closest('.birdcast-flight');
             var labelStyle = document.defaultView.getComputedStyle(label);
             var moonStyle = document.defaultView.getComputedStyle(sky.querySelector('.birdcast-flight-moon'));
             if (labelStyle.backgroundColor !== 'rgba(0, 0, 0, 0)'
                 || labelStyle.backgroundImage !== 'none'
                 || labelStyle.color !== moonStyle.backgroundColor) {
               throw new Error('F961 migration labels must share the sky and moon palette');
             }
           });
           var foyBadge = host.querySelector('.surgebadge-foy');
           var migrationBadge = host.querySelector('.surgebadge-migration');
           var migrationFlight = host.querySelector('.birdcast-flight');
           var migrationBadgeStyle = document.defaultView.getComputedStyle(migrationBadge);
           if (!document.defaultView.getComputedStyle(migrationFlight).backgroundImage
                 .endsWith(migrationBadgeStyle.backgroundImage)
               || migrationBadgeStyle.backgroundImage === 'none'
               || migrationBadgeStyle.color !== document.defaultView.getComputedStyle(
                 migrationFlight.querySelector('.birdcast-flight-moon')).backgroundColor) {
             throw new Error('F961 migration badge must match the icon blue sky and yellow moon');
           }
           var foyStyle = document.defaultView.getComputedStyle(foyBadge);
           if (foyBadge.textContent !== 'FOY' || foyStyle.color !== 'rgb(255, 255, 255)'
               || foyStyle.backgroundColor !== 'rgb(0, 59, 92)'
               || ['Top','Right','Bottom','Left'].some(function(side) {
                 return foyStyle['border'+side+'Width'] !== '2px'
                   || foyStyle['border'+side+'Style'] !== 'solid'
                   || foyStyle['border'+side+'Color'] !== 'rgb(86, 180, 233)';
               })) throw new Error('F958 FOY badge must retain its dark fill, white label and blue outline');
           host.querySelectorAll('#surgeFeed > li').forEach(function(card) {
             var title = card.querySelector('.surgealerttitle');
             if (!title || card.querySelector('.surgebirdtag')
                 || document.defaultView.getComputedStyle(title).fontWeight !== '400'
                 || Math.abs(parseFloat(document.defaultView.getComputedStyle(title).fontSize)
                   - 16 * parseFloat(document.defaultView.getComputedStyle(document.documentElement)
                     .getPropertyValue('--s'))) > 0.1
                 || Array.from(title.querySelectorAll('a')).some(function(link) {
                   var style = document.defaultView.getComputedStyle(link);
                   var named = link.matches('.splink,.hslink,.ppte-event-link,.sensitive-region-link')
                     || link.closest('.surgebirdname');
                   return style.fontWeight !== (named ? '700' : '400')
                     || style.textDecorationLine !== 'none'
                     || style.fontSize !== document.defaultView.getComputedStyle(title).fontSize;
                 })
                 || Array.from(title.querySelectorAll('.surgebirdname,.splink,.hslink,.ppte-event-link,.sensitive-region-link')).some(function(bird) {
                   var style = document.defaultView.getComputedStyle(bird);
                   return style.fontWeight !== '700'
                     || style.color !== document.defaultView.getComputedStyle(card.querySelector('.name')).color;
                 })) throw new Error('F967 bird/place names must be bold accent links within regular headlines');
             if (card.dataset.alertKind === 'ppte' || card.dataset.alertKind === 'foy') return;
             if (card.querySelector('.surgeexplain,.surgefacts')
                 || !card.querySelector('.surge-leading-tag')) {
               throw new Error('F991 must remove visible footers and keep leading category tags');
             }
             if (card.dataset.alertKind === 'cascade') {
               var jumps=Array.from(card.querySelectorAll('button[data-cascade-jump]'));
               if (jumps.length !== 3 || card.querySelector('[data-surge-details]')
                   || jumps.some(function(button) {
                     return !button.dataset.cascadeCode
                       || !/Leaderboard Ticks with Who added it expanded/.test(button.getAttribute('aria-label'));
                   })) throw new Error('Cascade must retain three independent labelled Ticks actions, not an evidence-sheet action');
               return;
             }
             card.querySelector('[data-surge-details]').click();
             var extra = document.querySelector('#appSheet .surgeexplainextra');
             var facts = extra && extra.querySelector('.surgefacts');
             var forecast = card.dataset.alertKind === 'migration'
               && card.querySelector('[data-birdcast-level]') && !facts;
             if (!extra || !forecast && (!facts || extra.firstElementChild !== facts)
                 || card.querySelector('.name .surgefacts')) {
               throw new Error('F954 facts must precede existing extra below the headline');
             }
             if (forecast && (!/Forecast source night/.test(
                   document.querySelector('#appSheet .surgeexplain').textContent)
                 || document.querySelector('#appSheet .surgeexplain b, #appSheet .surgeexplain strong'))) {
               throw new Error('F1121 forecast evidence must preserve its source night without bold or invented location facts');
             }
             var expected = document.defaultView.getComputedStyle(extra);
             var actual = document.defaultView.getComputedStyle(facts || extra.firstElementChild);
             ['fontSize','lineHeight','fontFamily','fontWeight','color'].forEach(function(property) {
               if (actual[property] !== expected[property]) {
                 throw new Error('F954 extra typography mismatch: '+property);
               }
             });
             var members = extra.querySelector('ul.migrationmembers');
             if (members && (card.dataset.alertKind !== 'migration'
                 || members.parentNode !== extra || !members.children.length
                 || Array.from(members.children).some(function(node) {return node.tagName !== 'LI';}))) {
               throw new Error('F1069 grouped evidence requires a nonempty direct species list');
             }
             if (actual.display !== 'inline' || actual.fontWeight !== '400'
                 || Array.from(extra.querySelectorAll('*')).some(function(node) {
                   var style = document.defaultView.getComputedStyle(node);
                   return style.fontWeight !== '400' || style.fontSize !== expected.fontSize
                     || style.display === 'inline-block'
                     || style.display === 'block' && node !== members;
                 })) throw new Error('F954 evidence must be regular-weight at one size; only F1069 members may form a block list');
           });
           document.querySelector('#appSheet .sheetclose').click();
           await FIX.fillFixturePhotos(host, document);
           host.setAttribute('data-mock-data','true');
           var label = document.createElement('div');
           label.className = 'mocklabel';
           label.textContent = 'REPRESENTATIVE STUB DATA — all '+kinds.length+' alert types, not current sightings';
           host.prepend(label);
           if (A.fgProgressReset) A.fgProgressReset();
           sec.dataset.mockAt = 'surgeBtn'; sec.dataset.mockReady = 'true';
           return true;` },
];

const foyGroupBase = REVIEW_SHOTS.find(shot => shot.id === 'f951-birdgen-all');
REVIEW_SHOTS.push({
  ...foyGroupBase, id: 'f1102-foy-many',
  title: 'Bird Gen — 26 annual firsts in one card (representative data)',
  prep: foyGroupBase.prep.replace(/return true;\s*$/, '') + `
    var existingMega = host.querySelector('[data-alert-kind="mega"]');
    var megaCode = existingMega.dataset.speciesCode;
    var megaName = existingMega.querySelector('.splink').textContent;
    var visibleBirds = [{code:megaCode,name:megaName},
      {code:'amepip',name:'American Pipit'},{code:'tufpuf',name:'Tufted Puffin'}];
    var firsts = Array.from({length:26},function(_,index) {
      return {code:visibleBirds[index] ? visibleBirds[index].code : 'zzannualfixture'+index,
        name:visibleBirds[index] ? visibleBirds[index].name : 'Example annual bird '+index,
        date:today,observedAt:today+(index<3 ? ' 09:00' : ' 08:00'),previousReadDate:today};
    });
    A.renderSurge([],[],[],[],[],{
      mega:'ok',observations:'ok',leaderboard:'ok',hotspots:'ok',birdcast:'notApplicable',
      favorites:'ok',mass:'ok',foy:'ok',ppte:'ok',pendingSources:{},foyRows:firsts,
      deferPhotos:true,suppressNotifications:true
    });
    var group = host.querySelector('[data-alert-kind="foy"]');
    var filter = host.querySelector('[data-count-kind="foy"]');
    var evidence = group && group.querySelector('template[data-surge-evidence]').content;
    if (!group || host.querySelectorAll('[data-alert-kind="foy"]').length !== 1
        || !/26/.test(filter.textContent) || !/FOY/.test(filter.getAttribute('aria-label'))
        || group.querySelector('details') || !/and 24 more/.test(group.querySelector('.surgealerttitle').textContent)) {
      throw new Error('F1102 real-app preview lost complete compact same-day membership: '
        + JSON.stringify({count:filter.textContent,title:group && group.querySelector('.surgealerttitle').textContent,
          members:evidence && evidence.querySelectorAll('.foymembers > li').length}));
    }
    filter.click();
    var visible = Array.from(host.querySelector('#surgeFeed').children).filter(function(row) {
      return !row.hidden;
    });
    if (visible.length !== 1 || visible[0] !== group) {
      throw new Error('FOY filter should show only the grouped card');
    }
    if (evidence.querySelectorAll('.foymembers > li').length !== 26
        || firsts.some(function(bird) {return !evidence.textContent.includes(bird.name);})) {
      throw new Error('F1102 evidence must expose every grouped bird');
    }
    filter.click();
    await FIX.fillFixturePhotos(host,document);
    host.setAttribute('data-mock-data','true');
    var notice = document.createElement('p');
    notice.className='mocklabel';
    notice.textContent='REPRESENTATIVE STUB DATA — 26 same-day FOY birds, not current sightings';
    host.prepend(notice);
    return true;
  `
});

const foyLocationPrep = foyGroupBase.prep.replace(/return true;\s*$/, '') + `
  A.renderSurge([],[],[],[],[],{foy:'ok',foyRows:[{
    code:'amepip',name:'American Pipit',date:today,
    locId:'LFOYREVIEW',locName:'Example Public Park'
  }],deferPhotos:true,suppressNotifications:true});
  await FIX.fillFixturePhotos(host,document);
  host.setAttribute('data-mock-data','true');
  var notice=document.createElement('p'); notice.className='mocklabel';
  notice.textContent='REPRESENTATIVE STUB DATA — single annual first, not a current sighting';
  host.prepend(notice);
`;
REVIEW_SHOTS.push({
  ...foyGroupBase, id:'f1418-foy-full',
  title:'Full Bird Gen — FOY keeps its public location',
  prep:foyLocationPrep + `
    var title=host.querySelector('[data-alert-kind="foy"] .surgealerttitle');
    if (!title.textContent.includes('at Example Public Park') || !title.querySelector('.hslink'))
      throw new Error('Full FOY must retain its independent public hotspot link');
    return true;
  `
}, {
  id:'f1418-foy-home',freshApp:true,host:'recentBirdGen',scrollTo:'#recentBirdGen',
  title:'Recent Bird Gen — FOY without the location',
  prep:foyLocationPrep + `
    A.showMenu();
    var recent=document.getElementById('recentBirdGen');
    recent.setAttribute('data-mock-data','true');
    recent.prepend(notice.cloneNode(true));
    var title=recent.querySelector('[data-recent-kind="foy"] .surgealerttitle');
    if (title.textContent!=='First of the year American Pipit.' || title.querySelector('.hslink'))
      throw new Error('Recent FOY must omit the location without changing the bird headline');
    return true;
  `
});

const foyHomeView = REVIEW_SHOTS.find(shot => shot.id === 'f1418-foy-home');
REVIEW_SHOTS.push({
  ...foyHomeView,id:'f1419-full-fallback',
  title:'Recent Bird Gen — full alert when no compact view is defined',
  prep:foyHomeView.prep.replace(/return true;\s*$/, `
    delete A.recentBirdGenViews.foy;
    A.updateRecentBirdGen();
    var full=recent.querySelector('[data-recent-view="full"] .surgefeed [data-alert-kind="foy"]');
    if (!full || !full.querySelector('.surgekindwrap') || !full.querySelector('template[data-surge-evidence]')
        || !full.querySelector('.surgealerttitle').textContent.includes('at Example Public Park'))
      throw new Error('Undefined Recent view must retain the full card and its evidence');
    return true;
  `)
});

REVIEW_SHOTS.push({
  id:'f1420-stakeout-watched',at:'spLookupBtn',freshApp:true,
  title:'Stakeout bird - watch action without redundant header labels',
  host:'sec-spLookupBtn',scrollTo:'#spLookupResults',prepTimeoutMs:45000,
  expects:['#spLookupResults .spLookupWatchlist[aria-pressed="true"]',
    '#spLookupEvidenceDetails .stakeoutrarity[data-kind="mega"]'],
  prep:`FIX.before('spLookupBtn',A,document);
    var sec=document.getElementById('spLookupBtn').closest('section');
    A.showSection(sec.id);
    await FIX.prepareStakeoutSpts(A,document,sec,false);
    A.setWatchlist([{code:'shtsan',name:'Sharp-tailed Sandpiper'}]);
    A.renderSpeciesLookup();
    var card=document.getElementById('spLookupResults');
    var memberships=Array.from(card.querySelectorAll('.stakeoutListMembership'));
    if(memberships.length!==2 || memberships.some(function(row){
        return row.dataset.state!=='on' || row.dataset.region!==A.activeScope().effectiveRegion
          || !row.textContent.includes('List — '+A.activeScope().label)
          || row.querySelector('[role="img"]').textContent!=='☑';
      })) throw new Error('F1426 representative bird must independently qualify on both regional lists');
    if(card.querySelector('.bcname').textContent.trim()!=='Sharp-tailed Sandpiper'
        || card.querySelector('.spdist')
        || /on your watchlist for verification/i.test(card.textContent)
        || card.querySelector('.spLookupWatchlist').textContent!=='Remove Watch')
      throw new Error('F1420/F1421/F1424/F1425 Stakeout needs a plain heading, no card distance and its watch action');
    return true;`
});

const stakeoutHeaderReview = REVIEW_SHOTS.find(shot => shot.id === 'f1420-stakeout-watched');
REVIEW_SHOTS.push({
  id:'f1428-celebrity-identity',at:'surgeBtn',freshApp:true,
  title:'Celebrity - dancing woman icon and one species/form alert',
  host:'surgeResults',scrollTo:'#surgeResults',
  prep:`FIX.before('surgeBtn',A,document);
    var window=document.defaultView;
    A.showSection('sec-surgeBtn',{load:false});
    await (${preparePersonalFixture.toString()})(A,window,window.__SEED_BIRDLIST__.seenByReport[A.getReportSlug()],[
      {code:'gnatparent',name:'Blue-gray Gnatcatcher'},
      {code:'gnateastern',name:'Blue-gray Gnatcatcher (Eastern)',category:'issf',reportAs:'gnatparent'}
    ]);
    var needs=[['gnatparent','Blue-gray Gnatcatcher',120,'SPARENT'],
      ['gnateastern','Blue-gray Gnatcatcher (Eastern)',60,'SFORM']].map(function(bird){
      var d=new Date(window.Date.now()-bird[2]*60000),p=function(n){return String(n).padStart(2,'0');};
      var stamp=d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
      return {code:bird[0],name:bird[1],sightings:4,knownParties:4,nPlaces:1,
        distMi:2,locName:'North Creek Park',locId:'LF1428',subId:bird[3],count:1,
        whenStr:stamp,latestStr:stamp,latest:d.getTime()};
    });
    A.renderSurge([],[],[],needs,[],{mega:'notApplicable',observations:'ok',
      leaderboard:'notApplicable',hotspots:'notApplicable',foy:'notApplicable',foyRows:[],suppressNotifications:true});
    var host=document.getElementById('surgeResults');
    host.setAttribute('data-mock-data','true');
    var section=document.getElementById('sec-surgeBtn');
    section.setAttribute('data-mock-at','surgeBtn');
    section.setAttribute('data-mock-ready','true');
    var notice=document.createElement('p');notice.className='status';
    notice.textContent='REPRESENTATIVE STUB DATA - one bird, species and Eastern form merged.';
    host.prepend(notice);
    var rows=host.querySelectorAll('[data-alert-kind="need"]');
    if(rows.length!==1 || rows[0].querySelector('.surgekindtile').textContent!=='💃')
      throw new Error('F1467 Celebrity preview must show one merged bird with the dancing woman glyph');
    var title=rows[0].querySelector('.surgealerttitle').textContent;
    if(!/ recently at North Creek Park$/.test(title) || /[·•]/.test(title))
      throw new Error('F1441 Celebrity preview must say recently without a bullet');
    return true;`
});
REVIEW_SHOTS.push({
  id:'f1442-leaderboard-ticks',at:'surgeBtn',freshApp:true,
  title:'Leaderboard ticks - counts over bird icons, not a Top 100 restriction',
  host:'surgeResults',scrollTo:'#surgeResults',
  prep:`FIX.before('surgeBtn',A,document);
    var window=document.defaultView;
    A.showSection('sec-surgeBtn',{load:false});
    await (${preparePersonalFixture.toString()})(A,window,window.__SEED_BIRDLIST__.seenByReport[A.getReportSlug()],[
      {code:'comter',name:'Common Tern'},{code:'pacloo',name:'Pacific Loon'}
    ]);
    var d=new Date(window.Date.now()-60*60000),p=function(n){return String(n).padStart(2,'0');};
    var stamp=d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
    var rows=[['comter','Common Tern',5],['pacloo','Pacific Loon',125]].map(function(bird){
      return {code:bird[0],species:bird[1],latest:stamp,earliest:stamp,
        birders:Array.from({length:bird[2]},function(_,i){return {name:'Synthetic birder '+i,rank:101+i};}),
        recent:[{locId:'LF1442',locName:'Example Public Park',lat:47.76,lng:-122.16,
          obsDt:stamp,howMany:3,subId:'SF1442'+bird[0]}]};
    });
    A.renderSurge([],rows,[],[],[],{mega:'notApplicable',observations:'ok',
      leaderboard:'ok',hotspots:'notApplicable',foy:'notApplicable',foyRows:[],suppressNotifications:true});
    var host=document.getElementById('surgeResults'),section=document.getElementById('sec-surgeBtn');
    host.setAttribute('data-mock-data','true');
    section.setAttribute('data-mock-at','surgeBtn');section.setAttribute('data-mock-ready','true');
    var notice=document.createElement('p');notice.className='status';
    notice.textContent='REPRESENTATIVE STUB DATA - leaderboard contributors may rank beyond 100.';
    host.prepend(notice);
    var cards=host.querySelectorAll('[data-alert-kind="cascade"]');
    if(cards.length!==2)throw new Error('F1442 preview must retain both leaderboard birds');
    Array.from(cards).forEach(function(card){
      var badge=card.querySelector(':scope > .name > .thumb .surgetickcount');
      var expected=card.dataset.speciesCode==='comter'?'5':'125';
      if(!badge || badge.textContent!==expected+'\\u2714' || /lit up|top 100/i.test(card.querySelector('.surgealerttitle').textContent)
          || card.querySelector('.surgekindtile').textContent!=='🏆')
        throw new Error('F1442 preview needs the tick count on the bird, not the trophy or headline');
    });
    return true;`
});
REVIEW_SHOTS.push({
  id:'f1442-leaderboard-recent',freshApp:true,
  title:'Recent Bird Gen - leaderboard ticks over the bird image',
  host:'recentBirdGen',scrollTo:'#recentBirdGen',
  prep:`FIX.before('surgeBtn',A,document);
    var window=document.defaultView;
    A.showSection('sec-surgeBtn',{load:false});
    await (${preparePersonalFixture.toString()})(A,window,window.__SEED_BIRDLIST__.seenByReport[A.getReportSlug()],[
      {code:'buggna',name:'Blue-gray Gnatcatcher'}
    ]);
    var d=new Date(window.Date.now()-60*60000),p=function(n){return String(n).padStart(2,'0');};
    var stamp=d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
    A.renderSurge([],[{code:'buggna',species:'Blue-gray Gnatcatcher',latest:stamp,earliest:stamp,
      birders:Array.from({length:12},function(_,i){return {name:'Synthetic birder '+i,rank:101+i};}),
      recent:[{locId:'LF1442RECENT',locName:'North Creek Park',lat:47.76,lng:-122.16,
        obsDt:stamp,howMany:1,subId:'SF1442RECENT'}]}],[],[],[],
      {mega:'notApplicable',observations:'ok',leaderboard:'ok',hotspots:'notApplicable',
        foy:'notApplicable',foyRows:[],suppressNotifications:true});
    A.updateRecentBirdGen();
    A.showMenu();
    var host=document.getElementById('recentBirdGen');
    host.setAttribute('data-mock-data','true');
    var notice=document.createElement('p');notice.className='mocklabel';
    notice.textContent='REPRESENTATIVE STUB DATA - not current sightings.';
    host.prepend(notice);
    await FIX.fillFixturePhotos(host,document);
    var row=host.querySelector('[data-recent-kind="cascade"]');
    if(!row || row.querySelector('.surgealerttitle').textContent!=='Leaderboard has 12 ticks for Blue-gray Gnatcatcher'
        || row.querySelector('.thumb .surgetickcount')?.textContent!=='12\\u2714'
        || row.querySelector('.hslink,.surgekindtile'))
      throw new Error('F1442 Recent preview must retain the bird-image tick count without a location or trophy');
    return true;`
});
for (const outside of [false,true]) REVIEW_SHOTS.push({
  id:'f1444-foy-'+(outside?'outside':'local'),at:'surgeBtn',freshApp:true,
  title:'First of the year - '+(outside?'newest outside fallback':'recent local location'),
  host:'surgeResults',scrollTo:'#surgeResults',
  prep:`FIX.before('surgeBtn',A,document);
    var window=document.defaultView;
    A.showSection('sec-surgeBtn',{load:false});
    await (${preparePersonalFixture.toString()})(A,window,window.__SEED_BIRDLIST__.seenByReport[A.getReportSlug()],[
      {code:'comgra',name:'Common Grackle'}
    ]);
    function stamp(minutes) {
      var d=new Date(window.Date.now()-minutes*60000),p=function(n){return String(n).padStart(2,'0');};
      return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
    }
    var first={code:'comgra',name:'Common Grackle',date:stamp(1380).slice(0,10),observedAt:stamp(1380)};
    var reports=[
      {locId:'LCLOSE1444',loc:'Closer Public Marsh',lat:46.8,lon:-122.16,dateStr:stamp(120),subId:'SCLOSE1444'},
      {locId:'LNEW1444',loc:'Newest Public Marsh--West Observation Point',lat:45.75,lon:-122.16,
        dateStr:stamp(10),subId:'SNEW1444'}
    ];
    if(!${outside}) reports.push({locId:'LLOCAL1444',loc:'North Creek Park',lat:47.76,lon:-122.16,
      dateStr:stamp(60),subId:'SLOCAL1444'});
    A.renderSurge([],[],[],[],reports.map(function(row) {
      return Object.assign({code:first.code,name:first.name,kind:'Recent'},row);
    }),{mega:'notApplicable',observations:'ok',leaderboard:'notApplicable',hotspots:'notApplicable',
      foy:'ok',foyRows:[first],deferPhotos:true,suppressNotifications:true});
    var host=document.getElementById('surgeResults'),section=document.getElementById('sec-surgeBtn');
    host.setAttribute('data-mock-data','true');
    section.setAttribute('data-mock-at','surgeBtn');section.setAttribute('data-mock-ready','true');
    host.querySelector('[data-count-kind="foy"]').click();
    await FIX.fillFixturePhotos(host,document);
    var card=host.querySelector('[data-alert-kind="foy"]'),title=card.querySelector('.surgealerttitle');
    var expected=${JSON.stringify(outside
      ? 'First of the year Common Grackle most recently seen at Newest Public Marsh--West Observation Point.'
      : 'First of the year Common Grackle recently seen at North Creek Park.')};
    var link=title.querySelector('.hslink');
    if(title.textContent!==expected || !link || link.dataset.loc!==${JSON.stringify(outside?'LNEW1444':'LLOCAL1444')}
        || card.dataset.surgeChecklist!==${JSON.stringify(outside?'SNEW1444':'SLOCAL1444')})
      throw new Error('F1444 FOY preview must retain the selected recent public location and checklist');
    var range=document.createRange();range.selectNodeContents(title);
    if(Array.from(range.getClientRects()).some(function(rect) {
      return rect.left<0 || rect.right>window.innerWidth+0.5;
    })) throw new Error('F1444 FOY location text must fit the actual viewport');
    if(${outside} && document.documentElement.dataset.display==='high-visibility') {
      var disclosure=card.querySelector('.sub').getBoundingClientRect();
      var kind=card.querySelector('.surgekindwrap').getBoundingClientRect();
      if(disclosure.width<title.getBoundingClientRect().width-1 || disclosure.bottom>kind.top+0.5)
        throw new Error('F1444 outside disclosure must reflow above the icon at High visibility');
    }
    var recent=document.querySelector('[data-recent-kind="foy"] .surgealerttitle');
    if(!recent || recent.textContent!=='First of the year Common Grackle.' || recent.querySelector('.hslink'))
      throw new Error('F1444 compact Recent must still omit the location');
    var notice=document.createElement('p');notice.className='mocklabel';
    notice.textContent='REPRESENTATIVE STUB DATA - recent public sighting, not the annual-first checklist.';
    host.prepend(notice);
    return true;`
});
for (const selectedCounty of [false,true]) REVIEW_SHOTS.push({
  id:'f1445-county-'+(selectedCounty?'current':'search'),freshApp:true,
  title:'Region chooser - '+(selectedCounty?'Snohomish County selected':'King and Snohomish county views'),
  host:'regionChooser',
  prep:`A.setActiveReport('wa');
    ${selectedCounty ? "await A.selectRegionChoice('county:wa:US-WA-033'); await A.selectRegionChoice('county:wa:US-WA-061');" : ''}
    A.openRegionChooser();
    await new Promise(function(resolve){document.defaultView.requestAnimationFrame(resolve);});
    var chooser=document.getElementById('regionChooser'),body=document.getElementById('regionChooserBody');
    var search=document.getElementById('regionChooserSearch');
    var countyHost=document.getElementById('regionChooserCounties');
    var values=['county:wa:US-WA-033','county:wa:US-WA-061'];
    var choices=values.map(function(value){return countyHost.querySelector('[data-region-choice="'+value+'"]');});
    if(choices.some(function(choice){return !choice;}))
      throw new Error('F1445 real chooser must contain both King and Snohomish county views');
    if(${selectedCounty}) {
      var current=document.getElementById('regionChooserCurrent').querySelector('[aria-current="true"]');
      if(!current || current.dataset.regionChoice!=='county:wa:US-WA-061'
          || A.activeScope().effectiveRegion!=='US-WA-061'
          || !/ US-WA-061$/.test(document.getElementById('hdrScope').textContent))
        throw new Error('F1445 Current and the header must name the selected county scope');
      chooser.scrollTop=0;
    } else {
      search.value='US-WA';search.dispatchEvent(new Event('input'));
      choices=values.map(function(value){return countyHost.querySelector('[data-region-choice="'+value+'"]');});
      countyHost.scrollIntoView({block:'center'});
    }
    (${selectedCounty} ? Array.from(document.getElementById('regionChooserRecent').querySelectorAll('button'))
      : choices).forEach(function(choice) {
      var rect=choice.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(choice);
      if(choice.hidden || rect.width<44 || rect.height<44
          || rect.left<0 || rect.right>document.defaultView.innerWidth+0.5
          || (!${selectedCounty} && (rect.top<body.getBoundingClientRect().top-0.5
              || rect.bottom>body.getBoundingClientRect().bottom+0.5))
          || Array.from(range.getClientRects()).some(function(text){return text.left<rect.left-0.5 || text.right>rect.right+0.5;}))
        throw new Error('F1445 county choices must fit with readable text and 44px targets');
    });
    var close=document.getElementById('regionChooserClose').getBoundingClientRect();
    if(close.top<0 || close.bottom>document.defaultView.innerHeight || body.clientHeight<=0
        || getComputedStyle(chooser).overflowY!=='auto'
        || getComputedStyle(body).overflowY!=='visible')
      throw new Error('F1445 county chooser must preserve reachable Close and one scrolling page');
    chooser.setAttribute('data-mock-data','true');
    return true;`
});
const regionQuickVisits = `for(var value of ['county:wa:US-WA-033','county:wa:US-WA-061','lower48','aba','wa'])
  await A.selectRegionChoice(value);`;
REVIEW_SHOTS.push({
  id:'f1449-region-quick',host:'menuScopeHost',freshApp:true,
  title:'Quick settings - named region, Edit and mixed recent scopes',
  scrollTo:'.quicksettings',
  prep:regionQuickVisits+`
    A.showMenu();
    var current=document.getElementById('menuCurrentRegion'),edit=document.getElementById('menuRegion');
    var region=document.querySelector('.regionquickpick'),period=document.querySelector('.periodpick');
    var buttons=Array.from(document.getElementById('menuRecentRegions').querySelectorAll('button'));
    if(!/Washington\\s+US-WA/.test(current.textContent) || current.closest('button,a,summary')
        || edit.textContent!=='Edit' || buttons.length!==4 || buttons.some(function(button){return button.dataset.regionChoice==='wa';}))
      throw new Error('F1449 actual Region summary needs passive name/code, Edit and four alternative frequent scopes');
    var kinds={'county:wa:US-WA-033':'County','county:wa:US-WA-061':'County',lower48:'Major',aba:'Major'};
    buttons.forEach(function(button){
      if(button.querySelector('.regionchoicekind').textContent!==kinds[button.dataset.regionChoice])
        throw new Error('F1449 actual quick toggles must state County or Major');
    });
    if(parseFloat(getComputedStyle(current).fontSize)<parseFloat(getComputedStyle(buttons[0]).fontSize)-0.01)
      throw new Error('F1449 passive current region must retain the readable quick-choice text scale');
    buttons.concat([edit]).forEach(function(button){
      var box=button.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(button);
      if(box.width<44 || box.height<44 || box.left<0 || box.right>document.defaultView.innerWidth+0.5
          || Array.from(range.getClientRects()).some(function(text){return text.left<box.left-0.5 || text.right>box.right+0.5;}))
        throw new Error('F1449 quick-toggle text and 44px targets must fit without horizontal clipping');
    });
    if(period.getBoundingClientRect().top<region.getBoundingClientRect().bottom-1)
      throw new Error('F1450 actual Time period fieldset must follow the Region fieldset');
    edit.focus({preventScroll:true});edit.click();
    if(document.getElementById('regionChooser').hidden)
      throw new Error('F1449 Edit must open the shared Region dialog');
    document.getElementById('regionChooserClose').click();
    if(document.activeElement!==edit)
      throw new Error('F1449 closing Region settings must return focus to Edit');
    document.getElementById('menuScopeHost').dataset.mockData='true';
    return true;`
});
REVIEW_SHOTS.push({
  id:'f1453-chooser-lists',host:'regionChooser',freshApp:true,
  title:'Region chooser - checked disabled current county and collapsed catalogs',
  prep:regionQuickVisits+`
    await A.selectRegionChoice('county:wa:US-WA-061');
    A.openRegionChooser();
    await new Promise(function(resolve){document.defaultView.requestAnimationFrame(resolve);});
    var chooser=document.getElementById('regionChooser'),body=document.getElementById('regionChooserBody');
    var current=document.getElementById('regionChooserCurrent'),county=document.getElementById('regionChooserCountyList');
    var states=document.getElementById('regionChooserStateList'),parent=document.getElementById('regionChooserParent');
    var selected=current.querySelector('button');
    if(!selected || !selected.disabled || selected.getAttribute('aria-current')!=='true'
        || selected.dataset.regionChoice!=='county:wa:US-WA-061'
        || !/Snohomish.*US-WA-061/.test(selected.textContent))
      throw new Error('F1499 actual current region must be a labelled disabled button');
    var reference=parseFloat(getComputedStyle(parent.querySelector('button')).fontSize);
    if([current.firstElementChild,document.getElementById('regionChooserCountyCurrent')].some(function(node){
      return parseFloat(getComputedStyle(node).fontSize)<reference-0.01;}))
      throw new Error('F1452 passive current facts must retain the readable region-choice text scale');
    if(county.open || states.open || !/Washington.*US-WA/.test(parent.textContent)
        || !/Snohomish.*US-WA-061/.test(document.getElementById('regionChooserCountyCurrent').textContent))
      throw new Error('F1453 actual chooser must show current parent/county with full lists collapsed');
    [county,states].forEach(function(list){
      var summary=list.querySelector('summary');summary.scrollIntoView({block:'center'});
      var box=summary.getBoundingClientRect(),viewport=chooser.getBoundingClientRect(),range=document.createRange();
      range.selectNodeContents(summary);
      if(box.height<44 || box.left<0 || box.right>document.defaultView.innerWidth+0.5
          || box.top<viewport.top-0.5 || box.bottom>viewport.bottom+0.5
          || Array.from(range.getClientRects()).some(function(text){return text.left<box.left-0.5 || text.right>box.right+0.5;}))
        throw new Error('F1453 collapsed county/state lists must remain readable and scroll-reachable');
    });
    county.closest('section').scrollIntoView({block:'start'});
    var close=document.getElementById('regionChooserClose').getBoundingClientRect();
    if(close.top<0 || close.bottom>document.defaultView.innerHeight || body.clientHeight<44)
      throw new Error('F1453 chooser must retain visible dismissal and reachable choices');
    chooser.dataset.mockData='true';
    return true;`
});
REVIEW_SHOTS.push({
  id:'f1448-location-county',host:'regionChooser',freshApp:true,
  title:'Home regions - verified Snohomish County and broader scopes',
  prep:`localStorage.setItem(A.homeKey('lat'),'47.97898');
    localStorage.setItem(A.homeKey('lng'),'-122.2021');
    var W=document.defaultView,originalFetch=W.fetch;
    W.fetch=function(url,init){return /photon/.test(String(url))
      ?Promise.resolve({ok:true,json:function(){return Promise.resolve({features:[{properties:{state:'Washington',countrycode:'US'}}]});}})
      :originalFetch(url,init);};
    A.openRegionChooser();
    document.querySelector('[data-region-location="home"]').click();
    try {
      var until=Date.now()+15000;
      while(/Resolving/.test(document.getElementById('regionChooserLocationStatus').textContent)){
        if(Date.now()>until)throw new Error('F1448 Home county fixture did not settle');
        await new Promise(function(resolve){setTimeout(resolve,20);});
      }
    } finally {W.fetch=originalFetch;}
    var county=document.getElementById('regionChooserLocationStack')
      .querySelector('[data-region-choice="county:wa:US-WA-061"]:not([hidden])');
    if(!county || !/US-WA-061/.test(document.getElementById('regionChooserLocationStatus').textContent))
      throw new Error('F1448 actual Home filter must offer the polygon-verified Snohomish county');
    var body=document.getElementById('regionChooserBody'),close=document.getElementById('regionChooserClose').getBoundingClientRect();
    var chooser=document.getElementById('regionChooser');
    if(body.clientHeight<44 || getComputedStyle(chooser).overflowY!=='auto'
        || getComputedStyle(body).overflowY!=='visible'
        || close.top<0 || close.bottom>W.innerHeight
        || document.getElementById('regionChooser').scrollWidth>W.innerWidth+1)
      throw new Error('F1448 verified location must leave one reachable scrolling chooser page');
    document.getElementById('regionChooser').dataset.mockData='true';
    return true;`
});
for (const {withRecent,mode,id} of [
  {withRecent:true,mode:'home',id:'recent'},
  {withRecent:false,mode:'home',id:'no-recent'},
  {withRecent:true,mode:'here',id:'here'},
  {withRecent:true,mode:'all',id:'find'}
]) REVIEW_SHOTS.push({
  id:'f1502-chooser-'+id,host:'regionChooser',freshApp:true,
  title:'Proposed region chooser - '+(mode==='all'?'Find':mode)+' selected, '
    +(withRecent?'with recent codes':'without recent history'),
  requiredInCapture:['#regionChooserQuickSettings','#regionChooserLocation'],
  prep:`A.setActiveReport('wa');
    ${withRecent ? `for(var value of ['county:wa:US-WA-061','aba','lower48','wa','county:wa:US-WA-033','wa'])
      await A.selectRegionChoice(value);` : "localStorage.removeItem('bc_recent_regions_v1');"}
    localStorage.setItem(A.homeKey('lat'),'47.6062');
    localStorage.setItem(A.homeKey('lng'),'-122.3321');
    var W=document.defaultView,originalFetch=W.fetch,originalGeolocation=W.navigator.geolocation;
    ${mode==='here'?`Object.defineProperty(W.navigator,'geolocation',{configurable:true,value:{
      getCurrentPosition:function(success){success({coords:{latitude:47.97898,longitude:-122.2021}});}
    }});`:''}
    W.fetch=function(url,init){return /photon/.test(String(url))
      ?Promise.resolve({ok:true,json:function(){return Promise.resolve({features:[{properties:{state:'Washington',countrycode:'US'}}]});}})
      :originalFetch(url,init);};
    A.openRegionChooser();
    document.querySelector('[data-region-location="${mode}"]').click();
    try {
      var until=Date.now()+15000;
      while(/Resolving/.test(document.getElementById('regionChooserLocationStatus').textContent)){
        if(Date.now()>until)throw new Error('F1502 ${mode} mockup did not settle');
        await new Promise(function(resolve){setTimeout(resolve,20);});
      }
    } finally {
      W.fetch=originalFetch;
      ${mode==='here'?"Object.defineProperty(W.navigator,'geolocation',{configurable:true,value:originalGeolocation});":''}
    }
    var recent=document.getElementById('regionChooserRecentSection');
    var stack=document.getElementById('regionChooserLocationStack');
    if(recent.hidden===${withRecent}
        || !document.querySelector('[data-region-location="${mode}"][aria-pressed="true"]')
        || ${mode==='all'
          ?"!stack.hidden || document.getElementById('regionChooserFind').hidden"
          :`stack.hidden || stack.children.length!==4
            || !stack.querySelector('[data-region-choice="county:wa:${mode==='here'?'US-WA-061':'US-WA-033'}"]')`})
      throw new Error('F1502 actual chooser must show optional recent codes and the requested ${mode} view: '
        +JSON.stringify({recentHidden:recent.hidden,stackHidden:stack.hidden,
          stack:Array.from(stack.children).map(function(button){return button.dataset.regionChoice;}),
          status:document.getElementById('regionChooserLocationStatus').textContent}));
    if(document.getElementById('regionChooser').scrollWidth>W.innerWidth+1)
      throw new Error('F1502 chooser mockup must fit the actual phone width');
    document.getElementById('regionChooserBody').scrollTop=0;
    document.getElementById('regionChooser').scrollTop=0;
    document.getElementById('regionChooserRecent').scrollLeft=0;
    W.parent.scrollTo(0,0);
    document.getElementById('regionChooser').dataset.mockData='true';
    return true;`
});
REVIEW_SHOTS.push({
  id:'f1447-header-region',host:'regionChooser',freshApp:true,
  title:'Header Region settings - county scope preserved',
  prep:`await A.selectRegionChoice('county:wa:US-WA-033');
    await A.selectRegionChoice('county:wa:US-WA-061');
    A.showSection('sec-rankBtn',{load:false});
    var chip=document.getElementById('hdrScope'),chooser=document.getElementById('regionChooser');
    chip.focus({preventScroll:true});
    var before=document.defaultView.scrollY;
    chip.click();
    await new Promise(function(resolve){document.defaultView.requestAnimationFrame(resolve);});
    if(chooser.hidden || document.getElementById('menuScope').open
        || document.defaultView.scrollY!==before
        || document.activeElement!==document.getElementById('regionChooserClose'))
      throw new Error('F1447 header must open shared Region settings without a footer jump');
    var current=document.getElementById('regionChooserCurrent').querySelector('[aria-current="true"]');
    if(!current || current.dataset.regionChoice!=='county:wa:US-WA-061'
        || A.activeScope().effectiveRegion!=='US-WA-061')
      throw new Error('F1447 opening Region settings must retain the actual county');
    var close=document.getElementById('regionChooserClose').getBoundingClientRect();
    var body=document.getElementById('regionChooserBody');
    if(close.top<0 || close.bottom>document.defaultView.innerHeight
        || close.width<44 || close.height<44 || body.clientHeight<=0
        || getComputedStyle(chooser).overflowY!=='auto'
        || getComputedStyle(body).overflowY!=='visible'
        || chooser.scrollWidth>chooser.clientWidth+1)
      throw new Error('F1447 Region settings must fit with reachable Close and one scrolling page: '
        +JSON.stringify({close:close.toJSON(),bodyHeight:body.clientHeight,
          overflowY:getComputedStyle(body).overflowY,scrollWidth:chooser.scrollWidth,
          clientWidth:chooser.clientWidth,viewportHeight:document.defaultView.innerHeight}));
    chooser.dataset.mockData='true';
    return true;`
});
REVIEW_SHOTS.push({
  id:'f1446-ladder-tie',at:'rankBtn',host:'rankSummary',freshApp:true,minControls:0,
  title:'Leaderboard ladder - verified first-place tie',
  scrollTo:'.rankclimb',
  expects:['.rankclimb [data-rank-milestone="2"]:not(.rankclimb-unavailable)'],
  prep:`A.cancelStalledWork();
    var sec=document.getElementById('rankBtn').closest('section');
    A.showSection(sec.id,{load:false});
    localStorage.setItem(A.IDENTITY_META_KEY,JSON.stringify({profileId:'synthetic-owner'}));
    var scores=[248,248,243,240,235,230,225,220,218,213,210,207,204,201,197,194,190,180,179];
    var rows=scores.map(function(species,i){return {rank:scores.indexOf(species)+1,species:species,
      profileId:i===17?'synthetic-owner':'synthetic-'+i,name:'Synthetic birder'};});
    var period=String(new Date().getFullYear());
    var board={region:'US-WA',period:period,metric:'spp',rows:rows,me:rows[17]};
    A.renderRankPair({boards:{spp:board},failures:{},stale:{}},'US-WA',period,'Synthetic birder');
    await new Promise(function(resolve){document.defaultView.requestAnimationFrame(resolve);});
    var ladder=document.querySelector('.rankclimb');
    var tied=ladder.querySelector('[data-rank-milestone="2"]');
    if(!tied || tied.querySelector('.rankclimb-number').textContent!=='#1'
        || tied.querySelector('.rankclimb-cost').textContent!=='+68 species'
        || tied.classList.contains('rankclimb-unavailable'))
      throw new Error('F1446 real ladder must use the verified tied #1 score for the second milestone');
    Array.from(ladder.querySelectorAll('.rankclimb-number,.rankclimb-cost')).forEach(function(node){
      var parent=node.parentElement.getBoundingClientRect(),range=document.createRange();
      range.selectNodeContents(node);
      if(Array.from(range.getClientRects()).some(function(rect){return rect.left<parent.left-0.5
          || rect.right>parent.right+0.5 || rect.left<0 || rect.right>document.defaultView.innerWidth+0.5;}))
        throw new Error('F1446 tied podium ranks and costs must fit without horizontal clipping');
    });
    document.getElementById('rankSummary').dataset.mockData='true';
    sec.dataset.mockAt='rankBtn';sec.dataset.mockReady='true';
    return true;`
});
const stakeoutControlsPrep = stakeoutHeaderReview.prep.replace(/return true;\s*$/, `
  var appNow=document.defaultView.Date.now;
  document.defaultView.Date.now=function(){return appNow()+120000;};
  A.clearSpeciesLookup();
  await FIX.prepareStakeoutSpts(A,document,sec,false,true);
  A.renderSpeciesLookup();
  var input=document.getElementById('spLookup');
  var controls=[input,document.getElementById('spLookupBtn'),
    document.getElementById('spCodesBtn'),document.getElementById('spLookupClear')];
  var rects=controls.map(function(control){return control.getBoundingClientRect();});
  if(controls.some(function(control){return control.parentNode!==input.parentNode;})
      || rects.some(function(rect){return Math.abs(rect.top-rects[0].top)>1
        || rect.width<43.9 || rect.height<43.9
        || rect.left<0 || rect.right>document.defaultView.innerWidth;}))
    throw new Error('F1422 search controls must fit one row with 44px targets: '
      +JSON.stringify(rects.map(function(rect){return {x:rect.x,y:rect.y,width:rect.width,height:rect.height};})));
  var refresh=document.getElementById('spLookupRefresh');
  var info=sec.querySelector('h2 .docbtn');
  if(!refresh.matches('h2 > .refreshbtn') || refresh.previousElementSibling!==info)
    throw new Error('F1422 selected-bird Refresh must sit immediately after Info');
  var summary=document.querySelector('#spLookupDetailMain > .splookupsummary');
  var infoBody=sec.querySelector('.sectiondoc');
  if(!summary || document.querySelector('#spLookupDetailMain h4, #spLookupDetailMain .splookupsaved')
      || !/Saved results from 2 minutes ago/.test(infoBody.getAttribute('data-note')||'')
      || /Saved results from/.test(document.getElementById('spLookupStatus').textContent))
    throw new Error('F1476 saved details must move into Info without an extra results heading: '
      +JSON.stringify({summary:summary&&summary.textContent,note:infoBody.getAttribute('data-note'),
        status:document.getElementById('spLookupStatus').textContent}));
  return true;
`);
REVIEW_SHOTS.push({
  ...stakeoutHeaderReview,id:'f1422-stakeout-controls',scrollTo:'',
  title:'Stakeout Birds - one search row and heading Refresh',
  prep:stakeoutControlsPrep
}, {
  ...stakeoutHeaderReview,id:'f1423-stakeout-saved',scrollTo:'',
  title:'Stakeout Birds - saved timestamp in Info',
  prep:stakeoutControlsPrep.replace(/return true;\s*$/, `
    sec.querySelector('h2 .docbtn').click();
    for(var attempt=0;attempt<100&&!sec.querySelector('.sectiondoc .splookupsaved');attempt++)
      await new Promise(function(resolve){setTimeout(resolve,20);});
    if(sec.querySelector('.sectiondoc').hidden
        || !/Saved results from 2 minutes ago/.test(sec.querySelector('.sectiondoc').textContent))
      throw new Error('F1476 saved freshness is unavailable through the Info button');
    return true;`)
});

REVIEW_SHOTS.push({
  id:'f1468-stakeout-bggn',at:'spLookupBtn',freshApp:true,
  title:'Stakeout Birds - Blue-gray Gnatcatcher, Taxonomy, Rarity and Observational Records',
  host:'sec-spLookupBtn',fullPage:true,prepTimeoutMs:45000,
  expects:['#spLookupTaxonomy:not([hidden]) > h3',
    '#spLookupTaxonomy .spuhtaxnav', '#spLookupDetailMain .splookupsummary',
    '#spLookupRecent .spLookupPlaceList > .hscard-md',
    '#spLookupRarityHeading', '#spLookupRecordsHeading',
    '#spLookupEvidenceDetails .stakeoutrarity[data-kind="rare"]'],
  prep:`FIX.before('spLookupBtn',A,document);
    var sec=document.getElementById('sec-spLookupBtn');
    A.showSection(sec.id,{load:false});
    return FIX.prepareStakeoutBggn(A,document,sec);`
});

for (const expanded of [false,true]) REVIEW_SHOTS.push({
  id:'f1503-easy-targets'+(expanded?'-expanded':''),at:'easyBtn',freshApp:true,
  title:'Compact Easy Targets - '+(expanded?'twenty birds after Show more':'initial ten birds')+' (representative sample)',
  host:'sec-easyBtn',prepTimeoutMs:45000,
  expects:['#easyCommonResults .commonBirdNames [data-common-code]','#easyCommonMore:not([hidden])'],
  prep:`await FIX.prepareBirdReports(function(label){return {label:label};},${JSON.stringify(expanded?'common-expanded':'common')}); return true;`
});
REVIEW_SHOTS.push({
  id:'f1492-common-target-table',at:'easyBtn',freshApp:true,
  title:'Target Birds - Easy Targets ordered list and existing needed-bird targets (representative sample)',
  host:'sec-easyBtn',fullPage:true,prepTimeoutMs:45000,
  expects:['#easyCommonResults .commonBirdNames [data-common-code]','#easyCommonMore:not([hidden])','#easyResults'],
  prep:`await FIX.prepareBirdReports(function(label){return {label:label};},'common'); return true;`
},{
  id:'f1491-more-reports',at:'spLookupBtn',freshApp:true,
  title:'Stakeout Birds - five matching checklists after bounded continuation (representative sample)',
  host:'sec-spLookupBtn',fullPage:true,prepTimeoutMs:45000,
  expects:['#spLookupRecent .stakeoutPlaceChecklists > .cklcard-sm',
    '#spLookupRecent .stakeoutHistoryStatus'],
  prep:`await FIX.prepareBirdReports(function(label){return {label:label};},'history'); return true;`
},{
  id:'f1493-top100-sync',at:'rankBtn',freshApp:true,
  title:'Top 100 - delayed published total, verified personal count and fresh recheck (representative sample)',
  host:'sec-rankBtn',fullPage:true,prepTimeoutMs:45000,
  expects:['#rankCountWarning[role="status"]','.ranknearby [aria-current]'],
  prep:`await FIX.prepareTop100Sync(); return true;`
});

for (const expanded of [false, true]) REVIEW_SHOTS.push({
  id: 'f1528-top100-' + (expanded ? 'eight' : 'five'), at: 'rankBtn', freshApp: true,
  title: 'Top 100 - captured last-added birds, ' + (expanded ? 'Show more expanded' : 'five inline'),
  host: 'rankResults', fullPage: true, scrollTo: '#rankResults',
  expects: ['#rankResults .rankbirdhistory', '#rankResults .rankplainname'],
  prep: `A.cancelStalledWork(); A.setActiveReport('wa'); A.setCountyView('');
    await (${prepareRankBirdReview.toString()})(A, document, ${expanded}, ${preparePersonalFixture.toString()});
    var cards = document.querySelectorAll('#rankResults .rankrow:not(.rankhdr)');
    if (cards.length !== 3 || cards[0].querySelectorAll('.rankbirdline').length !== ${expanded ? 8 : 5})
      throw new Error('F1528 representative captured birds must be populated before capture');
    document.getElementById('rankResults').dataset.mockData='true';
    return true;`
});

for (const theme of ['light', 'dark']) {
  const original = REVIEW_SHOTS.find(shot => shot.id === 'f1442-leaderboard-ticks');
  REVIEW_SHOTS.push({
    ...original, id: 'f1526-count-backgrounds-' + theme, fullPage: true,
    title: 'Cascade outlined counts - representative photographs, ' + theme + ' theme',
    prep: original.prep
      .replace("var window=document.defaultView;", "var window=document.defaultView; A.setTheme('" + theme + "');")
      .replace("['pacloo','Pacific Loon',125]", "['pacloo','Pacific Loon',125],['shtsan','Sharp-tailed Sandpiper',12]")
      .replace('cards.length!==2', 'cards.length!==3')
      .replace("?'5':'125'", "?'5':card.dataset.speciesCode==='pacloo'?'125':'12'")
      .replace('    return true;', `    var badges=Array.from(cards).map(function(card){
        return card.querySelector('.surgetickcount');
      });
      await FIX.fillFixturePhotos(host,document);
      Array.from(cards).forEach(function(card,i){
        var photo=card.querySelector(':scope > .name > .thumb');
        if(!photo.querySelector('.surgetickcount'))photo.append(badges[i]);
        var image=photo.querySelector('img');
        if(!image || !image.complete || !image.naturalWidth)
          throw new Error('F1526 background review requires decoded photographs');
      });
      return true;`)
  });
}
for (const expanded of [false, true]) REVIEW_SHOTS.push({
  id: 'f1527-hierarchy-' + (expanded ? 'open' : 'closed'), at: 'spLookupBtn', freshApp: true,
  title: 'Stakeout hierarchy - truthful ' + (expanded ? 'Hide' : 'Show') + ' action',
  host: 'spLookupIdHelp', fullPage: true, scrollTo: '#spLookupIdHelp',
  prep: `FIX.before('spLookupBtn', A, document);
    A.setTheme('light');
    var sec = document.getElementById('sec-spLookupBtn');
    A.showSection(sec.id);
    await FIX.prepareCompare(A, document, sec);
    var details = document.querySelector('#spLookupIdHelp details.spuhtaxdetails');
    details.querySelector('summary').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    if (${expanded}) {
      details.querySelector('summary').click();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (details.open !== ${expanded} || details.querySelector('summary').textContent.trim()
        !== '${expanded ? 'Hide' : 'Show'} Hierarchy Details')
      throw new Error('F1527 native action name must match the actual open state');
    return true;`
});
{
  const taxonomy = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'taxonomy-2026.json'), 'utf8'));
  const rows = taxonomy.current.filter(row => ['marwre1','eamwre1','marwre'].includes(row.speciesCode))
    .map((row, i) => ({...row, taxonOrder:i+1, order:'Passeriformes',
      familySciName:'Troglodytidae',familyComName:'Wrens'}));
  REVIEW_SHOTS.push({
    id: 'f1525-marsh-search', at: 'spLookupBtn', freshApp: true,
    title: 'Marsh Wren search - local daughter, labelled nonregional daughter and published slash',
    host: 'spLookupFound', fullPage: true, scrollTo: '#spLookupFound',
    allowDisabled: ['#spLookupRefresh'],
    prep: `FIX.before('spLookupBtn', A, document);
      A.setTheme('light'); A.setActiveReport('wa'); A.setCountyView('');
      A.showSection('sec-spLookupBtn', {load:false});
      var rows = ${JSON.stringify(rows)}, W = document.defaultView;
      A.setSpuhModel(W.Spuh.createFromTaxonomy(rows));
      var local = rows.find(row => row.speciesCode === 'marwre1');
      W.localStorage.setItem(A.speciesCacheKey('US-WA'), JSON.stringify({at:W.Date.now(),expected:1,
        rows:[{code:local.speciesCode,name:local.comName,sci:local.sciName,
          alpha:[...local.bandingCodes,...local.comNameCodes].join(' ').toLowerCase()}]}));
      document.getElementById('spLookup').value='Marsh Wren';
      await A.runSpeciesLookup();
      var host=document.getElementById('spLookupFound');
      if (!host.querySelector('[data-code="marwre1"]') || !host.querySelector('[data-code="eamwre1"]')
          || !host.querySelector('[data-spuh="marwre"]'))
        throw new Error('F1525 all exact published choices must be visible');
      if (!document.getElementById('spLookupRefresh').disabled)
        throw new Error('F1525 search choices have no selected bird to refresh');
      host.dataset.mockData='true';
      var sec=document.getElementById('sec-spLookupBtn');
      sec.dataset.mockAt='spLookupBtn';sec.dataset.mockReady='true';
      return true;`
  });
}

const SHOTS = [
  { id: 'menu', title: 'Contents menu', freshApp: true,
    prep: REVIEW_SHOTS.find(shot => shot.id === 'f951-birdgen-all').prep.replace(
      'var today = A.todayStr();', `A.cancelStalledWork();
      var W = document.defaultView, savedFetch = W.fetch, savedNow = W.Date.now;
      var sourceStart = W.performance.now();
      W.fetch = function(url, init) {
        if (/\\/recent\\/notable(?:\\?|$)/.test(String(url))) {
          return Promise.resolve({ok:true,status:200,headers:{get:function(){return null;}},
            json:function(){return Promise.resolve([]);},
            text:function(){return Promise.resolve('[]');}});
        }
        return savedFetch(url, init);
      };
      W.Date.now = function() { return savedNow() + W.performance.now() - sourceStart; };
      A.showMenu();
      try { await A.refreshRecentBirdGen(true); }
      finally { W.fetch = savedFetch; W.Date.now = savedNow; }
      A.showSection(sec.id);
      var today = A.todayStr();`).replace(
      /return true;\s*$/, `document.defaultView.BirdLogic.JARGON = ${JSON.stringify([
        { term: 'twitch', def: JARGON.terms.twitch.definition }
      ])};
        A.showMenu();
        await new Promise(resolve => setTimeout(resolve, 0));
        var jargon = document.querySelector('.jargontip');
        if (!jargon || !jargon.textContent.includes('travel for one specific rare bird')) {
          throw new Error('F992 production menu fixture must populate the bundled glossary');
        }
        var recent = document.getElementById('recentBirdGen');
        var exampleLabel = document.createElement('p');
        exampleLabel.className = 'mocklabel';
        exampleLabel.textContent = 'REPRESENTATIVE STUB DATA — not current sightings';
        recent.prepend(exampleLabel);
        if (recent.querySelectorAll('[data-recent-kind]').length !== 5) {
          throw new Error('F1032 production menu fixture must contain five recent examples');
        }
        if (document.getElementById('recentBirdGenRefresh').disabled
            || /^Checking/.test(document.getElementById('recentBirdGenStatus').textContent)) {
          throw new Error('F1002 Menu fixture must settle its bounded source before capture');
        }
        return true;`) },
].concat(SECTION_SHOTS, EXTRA_SHOTS);

for (const kind of ['home','temp']) {
  const prefix=kind==='temp'?'tempHome':'home';
  REVIEW_SHOTS.push({
    id:'f1515-'+kind, freshApp:true, host:prefix+'CandidateReview',
    title:'Saved '+(kind==='temp'?'Temp Home':'Home')+' and explicit unsaved candidate',
    scrollTo:'#'+prefix+'CandidateReview',
    prep:`A.cancelStalledWork();
      localStorage.setItem(A.homeKey('lat'),'47.75');
      localStorage.setItem(A.homeKey('lng'),'-122.16');
      localStorage.setItem(A.homeKey('place'),'Synthetic permanent base');
      localStorage.setItem('ebird_temp_home_v1',JSON.stringify({lat:47.8,lng:-122.3,label:'Synthetic trip base'}));
      A.openSavedLocationEditor('${kind}');
      document.getElementById('${prefix}Place').value='48, -122';
      document.getElementById('${kind==='temp'?'tempGeocodeBtn':'geocodeBtn'}').click();
      await new Promise(function(resolve){setTimeout(resolve,30);});
      var review=document.getElementById('${prefix}CandidateReview');
      if(review.hidden || !/Save/.test(review.textContent)
          || !document.getElementById('${kind==='temp'?'tempClearHomeBtn':'clearHomeBtn'}'))
        throw new Error('F1515 F1535 actual editor must show unsaved review with explicit Save and Clear cancellation');
      if(A.getHome().lat!==47.75 || A.tempHome().lat!==47.8)
        throw new Error('F1515 mockup candidate cannot alter either saved location');
      var label=document.createElement('p');label.className='mocklabel';
      label.textContent='REPRESENTATIVE STUB DATA - unsaved candidate; saved locations are unchanged.';
      review.prepend(label);review.dataset.mockData='true';
      return true;`
  });
}
REVIEW_SHOTS.push({
  id:'f1517-region-bottom',freshApp:true,host:'regionChooser',
  title:'Choose region - one page scrolled to its last county choices',
  prep:regionQuickVisits+`A.openRegionChooser();
    document.querySelector('[data-region-location="all"]').click();
    await new Promise(function(resolve){setTimeout(resolve,100);});
    document.getElementById('regionChooserStateList').open=true;
    document.getElementById('regionChooserCountyList').open=true;
    await new Promise(function(resolve){requestAnimationFrame(resolve);});
    var chooser=document.getElementById('regionChooser'),body=document.getElementById('regionChooserBody');
    chooser.scrollTop=chooser.scrollHeight;
    await new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(resolve);});});
    var choices=Array.from(document.querySelectorAll('#regionChooserCounties button:not([hidden])'));
    if(!choices.length)throw new Error('F1517 county catalog must contain choices');
    var last=choices[choices.length-1].getBoundingClientRect();
    if(chooser.scrollTop<=0 || getComputedStyle(chooser).overflowY!=='auto'
        || getComputedStyle(body).overflowY!=='visible' || last.top<0
        || last.bottom>document.defaultView.innerHeight)
      throw new Error('F1517 only the complete chooser page may scroll');
    chooser.dataset.mockData='true';
    return true;`
});

REVIEW_SHOTS.push({
  id: 'f1379-menu-preview',
  title: 'Actual My Bird List ordering and four default shortcuts (focused review)',
  prep: SHOTS.find(shot => shot.id === 'menu').prep.replace(/return true;\s*$/, `
    localStorage.removeItem('bc_menu_shortcuts_v1');
    A.showMenu();
    var list = document.getElementById('menuList');
    document.getElementById('recentBirdGen').hidden = true;
    var omitted = false;
    Array.from(list.children).forEach(node => {
      if (node.classList.contains('tocgroup')) omitted =
        ['Patches - Go birding', 'Bird alerts', 'Settings & Help'].includes(node.textContent);
      node.hidden = omitted;
    });
    return true;
  `)
});

REVIEW_SHOTS.push({
  id: 'f1130-menu-recommendation',
  title: 'Approved recommended menu organization',
  prep: SHOTS.find(shot => shot.id === 'menu').prep.replace(/return true;\s*$/, `
    document.querySelector('#recentBirdGen .mocklabel').textContent =
      'APPROVED RECOMMENDATION - sample data';
    return true;
  `)
});

REVIEW_SHOTS.push({
  id: 'f1131-collapsed-menu',
  title: 'Collapsible menu concept (preview only)',
  prep: SHOTS.find(shot => shot.id === 'menu').prep.replace(/return true;\s*$/, `
    var list = document.getElementById('menuList');
    var headings = Array.from(list.querySelectorAll(':scope > .tocgroup'))
      .filter(node => node.id !== 'menuShortcutsTitle');
    headings.forEach(heading => {
      var name = heading.textContent, rows = [], next = heading.nextElementSibling;
      while (next && !next.classList.contains('tocgroup')) {
        rows.push(next);
        next = next.nextElementSibling;
      }
      var count = rows.filter(row => row.querySelector('.toclink')).length;
      var wrapper = document.createElement('li');
      wrapper.style.gridColumn = '1 / -1';
      var details = document.createElement('details');
      details.className = 'scopepick';
      details.style.width = '100%';
      details.open = ['Patches - Go birding', 'Bird alerts'].includes(name);
      var summary = document.createElement('summary');
      var label = document.createElement('span');
      label.className = 'scopewhere';
      label.textContent = name + ' (' + count + ' items)';
      var action = document.createElement('span');
      action.className = 'scopechange';
      var sync = function() { action.textContent = details.open ? 'Hide' : 'Show'; };
      sync();
      details.addEventListener('toggle', sync);
      summary.append(label, action);
      var body = document.createElement('div');
      var tiles = document.createElement('ul');
      tiles.className = 'toc';
      rows.forEach(row => tiles.append(row));
      body.append(tiles);
      details.append(summary, body);
      wrapper.append(details);
      list.insertBefore(wrapper, heading);
      heading.remove();
    });
    if (list.querySelectorAll('details.scopepick:not([open])').length !== 5) {
      throw new Error('Collapsed menu preview must keep only Patches and Bird alerts open');
    }
    if (Array.from(list.querySelectorAll('details[open] .toc')).some(grid =>
      document.defaultView.getComputedStyle(grid).gridTemplateColumns.split(/\\s+/).length !== 2)) {
      throw new Error('Collapsed menu preview must preserve the production two-column tile grid');
    }
    document.querySelector('#recentBirdGen .mocklabel').textContent =
      'COLLAPSE CONCEPT ONLY - sample data; not applied';
    return true;
  `)
});

function shotReadinessProblems(ready) {
  const problems = [];
  if (!ready || ready.error) problems.push((ready && ready.error) || 'missing readiness result');
  if (!ready || !ready.ready) problems.push('fixture not ready');
  if (ready && ready.expectedAt && ready.at !== ready.expectedAt) problems.push('wrong fixture');
  if (!ready || !ready.sectionVisible) problems.push('section hidden');
  if (!ready || !ready.hostVisible) problems.push('result host hidden');
  if (!ready || !ready.inCapture) problems.push('result host outside capture');
  if (ready && ready.maxHostHeight
      && ready.hostHeight > ready.maxHostHeight) {
    problems.push('oversized result host');
  }
  if (ready && ready.loading && ready.loading.length) problems.push('loading');
  if (ready && ready.globalLoading) problems.push('global loading');
  if (ready && ready.disabled && ready.disabled.length) problems.push('disabled controls');
  if (ready && ready.missing && ready.missing.length) problems.push('missing expected components');
  if (ready && ready.captureMissing && ready.captureMissing.length) {
    problems.push('expected content outside capture');
  }
  if (ready && !ready.mapReady) problems.push('map not ready');
  if (ready && ready.isStatic) {
    var minControls = ready.minControls == null ? 3 : ready.minControls;
    if (ready.text < 200 || ready.controls < minControls) {
      problems.push('blank static surface');
    }
  } else if (!ready || !ready.data || ready.text < 30) {
    problems.push('blank data surface');
  }
  return problems;
}

function mockupRunPassed(made, expected, failures) {
  return made === expected && failures.length === 0;
}

function shotLooksBlank(seen, hasSection) {
  const minText = hasSection ? 30 : 200;
  const minNodes = hasSection ? 5 : 100;
  return !seen || (seen.text || 0) < minText || (seen.nodes || 0) < minNodes;
}

// ------------------------------------------------------------------ harness
//
// Injected into the app document BEFORE its own scripts run, so the app boots
// against a stub instead of the network and against a known localStorage.
const BOOTSTRAP = `
<script>
(function () {
  window.__BC_MOCKUP_MODE__ = true;
  var WA_SEEN_STUB = ${JSON.stringify(WA_SEEN)};
  var MEGA_STAKEOUT = ${JSON.stringify(MEGA_STAKEOUT)};
  var BIRD_ICON_EXT = ${JSON.stringify(BUNDLED_ICON_EXTENSIONS)};
  var fixtureIconPath = ${fixtureIconPath.toString()};
  var fixtureImageNeedsRefresh = ${fixtureImageNeedsRefresh.toString()};
  var isolateFixturePhotoSlot = ${isolateFixturePhotoSlot.toString()};
  var fixturePhotoWaiters = Object.create(null), fixturePhotoSequence = 0;
  window.__fixturePhotoResult = function (id, result) {
    var pending = fixturePhotoWaiters[id];
    if (!pending) return;
    delete fixturePhotoWaiters[id];
    if (result.error) pending.reject(new Error(result.error));
    else pending.resolve(result.source);
  };
  function fixturePhotoSource(source) {
    return new Promise(function (resolve, reject) {
      var id = ++fixturePhotoSequence;
      fixturePhotoWaiters[id] = {resolve:resolve,reject:reject};
      try { window.__fixturePhotoBytes(JSON.stringify({id:id,source:source})); }
      catch (error) { delete fixturePhotoWaiters[id]; reject(error); }
    });
  }
  var decodeFixtureImage = ${decodeFixtureImage.toString()};
  var preparePersonalFixture = ${preparePersonalFixture.toString()};
  var RealDate = Date;
  var MOCK_NOW = RealDate.parse('2026-09-02T18:00:00-07:00');
  window.Date = class MockDate extends RealDate {
    constructor() {
      var args = Array.prototype.slice.call(arguments);
      super(...(args.length ? args : [MOCK_NOW]));
    }
    static now() { return MOCK_NOW; }
  };
  function applyWaSeenSeed(seed) {
    if (!seed || !seed.seenByReport) return seed;
    var known = WA_SEEN_STUB.birds.filter(function (bird) { return bird.seen; });
    var codes = known.map(function (bird) { return bird.code; });
    var names = known.map(function (bird) { return bird.name; });
    var yearList = known.map(function (bird) {
      return {
        code: bird.code, name: bird.name, date: bird.firstSeen || '',
        subId: '', loc: '', locUrl: ''
      };
    });
    while (codes.length < WA_SEEN_STUB.speciesObserved) {
      var n = codes.length + 1;
      codes.push('stubseen' + String(n).padStart(3, '0'));
      names.push('Other seen species ' + n);
      yearList.push({
        code: codes[codes.length - 1], name: names[names.length - 1],
        date: '', subId: '', loc: '', locUrl: ''
      });
    }
    seed.seenByReport.wa = {
      codes: codes, names: names, watchHeld: [], yearList: yearList
    };
    seed.codes = codes.slice();
    seed.names = names.slice();
    seed.watchlist = [];
    return seed;
  }
  var seedValue;
  Object.defineProperty(window, '__SEED_BIRDLIST__', {
    configurable: true,
    get: function () { return seedValue; },
    set: function (seed) { seedValue = applyWaSeenSeed(seed); }
  });
  try {
    localStorage.clear();
    localStorage.setItem('ebird_report', 'wa');
    localStorage.setItem('bc_legacy_report_presets_v1', 'on');
    localStorage.setItem('ebird_api_key', 'mockupmockup');
    localStorage.setItem('ebird_seen_field', 'speciesCode');
    localStorage.setItem('ebird_seen_meta', JSON.stringify({
      source: 'seed',
      count: WA_SEEN_STUB.speciesObserved,
      rows: WA_SEEN_STUB.speciesObserved,
      year: 2026,
      yearCount: WA_SEEN_STUB.speciesObserved
    }));
    // ⚠️ BLURRED TO 2 dp ON PURPOSE. This repo is PUBLIC, and the home-privacy
    // guard rejects any 4+ dp coordinate within 2 km of the real anchor — it
    // caught this file. A mockup needs a plausible home, not a real one.
    localStorage.setItem('ebird_home_lat', '47.75');
    localStorage.setItem('ebird_home_lng', '-122.16');
    localStorage.setItem('ebird_display_name', 'Sample Birder');
    var displayScale = Number('__SCALE__');
    localStorage.setItem('bc_display_profile', displayScale > 1.3
      ? 'high-visibility' : displayScale > 1 ? 'large' : 'standard');
    // THE BIRD ICON NEEDS THE SPECIES INDEX. rankLastNewHTML resolves a
    // species NAME to a CODE through the cached region index, and renders no
    // photo slot when it cannot — correct behaviour that makes the icon
    // silently absent in an offline mockup. Seeded so the shot shows what the
    // device shows; found by the owner reading the first render.
    localStorage.setItem('ebird_species_v2:US-WA', JSON.stringify({
      t: Date.now(),
      rows: WA_SEEN_STUB.birds.map(function (bird) {
        return {
          name: bird.name, code: bird.code, sci: bird.sci,
          alpha: bird.alpha, bandingCodes: bird.alpha
        };
      })
    }));
  } catch (e) {}
  // Unseeded sources stay pending unless their production owner cancels them.
  var bundledFetch = window.fetch.bind(window);
  var HANG = function (url, init) {
    if (url === 'section-docs.json' || /^(?:region-boundaries|county-bounds)-(wa|hi)\.json$/.test(String(url)))
      return bundledFetch(url, init);
    return new Promise(function (resolve, reject) {
      if (!init || !init.signal) return;
      var abort = function () { reject(new DOMException('Fixture request aborted', 'AbortError')); };
      if (init.signal.aborted) abort();
      else init.signal.addEventListener('abort', abort, { once: true });
    });
  };
  window.fetch = HANG;
  window.XMLHttpRequest = function () {
    this.open = function () {}; this.setRequestHeader = function () {};
    this.send = function () {}; this.addEventListener = function () {};
  };
  function ensureMockStyle(document) {
    if (document.getElementById('releaseMockStyle')) return;
    var style = document.createElement('style');
    style.id = 'releaseMockStyle';
    style.textContent =
      '.mockfixture{background:var(--card)}'
      + '.mocklabel{font-size:calc(11px * var(--s));font-weight:800;letter-spacing:.06em;margin:8px 0}'
      + '.mockrow{border-top:1px solid var(--line);padding:9px 2px;'
      + 'font-size:calc(14px * var(--s));line-height:1.45}'
      + '.mockrow:first-of-type{border-top:0}.mockrow b{display:block;font-size:calc(16px * var(--s))}'
      + '.mockmap{height:calc(190px * var(--s));'
      + 'background:linear-gradient(135deg,var(--card) 0 48%,var(--note-bg) 48% 52%,var(--card) 52%);'
      + 'display:grid;place-items:center;text-align:center;font-weight:800;margin:8px 0}'
      + '.mockstate{display:inline-block;'
      + 'padding:2px 6px;font-size:calc(11px * var(--s));font-weight:800;margin-left:5px}';
    style.textContent += '#spLookupMap .mockmap{height:100%;margin:0;box-sizing:border-box}';
    document.head.appendChild(style);
  }
  function mockPhoto(code) {
    return '<span class="thumb"><img class="birdpic" src="'
      + fixtureIconPath(code, BIRD_ICON_EXT) + '" alt=""></span>';
  }
  async function prepareWatchPatches(A, document, sec) {
    ensureMockStyle(document);
    var birds = [
      {code:'chispa', name:'Chipping Sparrow'},
      {code:'merlin', name:'Merlin'},
      {code:'amepip', name:'American Pipit'},
      {code:'gresca', name:'Greater Scaup'}
    ];
    var seen = JSON.parse(JSON.stringify(window.__SEED_BIRDLIST__.seenByReport.wa));
    birds.forEach(function (bird) {
      if (!seen.yearList.some(function (row) { return row.code === bird.code; })) {
        seen.yearList.push(bird);
      }
    });
    await preparePersonalFixture(A, window, seen, birds);
    A.setWatchlist(birds);
    var groups = [
      {locName:'Juanita Bay Park', species:birds.slice(0, 2)},
      {locName:'Marymoor Park', species:birds.slice(2, 3)},
      {locName:"Sprague's Pond Mini Park", species:birds.slice(3, 4)}
    ];
    var host = document.getElementById('destResults');
    A.renderDestinations(groups, null, host, true);
    fixtureStatus(sec, 'Screenshot-based reconstruction; synthetic personal inputs');
    markHost(host, 'Screenshot-based WATCH-only patches');
    // Inspect the actual rendered text, not a second reconstruction template.
    if (/\\d+ unseen/.test(host.textContent)
        || !/2 WATCH targets/.test(host.textContent)
        || !/1 WATCH target/.test(host.textContent)) {
      throw new Error('Screenshot-based patch reconstruction lost WATCH-only composition');
    }
    sec.dataset.mockAt = 'destBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  function fixtureStatus(sec, label) {
    var status = sec.querySelector('.status');
    if (status) {
      status.hidden = false;
      var message = status.querySelector('#abaStatus') || status;
      message.hidden = false;
      message.textContent = 'REPRESENTATIVE STUB DATA · ' + label;
      status.removeAttribute('aria-busy');
      message.removeAttribute('aria-busy');
    }
    [].forEach.call(sec.querySelectorAll('button:disabled'), function (button) {
      button.disabled = false;
    });
  }
  function markHost(host, label) {
    host.setAttribute('data-mock-data', 'true');
    host.setAttribute('aria-label', 'Representative stub data for ' + label);
  }
  function speciesRows(window, at) {
    var SC = window.SpeciesCards;
    function metric(age, distance) {
      return '<span class="spmetricstack" data-primary="age">'
        + '<a class="spmetric spmetric-age" href="https://ebird.org/checklist/S-MOCK">'
        + '<strong>' + age + '</strong><small>ago</small></a>'
        + '<a class="spmetric spmetric-distance maplink" data-q="47.6,-122.1">'
        + '<strong>' + distance + '</strong><small>mi</small></a></span>';
    }
    function reportTags(isRare, confirmed) {
      return '<span class="newflag">NEW</span>'
        + (isRare ? '<span class="rareflag">RARE</span>' : '')
        + (confirmed
          ? '<span class="revok" role="img" aria-label="Confirmed by an eBird reviewer">🏵️ Confirmed</span>'
          : '<span class="revpend" role="img" aria-label="Pending review; not reviewed yet">⚠</span>');
    }
    function stubBird(code) {
      return WA_SEEN_STUB.birds.filter(function (bird) {
        return bird.code === code;
      })[0] || {};
    }
    var cfg = {
      refreshBtn: ['Sharp-tailed Sandpiper', 'shtsan', 'Calidris acuminata',
        'RARITY · REVIEWED', 'Latest today 8:14 AM · 3 reports'],
      abaBtn: ['Nazca Booby', 'nazboo1', 'Sula granti',
        'ABA CODE 4', 'First state record · 2 independent reports'],
      lastNewBtn: ['Northern Waterthrush', 'norwat', 'Parkesia noveboracensis',
        'NEW TICK', '2 of the Top 100 added it this week'],
      easyBtn: ['Semipalmated Sandpiper', 'semsan', 'Calidris pusilla',
        'COMMON MISS', 'Reported on 18 of 30 days · 7 spots'],
      nvResults: ['Semipalmated Sandpiper', 'semsan', 'Calidris pusilla',
        'NEEDS PROOF', 'Still counted by eBird · remains a chase target'],
      todBtn: ['Solitary Sandpiper', 'solsan', 'Tringa solitaria',
        'DAWN SPECIALIST', '63% of records before 8 AM'],
      recordBody: ['Nazca Booby', 'nazboo1', 'Sula granti',
        'OVERDUE RECORD', 'Best historical window: late Aug–Sep'],
      spLookupBtn: ['Solitary Sandpiper', 'solsan', 'Tringa solitaria',
        '12 PLACES', '28 reports in the last 30 days']
    }[at] || ['Semipalmated Sandpiper', 'semsan', 'Calidris pusilla',
      'NEEDED', '3 places · latest Sep 1 at 5:10 PM'];
    var secondTag = 'NEW REPORT';
    var secondSub = '2 checklists · one report unreviewed';
    var secondCode = 'solsan';
    var secondBird = stubBird(secondCode);
    var firstBird = stubBird(cfg[1]);
    var isBirdReport = at === 'refreshBtn';
    return [
      SC.medium({ sci: cfg[2], icon: mockPhoto(cfg[1]),
        name: cfg[0],
        code: cfg[1], alpha: firstBird.alpha || '',
        tags: isBirdReport
          ? reportTags(at === 'refreshBtn', true)
          : '<span class="mockstate">' + cfg[3] + '</span>',
        distMi: isBirdReport ? null : 8.4,
        primary: isBirdReport ? metric('2h', '8.4') : '',
        sub: isBirdReport ? 'Today 8:14 AM · Marymoor Park · 3 reports' : cfg[4] }),
      SC.medium({ sci: secondBird.sci || 'Tringa solitaria', icon: mockPhoto(secondCode),
        name: secondBird.name || 'Solitary Sandpiper', code: secondCode,
        alpha: secondBird.alpha || '',
        tags: isBirdReport
          ? reportTags(false, false)
          : '<span class="mockstate">' + secondTag + '</span>',
        distMi: isBirdReport ? null : 17.2,
        primary: isBirdReport ? metric('11h', '17.2') : '',
        sub: isBirdReport ? 'Today 1:05 AM · Discovery Park · 2 checklists' : secondSub })
    ];
  }
  function fillSpeciesHost(host, window, label, at) {
    var rows = speciesRows(window, at);
    if (host.tagName === 'UL') {
      host.className = 'obs big xl mockfixture';
      host.innerHTML = rows.join('');
    } else {
      host.innerHTML = window.SpeciesCards.list('medium', rows, 'mockfixture');
    }
    markHost(host, label);
  }
  function hotspotRows(window, at) {
    var HC = window.HotspotCards;
    var examples = {
      destBtn: [
        { name: 'Kealakehe WTP', distance: 23.0,
          sub: 'fresh today · 2 targets',
          unseen: [
            { name: 'Hawaiian Goose', code: 'hawgoo', count: 4, when: 'Today 8:14a' },
            { name: 'Hawaiian Coot', code: 'hawcoo', count: 2, when: 'Today 8:14a' }
          ],
          checklists: [
            { date: 'Sep 22 8:14 AM', sp: 31, targets: 'HAGO ×4, HACO ×2', durationHrs: 1.5,
              note: true },
            { date: 'Sep 22 6:42 AM', sp: 24, targets: 'HAGO ×1', durationHrs: 0.8 }
          ],
          moreChecklists: 4 },
        { name: 'Waikoloa Village hotspot', distance: 2.5,
          sub: 'Older evidence · last report 3 days ago · 2 targets',
          unseen: [
            { name: 'Pacific Golden-Plover', code: 'pagplo', count: 3, when: 'Sep 20' },
            { name: 'Saffron Finch', code: 'saffin', count: 1, when: 'Sep 20' }
          ],
          checklists: [
            { date: 'Sep 20 7:35 AM', sp: 28, targets: 'PAGO ×3, SAFI ×1', durationHrs: 1.2 }
          ],
          moreChecklists: 2 },
        { name: 'Puako Petroglyph trail', distance: 4.1,
          sub: 'Older evidence · last report 5 days ago · 1 target',
          unseen: [
            { name: 'Apapane', code: 'apapan', count: 6, when: 'Sep 18' }
          ],
          checklists: [
            { date: 'Sep 18 9:02 AM', sp: 19, targets: 'APAP ×6', durationHrs: 0.7 }
          ] },
        { name: 'Holoholokai Beach Park', distance: 4.8,
          sub: 'Older evidence · last report 4 days ago · 1 target' },
        { name: 'Puʻu Lāʻau / Palila Discovery Trail', distance: 19.0,
          sub: 'Older evidence · last report 6 days ago · 1 target' }
      ],
      excBtn: [
        { name: "Pu'u O'o Trail / Kipuka Ainahou", distance: 36.8,
          sub: '2.7 h round trip · fresh today · 10 targets' },
        { name: 'Laupahoehoe Point County Park', distance: 42.0,
          sub: '2.9 h round trip · Older evidence · last report 8 days ago · 7 targets' },
        { name: 'North Pacific Ocean', distance: 35.0,
          sub: '2.8 h round trip · special trip · boat required · fresh today · 1 target' }
      ]
    }[at];
    var facts = {
      destBtn: ['14 target species · rarity-weighted score 21',
        '9 target species · rarity-weighted score 14'],
      quickBtn: ['8 minutes from Home · 12 targets',
        '17 minutes from Home · 9 targets'],
      targetsBtn: ['Nearest report of Western Sandpiper',
        'Nearest report of Solitary Sandpiper'],
      stakeHsBtn: ['42 checklists across 18 days · 11 regulars',
        '31 checklists across 14 days · 8 regulars'],
      iconicBtn: ['Western Kingbird · 12.4× its county rate',
        'Yellow-breasted Chat · 8.7× its county rate'],
      hotBtn: ['16 observers · 3.1× its recent norm',
        '11 observers · 2.7× its recent norm'],
      coldBtn: ['214 all-time species · quiet for 5 days',
        '187 all-time species · quiet for 7 days'],
      favResults: ['SAVED · 14 target species',
        'SAVED · 9 target species']
    }[at] || ['14 target species · 62 recent reports',
      '9 target species · unusually active today'];
    if (examples) {
      return examples.map(function (row, i) {
        var unseen = (row.unseen || []).map(function (bird) {
          return window.SpeciesCards.small({
            icon: mockPhoto(bird.code),
            name: bird.name,
            code: bird.code,
            count: bird.count,
            when: bird.when,
            tags: '<span class="mockstate">UNSEEN</span>'
          });
        });
        var checklists = (row.checklists || []).map(function (checklist) {
          var value = Object.assign({}, checklist);
          if (value.note) {
            value.flag = '<span class="cknote"><button type="button" class="evidbtn"'
              + ' aria-label="Show checklist comments">\ud83d\udccb</button></span>';
          }
          return window.ChecklistCards.small(value);
        });
        return HC.medium({
          num: i + 1, name: row.name, distance: row.distance, sub: row.sub,
          unseen: unseen.length
            ? window.SpeciesCards.list('small', unseen, 'sppl') : '',
          unseenLabel: unseen.length
            ? unseen.length + ' unseen \ud83d\udd0d' : '',
          below: checklists.length
            ? '<div class="hsckl"><details class="ckall" open><summary>'
              + checklists.length + ' checklist'
              + (checklists.length === 1 ? '' : 's')
              + ' with a bird you need</summary>'
              + window.ChecklistCards.list('small', checklists, 'mockfixture')
              + (row.moreChecklists
                ? '<button type="button" class="progressive-more hotspotChecklistMore">'
                  + '<span class="progressive-more-text">Load ' + row.moreChecklists
                  + ' more checklists</span></button>'
                : '')
              + '</details></div>'
            : ''
        });
      });
    }
    return [
      HC.medium({ num: 1, name: 'Marymoor Park — Bird Loop',
        distance: 8.4, sub: facts[0] }),
      HC.medium({ num: 2, name: 'Cedar River Mouth',
        distance: 17.2, sub: facts[1] })
    ];
  }
  function fillHotspotHost(host, window, label, at) {
    if (at === 'hotBtn') {
      var now = Date.now(), checklists = [], coverage = {};
      var places = [
        { locId: 'L-MOCK-BUSY-1', name: 'Cedar River Mouth', lat: 47.499, lng: -122.219,
          counts: [8, 2, 3, 1, 2], dist: 17.2 },
        { locId: 'L-MOCK-BUSY-2', name: 'Marymoor Park — Bird Loop', lat: 47.658, lng: -122.118,
          counts: [5, 1, 2, 1, 2], dist: 8.4 },
        { locId: 'L-MOCK-BUSY-3', name: 'Union Bay Natural Area', lat: 47.657, lng: -122.29,
          counts: [3, 1, 2, 1, 1], dist: 41 }
      ];
      places.forEach(function (place) {
        coverage[place.locId] = { references: true, completeDays: true };
        function add(days, person, offset) {
          var date = new Date(now); date.setDate(date.getDate() - days);
          date.setMinutes(date.getMinutes() - 10 - offset);
          function pad(value) { return String(value).padStart(2, '0'); }
          var stamp = date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
            + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
          checklists.push({ locId: place.locId, locName: place.name,
            userDisplayName: place.locId + '-synthetic-' + person,
            subId: place.locId + '-' + days + '-' + offset,
            obsDt: stamp, isoObsDate: stamp, numSpecies: 20 + offset });
        }
        place.counts.forEach(function (count, period) {
          for (var i = 0; i < count; i++) add(period * 7, i, i);
        });
        [2, 3, 4, 35].forEach(function (days) { add(days, 'regular', 20); });
      });
      var busy = window.BirdLogic.busyPatchActivity(checklists, { now: now, coverage: coverage })
        .map(function (row) {
          var place = places.find(function (p) { return p.locId === row.locId; });
          return Object.assign(row, { lat: place.lat, lng: place.lng, dist: place.dist });
        });
      window.__mockBusyRows = busy;
      window.__app.renderHot({ hot: [], busy: busy, cold: [],
        rarityState: 'ready', rarityRows: [
          { locId: places[0].locId, code: 'swaspa', name: 'Swamp Sparrow', kind: 'Rarity',
            dateStr: new Date(now - 3600000).toISOString(), valid: true },
          { locId: places[1].locId, code: 'easkin', name: 'Eastern Kingbird', kind: 'Rarity',
            dateStr: new Date(now - 3600000).toISOString(), valid: false }
        ], busyState: { at: now, pending: false, partial: false } });
      markHost(host, label);
      return;
    }
    var rows = hotspotRows(window, at);
    if (host.tagName === 'UL') {
      host.className = 'obs hscards hscards-medium mockfixture';
      host.innerHTML = rows.join('');
    } else {
      host.innerHTML = window.HotspotCards.list('medium', rows, 'mockfixture');
    }
    markHost(host, label);
  }
  function fillChecklistHost(host, window, label, at) {
    var CC = window.ChecklistCards;
    var second = at === 'convoyBtn'
      ? 'Shared route · Marymoor → Union Bay'
      : 'Two independent parties';
    var rows = [
      CC.medium({ num: 1, place: 'Marymoor Park — Bird Loop',
        species: 62, date: 'Sep 2 8:14 AM', who: 'Sample Birder' }),
      CC.medium({ num: 2, place: 'Union Bay Natural Area',
        species: 48, date: 'Sep 2 7:42 AM', who: second })
    ];
    if (host.tagName === 'UL') {
      host.className = 'cklcards cklcards-md mockfixture';
      host.innerHTML = rows.join('');
    } else {
      host.innerHTML = CC.list('medium', rows, 'mockfixture');
    }
    markHost(host, label);
  }
  function mockObservationDate(hoursAgo) {
    var date = new Date(Date.now() - hoursAgo * 60 * 60 * 1000);
    function pad(value) { return String(value).padStart(2, '0'); }
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-'
      + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':'
      + pad(date.getMinutes());
  }
  async function fillStakeoutSpecies(A, document, label, placeCount, options) {
    options = options || {};
    var code = options.code || 'semsan';
    var name = options.name || 'Semipalmated Sandpiper';
    var region = options.region || 'US-WA';
    var W = document.defaultView;
    var previousFetch = W.fetch;
    var n = placeCount || 2;
    var names = options.places || ['Marymoor Park', 'Cedar River Mouth'];
    var sightingRows = options.rows || Array.from({ length: n }, function (_, i) {
      return {
        speciesCode: code, comName: name,
        locId: 'L' + (i + 1),
        locName: names[i] || 'Representative hotspot ' + (i + 1),
        lat: 47.70 + i / 100, lng: -122.16,
        obsDt: mockObservationDate(10 + i * 18),
        howMany: (i % 4) + 1, subId: 'S' + (i + 1), obsValid: true
      };
    });
    W.fetch = function (url) {
      if (String(url).indexOf('/data/obs/' + region + '/recent/' + code) >= 0) {
        return Promise.resolve({
          ok: true, status: 200,
          json: function () { return Promise.resolve(sightingRows); },
          text: function () { return Promise.resolve(JSON.stringify(sightingRows)); }
        });
      }
      var checklistMatch = /\\/product\\/checklist\\/view\\/([^/?]+)/.exec(String(url));
      if (checklistMatch && options.rows) {
        var checklist = options.rows.find(function (row) {
          return row.subId === checklistMatch[1];
        }) || {};
        var detail = {
          userDisplayName: checklist.userDisplayName || '',
          obsDt: checklist.obsDt || '',
          durationHrs: checklist.durationHrs,
          numSpecies: checklist.numSpecies,
          comments: checklist.checklistComments || '',
          obs: [{
            speciesCode: code,
            comments: checklist.observationComments || ''
          }]
        };
        return Promise.resolve({
          ok: true, status: 200,
          json: function () { return Promise.resolve(detail); },
          text: function () { return Promise.resolve(JSON.stringify(detail)); }
        });
      }
      if (options.iconic && /api\\.gbif\\.org\\/v1\\/species\\/match/.test(String(url))) {
        return Promise.resolve({
          ok: true, status: 200,
          json: function () { return Promise.resolve({ usageKey: 2481763 }); },
          text: function () { return Promise.resolve('{"usageKey":2481763}'); }
        });
      }
      if (options.iconic && /api\\.gbif\\.org\\/v1\\/occurrence\\/search/.test(String(url))) {
        var speciesScope = /taxonKey=2481763/.test(String(url));
        var localityFacet = /facet=locality/.test(String(url));
        var gbif = localityFacet ? {
          count: speciesScope ? 301 : 92500,
          facets: [{
            field: 'LOCALITY',
            counts: speciesScope ? [
              { name: 'Crockett Lake', count: 244 },
              { name: 'Deer Lagoon', count: 136 },
              { name: 'Skagit WMA--Wiley Slough', count: 91 }
            ] : [
              { name: 'Crockett Lake', count: 980 },
              { name: 'Deer Lagoon', count: 860 },
              { name: 'Skagit WMA--Wiley Slough', count: 720 }
            ]
          }]
        } : { count: speciesScope ? 301 : 92500 };
        return Promise.resolve({
          ok: true, status: 200,
          json: function () { return Promise.resolve(gbif); },
          text: function () { return Promise.resolve(JSON.stringify(gbif)); }
        });
      }
      return Promise.resolve({
        ok: true, status: 200,
        json: function () { return Promise.resolve({}); },
        text: function () { return Promise.resolve('{}'); }
      });
    };
    try {
      if (!options.reuseSaved) {
        A.seedEbirdCache(A.speciesLookupPath(region, code, A.SP_LOOKUP_BACK),
          sightingRows);
      }
      if (options.primeChecklistDetails && options.rows) {
        await Promise.all(options.rows.map(function (row) {
          return A.checklistView(row.subId, false);
        }));
      }
      await Promise.race([
        A.lookupSpecies(code, name, null, null, null,
          options.finderContext || null),
        wait(10000).then(function () {
          throw new Error('Stakeout species lookup did not settle');
        })
      ]);
      A.setSpeciesLookupNotes(!!options.detailsOn);
      if (options.iconic) {
        await waitFor(function () {
          return document.querySelector('#spLookupUnwatched .hscard-md');
        }, 'Stakeout historical hotspot evidence', 250);
      }
      await new Promise(function (resolve) { setTimeout(resolve, 75); });
      if (options.detailsOn && options.rows
          && options.rows.some(function (row) { return row.hasComments; })) {
        await new Promise(function (resolve) { setTimeout(resolve, 300); });
        var pendingNotes = Array.from(document.querySelectorAll(
          '#spLookupRecent .evnoteloading')).map(function (node) {
            var row = node.closest('[data-ev-sub]');
            var sub = row && row.getAttribute('data-ev-sub');
            return sub + ':' + !!localStorage.getItem('bc_ckl2:' + sub);
          });
        if (pendingNotes.length) {
          throw new Error('Stakeout checklist comments pending '
            + pendingNotes.join(','));
        }
      }
    } finally {
      W.fetch = previousFetch;
    }
    if (A.fgProgressReset) A.fgProgressReset();
    markHost(document.getElementById('spLookupIdHelp'), label);
  }
  async function prepareStakeoutBggn(A, document, sec) {
    A.fgCancelAll('Starting representative BGGN review');
    A.setActiveReport('wa');
    A.setCountyView('');
    var bird = {code:'buggna',name:'Blue-gray Gnatcatcher',
      sci:'Polioptila caerulea',alpha:'BGGN'};
    var historyFixture={};
    historyFixture[bird.sci+'|Washington']={at:Date.now(),v:{
      records:120,years:10,first:2016,last:2025,wide:9000,states:12,
      topState:'',topPct:0}};
    historyFixture['edge|Washington']={at:Date.now(),v:2025};
    localStorage.setItem('ebird_gbif_v1',JSON.stringify(historyFixture));
    var forms=[
      {code:'buggna2',name:'Blue-gray Gnatcatcher (Western)',
        sci:'Polioptila caerulea [obscura Group]',category:'issf',reportAs:'buggna'},
      {code:'buggna1',name:'Blue-gray Gnatcatcher (Eastern)',
        sci:'Polioptila caerulea caerulea',category:'issf',reportAs:'buggna'},
      {code:'buggna3',name:'Blue-gray Gnatcatcher (Cozumel)',
        sci:'Polioptila caerulea cozumelae',category:'issf',reportAs:'buggna'}
    ];
    await preparePersonalFixture(A,window,
      window.__SEED_BIRDLIST__.seenByReport[A.getReportSlug()],[bird].concat(forms));
    var taxonomyRows=[{
      speciesCode:bird.code,comName:bird.name,sciName:bird.sci,category:'species',
      order:'Passeriformes',familySciName:'Polioptilidae',
      familyComName:'Gnatcatchers',taxonOrder:1
    },{
      speciesCode:'bktgna',comName:'Black-tailed Gnatcatcher',
      sciName:'Polioptila melanura',category:'species',order:'Passeriformes',
      familySciName:'Polioptilidae',familyComName:'Gnatcatchers',taxonOrder:5
    },{
      speciesCode:'amerob',comName:'American Robin',sciName:'Turdus migratorius',
      category:'species',order:'Passeriformes',familySciName:'Turdidae',taxonOrder:6
    },{
      speciesCode:'mallar3',comName:'Mallard',sciName:'Anas platyrhynchos',
      category:'species',order:'Anseriformes',familySciName:'Anatidae',taxonOrder:7
    },{
      speciesCode:'bird1',comName:'bird sp.',sciName:'Aves sp.',
      category:'spuh',order:'',familySciName:'',taxonOrder:1000
    },{
      speciesCode:'passer1',comName:'passerine sp.',sciName:'Passeriformes sp.',
      category:'spuh',order:'Passeriformes',familySciName:'',taxonOrder:1001
    },{
      speciesCode:'olwwar1',comName:'old world warbler sp.',
      sciName:'Passeriformes sp. (Old World warbler sp.)',category:'spuh',
      order:'Passeriformes',familySciName:'Sylviidae',
      familyComName:'Sylviid Warblers and Allies',taxonOrder:25380
    },{
      speciesCode:'gnatca1',comName:'gnatcatcher sp.',sciName:'Polioptila sp.',
      category:'spuh',order:'Passeriformes',familySciName:'Polioptilidae',
      familyComName:'Gnatcatchers',taxonOrder:1002
    }];
    forms.forEach(function(form,index) {
      taxonomyRows.push({speciesCode:form.code,comName:form.name,sciName:form.sci,
        category:form.category,reportAs:form.reportAs,order:'Passeriformes',
        familySciName:'Polioptilidae',familyComName:'Gnatcatchers',taxonOrder:2+index});
    });
    A.setSpuhModel(document.defaultView.Spuh.createFromTaxonomy(taxonomyRows));
    var rows = Array.from({length:3},function (_,i) {
      return {speciesCode:bird.code,comName:bird.name,sciName:bird.sci,
        locId:'L-BGGN-REVIEW-'+(i%2),locName:'Representative Snohomish park '+(i%2+1),
        lat:47.8+(i%2)*.01,lng:-122.16,obsDt:mockObservationDate(i+1),
        subId:'S-BGGN-REVIEW-'+i,howMany:1,numSpecies:24+i,durationHrs:.5,
        obsValid:true,obsReviewed:true,__notable:true,locationPrivate:false,
        userDisplayName:'Sample Birder '+(i+1)};
    });
    var profile=A.chaseProfile();
    A.seedChase(profile.slug,{t:Date.now(),rarity:false,
      fetchBaseKey:A.chaseFetchBaseKey(profile),geoNotableKm:window.BirdLogic.geoNotableDistKm(profile),
      speciesCodes:[bird.code],rows:{},cv:{merged:window.BirdLogic.mergeSnapshot([
        {kind:'notable',src:'representative',rows:rows}]).map(function(row) {
          return Object.assign({},row,{__notable:true});
        })}});
    rows.forEach(function(row) {
      A.seedChecklistView(row.subId,{subId:row.subId,userDisplayName:row.userDisplayName,
        obsDt:row.obsDt,numSpecies:row.numSpecies,durationHrs:row.durationHrs,
        obs:[{speciesCode:bird.code,howMany:1}]});
    });
    await fillStakeoutSpecies(A,document,'Representative BGGN Stakeout',2,{
      code:bird.code,name:bird.name,rows:rows});
    await waitFor(function() {
      return document.querySelector('#spLookupEvidenceDetails .stakeoutrarity[data-kind="rare"]');
    },'BGGN rarity evidence',100);
    var appNow=document.defaultView.Date.now;
    document.defaultView.Date.now=function(){return appNow()+120000;};
    A.clearSpeciesLookup();
    await fillStakeoutSpecies(A,document,'Representative saved BGGN Stakeout',2,{
      code:bird.code,name:bird.name,rows:rows,reuseSaved:true});
    await waitFor(function() {
      return /Saved results from 2 minutes ago/.test(
          sec.querySelector('.sectiondoc').getAttribute('data-note')||'')
        && document.querySelector('.stakeoutObservationRecords .megahistory').textContent;
    },'BGGN saved summary and representative history',100);
    fillMapHost(document.getElementById('spLookupMap'),'Representative BGGN recent places');
    var taxonomy=document.getElementById('spLookupTaxonomy');
    var recent=document.getElementById('spLookupRecent');
    var rarity=document.getElementById('spLookupEvidenceDetails');
    var groupButton=document.getElementById('spLookupGroup');
    var notesButton=document.getElementById('spLookupNotes');
    if(groupButton.nextElementSibling!==notesButton)
      throw new Error('F1478 Group must precede Notes in the Stakeout template');
    var groupBox=groupButton.getBoundingClientRect(), notesBox=notesButton.getBoundingClientRect();
    if(groupBox.top>notesBox.top+.5
        || (Math.abs(groupBox.top-notesBox.top)<.5&&groupBox.left>notesBox.left))
      throw new Error('F1478 visual Group/Notes order differs from keyboard order');
    if(taxonomy.hidden || taxonomy.querySelector('h3').textContent!=='Taxonomy'
        || !taxonomy.contains(document.getElementById('spLookupIdHelp'))
        || !(taxonomy.compareDocumentPosition(recent)&Node.DOCUMENT_POSITION_FOLLOWING)
        || rarity.querySelector('h3').textContent!=='Rarity Details')
      throw new Error('F1468/F1469 section content or ordering regressed');
    var recordSection=rarity.querySelector('.stakeoutObservationRecords');
    if(!recordSection || recordSection.querySelector('h3').textContent!=='Observational Records'
        || !recordSection.contains(document.getElementById('spLookupDetailMain'))
        || recordSection.querySelector('#spLookupDetailMain h4, .splookupsaved')
        || !sec.querySelector('.sectiondoc').hidden
        || !recordSection.querySelector('.bcstats') || !recordSection.querySelector('.megahistory'))
      throw new Error('F1473/F1474/F1476 records must retain statistics, history and summary, with saved details in Info');
    var raritySection=rarity.querySelector('.stakeoutRarityDetails');
    if(!raritySection || !raritySection.querySelector('.stakeoutrarity[data-kind="rare"]')
        || !raritySection.querySelector('.megalatest'))
      throw new Error('F1472 rarity cards are not grouped under Rarity Details');
    var variants=taxonomy.querySelector('.stakevariants');
    if(!variants || variants.querySelector('h4')
        || variants.querySelector('thead th').textContent!=='Variant')
      throw new Error('F1480 variants must start with the column headers, not an extra heading');
    if(Array.from(variants.querySelectorAll('thead th')).map(function(cell) {
      return cell.textContent;
    }).join(',')!=='Variant,Code,Link')
      throw new Error('F1486 variants need Variant, Code and Link column headers');
    var variantRows=Array.from(variants.querySelectorAll('tbody tr'));
    if(variantRows.map(function(row) {return row.cells[1].querySelector('code').textContent;}).join(',')
        !=='buggna,buggna1,buggna2,buggna3'
        || variantRows.map(function(row) {return row.cells[0].textContent;}).join(',')
        !=='(Default),Eastern,Western,Cozumel'
        || !variantRows[0].cells[0].querySelector('i')
        || getComputedStyle(variantRows[0].cells[0].querySelector('i')).fontStyle!=='italic')
      throw new Error('F1481/F1485 variant labels, Default italics or code order regressed');
    var defaultWeight=parseFloat(getComputedStyle(variantRows[0].cells[0].querySelector('i')).fontWeight);
    if(defaultWeight!==400
        || variantRows.slice(1).some(function(row) {
          return parseFloat(getComputedStyle(row.cells[0]).fontWeight)<=defaultWeight;
        }) || Array.from(variants.querySelectorAll('thead th')).some(function(cell) {
          return parseFloat(getComputedStyle(cell).fontWeight)<=defaultWeight;
        }))
      throw new Error('F1487 only the italic Default label should lose bold weight');
    if(variantRows.map(function(row) {return row.cells[1].textContent;}).join(',')
        !=='buggna / BGGN,buggna1,buggna2,buggna3')
      throw new Error('F1483 only the default code cell adds the existing abbreviation');
    var hierarchy=taxonomy.querySelector('.spuhhierarchy');
    if(hierarchy.querySelector('h4')
        || hierarchy.firstElementChild!==hierarchy.querySelector('.spuhpathsentence')
        || hierarchy.querySelector('.spuhpathsentence > strong'))
      throw new Error('F1490 the hierarchy must not have a separate or inline heading');
    var hierarchyPath=hierarchy.querySelector('.spuhpathsentence');
    if(hierarchyPath.querySelector('br')
        || !hierarchyPath.firstElementChild.matches('.spuhcompactlevel'))
      throw new Error('F1490 hierarchy steps must wrap naturally without forced line breaks');
    ['buggna','buggna2','buggna1','buggna3'].forEach(function(code) {
      var link=variants.querySelector('a[href="https://ebird.org/species/'+code+'"]');
      if(!link || link.dataset.href!==link.getAttribute('href') || link.hasAttribute('data-sp'))
        throw new Error('F1470 exact-form eBird link missing: '+code);
      if(link.closest('tr').cells.length!==3
          || link.closest('tr').cells[1].querySelector('code').textContent!==code)
        throw new Error('F1477 variants table columns regressed: '+code);
    });
    var hero=document.querySelector('#spLookupResults .bchero');
    hero=isolateFixturePhotoSlot(hero);
    var photo=document.createElement('img');
    photo.className='birdpic';photo.alt=bird.name;
    photo.src=fixtureIconPath(bird.code,BIRD_ICON_EXT);hero.appendChild(photo);
    await decodeFixtureImage(photo,fixtureIconPath(bird.code,BIRD_ICON_EXT));
    window.BirdIcons.fitHeroFrame(hero,photo);
    var loadBar=document.getElementById('loadBar');
    if(loadBar)loadBar.style.setProperty('display','none','important');
    await new Promise(function(resolve) {requestAnimationFrame(function() {
      requestAnimationFrame(resolve);
    });});
    if(Math.abs(hierarchyPath.getBoundingClientRect().top
        -taxonomy.querySelector(':scope > h3').getBoundingClientRect().bottom)>1)
      throw new Error('F1490 extra vertical space remains between Taxonomy and its hierarchy');
    for(var node of sec.querySelectorAll('#spLookupTaxonomy, #spLookupTaxonomy h3, '
        +'#spLookupSortRow, #spLookupGroup, #spLookupNotes, '
        +'#spLookupTaxonomy .spuhpathchip, '
        +'#spLookupDetailMain .splookupsummary, '
        +'#spLookupRecent > h3, #spLookupRarityHeading, #spLookupRecordsHeading, .stakeoutrarity, '
        +'.stakevariants, .stakevariantstable')) {
      var box=node.getBoundingClientRect();
      if(!box.width || box.left<-.5 || box.right>window.innerWidth+.5
          || (!node.classList.contains('stakevariantstable')
            && node.scrollWidth>node.clientWidth+1))
        throw new Error('BGGN section geometry overflow: '+node.tagName+'#'+node.id
          +'.'+node.className+' '+JSON.stringify({box:box.toJSON(),
            scroll:node.scrollWidth,client:node.clientWidth,
            descendants:Array.from(node.querySelectorAll('*')).filter(function(child) {
              return child.getBoundingClientRect().right>box.right+1;
            }).map(function(child) {
              return {tag:child.tagName,cls:child.className,text:child.textContent.slice(0,60),
                box:child.getBoundingClientRect().toJSON(),
                whiteSpace:getComputedStyle(child).whiteSpace};
            })}));
    }
    for(var cell of variants.querySelectorAll('th, td')) {
      if(cell.scrollWidth>cell.clientWidth+1)
        throw new Error('F1477 variant cell text overflow: '+cell.textContent);
    }
    for(var link of variants.querySelectorAll('tbody a')) {
      if(getComputedStyle(link).textDecorationLine.indexOf('underline')===-1)
        throw new Error('F1477 variant eBird links must be underlined');
      var icon=link.querySelector(':scope > svg.qricon');
      if(!icon || icon.getAttribute('aria-hidden')!=='true'
          || link.firstElementChild!==icon || icon.nextElementSibling.textContent!=='eBird')
        throw new Error('F1484 variant links need the decorative icon before the label');
      var iconBox=icon.getBoundingClientRect(), labelBox=icon.nextElementSibling.getBoundingClientRect();
      if(!iconBox.width || !iconBox.height || getComputedStyle(icon).visibility!=='visible'
          || iconBox.right>labelBox.left+.5)
        throw new Error('F1484 external-link icon is hidden or not before the label');
    }
    var tableScroll=variants.querySelector('.stakevariantstable');
    if(tableScroll.scrollWidth>tableScroll.clientWidth+1) {
      tableScroll.scrollLeft=tableScroll.scrollWidth-tableScroll.clientWidth;
      var lastLink=variants.querySelector('tbody tr:last-child td:last-child a');
      var linkBox=lastLink.getBoundingClientRect(), scrollBox=tableScroll.getBoundingClientRect();
      if(linkBox.left<scrollBox.left-.5 || linkBox.right>scrollBox.right+.5)
        throw new Error('F1477 narrow table cannot reveal the eBird links');
      tableScroll.scrollLeft=0;
    }
    var chipProbe=document.createElement('p');
    chipProbe.className='spuhpathsentence';
    chipProbe.innerHTML='<span class="spuhcompactlevel">'
      +'<button class="spuhtaxlink spuhpathchip">bird sp.</button></span>';
    document.body.appendChild(chipProbe);
    var normalChip=chipProbe.querySelector('button');
    var largeChip=hierarchy.querySelector('button.spuhpathchip');
    var normalStyle=getComputedStyle(normalChip), largeStyle=getComputedStyle(largeChip);
    if(parseFloat(largeStyle.borderTopLeftRadius)<=0)
      throw new Error('F1479 hierarchy chips must retain rounded corners');
    for(var property of ['borderTopStyle','borderTopWidth','borderTopColor',
        'borderTopLeftRadius','color','backgroundColor','fontWeight']) {
      if(largeStyle[property]!==normalStyle[property])
        throw new Error('F1479 hierarchy chip differs from its existing style: '
          +property+' '+largeStyle[property]+' vs '+normalStyle[property]);
    }
    var limitedProbe=document.createElement('button');
    limitedProbe.className='spuhtaxlink spuhpathchip limited';
    normalChip.parentElement.appendChild(limitedProbe);
    var limitedProbeStyle=getComputedStyle(limitedProbe);
    for(var chip of hierarchy.querySelectorAll('.spuhpathchip')) {
      var chipStyle=getComputedStyle(chip);
      var insetStyle=chip.classList.contains('limited')?limitedProbeStyle:normalStyle;
      if(chipStyle.paddingTop!==insetStyle.paddingTop
          || chipStyle.paddingRight!==insetStyle.paddingRight
          || parseFloat(chipStyle.marginTop)!==0 || parseFloat(chipStyle.marginLeft)!==0)
        throw new Error('F1504 hierarchy spacing belongs to the aligned level grid: '
          +JSON.stringify({name:chip.textContent,paddingTop:chipStyle.paddingTop,
            paddingRight:chipStyle.paddingRight,expectedTop:insetStyle.paddingTop,
            expectedRight:insetStyle.paddingRight,marginTop:chipStyle.marginTop,
            marginLeft:chipStyle.marginLeft,height:chip.getBoundingClientRect().height,
            scale:getComputedStyle(document.documentElement).getPropertyValue('--s')}));
      if(chipStyle.minHeight!==insetStyle.minHeight)
        throw new Error('F1489 hierarchy chips must retain the content-sized minimum height: '
          +chip.textContent+' '+chipStyle.minHeight+' vs '+insetStyle.minHeight);
      var contentProbe=chip.cloneNode(true);
      // Absolute probes can have a different containing block; pin the outer width.
      contentProbe.style.cssText='position:absolute;visibility:hidden;height:auto;min-height:0;max-width:none;box-sizing:border-box;width:'
        +chip.getBoundingClientRect().width+'px';
      chip.parentElement.appendChild(contentProbe);
      var contentHeight=contentProbe.getBoundingClientRect().height;
      var contentWidth=contentProbe.getBoundingClientRect().width;
      contentProbe.remove();
      if(Math.abs(chip.getBoundingClientRect().height-contentHeight)>.5)
        throw new Error('F1489 hierarchy chip height must follow its content, not a fixed target: '
          +JSON.stringify({name:chip.textContent,height:chip.getBoundingClientRect().height,
            expected:contentHeight,width:chip.getBoundingClientRect().width,
            boxSizing:chipStyle.boxSizing,maxWidth:chipStyle.maxWidth,
            probeWidth:contentWidth}));
    }
    var selectedStyle=getComputedStyle(hierarchy.querySelector('.spuhpathselected'));
    if(selectedStyle.borderTopStyle!=='double'
        || parseFloat(selectedStyle.borderTopWidth)<=parseFloat(largeStyle.borderTopWidth)
        || selectedStyle.borderTopLeftRadius!==largeStyle.borderTopLeftRadius)
      throw new Error('F1479 selected hierarchy chip lost its rounded double border');
    if(hierarchy.querySelector('.spuhpathchip[data-spuh="olwwar1"]'))
      throw new Error('F1668 bounded Old World warbler must not be a proven species ancestor');
    if(parseFloat(getComputedStyle(largeChip).fontSize)
        <=parseFloat(getComputedStyle(normalChip).fontSize)
        || largeChip.getBoundingClientRect().height<=normalChip.getBoundingClientRect().height)
      throw new Error('F1471 Stakeout hierarchy controls are not larger than compact controls');
    chipProbe.remove();
    var warning=document.createElement('p');
    warning.className='status';
    warning.textContent='REPRESENTATIVE STUB DATA - layout preview, not current sightings.';
    sec.insertBefore(warning,document.getElementById('spLookupResults'));
    markHost(sec,'Blue-gray Gnatcatcher - representative reports, not live sightings');
    sec.dataset.mockAt='spLookupBtn';sec.dataset.mockReady='true';
    return true;
  }
  async function prepareF389Stakeout(A, document, sec, mode) {
    ensureMockStyle(document);
    fixtureBefore('spLookupBtn', A, document);
    A.setActiveReport('hi');
    localStorage.setItem(A.homeKey('lat'), '19.92222');
    localStorage.setItem(A.homeKey('lng'), '-155.88404');
    localStorage.setItem(A.homeKey('place'), 'Kawaihae, Hawaiʻi');
    A.setSpeciesLookupSort(mode);
    fixtureStatus(sec, mode === 'dist'
      ? 'Stakeout bird complete regional evidence'
      : 'Stakeout bird physically reachable evidence');
    await fillStakeoutSpecies(A, document, 'White-tailed Tropicbird evidence', 4, {
      region: 'US-HI',
      code: 'whttro',
      name: 'White-tailed Tropicbird',
      rows: [
        { speciesCode: 'whttro', comName: 'White-tailed Tropicbird',
          locId: 'L-BIG-ISLAND', locName: 'Kaloko-Honokōhau NHP',
          subnational2Code: 'US-HI-001', lat: 19.674, lng: -156.030,
          obsDt: '2026-09-13 08:00', howMany: 2, subId: 'S-LAND',
          obsValid: true },
        { speciesCode: 'whttro', comName: 'White-tailed Tropicbird',
          locId: 'L-CAPTAIN', locName: 'Captain Zodiac pelagic—C',
          subnational2Code: 'US-HI-001', lat: 19.750, lng: -156.050,
          obsDt: '2026-09-13 07:30', howMany: 4, subId: 'S-PELAGIC',
          obsValid: true },
        { speciesCode: 'whttro', comName: 'White-tailed Tropicbird',
          locId: 'L77149042', locName: 'North Pacific Ocean',
          subnational2Code: 'US-HI-001', lat: 19.6249, lng: -156.3120,
          obsDt: '2026-09-13 07:00', howMany: 3, subId: 'S-OCEAN',
          obsValid: true },
        { speciesCode: 'whttro', comName: 'White-tailed Tropicbird',
          locId: 'L-KAUAI', locName: 'Kauaʻi North Shore',
          subnational2Code: 'US-HI-007', lat: 22.225, lng: -159.490,
          obsDt: '2026-09-13 06:30', howMany: 1, subId: 'S-KAUAI',
          obsValid: true }
      ]
    });
    var text = document.getElementById('spLookupRecent').textContent;
    if (mode === 'date') {
      if (!/Kaloko-Honokōhau/.test(text)
          || /Captain Zodiac|North Pacific Ocean|Kauaʻi/.test(text)) {
        throw new Error('Reachable did not isolate the Big Island land hotspot');
      }
    } else if (!/Kaloko-Honokōhau/.test(text)
        || !/Captain Zodiac/.test(text)
        || !/North Pacific Ocean/.test(text)
        || !/Kauaʻi/.test(text)) {
      throw new Error('Distance did not preserve all regional evidence');
    }
    if (A.fgProgressReset) A.fgProgressReset();
    markHost(document.getElementById('sec-spLookupBtn'),
      mode === 'dist' ? 'All regional evidence' : 'Physically reachable evidence');
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  function megaFixture(code, name, sci) {
    var f = JSON.parse(JSON.stringify(MEGA_STAKEOUT));
    function convert(row) {
      row.speciesCode = code;
      row.comName = name;
      if (row.sciName) row.sciName = sci;
      return row;
    }
    f.species = { code: code, name: name, sciName: sci };
    f.alertRows = f.alertRows.map(convert);
    f.stateRows = f.stateRows.map(convert);
    f.wideRows = f.wideRows.map(convert);
    f.finderChecklist.obs = f.finderChecklist.obs.map(convert);
    return f;
  }
  async function seedMegaFixture(A, f) {
    localStorage.setItem('ebird_aba_sid', f.sid);
    var gbif = {};
    gbif[f.species.sciName + '|Washington'] = {
      at: Date.now(),
      v: {
        records: f.gbif.records, years: f.gbif.years,
        first: f.gbif.first, last: f.gbif.last,
        wide: f.gbif.wide, states: f.gbif.states,
        topState: f.gbif.topState, topPct: f.gbif.topPct
      }
    };
    gbif['edge|Washington'] = { at: Date.now(), v: f.gbif.edge };
    localStorage.setItem('ebird_gbif_v1', JSON.stringify(gbif));
    var wiki = {};
    wiki[f.species.name] = {
      title: f.species.name,
      extract: f.wikipedia.extract.replace(/white wagtail/ig,
        f.species.name.toLowerCase())
    };
    localStorage.setItem('ebird_birdinfo_v2', JSON.stringify(wiki));
    await A.abaArchiveAdd(f.region, [f.sentinelArchiveRow].concat(f.stateRows));
  }
  async function fillMegaIndex(A, document, label, code, name, sci) {
    var f = megaFixture(code || 'nazboo1', name || 'Nazca Booby', sci || 'Sula granti');
    var second = megaFixture('solsan', 'Solitary Sandpiper', 'Tringa solitaria');
    second.alertRows.concat(second.stateRows, second.wideRows).forEach(function (row) {
      row.obsDt = '2026-09-02 12:00';
      row.lat = 47.66;
      row.lng = -122.12;
    });
    var alertRows = f.alertRows.concat(second.alertRows);
    var url = 'https://ebird.org/alert/summary?sid=' + f.sid;
    var meta = {
      reportSlug: f.reportSlug, region: f.region, sid: f.sid, scope: f.scope,
      wideRowsByCode: (function () {
        var out = {};
        out[f.species.code] = f.wideRows;
        out[second.species.code] = second.wideRows;
        return out;
      }())
    };
    localStorage.removeItem(A.ABA_ARCHIVE_KEY);
    await seedMegaFixture(A, f);
    await A.abaArchiveAdd(f.region, second.stateRows);
    A.setAbaSort('date');
    localStorage.setItem('ebird_mega_view_v1', 'list');
    function repaint() {
      A.renderAbaAlert(alertRows, url, true, false, meta, repaint);
      markHost(document.getElementById('abaResults'), label);
    }
    repaint();
    return f;
  }
  function fillRankingHost(host, label) {
    host.innerHTML = '<div class="ranktable mockfixture">'
      + '<div class="rankrow rankhdr"><span class="rk">#</span>'
      + '<span class="who">Birder</span><span class="mv"></span>'
      + '<span class="n">Species</span></div>'
      + '<div class="rankrow"><span class="rk">1</span>'
      + '<span class="who"><span class="wholine">Ada Lovelace</span></span>'
      + '<span class="mv up">▲ 3</span><span class="n">1,204</span></div>'
      + '<div class="rankrow rankme"><span class="rk">182</span>'
      + '<span class="who"><span class="wholine">Sample Birder '
      + '<span class="star">you</span></span></span>'
      + '<span class="mv">—</span><span class="n">209</span></div></div>';
    markHost(host, label);
  }
  function fillMapHost(map, label) {
    if (!map) return;
    map.innerHTML = '<div class="mockmap">MAP FIXTURE · ' + label
      + '<br><span>① near · ② farther</span></div>';
    map.setAttribute('data-mock-map', 'true');
  }
  function fillWeather(document, host, label) {
    var sun = document.getElementById('wxSun');
    var tides = document.getElementById('wxTides');
    if (sun) sun.innerHTML = '<div class="mockrow"><b>☀ Sunrise 6:31 AM</b>'
      + 'Civil light begins 5:58 AM · sunset 7:42 PM</div>';
    if (tides) tides.innerHTML = '<table class="wxtable"><caption>'
      + 'Representative tide windows</caption><tbody>'
      + '<tr><th scope="row">8:10 AM</th><td>⬆ Rising tide</td><td>3.2 ft</td></tr>'
      + '<tr><th scope="row">10:35 AM</th><td>High tide</td><td>8.7 ft</td></tr>'
      + '</tbody></table>';
    host.innerHTML = '<div class="mockfixture"><div class="mockrow">'
      + '<b>63°F · light southwest wind</b>'
      + 'GOOD WINDOW · daylight and incoming tide overlap</div></div>';
    markHost(host, label);
  }
  function fillBirdcast(host, label, A) {
    localStorage.setItem(A.firstYearKey('US-WA', 2026), JSON.stringify({
      day: A.todayStr(), region: 'US-WA', year: 2026, declared: 1,
      rows: [{
        code: 'comnig', name: 'Common Nighthawk', sci: 'Chordeiles minor',
        count: 1, sensitive: false, date: '2026-09-08',
        observedAt: '2026-09-08 19:10', subId: 'S-MIGRATION-ARRIVAL',
        observer: 'Sample Birder', locId: 'L-MIGRATION-ARRIVAL',
        locName: 'Union Bay Natural Area', county: 'King', isPrivate: false
      }]
    }));
    localStorage.setItem(A.migKey(), JSON.stringify({
      samples: {
        'wa|2024-09-11': ['amecro'],
        'wa|2025-09-10': ['amecro'],
        'wa|2024-09-18': ['semsan'],
        'wa|2025-09-17': ['semsan']
      },
      names: {
        amecro: 'American Crow',
        semsan: 'Semipalmated Sandpiper'
      },
      updated: '2026-09-09T12:00:00Z'
    }));
    var snapshot = {
      fetchedAt: Date.now(),
      forecast: { level: 'High', date: A.todayStr(),
        traffic: 8200, trafficMin: 8000, trafficMax: null },
      count: {
        birds: 1825700,
        label: 'Birds crossed King County last night (est.)',
        high: true,
        countyLabel: 'King County',
        dateRange: '9/27-28'
      },
      migrants: [
        { name: 'Swainson’s Thrush', speciesCode: 'swathr' },
        { name: 'Western Tanager', speciesCode: 'westan' },
        { name: 'Orange-crowned Warbler', speciesCode: 'orcwar' },
        { name: 'Black-throated Gray Warbler', speciesCode: 'btywar' },
        { name: 'Western Sandpiper', speciesCode: 'wessan' },
        { name: 'Evening Grosbeak', speciesCode: 'evegro' }
      ],
      forecastError: '',
      countError: '',
      migrantsError: ''
    };
    A.setBirdcastSnapshot(snapshot);
    A.renderBirdcast(new Date('2026-09-09T19:00:00Z'), snapshot);
    var note = host.ownerDocument.createElement('div');
    note.className = 'mocklabel';
    note.textContent = 'REPRESENTATIVE BIRDCAST DATA · ' + label;
    host.insertBefore(note, host.firstChild);
    markHost(host, label);
  }
  function prepareF629Nightly(A, document, sec) {
    var host = document.getElementById('bcBody');
    fillBirdcast(host, 'F629 REVIEW', A);
    if (host.querySelectorAll('.migration-list > li .thumb').length < 8) {
      throw new Error('merged migration feeds did not use shared small species cards');
    }
    if (!/OBSERVED/.test(host.textContent)
        || !/Expected aloft tonight/.test(host.textContent)
        || !/Departing soon|Last chance/.test(host.textContent)) {
      throw new Error('merged Migration mockup lost an evidence lane');
    }
    if (host.querySelectorAll('.birdcast-destination').length !== 6) {
      throw new Error('BirdCast destinations did not render');
    }
    sec.dataset.mockAt = 'bcBody';
    sec.dataset.mockReady = 'true';
    markHost(host, 'F629 REVIEW');
    return true;
  }
  async function prepareF629BirdGen(A, document, sec) {
    localStorage.setItem(A.homeKey('place'), 'Test Home');
    fixtureBefore('surgeBtn', A, document);
    var spec = ${JSON.stringify(STUB_SPEC.surgeBtn)};
    await fixturePrepare('surgeBtn', spec, A, document, sec);
    var feed = document.getElementById('surgeFeed');
    var migration = feed
      ? Array.from(feed.querySelectorAll('[data-alert-kind="migration"]')) : [];
    if (migration.length !== 2) {
      throw new Error('Bird Gen did not render two qualifying migration alerts');
    }
    var titles = migration.map(function (row) {
      return row.querySelector('.surgealerttitle a').textContent.trim();
    });
    if (titles[0] !== 'High migration tonight'
        || titles[1] !== '1.8M migration last night') {
      throw new Error('Bird Gen migration titles changed: ' + titles.join(' | '));
    }
    var sources = migration.map(function (row) {
      return row.querySelector('.ntext > .sub').textContent.trim();
    });
    if (sources[0] !== 'King County Birdcast Alert · 9/28-29'
        || sources[1] !== 'King County Birdcast Alert · 9/27-28') {
      throw new Error('Bird Gen migration source dates changed: ' + sources.join(' | '));
    }
    var completedAge = migration[1].querySelector('.surgeage').textContent.trim();
    if (!/^\d+(?:hr|d) ago$/.test(completedAge)) {
      throw new Error('Completed BirdCast night has no compact relative age: ' + completedAge);
    }
    var review = document.createElement('div');
    review.className = 'mocklabel';
    review.textContent =
      'REVIEW STATE · both alerts qualify; Low and Medium forecasts stay out of Bird Gen';
    feed.parentNode.insertBefore(review, feed);
    sec.dataset.mockAt = 'surgeBtn';
    sec.dataset.mockReady = 'true';
    markHost(document.getElementById('surgeResults'), 'F629 REVIEW');
    return true;
  }
  function fillHelp(host, label) {
    host.innerHTML = '<div class="mockfixture">'
      + '<div class="mocklabel">REPRESENTATIVE STUB DATA · ' + label + '</div>'
      + '<details class="helpitem" open><summary><span class="helpglyph">🔔</span>'
      + '<span class="helpname">Bird gen</span>'
      + '<span class="helpone">Fresh bird news in one ranked feed</span></summary>'
      + '<div class="helpdoc"><p><b>Reads:</b> recent alerts, leaderboard and hotspot activity.</p>'
      + '<p><b>Limit:</b> incomplete sources are labelled rather than treated as empty.</p>'
      + '</div></details><details class="helpitem"><summary>'
      + '<span class="helpglyph">🦅</span><span class="helpname">Target Birds</span>'
      + '<span class="helpone">Birds you still need</span>'
      + '</summary></details></div>';
    markHost(host, label);
  }
  function fixtureBefore(at, A, document) {
    if (at === 'cklBtn') {
      A.seedEbirdCache('ref/taxonomy/ebird?fmt=json&locale=en&species=bohwax%2Clobcur&version=2025.0',[
        {speciesCode:'bohwax',comName:'Bohemian Waxwing',category:'species'},
        {speciesCode:'lobcur',comName:'Long-billed Curlew',category:'species'}
      ]);
      var day = A.todayStr(), home = A.getHome();
      var lists = ['Marymoor Park--Audubon Bird Loop', 'Union Bay Natural Area'].map(function (name, index) {
        var subId = 'S-APPROVED-' + index;
        A.seedChecklistView(subId, {obs:[
          {speciesCode:'bohwax',comName:'Bohemian Waxwing',howMany:4},
          {speciesCode:'lobcur',comName:'Long-billed Curlew',howMany:2}
        ]});
        return {subId:subId,locId:'L-APPROVED-'+index,isoObsDate:day+' 08:30',
          userDisplayName:'Representative birder',numSpecies:42-index,
          loc:{name:name,isHotspot:true,latitude:home.lat+.01*index,longitude:home.lng}};
      });
      window.BirdLogic.planConvoyFeeds(A.getReport()).forEach(function (feed) {
        A.seedEbirdCache(window.BirdLogic.requestUrl(feed),lists);
      });
    }
    if (at === 'spLookupBtn') {
      A.setSpuhModel(document.defaultView.Spuh.createFromTaxonomy(window.FIX.spuhRows));
      if (A.setSpuhRandom) A.setSpuhRandom(function () { return 0; });
    }
    if (at === 'surgeBtn') {
      A.setBirdcastSnapshot({
        fetchedAt: Date.now(),
        forecast: { level: 'High', date: A.todayStr(),
          traffic: 8200, trafficMin: 8000, trafficMax: null },
        count: {
          birds: 1825700,
          label: 'Birds crossed King County last night (est.)',
          high: true,
          countyLabel: 'King County',
          dateRange: '9/27-28'
        },
        forecastError: '',
        countError: ''
      });
      var speciesSeed = localStorage.getItem('ebird_species_v2:US-WA');
      if (speciesSeed) {
        localStorage.setItem('ebird_species_v2:' + A.getObsRegion(), speciesSeed);
      }
      localStorage.setItem('ebird_aba_archive_v1', JSON.stringify({
        'US-WA': {
          'nazboo1|S386937523': {
            speciesCode: 'nazboo1', comName: 'Nazca Booby',
            obsDt: '2026-08-25 15:00', locName: 'Smith Island',
            locId: 'L7706326', subId: 'S386937523',
            lat: 48.318233, lng: -122.8410187, howMany: 3
          },
          'nazboo1|S388997009': {
            speciesCode: 'nazboo1', comName: 'Nazca Booby',
            obsDt: '2026-09-01 17:50', locName: 'Smith Island',
            locId: 'L7706326', subId: 'S388997009',
            lat: 48.318233, lng: -122.8410187, howMany: 1
          },
          'ruff|S364231306': {
            speciesCode: 'ruff', comName: 'Ruff',
            obsDt: '2026-06-27 15:39', locName: 'Boe Road',
            locId: 'L4983233', subId: 'S364231306',
            lat: 48.2104382, lng: -122.3513031
          },
          'ruff|S387190304': {
            speciesCode: 'ruff', comName: 'Ruff',
            obsDt: '2026-08-26 12:37', locName: 'Hoquiam STP',
            locId: 'L264861', subId: 'S387190304',
            lat: 46.9732093, lng: -123.9165354
          },
          'ruff|S387782679': {
            speciesCode: 'ruff', comName: 'Ruff',
            obsDt: '2026-08-28 15:50', locName: 'Hoquiam STP',
            locId: 'L264861', subId: 'S387782679',
            lat: 46.9732093, lng: -123.9165354
          }
        }
      }));
      localStorage.setItem('ebird_mega_snapshot_v1', JSON.stringify({
        at: Date.now(), region: 'US-WA', sid: 'SN10489',
        membershipVersion: 2,
        rows: [
          { speciesCode: 'nazboo1', comName: 'Nazca Booby',
            obsDt: '2026-09-01 17:50', locName: 'Smith Island',
            locId: 'L7706326', subId: 'S388997009',
            lat: 48.318233, lng: -122.8410187, howMany: 1 },
          { speciesCode: 'ruff', comName: 'Ruff',
            obsDt: '2026-08-28 15:50', locName: 'Hoquiam STP',
            locId: 'L264861', subId: 'S387782679',
            lat: 46.9732093, lng: -123.9165354 }
        ]
      }));
    }
  }
  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }
  async function fillFixturePhotos(host, document) {
    await Promise.all([].map.call(host.querySelectorAll('.thumb[data-code]'), async function (slot) {
      var code = slot.getAttribute('data-code');
      var source = fixtureIconPath(code, BIRD_ICON_EXT);
      var img = slot.querySelector('img.birdpic');
      var needsSource = fixtureImageNeedsRefresh(img, source, document.baseURI);
      if (!img || img.classList.contains('isfallback') || needsSource
          || !img.complete || !img.naturalWidth) {
        slot = isolateFixturePhotoSlot(slot);
        img = document.createElement('img');
        img.className = 'birdpic';
        slot.replaceChildren(img);
        needsSource = true;
      }
      img.alt = slot.getAttribute('data-bird') || '';
      var lifecycle = [];
      img.addEventListener('load', function () {
        lifecycle.push('load(width=' + img.naturalWidth + ')');
      });
      img.addEventListener('error', function () {
        lifecycle.push('error(width=' + img.naturalWidth + ')');
      });
      if (needsSource) img.src = await fixturePhotoSource(source);
      try {
        await decodeFixtureImage(img, source, fixturePhotoSource);
        slot.classList.remove('nopic');
      } catch (error) {
        var resources = window.performance.getEntriesByName(img.currentSrc || img.src)
          .map(function (entry) {
            return {
              transferSize: entry.transferSize,
              encodedBodySize: entry.encodedBodySize,
              decodedBodySize: entry.decodedBodySize,
              duration: entry.duration
            };
          });
        throw new Error('Fixture photo could not decode: ' + img.src
          + ' (complete=' + img.complete + ', width=' + img.naturalWidth
          + ', connected=' + img.isConnected
          + ', activeDocument=' + !!(img.ownerDocument.defaultView
            && img.ownerDocument.defaultView.document === img.ownerDocument)
          + ', ownerUrl=' + img.ownerDocument.URL
          + ', documentState=' + document.readyState + ', lifecycle=' + lifecycle.join(',')
          + ', resources=' + JSON.stringify(resources)
          + ', decode=' + (error.name || 'Error') + ': ' + error.message
          + ', slot=' + slot.innerHTML + ')',
          { cause: error });
      }
    }));
  }
  async function prepareTwitches(A, document, sec, grouped) {
    await preparePersonalFixture(A, document.defaultView,
      window.__SEED_BIRDLIST__.seenByReport.wa, WA_SEEN_STUB.birds);
    var profile = A.chaseProfile();
    var twitchRows = [
        { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
          sciName: 'Calidris acuminata', locName: 'Marymoor Park--Audubon Bird Loop',
          locId: 'L2', lat: 47.658, lng: -122.118, howMany: 2,
          obsDt: mockObservationDate(2), subId: 'S-TWITCH-1',
          userDisplayName: 'Representative observer', obsReviewed: false, obsValid: false },
        { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
          sciName: 'Calidris acuminata', locName: 'Discovery Park',
          locId: 'L3', lat: 47.66, lng: -122.42, howMany: 1,
          obsDt: mockObservationDate(4), subId: 'S-TWITCH-2',
          userDisplayName: 'Representative observer', obsReviewed: false, obsValid: false },
        { speciesCode: 'solsan', comName: 'Solitary Sandpiper',
          sciName: 'Tringa solitaria', locName: 'Union Bay Natural Area',
          locId: 'L4', lat: 47.65, lng: -122.29, howMany: 3,
          obsDt: mockObservationDate(11), subId: 'S-TWITCH-3',
          userDisplayName: 'Representative observer', obsReviewed: true }
    ];
    twitchRows.forEach(function (row) {
      row.subnational1Code='US-WA';row.subnational2Code='US-WA-033';
    });
    var acquiredAt = Date.now(), feedRows = {}, feedStates = {}, feedTimes = {};
    document.defaultView.BirdLogic.planFeeds(profile).filter(function (feed) {
      return feed.kind === 'notable';
    }).forEach(function (feed, index) {
      feedRows[feed.file] = index === 0 ? twitchRows : [];
      feedStates[feed.file] = 'ok';
      feedTimes[feed.file] = acquiredAt;
    });
    A.seedChase(profile.slug, {
      t: acquiredAt, rarity: false, fetchBaseKey: A.chaseFetchBaseKey(profile),
      geoNotableKm: document.defaultView.BirdLogic.geoNotableDistKm(profile),
      speciesCodes: ['shtsan', 'solsan'],
      rows: feedRows, feedStates: feedStates, feedTimes: feedTimes
    });
    A.seedEbirdCache('data/obs/US-WA/recent/notable?back='
      + document.defaultView.BirdLogic.CONST.FETCH_BACK + '&detail=full&maxResults=10000', twitchRows);
    (profile.counties || []).forEach(function (county) {
      A.seedEbirdCache('data/obs/'+county.code+'/recent/notable?back='
        +document.defaultView.BirdLogic.CONST.FETCH_BACK+'&detail=full&maxResults=10000',
        twitchRows.filter(function (row) {return row.subnational2Code===county.code;}));
    });
    twitchRows.forEach(function (row) {
      A.seedEbirdCache('product/checklist/view/' + row.subId, Object.assign({}, row, {
        comments: 'Representative checklist evidence.', obs: [row]
      }));
    });
    await Promise.all(twitchRows.map(function (row) { return A.checklistView(row.subId); }));
    localStorage.setItem('ebird_rarity_filters_v1', JSON.stringify({year:'all',distance:'near'}));
    localStorage.setItem('ebird_twitch_view_v1', grouped ? 'grouped' : 'list');
    await A.refresh();
    await waitFor(function () { return document.querySelector('#results > li'); },
      'production Twitches cards');
    await A.hydrateChecklistEvidence(document.getElementById('results'));
    await fillFixturePhotos(document.getElementById('results'), document);
    markHost(document.getElementById('results'), 'REPRESENTATIVE STUB DATA');
    sec.dataset.mockAt = 'refreshBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  async function waitFor(find, label, attempts) {
    attempts = attempts || 50;
    for (var i = 0; i < attempts; i++) {
      var found = find();
      if (found) return found;
      await wait(20);
    }
    throw new Error('fixture timed out waiting for ' + label);
  }
  async function fixturePrepare(at, spec, A, document, sec, renderScale) {
    ensureMockStyle(document);
    renderScale = Number(document.defaultView.getComputedStyle(
      document.documentElement).getPropertyValue('--s'));
    if (!isFinite(renderScale) || renderScale <= 0) {
      throw new Error('Fixture has no valid app display scale');
    }
    if (Date.now() !== MOCK_NOW) throw new Error('Release mock clock is not frozen');
    if (A.progressEnd) A.progressEnd();
    if (!spec || !spec.kind || !spec.host) throw new Error('no fixture spec for ' + at);
    delete sec.dataset.mockReady;
    delete sec.dataset.mockStatic;
    sec.dataset.mockAt = at;
    var label = (sec._label || at).replace(/^\\S+\\s+/, '');
    var host = document.getElementById(spec.host);
    if (!host || (host !== sec && !sec.contains(host))) {
      throw new Error('fixture host ' + spec.host + ' is not inside ' + at);
    }
    host.removeAttribute('data-mock-data');
    fixtureStatus(sec, label);
    if (spec.kind === 'static') {
      if (A.fgProgressReset) A.fgProgressReset();
      if (A.LOADERS[at] && typeof A.LOADERS[at].fn === 'function') {
        await A.LOADERS[at].fn();
      }
      sec.dataset.mockReady = 'true';
      sec.dataset.mockStatic = 'true';
      return true;
    }
    if (!spec.preserveHost) host.innerHTML = '';
    if (at === 'spuhReportBtn') {
      A.cancelStalledWork();
      var previousModel=A.spuhModel(), home=A.getHome(),
        now=new Date(Date.now()-3600000),
        stamp=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16).replace('T',' ');
      var publicLoc={locId:'L183000',name:'Synthetic public park',isHotspot:true,
        latitude:home.lat,longitude:home.lng,countryCode:'US',
        subnational1Code:'US-WA',subnational2Code:'US-WA-033'};
      var summaries=['loon','grebes'].map(function (code,i) {return {subId:'S183000'+i,code:code};});
      summaries.forEach(function (row,i) {
        A.seedChecklistView(row.subId,{subId:row.subId,locId:publicLoc.locId,
          obsDt:stamp,subnational1Code:'US-WA',obs:[i===0
            ?{speciesCode:'loon',comments:'Possibly Common Loon or Yellow-billed Loon. The bill looked pale, but the bird dived before I could get a second look.'}
            :{speciesCode:'grebes',comments:'A distant grebe with a long neck. Glare obscured the face, so I could not determine the eye position.',mediaCounts:{P:3}}]});
      });
      A.setSpuhModel(window.Spuh.createFromTaxonomy([
        {speciesCode:'comloo',comName:'Common Loon',sciName:'Gavia immer',category:'species',order:'Gaviiformes'},
        {speciesCode:'yebloo',comName:'Yellow-billed Loon',sciName:'Gavia adamsii',category:'species',order:'Gaviiformes'},
        {speciesCode:'loon',comName:'loon sp.',sciName:'Gavia sp.',category:'spuh',order:'Gaviiformes'},
        {speciesCode:'wesgre',comName:'Western Grebe',sciName:'Aechmophorus occidentalis',category:'species'},
        {speciesCode:'clagre',comName:"Clark's Grebe",sciName:'Aechmophorus clarkii',category:'species'},
        {speciesCode:'grebes',comName:"Western/Clark's Grebe",sciName:'Aechmophorus occidentalis/clarkii',category:'slash'}
      ]));
      var previousFetch=window.fetch;
      window.fetch=function (request,options) {
        if (String(request).includes('tigerweb') || String(request).includes('geo.statcan')) {
          return Promise.resolve(new Response(JSON.stringify({features:String(request).includes('tigerweb')
            ? [{attributes:{GEOID:'53'}}] : []})));
        }
        if (String(request).includes('product/lists/US-WA-033/')) {
          // The gallery clock is frozen, so the next background slot cannot advance.
          A.fgSchedReset(Date.now());
          return Promise.resolve(new Response(JSON.stringify(summaries.map(function (row) {
            return {subId:row.subId,locId:publicLoc.locId,loc:publicLoc,isoObsDate:stamp};
          }))));
        }
        return previousFetch.call(this,request,options);
      };
      try {
        A.fgSchedReset(Date.now());
        A.setCountySeed({'US-WA':{'US-WA-033':{name:'Synthetic county',
          bounds:{minX:home.lng-0.1,maxX:home.lng+0.1,minY:home.lat-0.1,maxY:home.lat+0.1}}}});
        await A.LOADERS.spuhReportBtn.fn();
        if (!summaries.every(function (row) {
          return host.querySelector('.cklid[href="https://ebird.org/checklist/'+row.subId+'"]');
        })) throw new Error('Spuh Field Notes fixture missing dated checklist sources');
        if(host.querySelectorAll('[data-spuh-report-id]').length!==2) {
          throw new Error('Spuh Field Notes fixture did not qualify both comments: '
            +document.getElementById('spuhReportStatus').textContent);
        }
        host.querySelectorAll('details').forEach(function (details) {details.open=true;});
        await waitFor(function () {return host.querySelector('.spuhcandidatecard');},
          'actual possible-bird disclosure');
        markHost(host,label);
      } finally {window.fetch=previousFetch;A.setCountySeed(null);A.setSpuhModel(previousModel);}
    } else if (at === 'cklBtn' || at === 'convoyBtn') {
      await preparePersonalFixture(A, document.defaultView,
        window.__SEED_BIRDLIST__.seenByReport.wa, [
          {code:'bohwax',name:'Bohemian Waxwing',sci:'Bombycilla garrulus',alpha:'BOWA'},
          {code:'lobcur',name:'Long-billed Curlew',sci:'Numenius americanus',alpha:'LBCU'}
        ]);
      var tax = [
        {speciesCode:'bohwax',comName:'Bohemian Waxwing',category:'species'},
        {speciesCode:'lobcur',comName:'Long-billed Curlew',category:'species'}
      ];
      ['bohwax,lobcur','lobcur,bohwax'].forEach(function (codes) {
        A.seedEbirdCache('ref/taxonomy/ebird?fmt=json&locale=en&species='+encodeURIComponent(codes)
          +'&version=2025.0',tax);
      });
      if (at === 'cklBtn') {
        await A.LOADERS.cklBtn.fn();
      } else {
        var day = A.todayStr(), home = A.getHome();
        var stops = ['Marymoor Park--Audubon Bird Loop', 'Union Bay Natural Area'].map(function (name,index) {
          var subId = 'S-CONVOY-APPROVED-'+index;
          A.seedChecklistView(subId,{obs:[
            {speciesCode:'bohwax',comName:'Bohemian Waxwing',howMany:4},
            {speciesCode:'lobcur',comName:'Long-billed Curlew',howMany:2}
          ]});
          return {subId:subId,numSpecies:42-index,obsTime:'08:30',
            loc:{name:name,latitude:home.lat+.01*index,longitude:home.lng}};
        });
        A.renderConvoys([{day:day,members:['fixture-a','fixture-b'],stops:stops}],[]);
        var box = host.querySelector('.convoysppbox');
        await A.loadConvoySpecies(box.dataset.subs,box);
      }
      for (var attempt=0;attempt<200 && !host.querySelector('.hsunseen');attempt++) await wait(25);
      if (!host.querySelector('.hsunseen') || !host.querySelector('.hsseen')) {
        throw new Error(at+' production fixture lost verified unseen/recorded species: '
          +document.getElementById(at === 'cklBtn' ? 'cklStatus' : 'convoyStatus').textContent);
      }
      if (at === 'cklBtn' && (!host.querySelector('.bigdaycard details.hsunseen[open]')
          || document.querySelectorAll('#cklRadius button').length !== 4)) {
        throw new Error('Big days fixture lost production patch cards, disclosure or radius');
      }
      await fillFixturePhotos(host,document);
      markHost(host,label);
    } else if (spec.kind === 'events') {
      if (at === 'massBtn') {
        var flocks = A.massFlockAlerts([
          {speciesCode:'snogoo',comName:'Snow Goose',howMany:1200,
            obsDt:A.todayStr()+' 08:00',subId:'S980001',locId:'L1',
            locName:'Skagit Wildlife Area',lat:48.7,lng:-122.5,subnational1Code:'US-WA'},
          {speciesCode:'brant',comName:'Brant',howMany:650,
            obsDt:A.todayStr()+' 09:00',subId:'S980002',locId:'L2',
            locName:'Semiahmoo Park',lat:48.99,lng:-122.77,subnational1Code:'US-WA'}
        ],{region:'US-WA',singleObservation:true});
        A.renderEventFeed('mass',{state:'partial',rows:flocks,
          coverage:'288 of 289 high-count rows usable; 1 excluded; error details logged.'});
        if(flocks.length!==2 || !/held back/.test(host.textContent)) {
          throw new Error('Mass browsing fixture lost qualifying held-back flocks');
        }
      } else {
        var effectDay=A.todayStr(), prior=new Date(effectDay+'T12:00:00Z');
        prior.setUTCDate(prior.getUTCDate()-1);
        var effectRows=[];
        ['verfly','swaspa'].forEach(function(code,bird){
          [0,1].forEach(function(person){
            effectRows.push({kind:'Rarity',code:code,
              name:bird?'Swamp Sparrow':'Vermilion Flycatcher',
              obsId:'OBS-E-'+bird+person,subId:'S'+(980011+person),
              observer:'Representative birder '+person,
              dateStr:effectDay+' '+(10+person)+':00',
              loc:'Sample Street SE',lat:47,lon:-122});
          });
        });
        effectRows.push(Object.assign({},effectRows[1],{obsId:'OBS-E-support',
          subId:'S980013',observer:'Representative birder 2',dateStr:effectDay+' 12:00'}));
        effectRows.push(Object.assign({},effectRows[0],{obsId:'OBS-E-prior',
          subId:'S980014',dateStr:prior.toISOString().slice(0,10)+' 08:00'}));
        effectRows=A.ppteQualifiedRows(effectRows,effectRows.map(function(row){
          return {speciesCode:row.code,comName:row.name,obsDt:row.dateStr,subnational1Code:'US-WA'};
        }),'US-WA',Date.now());
        var effects=A.ppteEvents(effectRows);
        if(effects.length!==1 || effects[0].anchorSightings!==4) {
          throw new Error('PPTE browsing fixture did not meet unchanged corroboration');
        }
        A.renderEventFeed('ppte',{state:'partial',rows:effects,
          coverage:'One RBA page reaches its row cap; coverage is not exhaustive.'});
      }
      await fillFixturePhotos(host,document);
      markHost(host,label);
    } else if (spec.kind === 'birdgen') {
      await preparePersonalFixture(A, document.defaultView,
        window.__SEED_BIRDLIST__.seenByReport.wa, WA_SEEN_STUB.birds.concat([
          {code:'chclon',name:'Chestnut-collared Longspur',alpha:'CCLO',
            sci:'Calcarius ornatus'},
          {code:'tufpuf',name:'Tufted Puffin',alpha:'TUPU',sci:'Fratercula cirrhata'},
          {code:'amepip',name:'American Pipit',alpha:'AMPI',sci:'Anthus rubescens'}
        ]));
      var reportSeen = A.getReportSeen();
      if (!reportSeen.baisan || reportSeen.amgplo) {
        throw new Error('Washington seen fixture did not reach getReportSeen');
      }
      if (window.__SEED_BIRDLIST__.seenByReport.wa.yearList.length
          !== WA_SEEN_STUB.speciesObserved) {
        throw new Error('Washington year-list fixture total is not 215');
      }
      localStorage.setItem('ebird_hotspots_v2:US-WA', JSON.stringify({
        at: Date.now(),
        rows: [
          { locId: 'LHOT', name: 'Cedar River mouth', lat: 47.49, lng: -122.22 }
        ]
      }));
      A.renderSurge(
        [], [
          { species: 'Common Tern', code: 'comter', alpha: 'COTE',
            birders: [
              { name: 'Mike & MerryLynn Denny', rank: 33, date:'2026-08-30' },
              { name: 'RJ Baltierra', rank: 61, date:'2026-09-02' },
              { name: 'Sample third birder', rank: 62, date:'2026-09-01' },
              { name: 'Sample fourth birder', rank: 63, date:'2026-09-01' },
              { name: 'Sample fifth birder', rank: 64, date:'2026-09-02' }
            ],
            earliest:'2026-08-30',
            latest: '2026-09-02 14:19',
            recent: [
              { obsDt: '2026-09-02 14:19',
                locName: 'Seattle-Winslow Ferry (Kitsap Co.)',
                locId: 'LFERRY', lat: 47.61, lng: -122.43, subId: 'S389100001' }
            ] }
        ], [
          { loc: 'Cedar River mouth', locId: 'LHOT', observers: 8, baseline: 1.6, ratio: 5,
            reason: 'surge', latest: '2026-09-02 15:40',
            eventAt: Date.parse('2026-09-02T15:40:00-07:00') }
        ], [
          { code: 'amgplo', name: 'American Golden-Plover', sightings: 4,
            nPlaces: 4, distMi: 21.9, locName: 'Tulalip Bay',
            locId: 'L802523', lat: 48.0545637, lon: -122.2884498,
            subId: 'S389016661', latestSubId: 'S389016661',
            latestStr: '2026-09-01 17:10',
            latestLocName: 'Tulalip Bay', latestLocId: 'L802523',
            latestLat: 48.0545637, latestLon: -122.2884498, latestDistMi: 21.9 },
          { code: 'vesspa', name: 'Vesper Sparrow', sightings: 12,
            nPlaces: 12, distMi: 14.3, locName: 'Jefferson Park, Seattle',
            locId: 'L14245785', lat: 47.5704544, lon: -122.310873,
            subId: 'S389010339', latestSubId: 'S389010339',
            latestStr: '2026-09-01 16:12',
            latestLocName: 'Jefferson Park, Seattle', latestLocId: 'L14245785',
            latestLat: 47.5704544, latestLon: -122.310873, latestDistMi: 14.3 },
          { code: 'baisan', name: "Baird's Sandpiper", sightings: 1,
            nPlaces: 1, distMi: 12.5, locName: 'Release filter control',
            locId: 'LSEENCONTROL', lat: 47.6, lon: -122.2,
            subId: 'SSEENCONTROL', latestSubId: 'SSEENCONTROL',
            latestStr: '2026-09-02 12:00',
            latestLocName: 'Release filter control', latestLocId: 'LSEENCONTROL',
            latestLat: 47.6, latestLon: -122.2, latestDistMi: 12.5 }
        ], [],
        { mega: 'ok', observations: 'ok', leaderboard: 'ok', hotspots: 'ok',
          deferPhotos: true },
        [
          { locId: 'LPATCH', locName: 'Marymoor Park', lat: 47.66, lng: -122.12,
            dist: 8.4, score: 18, rare: 2, band: 'high yield',
            species: [
              { code: 'shtsan', comName: 'Sharp-tailed Sandpiper', rare: true,
                count: 1, dateStr: '2026-09-02 16:05', subId: 'SP1' },
              { code: 'norwat', comName: 'Northern Waterthrush', rare: true,
                count: 1, dateStr: '2026-09-02 15:20', subId: 'SP2' }
            ] }
        ]);
      var alertRows = Array.prototype.slice.call(
        document.querySelectorAll('#surgeFeed > [data-species-code]'));
      var visibleCodes = alertRows.filter(function (row) {
        return !row.hidden;
      }).map(function (row) { return row.getAttribute('data-species-code'); });
      var hiddenCodes = alertRows.filter(function (row) {
        return row.hidden;
      }).map(function (row) { return row.getAttribute('data-species-code'); });
      if (visibleCodes.join(',') !== 'comter,baisan,nazboo1,amgplo,vesspa,ruff'
          || hiddenCodes.length) {
        throw new Error('Bird Gen fixture species/filter state drifted: visible='
          + visibleCodes.join(',') + ' hidden=' + hiddenCodes.join(','));
      }
      var ruff = A.megaLane(A.getAnchors()).rows.find(function (row) {
        return row.code === 'ruff';
      });
      if (!ruff || !ruff.found || ruff.found.day !== '2026-08-26'
          || ruff._fresh || A.isSpeciesSeen('ruff', 'Ruff') !== true
          || ruff.news.join(',') !== 'new') {
        throw new Error('Bird Gen Ruff fixture lost its seen, older-report weekly discovery qualifier');
      }
      await fillFixturePhotos(host, document);
      var megaAge = document.querySelector(
        '#surgeFeed > [data-species-code="nazboo1"] .surgeage');
      if (!megaAge || megaAge.textContent.trim() !== '24hr ago') {
        throw new Error('Bird Gen fixture age drifted: expected 24hr ago, got '
          + (megaAge ? megaAge.textContent.trim() : 'no age'));
      }
      if (document.querySelector(
          '#surgeResults .surgesortrow, #surgeResults [data-surge-sort]')) {
        throw new Error('Bird Gen release fixture restored the removed order controls');
      }
      if (document.querySelector('[data-surge-notes], .surgenotesrow, .surgenote')) {
        throw new Error('Bird Gen release fixture still contains the removed Notes UI');
      }
      if (document.querySelector('#surgeFeed details')) {
        throw new Error('Bird Gen release fixture still contains a report drawer');
      }
      if (/Who added it/i.test(document.getElementById('surgeFeed').textContent)) {
        throw new Error('Bird Gen release fixture still uses Who added it');
      }
      if (/&amp;/.test(document.getElementById('surgeFeed').textContent)) {
        throw new Error('Bird Gen release fixture displays an encoded HTML entity');
      }
      if (!document.querySelector('#surgeFeed [data-alert-kind="hotspot"]')
          || !document.querySelector('#surgeFeed [data-alert-kind="patch"]')) {
        throw new Error('Bird Gen release fixture is missing HOTSPOT or TOP PATCH');
      }
      var cards = Array.prototype.slice.call(document.querySelectorAll('#surgeFeed > li'));
      if (!cards.length || cards.some(function (row) {
        var evidence = row.querySelector('template[data-surge-evidence]');
        var explanation = evidence && evidence.content.querySelector('.surgeexplain');
        if (!explanation || !explanation.querySelector('.surgeexplainextra')) return true;
        if (row.dataset.alertKind === 'migration' && row.querySelector('[data-birdcast-level]')) {
          return !/source night/i.test(explanation.textContent)
            || !!explanation.querySelector('b,strong');
        }
        return !evidence.content.querySelector('.surgeexplainextra > .surgefacts')
          || !evidence.content.querySelector('.surgeexplain > b');
      })) throw new Error('Bird Gen release fixture lost its on-demand evidence');
      var mega = document.querySelector('#surgeFeed [data-species-code="nazboo1"]');
      var megaEvidence = mega && mega.querySelector('template[data-surge-evidence]').content;
      var megaFacts = megaEvidence && megaEvidence.querySelector('.surgefacts');
      if (!megaFacts || megaFacts.textContent.replace(/\\s+/g, ' ').trim()
          !== 'NABO x1 - 9/1 5:50p - S388997009'
          || mega.querySelector('.surgealerttitle').textContent
            !== 'Mega rarity Nazca Booby recently seen at Smith Island') {
        throw new Error('Bird Gen MEGA fact line drifted from the approved markup: '
          + (megaFacts ? megaFacts.textContent.replace(/\\s+/g, ' ').trim() : 'missing')
          + ' HTML=' + (megaFacts ? megaFacts.innerHTML : 'missing'));
      }
      var megaChecklist = megaFacts.querySelector('.surgeabsolute .extlink');
      if (!megaChecklist
          || megaChecklist.getAttribute('data-href') !== 'https://ebird.org/checklist/S388997009') {
        throw new Error('Bird Gen MEGA checklist ID does not link to its evidence');
      }
      if (!mega.querySelector('.surge-leading-tag')
          || mega.querySelector('.surge-leading-tag').textContent.trim()
            !== 'MEGA'
          || !megaEvidence.querySelector('.surgeexplain > b')
          || megaEvidence.querySelector('.surgeexplain > b').textContent.trim()
            !== 'An unseen ABA Code 3+ is within a day trip!') {
        throw new Error('Bird Gen MEGA explanation drifted from the approved markup');
      }
      if (mega.querySelector(':scope > .name .ntext').firstElementChild.textContent !== 'MEGA') {
        throw new Error('Bird Gen category badge must precede the bird headline');
      }
      if (mega.querySelector('[data-sec="sec-abaBtn"]')) {
        throw new Error('Bird Gen still links to All Mega rarities');
      }
      if (document.querySelector('#surgeResults [data-sec="sec-lastNewBtn"]')) {
        throw new Error('Bird Gen still links to Leader Board Ticks');
      }
      if (document.querySelector('#surgeFeed .rarebadge')) {
        throw new Error('Bird Gen still displays the R rare-bird marker');
      }
      mega.querySelector('[data-surge-details]').click();
      if (getComputedStyle(document.querySelector('#appSheet .surgefacts .spalpha')).marginLeft !== '0px') {
        throw new Error('Bird Gen bird code keeps inherited leading space');
      }
      document.querySelector('#appSheet .sheetclose').click();
      markHost(host, label);
    } else if (at === 'rankBtn') {
      var historyOwner = ['US-WA', String(new Date().getFullYear()), 'spp',
        A.bcProfile(), A.identityRevision(), 'Sample Birder'].join('|');
      localStorage.setItem('ebird_rankhist:' + historyOwner, JSON.stringify([
        { d: '2026-08-20', rank: 170, species: 206 },
        { d: '2026-08-28', rank: 170, species: 208 },
        { d: '2026-09-02', rank: 178, species: 209 }
      ]));
      var prior = new Date(Date.now() - 86400000);
      var priorDay = prior.getFullYear() + '-'
        + String(prior.getMonth() + 1).padStart(2, '0') + '-'
        + String(prior.getDate()).padStart(2, '0');
      localStorage.setItem('bc_board_v1:' + historyOwner, JSON.stringify([{
        d: priorDay,
        r: {
          'mockprofile0': 3,
          'mockprofile1': 1,
          'mockprofile2': 4,
          'mockprofile3': 2
        }
      }]));
      var speciesBoard = Object.assign({}, window.FIX.rankings, {metric:'spp',period:'2026',region:'US-WA'});
      speciesBoard.rows = speciesBoard.rows.map(function (row, index) {
        return Object.assign({}, row, {profileId:'mockprofile' + index});
      });
      speciesBoard.me = speciesBoard.rows[4];
      var neighborNames=['Morgan','Taylor','Alex','Casey','Jordan','Sample Birder',
        'Robin','Avery','Sam','Jamie','Drew'];
      var neighborTotals=[220,219,217,215,213,209,208,207,205,204,202];
      speciesBoard.rows=speciesBoard.rows.slice(0,4).concat(neighborNames.map(function(name,i){
        return {name:name,rank:177+i,species:neighborTotals[i],checklists:300,
          profileId:i===5?'mockprofile4':'neighbor'+i};
      }));
      speciesBoard.me=speciesBoard.rows[9];
      var priorIdentity=localStorage.getItem(A.IDENTITY_META_KEY);
      localStorage.setItem(A.IDENTITY_META_KEY,JSON.stringify({profileId:'mockprofile4'}));
      speciesBoard.readAt='2026-09-03T12:00:00Z';
      var checklistRanks = [1,3,2,4,182];
      var checklistBoard = Object.assign({}, speciesBoard, {metric:'cl',
        rows:speciesBoard.rows.map(function (row, index) {
          return Object.assign({}, row, {rank:checklistRanks[index]});
        }).sort(function (a,b) { return a.rank-b.rank; })});
      checklistBoard.me = checklistBoard.rows.find(function (row) {
        return row.profileId === speciesBoard.me.profileId;
      });
      var countKey='ebird_ebirders_count_v1',priorCount=localStorage.getItem(countKey);
      localStorage.setItem(countKey,JSON.stringify({'US-WA':{date:A.todayStr(),n:16870}}));
      A.renderRankPair({boards:{spp:speciesBoard,cl:checklistBoard},
        failures:{},stale:{},coverage:'REPRESENTATIVE STUB DATA · Both metric boards, Washington 2026'},
        'US-WA','2026','Sample Birder');
      if(priorCount===null)localStorage.removeItem(countKey);
      else localStorage.setItem(countKey,priorCount);
      if(priorIdentity===null) localStorage.removeItem(A.IDENTITY_META_KEY);
      else localStorage.setItem(A.IDENTITY_META_KEY,priorIdentity);
      sec.setAttribute('data-mock-data','true');
      var metricButtons = document.querySelectorAll('.rankcurrent-widget [data-rank-metric]');
      if (metricButtons.length !== 2
          || metricButtons[0].dataset.label !== 'Species'
          || metricButtons[1].dataset.label !== 'Checklists') {
        throw new Error('Top 100 gallery lost production dual-board controls');
      }
      var seasonBest = document.querySelector('.rankcurrent-widget .rankbest');
      var annualTotal = document.querySelector('.rankcurrent-widget .ranktotal');
      if(!annualTotal || annualTotal.textContent !== 'of 16,870')
        throw new Error('Top 100 fixture lost its controlled annual regional total');
      if (!seasonBest
          || seasonBest.textContent.replace(/\\s+/g, ' ').trim()
            !== 'Season best #170 · first reached Aug 20') {
        throw new Error('Top 100 release fixture lost the first season-best date: '
          + (seasonBest
            ? seasonBest.textContent.replace(/\\s+/g, ' ').trim()
            : 'missing'));
      }
      var firstRankRow = Array.from(document.querySelectorAll(
        '#rankResults .rankrow.hscard-md'
      )).find(function (row) {
        var marker = row.querySelector(':scope > .name > .rankstack > .hsnum');
        return marker && marker.textContent.trim() === '1';
      });
      var rankMarker = firstRankRow && firstRankRow.querySelector(
        ':scope > .name > .rankstack > .hsnum');
      var rankName = firstRankRow && firstRankRow.querySelector(':scope > .name > .ntext');
      var rankSpecies = firstRankRow && firstRankRow.querySelector(':scope > .name > .hsdist');
      if (!rankMarker || !rankName || !rankSpecies) {
        throw new Error('Top 100 alignment probe could not find the first row cells');
      }
      function textRect(el) {
        var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        var node;
        while ((node = walker.nextNode())) {
          if (!node.nodeValue.trim()) continue;
          var range = document.createRange();
          range.selectNodeContents(node);
          return range.getBoundingClientRect();
        }
        return el.getBoundingClientRect();
      }
      var markerRect = rankMarker.getBoundingClientRect();
      var nameBox = rankName.getBoundingClientRect();
      var nameRect = textRect(rankName);
      var primaryMetric = rankSpecies.querySelector('.spmetric');
      var secondaryMetric = primaryMetric && primaryMetric.nextElementSibling;
      var speciesRect = textRect(primaryMetric || rankSpecies);
      var speciesBox = rankSpecies.getBoundingClientRect();
      var fullWidthBirds = document.documentElement.dataset.display === 'high-visibility';
      if (!fullWidthBirds && markerRect.right >= nameRect.left) {
        throw new Error('Top 100 rank is not in its own left column');
      }
      var rankStack = rankMarker.closest('.rankstack');
      var rankStackRect = rankStack && rankStack.getBoundingClientRect();
      if (!rankStackRect || rankStackRect.width > 46 * renderScale + 2) {
        throw new Error('Top 100 compact rank column is too wide: '
          + (rankStackRect ? rankStackRect.width : 'missing') + 'px');
      }
      var speciesUnit = rankSpecies.querySelector('small');
      var speciesUnitRect = speciesUnit && speciesUnit.getBoundingClientRect();
      var recentThumb = firstRankRow.querySelector('.rankbirdicon .thumb');
      var recentThumbBox = recentThumb && recentThumb.getBoundingClientRect();
      var firstRowRect = firstRankRow.getBoundingClientRect();
      var compactReference = document.createElement('ul');
      compactReference.className = 'convoysppl';
      compactReference.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden';
      compactReference.innerHTML = '<li><span class="thumb"></span></li>';
      document.body.append(compactReference);
      var compactIconSize = compactReference.querySelector('.thumb').getBoundingClientRect().width;
      compactReference.remove();
      if (!recentThumbBox || compactIconSize <= 0
          || recentThumbBox.width < compactIconSize * 1.25
          || Math.abs(recentThumbBox.height - recentThumbBox.width) > 1) {
        throw new Error('Top 100 latest-bird icon must retain the approved square enlargement: '
          + JSON.stringify({actual:recentThumbBox&&[recentThumbBox.width,recentThumbBox.height],
            compactReference:compactIconSize}));
      }
      var contentBottom = Math.max(nameBox.bottom, rankStackRect.bottom, speciesBox.bottom);
      var contentTop = Math.min(nameBox.top, rankStackRect.top, speciesBox.top);
      var rowTopSpace = contentTop - firstRowRect.top;
      var rowBottomSpace = firstRowRect.bottom - contentBottom;
      if (renderScale <= 1 && rowBottomSpace > rowTopSpace + 1) {
        throw new Error('Top 100 sentence row has excess space below its wrapped content: '
          + JSON.stringify({ top: rowTopSpace, bottom: rowBottomSpace }));
      }
      if (fullWidthBirds && (nameBox.top < Math.max(rankStackRect.bottom, speciesBox.bottom) + 1
          || nameBox.left > rankStackRect.left + .5 || nameBox.right < speciesBox.right - .5)) {
        throw new Error('Top 100 High visibility birds must span a separate full-width row');
      }
      var columnTops = fullWidthBirds ? [markerRect.top, speciesBox.top]
        : [markerRect.top, nameBox.top, speciesBox.top];
      var topSpread = Math.max.apply(null, columnTops) - Math.min.apply(null, columnTops);
      if (topSpread > 2) {
        throw new Error('Top 100 columns are not top-aligned: spread='
          + topSpread + 'px');
      }
      if (!speciesUnitRect || !secondaryMetric
          || speciesUnitRect.left < speciesRect.right
          || speciesUnitRect.bottom <= speciesRect.top
          || speciesUnitRect.top >= speciesRect.bottom
          || secondaryMetric.getBoundingClientRect().top < primaryMetric.getBoundingClientRect().bottom
          || primaryMetric.querySelector('small').textContent !== 'sp.'
          || secondaryMetric.querySelector('small').textContent !== 'cl.') {
        throw new Error('Top 100 dual metric units or ordering drifted: number='
          + JSON.stringify({ top: speciesRect.top, bottom: speciesRect.bottom })
          + ' unit=' + JSON.stringify(speciesUnitRect
            ? { top: speciesUnitRect.top, bottom: speciesUnitRect.bottom }
            : null)
          + ' flex=' + getComputedStyle(rankSpecies).flexDirection
          + ' display=' + (speciesUnit ? getComputedStyle(speciesUnit).display : 'missing'));
      }
      var rankColumnGap = nameBox.left - rankStackRect.right;
      if (!fullWidthBirds && (rankColumnGap < 8 || rankColumnGap > 12)) {
        throw new Error('Top 100 compact column gutter is not 10px: '
          + rankColumnGap + 'px');
      }
      var movements = Array.from(document.querySelectorAll(
        '#rankResults .rankrow.hscard-md .mv'
      )).map(function (el) { return el.textContent.trim(); });
      if (!movements.some(function (text) { return text.indexOf('▲') >= 0; })
          || !movements.some(function (text) { return text.indexOf('▼') >= 0; })) {
        throw new Error('Top 100 mockup does not show both movement directions: '
          + movements.join(' | '));
      }
      var firstMovement = firstRankRow.querySelector(
        ':scope > .name > .rankstack > .mv');
      var movementRect = firstMovement && firstMovement.getBoundingClientRect();
      if (!movementRect || (!fullWidthBirds && movementRect.left >= nameRect.left)
          || movementRect.left < rankStackRect.left - .5 || movementRect.right > rankStackRect.right + .5
          || movementRect.top < markerRect.bottom - 3
          || movementRect.top - markerRect.bottom > 4) {
        throw new Error('Top 100 movement is not tightly below the rank in column 1: rank='
          + JSON.stringify({ top: markerRect.top, bottom: markerRect.bottom })
          + ' movement=' + JSON.stringify(movementRect
            ? { top: movementRect.top, bottom: movementRect.bottom, left: movementRect.left }
            : null));
      }
      markHost(host, label);
    } else if (spec.kind === 'patches') {
      var patchScope=A.activeScope();
      await A.ensurePatchScope(patchScope);
      var patchSites=[
        {locId:'LMOCKPRO1',locName:'Representative wetland observation boardwalk',
          lat:47.76,lng:-122.16,co:'US-WA-033'},
        {locId:'LMOCKPRO2',locName:'Representative lakeside wildlife preserve',
          lat:47.79,lng:-122.18,co:'US-WA-033'}
      ];
      var patchRoster=Array.from({length:5},function(_,i){
        return {name:'Sample birder '+(i+1),profileId:'mock-pro-'+i,rank:i+1};
      });
      var patchVisits=[];
      patchRoster.forEach(function(birder,i){
        for(var visit=0;visit<3;visit++) patchVisits.push({
          subId:'SMOCKPRO'+i+'-'+visit,profileId:birder.profileId,
          userDisplayName:birder.name,locId:patchSites[i<3?0:1].locId,
          isoObsDate:A.todayStr()+' 09:00'
        });
      });
      var patchData=A.projectChoicePatchData({rows:patchRoster},[{
        county:{code:'US-WA-033',name:'King'},hotspots:patchSites,rows:patchVisits
      }],patchScope);
      A.renderRegionChoicePatches(patchData);
      if(host.querySelectorAll('[data-pro-shared]').length!==2
          ||host.querySelectorAll('[data-pro-birder]').length!==5)
        throw new Error('Pro Patches gallery must show acquired single-patch and shared views');
      fixtureStatus(sec, label);
      markHost(host, label);
    } else if (spec.kind === 'mega-index') {
      await fillMegaIndex(A, document, label);
      await fillFixturePhotos(host, document);
    } else if (spec.kind === 'scorecard') {
      var scoreTaxa=[
        {code:'fragul',name:"Franklin's Gull",sci:'Leucophaeus pipixcan',familySci:'Laridae',scoreGroup:'Gulls, Terns, and Skimmers'},
        {code:'lewwoo',name:"Lewis's Woodpecker",sci:'Melanerpes lewis',familySci:'Picidae',scoreGroup:'Woodpeckers'},
        {code:'tersan',name:'Terek Sandpiper',sci:'Xenus cinereus',familySci:'Scolopacidae',scoreGroup:'Shorebirds'},
        {code:'gyrfal',name:'Gyrfalcon',sci:'Falco rusticolus',familySci:'Falconidae',scoreGroup:'Falcons and Caracaras'}
      ];
      await preparePersonalFixture(A,document.defaultView,{yearList:scoreTaxa.slice(0,2)},scoreTaxa);
      var scoreGroups=window.BirdScorecard.createGroups(scoreTaxa.map(function(row,index){
        return {speciesCode:row.code,sciName:row.sci,category:'species',taxonOrder:index+1};
      }),scoreTaxa.map(function(row,index){
        return {groupName:row.scoreGroup,taxonOrderBounds:[[index+1,index+1]]};
      }),A.taxonomyEdition());
      scoreGroups.at=Date.now();
      scoreGroups.referenceDigest=JSON.parse(localStorage.getItem('bc_taxonomy_v1')).referenceDigest;
      A.setScorecardGroupReference(scoreGroups);
      var scorePage={valid:true,declared:4,countingBasis:'native-naturalized-provisional',
        source:{kind:'annual-last',region:'US-WA',year:2026},
        readAt:new Date().toISOString(),taxonomyEdition:A.taxonomyEdition(),
        rows:scoreTaxa.map(function(row,index){return Object.assign({},row,{
          date:index===3?'':A.todayStr(),observedAt:index===3?'':A.todayStr()+' 09:00',
          sensitive:index===3});})};
      A.setScorecardAnnual('US-WA',scorePage);
      var historyKey='prevalence-v1|4fa7b334-ce0d-4e88-aaae-2e0c138d049e|US-WA|'+scorePage.source.year;
      localStorage.setItem('ebird_gbif_v1',JSON.stringify({...A.gbifCache(),[historyKey]:{at:Date.now(),v:{
        region:'US-WA',year:scorePage.source.year-1,count:12,
        months:Array.from({length:12},(_,i)=>({name:String(i+1),count:1})),
        names:scoreTaxa.map(function(row,i){return {name:row.sci,count:[5,4,2,1][i]};})
      }}}));
      A.renderScorecard(scorePage,{region:'US-WA',day:A.todayStr(),
        counts:{fragul:3,lewwoo:4,tersan:2}});
      if(host.querySelectorAll('[data-scorecard-mode]').length!==4
          ||host.querySelectorAll('.scorecard-families .scorecard-metric').length!==2
          ||host.querySelectorAll('.scorecard-complete-mark').length!==2
          ||document.getElementById('scorecardGroup').getAttribute('aria-pressed')!=='true'
          ||document.getElementById('scorecardUnseen').getAttribute('aria-pressed')!=='true')
        throw new Error('Scorecard gallery requires four modes, qualified progress/completed groups and production defaults');
      host.querySelector('[data-scorecard-group="Shorebirds"]').open=true;
      await new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(resolve);});});
      if(document.querySelectorAll('#prevalence details').length!==4)
        throw new Error('Scorecard gallery requires four populated Prevalence groups');
      markHost(host,label);
    } else if (spec.kind === 'stakeout-merged') {
      await prepareStakeoutSpts(A, document, sec, false);
    } else if (spec.kind === 'migration') {
      localStorage.setItem(A.firstYearKey('US-WA', 2026), JSON.stringify({
        day: A.todayStr(), region: 'US-WA', year: 2026, declared: 2,
        rows: [
          {
            code: 'nazboo1', name: 'Nazca Booby', sci: 'Sula granti',
            count: 1, sensitive: false, date: '2026-08-25',
            observedAt: '2026-08-25 15:00', subId: 'S386937523',
            observer: 'Carrington Stephenson', locId: 'L7706326',
            locName: 'Smith Island', county: 'Island', isPrivate: false
          },
          {
            code: 'gyrfal', name: 'Gyrfalcon', sci: 'Falco rusticolus',
            count: 1, sensitive: true, date: '', observedAt: '', subId: '',
            observer: '', locId: '', locName: '', county: '', isPrivate: false
          }
        ]
      }));
      localStorage.setItem(A.migKey(), JSON.stringify({
        samples: { 'wa|2025-09-03': ['semsan'] },
        names: { semsan: 'Semipalmated Sandpiper' },
        updated: '2026-09-02T18:00:00-07:00'
      }));
      localStorage.setItem('ebird_species_v2:US-WA', JSON.stringify({
        at: Date.now(),
        expected: 2,
        rows: [
          { code: 'semsan', name: 'Semipalmated Sandpiper',
            sci: 'Calidris pusilla', alpha: 'sesa' },
          { code: 'shtsan', name: 'Sharp-tailed Sandpiper',
            sci: 'Calidris acuminata', alpha: 'stsa' }
        ]
      }));
      localStorage.setItem(A.dueBackKey('US-WA', 'Washington'), JSON.stringify({
        at: Date.now(),
        done: {
          'Calidris pusilla': { day: '09-05', records: 2400, months: 5 },
          'Calidris acuminata': { day: '09-07', records: 420, months: 4 }
        }
      }));
      await A.loadMigration();
      await waitFor(function () {
        var firstText = document.getElementById('migFirstResults').textContent;
        var forecastText = document.getElementById('migResults').textContent;
        return /Nazca Booby/.test(firstText) && /Gyrfalcon/.test(firstText)
          && /Semipalmated Sandpiper/.test(forecastText)
          && /Sharp-tailed Sandpiper/.test(forecastText)
          && /county history/.test(forecastText)
          && /bundled GBIF/.test(forecastText);
      }, 'On passage first reports and both forecast sources');
      A.renderMigrationEvent(new Date('2026-09-10T19:00:00Z'));
      await waitFor(function () {
        var eventText = document.getElementById('migEvent').textContent;
        return /October Big Day/.test(eventText) && /in 30 days/.test(eventText);
      }, 'On passage exact event countdown');
      markHost(host, label);
    } else if (spec.kind === 'foy') {
      await preparePersonalFixture(A, document.defaultView,
        window.__SEED_BIRDLIST__.seenByReport.wa, [
          {code:'shtsan',name:'Sharp-tailed Sandpiper',sci:'Calidris acuminata'},
          {code:'comnig',name:'Common Nighthawk',sci:'Chordeiles minor'},
          {code:'gyrfal',name:'Gyrfalcon',sci:'Falco rusticolus'}
        ]);
      var foyCtx = A.foyContext(), foyNow = new Date();
      var foyDay = foyNow.getFullYear() + '-'
        + String(foyNow.getMonth() + 1).padStart(2, '0') + '-'
        + String(foyNow.getDate()).padStart(2, '0');
      await A.firstYearWrite(foyCtx.region, foyCtx.year, {
        valid: true, declared: 3, evidenceComplete: true,
        source: {kind:'annual-first',region:foyCtx.region,year:foyCtx.year,
          url:A.firstYearUrl(foyCtx.region),updatedAt:foyNow.toISOString()},
        rows: [
          {code:'shtsan',name:'Sharp-tailed Sandpiper',sci:'Calidris acuminata',
            date:foyDay,observedAt:foyDay + ' 08:00',subId:'S-FOY-1',
            locName:'Union Bay Natural Area',locId:'L1'},
          {code:'comnig',name:'Common Nighthawk',sci:'Chordeiles minor',
            date:foyDay,observedAt:foyDay + ' 07:00',subId:'S-FOY-2',
            locName:'Marymoor Park--Audubon Bird Loop',locId:'L2'},
          {code:'gyrfal',name:'Gyrfalcon',sci:'Falco rusticolus',sensitive:true,date:''}
        ]
      });
      await A.loadFoy();
      await fillFixturePhotos(host, document);
      markHost(host, label);
    } else if (spec.kind === 'bird') {
      if (at === 'easyBtn') {
        await preparePersonalFixture(A, document.defaultView,
          window.__SEED_BIRDLIST__.seenByReport.wa, [
            {code:'bohwax',name:'Bohemian Waxwing',sci:'Bombycilla garrulus',alpha:'BOWA'}
          ]);
        A.renderEasyMisses([{code:'bohwax',name:'Bohemian Waxwing',freq:.8,days:8,
          latest:A.todayStr()+' 08:30',spots:[{name:'Marymoor Park--Audubon Bird Loop',
            locId:'L1',lat:47.658,lng:-122.118,when:A.todayStr()+' 08:30'},
            {name:'Juanita Bay Park',locId:'L2',lat:47.704,lng:-122.207,
              when:A.todayStr()+' 07:30'}]}],7);
        if (document.querySelectorAll('#easyControls .twopill button').length !== 2
            || host.querySelectorAll('.twitchcard').length !== 2) {
          throw new Error('Common birds production bird/place fixture missing');
        }
        await fillFixturePhotos(host,document);
        markHost(host,label);
      } else if (at === 'refreshBtn') await prepareTwitches(A, document, sec, false);
      else if (at === 'lastNewBtn') {
        var tickTaxa = [
          {code:'amgplo',name:'American Golden-Plover',sci:'Pluvialis dominica',alpha:'AMGP',recent:11,total:16,age:0},
          {code:'laplon',name:'Lapland Longspur',sci:'Calcarius lapponicus',alpha:'LALO',recent:10,total:11,age:1},
          {code:'gwfgoo',name:'Greater White-fronted Goose',sci:'Anser albifrons',alpha:'GWFG',recent:6,total:11,age:3},
          {code:'sursco',name:'Surf Scoter',sci:'Melanitta perspicillata',alpha:'SUSC',recent:5,total:7,age:4}
        ];
        await preparePersonalFixture(A, document.defaultView,
          window.__SEED_BIRDLIST__.seenByReport.wa, tickTaxa);
        var tickDay = A.todayStr(), groups = {}, info = {};
        function tickDate(age) {
          return new Date(Date.parse(tickDay) - age * 86400000).toISOString().slice(0,10);
        }
        tickTaxa.forEach(function (bird,index) {
          var latestDay = tickDate(bird.age), birders = [];
          for (var i = 0; i < bird.total; i++) {
            birders.push({name:'Representative birder '+(i+1),profileId:'tick-'+index+'-'+i,
              profileUrl:'https://ebird.org/profile/tick-'+index+'-'+i,rank:i+1,
              date:tickDate(i < bird.recent ? bird.age+i%3 : 20+i-bird.recent)});
          }
          groups[bird.name] = {latest:latestDay,birders:birders.reverse()};
          info[bird.name] = {code:bird.code,obs:[{obsDt:latestDay+' 08:40',
            subId:'S868'+index,lat:47.658,lng:-122.118,
            locName:'Marymoor Park--Audubon Bird Loop',locId:'L2'}]};
        });
        A.renderLastNew(groups,info,'US-WA',{});
        await fillFixturePhotos(host,document);
        var tickCards=Array.from(host.querySelectorAll(':scope > [data-sp]'));
        if (tickCards.length!==tickTaxa.length || tickCards.some(function(card,index) {
              return !card.querySelector('[aria-label="Recent birders: '+tickTaxa[index].recent+'"]')
                || Number(card.querySelector('[data-tick-total]').dataset.tickTotal)!==tickTaxa[index].total;
            })
            || host.querySelectorAll('details.tickwho:not([open])').length!==4
            || host.querySelector('.lastnewcoverage')) {
          throw new Error('Leaderboard Ticks fixture lost scoped counts, collapsed names or compact coverage');
        }
        markHost(host,label);
      }
      else if (at === 'myYearBody') {
        await preparePersonalFixture(A, document.defaultView, {yearList: [
          {code: 'lewwoo', name: "Lewis's Woodpecker"},
          {code: 'fragul', name: "Franklin's Gull"}
        ]}, [
          {code: 'lewwoo', name: "Lewis's Woodpecker", sci: 'Melanerpes lewis'},
          {code: 'fragul', name: "Franklin's Gull", sci: 'Leucophaeus pipixcan'}
        ]);
        A.setWatchlist([{code: 'fragul', name: "Franklin's Gull"}]);
        A.updateMyYear();
        await fillFixturePhotos(host, document);
        if (host.querySelectorAll('.yrnum').length !== 2
            || !host.querySelector('.myYearWatchlist[aria-pressed="false"]')
            || !host.querySelector('.myYearWatchlist[aria-pressed="true"]')
            || host.querySelector('.taxonomyUnresolved')) {
          throw new Error('Personal-list production fixture lost membership, actions or taxonomy');
        }
        markHost(host, label);
      }
      else fillSpeciesHost(host, document.defaultView, label, at);
    } else if (spec.kind === 'favorites') {
      A.setFavs([
        { id: 'L-FIXTURE-1', locId: 'L-FIXTURE-1', locName: 'Union Bay Natural Area',
          lat: 47.65, lng: -122.29, region: 'US-WA' },
        { id: 'L-FIXTURE-2', locId: 'L-FIXTURE-2', locName: 'Discovery Park — South Beach',
          lat: 47.66, lng: -122.42, region: 'US-WA' }
      ]);
      A.renderFavs();
      A.setWatchlist([{code: 'baisan', name: "Baird's Sandpiper"}]);
      ['L-FIXTURE-1', 'L-FIXTURE-2'].forEach(function (id) {
        A.seedFavDetail(id, [
          { locId:id, subnational1Code:'US-WA', subnational2Code:'US-WA-033',
            speciesCode: 'baisan', comName: "Baird's Sandpiper", howMany: 2,
            obsDt: mockObservationDate(2), subId: 'SFAVMOCK1' },
          { locId:id, subnational1Code:'US-WA', subnational2Code:'US-WA-033',
            speciesCode: 'solsan', comName: 'Solitary Sandpiper', howMany: 1,
            obsDt: mockObservationDate(24), subId: 'SFAVMOCK2' }
        ]);
      });
      await A.loadFavs();
      if (document.querySelectorAll('#favResults .favspp li').length < 2) {
        throw new Error('Favorite mockup did not load populated bird details');
      }
      var cards = host.querySelectorAll('.favoritecard');
      if (!cards.length || Array.prototype.some.call(cards, function (card) {
        var heading = card.querySelector(':scope > .name');
        var title = heading && heading.querySelector(':scope > .ntext');
        var controls = heading && heading.querySelector(':scope > .favctl');
        var remove = controls && controls.querySelector(':scope > .favdel');
        var distance = heading && heading.querySelector(':scope > .hsdist');
        var style = remove && document.defaultView.getComputedStyle(remove);
        return !title || !remove || !distance || controls.nextElementSibling !== distance
          || !(title.compareDocumentPosition(remove)
            & document.defaultView.Node.DOCUMENT_POSITION_FOLLOWING)
          || !(remove.compareDocumentPosition(distance)
            & document.defaultView.Node.DOCUMENT_POSITION_FOLLOWING)
          || style.minHeight !== '44px' || style.paddingTop !== '0px'
          || style.paddingBottom !== '0px';
      })) {
        throw new Error('Favorite Remove position or touch-target contract failed');
      }
      markHost(host, label);
    } else if (spec.kind === 'hotspot-search') {
      var place = "Pu'u Lā'au, Palila Discovery Trail and Ka'ohe GMA";
      var recent = [
        ['S393001001', '2026-09-12 09:05', 'Lance Tanino - Hawaii Bird Guide', 18],
        ['S393001002', '2026-09-12 08:20', 'Reginald David', 20],
        ['S393001003', '2026-09-11 16:42', 'Nicole Carion', 14],
        ['S393001004', '2026-09-10 07:18', 'Michael Carion', 22]
      ].map(function (row) {
        return {
          subId: row[0], obsDt: row[1], userDisplayName: row[2], numSpecies: row[3],
          loc: {
            lat: 19.8319, lng: -155.5948,
            hierarchicalName: place + ', Hawaii, Hawaii, US'
          }
        };
      });
      document.getElementById('stakeHs').value = place;
      A.renderStakeHs('L285813', place, recent, [
        { speciesCode: 'blkfra', comName: 'Black Francolin' },
        { speciesCode: 'calqua', comName: 'California Quail' },
        { speciesCode: 'melthr', comName: 'Chinese Hwamei' },
        { speciesCode: 'palila', comName: 'Palila' }
      ], {
        lat: 19.8319, lng: -155.5948, n: 54, nc: 3256,
        latest: '2026-09-12 09:05'
      }, false, 'loaded', null, {
        rba:[], rbaStatus:'loaded', twitchesStatus:'loaded',
        twitches:[{kind:'Rarity',code:'palila',name:'Palila',subId:'S900393001',
          loc:'Synthetic nearby personal location',locId:'L900393001',
          lat:19.832,lon:-155.595,dateStr:'2026-09-12 08:45',
          location_private:true,observer:'Representative observer',durationHrs:1}]
      });
      if (!host.querySelector('.stakeHsNearbyChecklists .privateflag')) {
        throw new Error('Nearby personal-location checklist fixture did not render');
      }
      var nearbyHeading = [].find.call(host.querySelectorAll('.rankhead b'), function (heading) {
        return heading.textContent.trim() === 'Nearby personal locations';
      });
      var nearbyRow = host.querySelector(
        '.stakeHsNearbyChecklists .cklcard-sm[data-ev-place="Synthetic nearby personal location"]');
      if (!nearbyHeading || nearbyHeading.textContent.trim() !== 'Nearby personal locations'
          || !nearbyRow || !nearbyRow.querySelector('.privateflag')
          || !nearbyRow.querySelector('.rareflag')) {
        throw new Error('Nearby personal checklist lost its source place or PRIVATE/RARE labels');
      }
      document.getElementById('stakeHsStatus').textContent =
        'REPRESENTATIVE STUB DATA · 4 recent checklists · 10:03 PM';
      markHost(host, label);
    } else if (at === 'iconicBtn') {
      A.setIconicRows([
        { locId: 'L109044', place: "Deer Lagoon", lat: 48.209, lng: -122.704,
          distMi: 22.7, mult: 136, n: 19, effort: 102364,
          code: 'forter', name: "Forster's Tern" },
        { locId: 'L215613', place: 'Edmonds Marsh', lat: 47.809, lng: -122.381,
          distMi: 11.2, mult: 129, n: 1008, effort: 397931,
          code: 'surfbir', name: 'Surfbird' },
        { locId: 'L128454', place: 'Cedar River mouth', lat: 47.499, lng: -122.219,
          distMi: 17.6, mult: 73, n: 37, effort: 106943,
          code: 'gbbgul', name: 'Great Black-backed Gull' }
      ]);
      A.setIconicBirdSort('score');
      markHost(host, label);
    } else if (spec.kind === 'hotspot') {
      fillHotspotHost(host, document.defaultView, label, at);
    } else if (spec.kind === 'species-search') {
      if (at === 'nvResults') {
        A.setActiveReport('wa');
        await preparePersonalFixture(A, document.defaultView, { yearList: [
          { code: 'baisan', name: "Baird's Sandpiper" }
        ] }, [
          { code: 'baisan', name: "Baird's Sandpiper", sci: 'Calidris bairdii', alpha: 'BASA' },
          { code: 'hawama', name: 'Hawaii Amakihi', sci: 'Chlorodrepanis virens', alpha: 'HAAM' }
        ]);
        localStorage.setItem(A.speciesCacheKey(A.getObsRegion()),JSON.stringify({
          at:Date.now(),expected:1,listedCodes:['baisan'],rows:[
            {code:'baisan',name:"Baird's Sandpiper",sci:'Calidris bairdii',alpha:'BASA'}
          ]
        }));
        localStorage.setItem('ebird_watchlist_v1', JSON.stringify([
          { code: 'baisan', name: "Baird's Sandpiper" },
          { code: 'hawama', name: 'Hawaii Amakihi' }
        ]));
        A.renderWatch();
        var watchProfile = A.chaseProfile();
        A.seedChase(watchProfile.slug, {
          t: Date.now(), rarity: false,
          fetchBaseKey: A.chaseFetchBaseKey(watchProfile),
          geoNotableKm: document.defaultView.BirdLogic.geoNotableDistKm(watchProfile),
          speciesCodes: ['baisan'],
          rows: {'king-notable.json': [
            { speciesCode: 'baisan', comName: "Baird's Sandpiper",
              locName: 'Marymoor Park--Audubon Bird Loop', locId: 'L2',
              subnational2Code: 'US-WA-033', subnational1Code: 'US-WA', countryCode: 'US',
              lat: 47.658, lng: -122.118, howMany: 2,
              obsDt: mockObservationDate(2), subId: 'SWATCHMOCK' }
          ]}
        });
        if (!await A.LOADERS.nvResults.fn()
            || A.watchEvidence().rows.baisan?.loc !== 'Marymoor Park--Audubon Bird Loop'
            || /Marymoor Park|SWATCHMOCK/.test(host.textContent)) {
          throw new Error('Watch mockup did not automatically acquire bird details');
        }
        var scopeButtons = document.querySelectorAll('#nvScope .nvscopebtn');
        var scopeLabel = scopeButtons[0]
          && scopeButtons[0].querySelector('.presslabel');
        if (scopeButtons.length !== 1
            || !scopeLabel || scopeLabel.textContent.trim() !== 'Region'
            || scopeButtons[0].getAttribute('aria-pressed') !== 'true'
            || !/Baird's Sandpiper/.test(host.textContent)
            || /Hawaii Amakihi/.test(host.textContent)
            || !/1 of 2 species awaiting verification/.test(
              document.getElementById('nvStatus').textContent)) {
          throw new Error('Needs proof regional scope fixture drifted: ' + JSON.stringify({
            label: scopeLabel && scopeLabel.textContent, pressed: scopeButtons[0]?.getAttribute('aria-pressed'),
            rows: host.textContent, status: document.getElementById('nvStatus').textContent,
            evidence: A.cachedSpeciesIndex(A.getObsRegion())
          }));
        }
        document.getElementById('nvStatus').textContent =
          'REPRESENTATIVE STUB DATA · ' + document.getElementById('nvStatus').textContent;
        markHost(host, label);
      } else {
        fillSpeciesHost(host, document.defaultView, label, at);
      }
    } else if (spec.kind === 'checklists') {
      fillChecklistHost(host, document.defaultView, label, at);
    } else if (spec.kind === 'ranking') {
      fillRankingHost(host, label);
    } else if (spec.kind === 'weather') {
      fillWeather(document, host, label);
    } else if (spec.kind === 'birdcast') {
      fillBirdcast(host, label, A);
    } else if (spec.kind === 'help') {
      fillHelp(host, label);
    } else {
      throw new Error('unsupported fixture kind ' + spec.kind + ' for ' + at);
    }
    if (at === 'excBtn') {
      sec.querySelector('.status').textContent =
        '3 under 3h options · 1 county · all recent/notable feeds checked';
    } else if (at === 'myYearBody') {
      sec.querySelector('.status').textContent =
        'Exact personal membership prepared · representative Year List';
    }
    if (spec.kind === 'favorites' || at === 'hotBtn') {
      document.getElementById(spec.map).setAttribute('data-mock-map', 'true');
    } else {
      fillMapHost(spec.map ? document.getElementById(spec.map) : null, label);
    }
    if (A.fgProgressReset) A.fgProgressReset();
    else if (A.progressEnd) A.progressEnd();
    await wait(25);
    sec.dataset.mockReady = 'true';
    return true;
  }
  async function prepareCompare(A, document, sec) {
    ensureMockStyle(document);
    fixtureStatus(sec, 'Stakeout bird comparison');
    await fillStakeoutSpecies(A, document, 'Stakeout bird comparison');
    var detail = await waitFor(function () {
      return document.querySelector('#spLookupIdHelp .spuhtaxnav');
    }, 'Stakeout taxonomy navigator');
    var compare = await waitFor(function () {
      return detail.querySelector('details.spuhcompare');
    }, 'Spuh comparison disclosure');
    var path = detail.querySelector('details.spuhtaxdetails');
    if (!path) throw new Error('missing collapsed identification path');
    path.open = true;
    compare.open = true;
    compare.dispatchEvent(new document.defaultView.Event('toggle'));
    var query = await waitFor(function () {
      return compare.querySelector('.spuhcompareq');
    }, 'Spuh comparison input');
    query.value = 'Solitary Sandpiper';
    compare.querySelector('.spuhcompareadd').click();
    var add = await waitFor(function () {
      return compare.querySelector('[data-add="solsan"]');
    }, 'Solitary Sandpiper candidate');
    add.click();
    await waitFor(function () {
      return compare.querySelector('.spuhcompareresult .spuhbest');
    }, 'shared Spuh result');
    fillMapHost(document.getElementById('spLookupMap'), 'Stakeout bird comparison');
    markHost(document.getElementById('spLookupIdHelp'),
      'Stakeout bird comparison details');
    markHost(sec, 'Stakeout bird comparison');
    if (A.fgCancelAll) A.fgCancelAll('Mock comparison complete');
    if (A.fgProgressReset) A.fgProgressReset();
    else if (A.progressEnd) A.progressEnd();
    await waitFor(function () {
      var bar = document.getElementById('loadBar');
      return !bar || bar.hidden;
    }, 'hidden global loading bar');
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  async function prepareStakeoutReports(A, document, sec) {
    ensureMockStyle(document);
    fixtureStatus(sec, 'Stakeout bird recent hotspots');
    await fillStakeoutSpecies(A, document, 'Stakeout bird recent hotspots', 30);
    var more = await waitFor(function () {
      return document.querySelector('#spLookupRecent .spLookupMore');
    }, 'Stakeout Show more control');
    while (more) {
      more.click();
      more = document.querySelector('#spLookupRecent .spLookupMore');
    }
    await waitFor(function () {
      return document.querySelectorAll(
        '#spLookupRecent .spLookupPlaceList > .hscard-md').length === 30;
    }, 'expanded Stakeout hotspot rows');
    await wait(100);
    if (A.fgProgressReset) A.fgProgressReset();
    var loadBar = document.getElementById('loadBar');
    if (loadBar) loadBar.style.setProperty('display', 'none', 'important');
    var host = document.getElementById('sec-spLookupBtn');
    markHost(host, 'Stakeout bird recent hotspots');
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  async function prepareStakeoutChecklistProgressive(A, document, sec) {
    ensureMockStyle(document);
    fixtureStatus(sec, 'Stakeout bird checklist cards');
    var places = [
      ['Crockett Lake', 'L109065', 48.2022, -122.6990],
      ['Deer Lagoon', 'L128530', 48.1046, -122.5751],
      ['Skagit WMA--Wiley Slough', 'L260929', 48.3518, -122.4316]
    ];
    var reports = Array.from({ length: 14 }, function (_, i) {
      var place = places[i % places.length];
      return {
        speciesCode: 'wessan', comName: 'Western Sandpiper',
        locId: place[1], locName: place[0], lat: place[2], lng: place[3],
        obsDt: mockObservationDate(3 + i * 5),
        howMany: 42 - i * 2, subId: 'S2784' + String(10201 - i),
        userDisplayName: 'Test Birder ' + (i + 1),
        durationHrs: (42 + i * 7) / 60,
        numSpecies: 24 + i,
        obsValid: true
      };
    });
    await fillStakeoutSpecies(A, document, 'Stakeout bird checklist cards', 14, {
      code: 'wessan',
      name: 'Western Sandpiper',
      rows: reports
    });
    A.setSpeciesLookupWithinChase(false);
    Array.from(document.querySelectorAll('.status')).forEach(function (node) {
      if (/Loading the eBird taxonomy/i.test(node.textContent || '')) {
        node.textContent = '';
        node.hidden = true;
      }
    });
    var host = document.getElementById('spLookupRecent');
    host.classList.add('stakeoutChecklistMock');
    if (host.querySelectorAll('.spLookupPlaceList .cklcard-sm').length !== 14) {
      throw new Error('Stakeout unified checklist evidence did not mount');
    }
    if (A.fgProgressReset) A.fgProgressReset();
    var loadBar = document.getElementById('loadBar');
    if (loadBar) loadBar.style.setProperty('display', 'none', 'important');
    markHost(host, 'Stakeout bird checklist cards');
    markHost(sec, 'Stakeout bird checklist cards');
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  async function prepareF634Stakeout(A, document, sec) {
    ensureMockStyle(document);
    fixtureStatus(sec, 'Clay-colored Sparrow mixed location evidence');
    var union = Array.from({ length: 9 }, function (_, i) {
      return {
        speciesCode: 'clcspa', comName: 'Clay-colored Sparrow',
        locId: '', locName: 'Union Bay Natural Area',
        lat: 47.6579, lng: -122.2900,
        obsDt: mockObservationDate(3 + i * 5),
        howMany: 1, subId: 'S-F634-UNION-' + (i + 1),
        userDisplayName: 'Test Birder ' + (i + 1),
        durationHrs: (45 + i * 4) / 60,
        numSpecies: 28 + i,
        observationComments: i === 0
          ? 'Continuing near the east edge of the restoration field.'
          : 'Seen with the continuing sparrow group.',
        checklistComments: i === 0
          ? 'Entered from the public Union Bay trail.'
          : 'Complete checklist from the public hotspot.',
        hasComments: true,
        obsValid: true,
        locationPrivate: false
      };
    });
    union.push({
      speciesCode: 'clcspa', comName: 'Clay-colored Sparrow',
      locId: 'P-F634-UW', locName: 'UW farm',
      lat: 47.6530, lng: -122.2900,
      obsDt: mockObservationDate(60),
      howMany: 1, subId: 'S-F634-PRIVATE',
      userDisplayName: 'Private-location observer',
      durationHrs: 0.8, numSpecies: 31,
      observationComments: 'Private-location evidence.',
      checklistComments: 'Location intentionally kept private.',
      hasComments: true, obsValid: true, locationPrivate: true
    });
    await fillStakeoutSpecies(A, document,
      'Clay-colored Sparrow mixed location evidence', union.length, {
        code: 'clcspa',
        name: 'Clay-colored Sparrow',
        rows: union,
        primeChecklistDetails: true,
        detailsOn: true
      });
    A.setSpeciesLookupWithinChase(false);
    await wait(100);
    var places = Array.from(document.querySelectorAll(
      '#spLookupRecent .spLookupPlaceList > .hscard-md'));
    var publicPlace = places.find(function (place) {
      return /Union Bay Natural Area/.test(place.textContent || '');
    });
    var privatePlace = places.find(function (place) {
      return /UW farm/.test(place.textContent || '');
    });
    if (!publicPlace || !privatePlace) {
      throw new Error('mixed public/private Stakeout places did not mount separately');
    }
    if (/Private-location evidence has no public hotspot history/.test(
        publicPlace.textContent || '')) {
      throw new Error('public Union Bay evidence was labeled private');
    }
    var more = publicPlace.querySelector('.stakeoutChecklistMore');
    if (!more || !/Load 8 more checklists/.test(more.textContent || '')) {
      throw new Error('nine-checklist place did not offer one eight-row expansion');
    }
    more.click();
    await wait(500);
    var renderedRows = Array.from(publicPlace.querySelectorAll(
      '.stakeoutPlaceChecklists > li:not([hidden])'));
    var noteCounts = renderedRows.map(function (row) {
      return row.querySelectorAll('.evnoterow blockquote').length;
    });
    if (renderedRows.length !== 9 || noteCounts.some(function (n) { return n !== 2; })) {
      throw new Error('all nine Stakeout checklist comments did not paint: rows='
        + renderedRows.length + ' notes=' + noteCounts.join(',')
        + ' show=' + renderedRows.map(function (row) {
          return row.getAttribute('data-ev-show-notes');
        }).join(',')
        + ' done=' + renderedRows.map(function (row) {
          return row.getAttribute('data-ev-done') || '0';
        }).join(',')
        + ' actions=' + renderedRows.map(function (row) {
          return row.querySelectorAll('.cknote .evidbtn').length;
        }).join(','));
    }
    Array.from(document.querySelectorAll('.status')).forEach(function (node) {
      if (/Loading the eBird taxonomy/i.test(node.textContent || '')) {
        node.textContent = '';
        node.hidden = true;
      }
    });
    var host = document.getElementById('spLookupRecent');
    host.classList.add('f634StakeoutMock');
    if (A.fgProgressReset) A.fgProgressReset();
    var loadBar = document.getElementById('loadBar');
    if (loadBar) loadBar.style.setProperty('display', 'none', 'important');
    markHost(host, 'Clay-colored Sparrow mixed location evidence');
    markHost(sec, 'Clay-colored Sparrow mixed location evidence');
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  async function prepareF837(A, document, sec) {
    A.fgCancelAll('Starting deterministic Stakeout pin fixture');
    A.setSpuhModel(document.defaultView.Spuh.createFromTaxonomy([{
      speciesCode: 'solsan', comName: 'Solitary Sandpiper', sciName: 'Tringa solitaria',
      category: 'species', order: 'Charadriiformes', familySciName: 'Scolopacidae',
      familyComName: 'Sandpipers and Allies', taxonOrder: 1
    }]));
    var rows = Array.from({length: 14}, function (_, i) {
      return {
        speciesCode: 'solsan', comName: 'Solitary Sandpiper',
        locId: 'L-F837-' + (i % 7), locName: 'Representative place ' + (i % 7),
        lat: i % 7 === 5 ? null : 47.75 + (i % 7) * 0.01,
        lng: i % 7 === 5 ? null : -122.16,
        locationPrivate: i % 7 === 6,
        obsDt: mockObservationDate(i + 1), subId: 'S-F837-' + i,
        durationHrs: 0.5, numSpecies: 20, howMany: 1, obsValid: true
      };
    });
    rows.forEach(function (row) {
      A.seedChecklistView(row.subId, {
        subId: row.subId, obsDt: row.obsDt, durationHrs: row.durationHrs,
        numSpecies: row.numSpecies, obs: [{speciesCode: 'solsan', howMany: 1}]
      });
    });
    await fillStakeoutSpecies(A, document, 'Stakeout matched pins', rows.length, {
      code: 'solsan', name: 'Solitary Sandpiper', rows: rows
    });
    A.setSpeciesLookupWithinChase(false);
    A.setSpeciesLookupGrouped(false);
    await wait(100);
    var list = document.querySelector('#spLookupRecent .stakeoutFlatChecklists');
    var more = document.querySelector('#spLookupRecent .progressive-more');
    if (!list || ![10,14].includes(list.children.length)) throw new Error('F837 bounded rows missing');
    if (list.children.length === 10) {
      if (!more) throw new Error('F837 expansion control missing');
      more.click();
    }
    await wait(100);
    var pins = new Map(Array.from(document.querySelectorAll('#spLookupMap .leaflet-marker-icon'))
      .filter(function (pin) { return pin.textContent !== 'H'; })
      .map(function (pin) { return [pin.textContent, {
        title: pin.getAttribute('title'), key: pin.getAttribute('data-pin-place')
      }]; }));
    if (list.children.length !== 14 || pins.size !== 5) throw new Error('F837 expanded row/pin count mismatch');
    Array.from(list.children).forEach(function (row) {
      var number = row.getAttribute('data-pin-number');
      if (!number) {
        if (!/No public pin/.test(row.textContent)) throw new Error('F837 missing honest gap cue');
      } else if (!pins.has(number)
          || pins.get(number).title !== number + ': ' + row.getAttribute('data-ev-place')
          || pins.get(number).key !== row.getAttribute('data-pin-place')
          || !row.querySelector('.cklid').textContent.includes(row.getAttribute('data-ev-sub'))) {
        throw new Error('F837 actual row/pin identity mismatch');
      }
    });
    A.fgProgressReset();
    markHost(sec, 'Stakeout matched pins');
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
  }
  async function prepareStakeoutSpts(A, document, sec, detailsOn, reuseSaved) {
    ensureMockStyle(document);
    if (A.fgCancelAll) A.fgCancelAll('Starting deterministic Stakeout fixture');
    if (A.fgProgressReset) A.fgProgressReset();
    fixtureStatus(sec, 'Sharp-tailed Sandpiper Stakeout, Notes '
      + (detailsOn ? 'on' : 'off'));
    A.setActiveReport('wa');
    localStorage.setItem(A.homeKey('lat'), '47.76');
    localStorage.setItem(A.homeKey('lng'), '-122.14');
    localStorage.setItem(A.homeKey('place'), 'Woodinville, WA');
    var personal = window.__SEED_BIRDLIST__.seenByReport[A.getReportSlug()];
    await preparePersonalFixture(A, window, {yearList: personal.yearList
      .filter(function (bird) {return bird.code !== 'shtsan';})
      .concat([{code:'shtsan',name:'Sharp-tailed Sandpiper'}])}, [{
        code:'shtsan',name:'Sharp-tailed Sandpiper',sci:'Calidris acuminata',alpha:'SHTSAN'
      }], true);
    A.setSpuhModel(document.defaultView.Spuh.createFromTaxonomy([
      { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
        sciName: 'Calidris acuminata', category: 'species',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 1 },
      { speciesCode: 'wessan', comName: 'Western Sandpiper',
        sciName: 'Calidris mauri', category: 'species',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 2 },
      { speciesCode: 'semsan', comName: 'Semipalmated Sandpiper',
        sciName: 'Calidris pusilla', category: 'species',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 3 },
      { speciesCode: 'bird1', comName: 'bird sp.', sciName: 'Aves sp.',
        category: 'spuh', order: '', familySciName: '',
        familyComName: '', taxonOrder: 1000 },
      { speciesCode: 'shoreb1', comName: 'shorebird sp.',
        sciName: 'Charadriiformes sp. (shorebird sp.)', category: 'spuh',
        order: 'Charadriiformes', familySciName: '',
        familyComName: '', taxonOrder: 1002 },
      { speciesCode: 'largesh', comName: 'large shorebird sp.',
        sciName: 'Charadriiformes sp. (large shorebird sp.)', category: 'spuh',
        order: 'Charadriiformes', familySciName: '',
        familyComName: '', taxonOrder: 1002.5 },
      { speciesCode: 'scolop2', comName: 'Scolopacidae sp.',
        sciName: 'Scolopacidae sp.', category: 'spuh',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 1003 },
      { speciesCode: 'calsp', comName: 'Calidris sp.',
        sciName: 'Calidris sp.', category: 'spuh',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 1004 },
      { speciesCode: 'calidr', comName: 'peep sp.',
        sciName: 'Calidris sp. (peep sp.)', category: 'spuh',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 1005 }
    ]));
    var mega = megaFixture(
      'shtsan', 'Sharp-tailed Sandpiper', 'Calidris acuminata');
    await seedMegaFixture(A, mega);
    localStorage.removeItem(A.ABA_ARCHIVE_KEY);
    localStorage.setItem('ebird_photos_v2', JSON.stringify({
      'Sharp-tailed Sandpiper': 'assets/birds/shtsan.jpg'
    }));
    localStorage.setItem('ebird_hotspots_v2:US-WA', JSON.stringify({
      at: Date.now(),
      rows: [
        { locId: 'L109065', locName: 'Crockett Lake',
          lat: 48.2022, lng: -122.6990 },
        { locId: 'L128530', locName: 'Deer Lagoon',
          lat: 48.1046, lng: -122.5751 },
        { locId: 'L260929', locName: 'Skagit WMA--Wiley Slough',
          lat: 48.3518, lng: -122.4316 }
      ]
    }));
    var rows = [
      { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
        sciName: 'Calidris acuminata',
        locId: 'L-EIDE', locName: 'League Island--Eide Rd.',
        lat: 48.12, lng: -122.51, obsDt: mockObservationDate(9),
        howMany: 1, subId: 'S-SPTS-1', userDisplayName: 'Kellie Sagen',
        durationHrs: 1 + 14 / 60, numSpecies: 38, obsValid: false, obsReviewed: false,
        __notable: true,
        evidence: 'P', hasComments: true,
        observationComments: 'Continuing in the short grass beside the flooded field.',
        checklistComments: 'Scope views from the roadside pullout; please stay off the dike.' },
      { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
        sciName: 'Calidris acuminata',
        locId: 'L-EIDE', locName: 'League Island--Eide Rd.',
        lat: 48.12, lng: -122.51, obsDt: mockObservationDate(27),
        howMany: 1, subId: 'S-SPTS-2', userDisplayName: 'Second Observer',
        durationHrs: 2 + 6 / 60, numSpecies: 44, obsValid: true, obsReviewed: true,
        __notable: true,
        hasComments: true,
        observationComments: 'With Pectoral Sandpipers near the west edge of the flock.' },
      { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
        sciName: 'Calidris acuminata',
        locId: 'L-DAVIS', locName: 'League Island--Davis Slough Access',
        lat: 48.10, lng: -122.49, obsDt: mockObservationDate(35),
        howMany: 2, subId: 'S-SPTS-3', userDisplayName: 'Recent Observer',
        durationHrs: 0.9, numSpecies: 31, obsValid: true,
        evidence: 'V' },
      { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
        sciName: 'Calidris acuminata',
        locId: 'L-FOSTER', locName: 'Foster Island & Marsh Island',
        lat: 47.65, lng: -122.30, obsDt: mockObservationDate(58),
        howMany: 1, subId: 'S-SPTS-4', userDisplayName: 'Historical Observer',
        durationHrs: 2.5, numSpecies: 52, obsValid: true }
    ];
    localStorage.setItem('ebird_mega_snapshot_v1', JSON.stringify({
      at: Date.now(), region: 'US-WA', sid: mega.sid,
      membershipVersion: 2, rows: rows
    }));
    var cacheDay = new Date().toISOString().slice(0, 10);
    rows.forEach(function (row) {
      var detail = {
        userDisplayName: row.userDisplayName || '',
        obsDt: row.obsDt || '',
        durationHrs: row.durationHrs,
        numSpecies: row.numSpecies,
        groupId: '',
        comments: row.checklistComments || '',
        obs: [{
          speciesCode: 'shtsan',
          comments: row.observationComments || ''
        }]
      };
      A.seedChecklistView(row.subId, detail);
      localStorage.setItem('bc_ckl2:' + row.subId, JSON.stringify({
        d: cacheDay,
        o: String(row.obsDt || '').slice(0, 10),
        m: !!row.evidence,
        v: detail
      }));
    });
    await fillStakeoutSpecies(A, document, 'Sharp-tailed Sandpiper Stakeout',
      rows.length, {
        code: 'shtsan',
        name: 'Sharp-tailed Sandpiper',
        rows: rows,
        detailsOn: !!detailsOn,
        reuseSaved: !!reuseSaved,
        iconic: true
      });
    var results = document.getElementById('spLookupResults');
    results.classList.add('stakeoutSptsMock');
    fillMapHost(document.getElementById('spLookupMap'),
      'Sharp-tailed Sandpiper recent places');
    var placeRule = Array.from(document.styleSheets).reduce(function (found, sheet) {
      if (found) return found;
      return Array.from(sheet.cssRules || []).find(function (rule) {
        return rule.selectorText === '.stakeoutPlaceDetails';
      }) || null;
    }, null);
    if (!placeRule || placeRule.style.background || placeRule.style.border
        || placeRule.style.padding) {
      throw new Error('Stakeout checklist rows returned to a visual bubble');
    }
    if (detailsOn) {
      await waitFor(function () {
        return document.querySelector('#spLookupUnwatched .hscard-md');
      }, 'Stakeout Iconic hotspots', 250);
    }
    var pendingHero = results.querySelector('.bchero');
    if (!results.querySelector(':scope > li > .bcbody .bcname') || !pendingHero) {
      throw new Error('Stakeout is not the production large species card');
    }
    // Queued production photos retain the original slot, not the settled fixture.
    var hero = pendingHero.cloneNode(false);
    pendingHero.replaceWith(hero);
    var heroPhoto = document.createElement('img');
    heroPhoto.className = 'birdpic';
    heroPhoto.alt = 'Sharp-tailed Sandpiper';
    heroPhoto.src = 'assets/birds/shtsan.jpg';
    hero.appendChild(heroPhoto);
    await decodeFixtureImage(heroPhoto, 'assets/birds/shtsan.jpg');
    document.defaultView.BirdIcons.fitHeroFrame(hero, heroPhoto);

    if (A.fgProgressReset) A.fgProgressReset();
    var loadBar = document.getElementById('loadBar');
    if (loadBar) loadBar.style.setProperty('display', 'none', 'important');
    markHost(document.getElementById('sec-spLookupBtn'),
      'Sharp-tailed Sandpiper Stakeout, Notes ' + (detailsOn ? 'on' : 'off'));
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  async function prepareBirdFinderMerged(A, document, sec) {
    ensureMockStyle(document);
    fixtureStatus(sec, 'Stakeout bird merged proposal');
    await prepareBirdSp(A, document, sec, 'calsp');
    await fillStakeoutSpecies(A, document, 'Stakeout bird selected candidate', 2, {
      code: 'wessan',
      name: 'Western Sandpiper',
      places: ['Smith Island', 'Crockett Lake'],
      finderContext: {
        query: 'Calidris sp.',
        code: 'wessan',
        name: 'Western Sandpiper'
      }
    });
    if (document.getElementById('spLookup').value !== 'Western Sandpiper') {
      throw new Error('selected Stakeout mock still shows the peep sp. query');
    }
    fillMapHost(document.getElementById('spLookupMap'),
      'Western Sandpiper recent places');
    markHost(document.getElementById('sec-spLookupBtn'),
      'Stakeout bird merged proposal');
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  async function prepareBirdSp(A, document, sec, nodeCode) {
    ensureMockStyle(document);
    nodeCode = nodeCode || 'bird1';
    var examples = [
      ['amerob', 'American Robin', 'Turdus migratorius'],
      ['amecro', 'American Crow', 'Corvus brachyrhynchos'],
      ['mallar3', 'Mallard', 'Anas platyrhynchos'],
      ['cangoo', 'Canada Goose', 'Branta canadensis'],
      ['sonspa', 'Song Sparrow', 'Melospiza melodia'],
      ['bkcchi', 'Black-capped Chickadee', 'Poecile atricapillus'],
      ['eursta', 'European Starling', 'Sturnus vulgaris'],
      ['glwgul', 'Glaucous-winged Gull', 'Larus glaucescens'],
      ['spotow', 'Spotted Towhee', 'Pipilo maculatus'],
      ['annhum', 'Anna\\'s Hummingbird', 'Calypte anna'],
      ['norfli', 'Northern Flicker', 'Colaptes auratus'],
      ['daejun', 'Dark-eyed Junco', 'Junco hyemalis'],
      ['houfin', 'House Finch', 'Haemorhous mexicanus'],
      ['bewwre', 'Bewick\\'s Wren', 'Thryomanes bewickii'],
      ['amegfi', 'American Goldfinch', 'Spinus tristis'],
      ['whcspa', 'White-crowned Sparrow', 'Zonotrichia leucophrys'],
      ['killde', 'Killdeer', 'Charadrius vociferus'],
      ['cedwax', 'Cedar Waxwing', 'Bombycilla cedrorum'],
      ['baleag', 'Bald Eagle', 'Haliaeetus leucocephalus'],
      ['osprey', 'Osprey', 'Pandion haliaetus'],
      ['stejay', 'Steller\\'s Jay', 'Cyanocitta stelleri'],
      ['bushti', 'Bushtit', 'Psaltriparus minimus'],
      ['rethaw', 'Red-tailed Hawk', 'Buteo jamaicensis'],
      ['calgul', 'California Gull', 'Larus californicus'],
      ['ribgul', 'Ring-billed Gull', 'Larus delawarensis'],
      ['wooduc', 'Wood Duck', 'Aix sponsa'],
      ['wessan', 'Western Sandpiper', 'Calidris mauri'],
      ['sposan', 'Spotted Sandpiper', 'Actitis macularius'],
      ['norsho', 'Northern Shoveler', 'Spatula clypeata'],
      ['semsan', 'Semipalmated Sandpiper', 'Calidris pusilla']
    ];
    var taxonomy = examples.map(function (row, index) {
      var scolop = row[0] === 'wessan' || row[0] === 'semsan'
        || row[0] === 'sposan';
      var gull = row[0] === 'calgul' || row[0] === 'ribgul';
      var plover = row[0] === 'killde';
      var charadriiform = scolop || gull || plover;
      return {
        speciesCode: row[0], comName: row[1], sciName: row[2],
        category: 'species',
        order: charadriiform ? 'Charadriiformes' : 'Aves',
        familySciName: scolop ? 'Scolopacidae'
          : (gull ? 'Laridae' : (plover ? 'Charadriidae' : 'Aves')),
        familyComName: scolop ? 'Sandpipers and Allies'
          : (gull ? 'Gulls, Terns, and Skimmers'
            : (plover ? 'Plovers and Lapwings' : 'Birds')),
        taxonOrder: index + 1
      };
    });
    var peepExtras = [
      ['leasan', 'Least Sandpiper', 'Calidris minutilla'],
      ['baisan', 'Baird\\'s Sandpiper', 'Calidris bairdii'],
      ['whrsan', 'White-rumped Sandpiper', 'Calidris fuscicollis'],
      ['pecsan', 'Pectoral Sandpiper', 'Calidris melanotos'],
      ['shtsan', 'Sharp-tailed Sandpiper', 'Calidris acuminata'],
      ['dunlin', 'Dunlin', 'Calidris alpina'],
      ['sander', 'Sanderling', 'Calidris alba'],
      ['cursan', 'Curlew Sandpiper', 'Calidris ferruginea'],
      ['stisan', 'Stilt Sandpiper', 'Calidris himantopus'],
      ['rocsan', 'Rock Sandpiper', 'Calidris ptilocnemis'],
      ['pursan', 'Purple Sandpiper', 'Calidris maritima'],
      ['bubsan', 'Buff-breasted Sandpiper', 'Calidris subruficollis'],
      ['redkno', 'Red Knot', 'Calidris canutus'],
      ['grekno', 'Great Knot', 'Calidris tenuirostris'],
      ['brbsan', 'Broad-billed Sandpiper', 'Calidris falcinellus'],
      ['litsti', 'Little Stint', 'Calidris minuta'],
      ['temsti', 'Temminck\\'s Stint', 'Calidris temminckii'],
      ['lotsti', 'Long-toed Stint', 'Calidris subminuta'],
      ['rensti', 'Red-necked Stint', 'Calidris ruficollis'],
      ['spbsan1', 'Spoon-billed Sandpiper', 'Calidris pygmaea'],
      ['ruff', 'Ruff', 'Calidris pugnax'],
      ['surfbi', 'Surfbird', 'Calidris virgata']
    ];
    taxonomy = taxonomy.concat(peepExtras.map(function (row, index) {
      return {
        speciesCode: row[0], comName: row[1], sciName: row[2],
        category: 'species', order: 'Charadriiformes',
        familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies',
        taxonOrder: examples.length + index + 1
      };
    }));
    for (var familyIndex = 0; familyIndex < 73; familyIndex++) {
      taxonomy.push({
        speciesCode: 'scofix' + familyIndex,
        comName: 'Scolopacidae fixture ' + (familyIndex + 1),
        sciName: 'Scolopfixture' + familyIndex + ' species',
        category: 'species', order: 'Charadriiformes',
        familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies',
        taxonOrder: 2000 + familyIndex
      });
    }
    for (var orderIndex = 0; orderIndex < 291; orderIndex++) {
      taxonomy.push({
        speciesCode: 'charfix' + orderIndex,
        comName: 'Charadriiformes fixture ' + (orderIndex + 1),
        sciName: 'Charfixture' + orderIndex + ' species',
        category: 'species', order: 'Charadriiformes',
        familySciName: 'Charfamily' + orderIndex,
        familyComName: 'Charadriiformes family ' + (orderIndex + 1),
        taxonOrder: 3000 + orderIndex
      });
    }
    for (var avesIndex = 0; avesIndex < 10751; avesIndex++) {
      taxonomy.push({
        speciesCode: 'avesfix' + avesIndex,
        comName: 'Aves fixture ' + (avesIndex + 1),
        sciName: 'Avesfixture' + avesIndex + ' species',
        category: 'species', order: 'Otherorder' + avesIndex,
        familySciName: 'Otherfamily' + avesIndex,
        familyComName: 'Other family ' + (avesIndex + 1),
        taxonOrder: 4000 + avesIndex
      });
    }
    taxonomy = taxonomy.concat([
      {
        speciesCode: 'bird1', comName: 'bird sp.', sciName: 'Aves sp.',
        category: 'spuh', order: '', familySciName: '',
        familyComName: '', taxonOrder: 1000
      },
      {
        speciesCode: 'shoreb1', comName: 'shorebird sp.',
        sciName: 'Charadriiformes sp. (shorebird sp.)', category: 'spuh',
        order: 'Charadriiformes', familySciName: '',
        familyComName: '', taxonOrder: 1002
      },
      {
        speciesCode: 'largesh', comName: 'large shorebird sp.',
        sciName: 'Charadriiformes sp. (large shorebird sp.)', category: 'spuh',
        order: 'Charadriiformes', familySciName: '',
        familyComName: '', taxonOrder: 1002.5
      },
      {
        speciesCode: 'scolop2', comName: 'Scolopacidae sp.',
        sciName: 'Scolopacidae sp.', category: 'spuh',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 1003
      },
      {
        speciesCode: 'calsp', comName: 'Calidris sp.',
        sciName: 'Calidris sp.', category: 'spuh',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 1004
      },
      {
        speciesCode: 'calidr', comName: 'peep sp.',
        sciName: 'Calidris sp. (peep sp.)', category: 'spuh',
        order: 'Charadriiformes', familySciName: 'Scolopacidae',
        familyComName: 'Sandpipers and Allies', taxonOrder: 1005
      },
      {
        speciesCode:'olwwar1',comName:'old world warbler sp.',
        sciName:'Passeriformes sp. (Old World warbler sp.)',category:'spuh',
        order:'Passeriformes',familySciName:'',taxonOrder:1006
      }
    ]);
    localStorage.setItem('ebird_species_v2:US-WA', JSON.stringify({
      at: Date.now(),
      rows: examples.map(function (row) {
        return { code: row[0], name: row[1], sci: row[2] };
      })
    }));
    var commonness = examples.map(function (row) {
      return { speciesCode: row[0] };
    });
    var oldFetch = document.defaultView.fetch;
    document.defaultView.fetch = function (url) {
      if (/data\\/obs\\/US-WA\\/recent\\?back=30&maxResults=10000/.test(String(url))) {
        return Promise.resolve({
          ok: true, status: 200,
          headers: { get: function () { return null; } },
          json: function () { return Promise.resolve(commonness); },
          text: function () { return Promise.resolve(JSON.stringify(commonness)); }
        });
      }
      return oldFetch.apply(this, arguments);
    };
    A.setSpuhModel(document.defaultView.Spuh.createFromTaxonomy(taxonomy));
    document.getElementById('spLookup').value =
      nodeCode === 'calidr' ? 'peep sp.' : 'bird sp.';
    try {
      await A.renderSpuhNode(nodeCode);
    } finally {
      document.defaultView.fetch = oldFetch;
    }
    var host = document.getElementById('spLookupQueryHelp');
    var list = host.querySelector('.spuhcandidatecards');
    var more = host.querySelector('.spuhcandidatemore');
    var bounded = nodeCode === 'calidr' || nodeCode === 'olwwar1';
    var expectedRows = bounded ? 0 : nodeCode === 'calsp' ? 2 : 25;
    if (expectedRows ? !list || list.children.length !== expectedRows : !!list) {
      throw new Error((nodeCode === 'calidr' ? 'peep sp.' : 'bird sp.')
        + ' did not paint its regional bird list');
    }
    if (list) {
      var bounds=list.getBoundingClientRect();
      if ([].some.call(list.querySelectorAll('.spuhcandidatecard'),function(card){
        var rect=card.getBoundingClientRect();
        return rect.left<bounds.left-.5 || rect.right>bounds.right+.5
          || card.scrollWidth>card.clientWidth+.5;
      })) throw new Error('candidate species cards do not fit in the result');
    }
    if (/\b\d+ recent reports?\b|Most reported/i.test(host.textContent)) {
      throw new Error('Stakeout candidate presence became a false report count');
    }
    if (bounded || nodeCode === 'calsp' ? !!more
        : (!more || more.textContent.trim() !== 'Show 5 more of 30 birds')) {
      throw new Error((nodeCode === 'calidr' ? 'peep sp.' : 'bird sp.')
        + ' has the wrong Show-more state');
    }
    if (nodeCode === 'calidr' && (!/Exact membership unpublished/.test(host.textContent)
        || host.querySelector('.spuhpathalternate, .spuhtaxmarked[data-spuh="shoreb1"], .spuhtaxmarked[data-spuh="largesh"]'))) {
      throw new Error('bounded peep sp. must retain unresolved membership without false equivalence');
    }
    markHost(host, 'Stakeout bird regional '
      + (nodeCode === 'calidr' ? 'peep sp.' : 'bird sp.') + ' candidates');
    sec.dataset.mockAt = 'spLookupBtn';
    sec.dataset.mockReady = 'true';
    return true;
  }
  function assertDetailedHierarchyLayout(document) {
    var root = document.querySelector(
      '#spLookupQueryHelp .spuhresultdetails[open] .spuhtaxsteps');
    var levels = root ? [].slice.call(root.querySelectorAll(
      ':scope > .spuhtaxstep')) : [];
    if (!levels.length) throw new Error('detailed hierarchy has no visible levels');
    levels.forEach(function (level) {
      var marker = level.querySelector(':scope > .spuhtaxmarker');
      var content = level.querySelector(':scope > .spuhtaxstepbody');
      if (!marker || !content) {
        throw new Error('detailed hierarchy level is missing its marker or label');
      }
      var markerRect = marker.getBoundingClientRect();
      var contentRect = content.getBoundingClientRect();
      if (markerRect.right > contentRect.left - 5) {
        throw new Error('detailed hierarchy marker overlaps a label: marker right '
          + markerRect.right.toFixed(1) + ', label left '
          + contentRect.left.toFixed(1));
      }
      if (content.scrollWidth > content.clientWidth + 0.5) {
        throw new Error('detailed hierarchy label overflows its column');
      }
    });
    var heading = document.querySelector('#spLookupQueryHelp .spuhhierarchyhead h3');
    if (!heading || heading.scrollWidth > heading.clientWidth + 0.5
        || heading.getClientRects().length > 1) {
      throw new Error('taxonomic hierarchy heading wraps or clips');
    }
  }
  window.FIX = {
    before: fixtureBefore,
    prepare: fixturePrepare,
    prepareTwitches: prepareTwitches,
    fillFixturePhotos: fillFixturePhotos,
    fillMegaIndex: fillMegaIndex,
    prepareF629Nightly: prepareF629Nightly,
    prepareF629BirdGen: prepareF629BirdGen,
    prepareWatchPatches: prepareWatchPatches,
    prepareCompare: prepareCompare,
    prepareStakeoutReports: prepareStakeoutReports,
    prepareStakeoutChecklistProgressive: prepareStakeoutChecklistProgressive,
    prepareF634Stakeout: prepareF634Stakeout,
    prepareF837: prepareF837,
    prepareStakeoutBggn: prepareStakeoutBggn,
    prepareBirdReports: async function(scan,preview) {
      var A=window.__app, bird={code:'amerob',name:'American Robin'};
      A.setActiveReport('wa'); A.setCountyView('');
      if(preview==='history'){
        await preparePersonalFixture(A,window,{yearList:[bird]},[bird]);
        fixtureBefore('spLookupBtn',A,document);
        var stamp=A.todayStr()+' 08:00',matches=[1,8,16,21,26];
        var summaries=Array.from({length:36},function(_,i){
          return {subId:'S1491LAYOUT'+i,locId:'L1491LAYOUT',
            obsDt:stamp+':'+String(i).padStart(2,'0')};
        });
        summaries.forEach(function(row,i){A.seedChecklistView(row.subId,Object.assign({},row,{
          numSpecies:23,durationHrs:1,obs:matches.indexOf(i)>=0?[{speciesCode:bird.code,howMany:1}]:[]
        }));});
        A.seedEbirdCache('product/lists/L1491LAYOUT?maxResults=12',summaries.slice(0,12));
        A.seedEbirdCache('product/lists/L1491LAYOUT?maxResults=200',summaries);
        await fillStakeoutSpecies(A,document,'Representative five-report history',1,{
          code:bird.code,name:bird.name,rows:[Object.assign({},summaries[1],{
            speciesCode:bird.code,comName:bird.name,locName:'Representative busy public park',
            lat:47.76,lng:-122.16,howMany:1,numSpecies:23,durationHrs:1,obsValid:true
          })]
        });
      }
      var results=await (${require('./bird-report-layout').toString()})(scan,preview,null,preparePersonalFixture);
      if(preview==='history'){
        A.fgCancelAll('Representative bird-report preview complete');
        A.fgProgressReset();
        await new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(resolve);});});
      }
      var at=preview==='history'?'spLookupBtn':'easyBtn',sec=document.getElementById('sec-'+at);
      sec.dataset.mockAt=at;sec.dataset.mockReady='true';sec.dataset.mockData='true';
      var host=document.getElementById(preview==='history'?'spLookupRecent':'easyCommonResults');
      host.dataset.mockData='true';
      var label=document.createElement('p');label.className='mocklabel';
      label.textContent='REPRESENTATIVE STUB DATA - not current sightings';sec.prepend(label);
      return results;
    },
    prepareTop100Sync: async function() {
      var A=window.__app;
      var birds=[{code:'amerob',name:'American Robin'},{code:'annhum',name:"Anna's Hummingbird"},
        {code:'norfli',name:'Northern Flicker'},{code:'mallar',name:'Mallard'},
        {code:'coripl',name:'Common Ringed Plover'},{code:'amgplo',name:'American Golden-Plover'}];
      A.setActiveReport('wa');A.setCountyView('');
      await preparePersonalFixture(A,window,{yearList:birds.slice(0,3)},birds);
      await (${require('./top100-sync-layout').toString()})(function(label){return {label:label};},true);
      var sec=document.getElementById('sec-rankBtn');
      sec.dataset.mockAt='rankBtn';sec.dataset.mockReady='true';sec.dataset.mockData='true';
      var label=document.createElement('p');label.className='mocklabel';
      label.textContent='REPRESENTATIVE STUB DATA - not your current standing';sec.prepend(label);
      return true;
    },
    prepareStakeoutSpts: prepareStakeoutSpts,
    prepareF389Stakeout: prepareF389Stakeout,
    prepareBirdFinderMerged: prepareBirdFinderMerged,
    prepareBirdSp: prepareBirdSp,
    assertDetailedHierarchyLayout: assertDetailedHierarchyLayout,
    rankings: {
      rows: [
        { rank: 1, name: 'ada lovelace', species: 1204, checklists: 980, recent: 'Common Ringed Plover (Aug. 28, 2026)' },
        { rank: 2, name: 'Wilhelmina Featherstonehaugh', species: 987, checklists: 720, recent: 'Sharp-tailed Sandpiper (Aug. 27, 2026)' },
        { rank: 3, name: 'Grace Hopper', species: 902, checklists: 611, recent: 'Ruff (Aug. 26, 2026)' },
        { rank: 4, name: 'Alan Turing', species: 874, checklists: 590, recent: 'Marbled Godwit (Aug. 29, 2026)' },
        { rank: 182, name: 'Sample Birder', species: 209, checklists: 331, recent: 'American Golden-Plover (Aug. 29, 2026)' }
      ],
      me: { rank: 182, name: 'Sample Birder', species: 209, checklists: 331 }
    },
    rarityHtml: function () {
      return document.getElementById('results') ? '' : '';
    },
    spuhRows: (function () {
      function s(code, name, sci, order, family, n, familyCom) {
        return { speciesCode: code, comName: name, sciName: sci,
          category: 'species', order: order, familySciName: family,
          familyComName: familyCom || family, taxonOrder: n };
      }
      function u(code, name, sci, order, family, n, familyCom) {
        return { speciesCode: code, comName: name, sciName: sci,
          category: 'spuh', order: order, familySciName: family,
          familyComName: familyCom || family, taxonOrder: n };
      }
      return [
        s('whttro', 'White-tailed Tropicbird', 'Phaethon lepturus',
          'Phaethontiformes', 'Phaethontidae', 0, 'Tropicbirds'),
        s('semsan', 'Semipalmated Sandpiper', 'Calidris pusilla',
          'Charadriiformes', 'Scolopacidae', 1, 'Sandpipers and Allies'),
        s('wessan', 'Western Sandpiper', 'Calidris mauri',
          'Charadriiformes', 'Scolopacidae', 2, 'Sandpipers and Allies'),
        s('solsan', 'Solitary Sandpiper', 'Tringa solitaria',
          'Charadriiformes', 'Scolopacidae', 3, 'Sandpipers and Allies'),
        s('lesyel', 'Lesser Yellowlegs', 'Tringa flavipes',
          'Charadriiformes', 'Scolopacidae', 4, 'Sandpipers and Allies'),
        s('ribgul', 'Ring-billed Gull', 'Larus delawarensis',
          'Charadriiformes', 'Laridae', 5),
        s('calgul', 'California Gull', 'Larus californicus',
          'Charadriiformes', 'Laridae', 6),
        s('mallar3', 'Mallard', 'Anas platyrhynchos',
          'Anseriformes', 'Anatidae', 7, 'Ducks, Geese, and Waterfowl'),
        u('bird1', 'bird sp.', 'Aves sp.', '', '', 100),
        u('charad', 'Charadriiformes sp.', 'Charadriiformes sp.',
          'Charadriiformes', '', 101),
        u('shoreb1', 'shorebird sp.', 'Charadriiformes sp. (shorebird sp.)',
          'Charadriiformes', '', 102),
        u('largesh', 'large shorebird sp.',
          'Charadriiformes sp. (large shorebird sp.)',
          'Charadriiformes', '', 102.5),
        u('scolop2', 'Scolopacidae sp.', 'Scolopacidae sp.',
          'Charadriiformes', 'Scolopacidae', 103, 'Sandpipers and Allies'),
        u('calsp', 'Calidris sp.', 'Calidris sp.',
          'Charadriiformes', 'Scolopacidae', 104),
        u('calidr', 'peep sp.', 'Calidris sp. (peep sp.)',
          'Charadriiformes', 'Scolopacidae', 105),
        u('trinsp', 'Tringa sp.', 'Tringa sp.',
          'Charadriiformes', 'Scolopacidae', 106),
        u('larsp', 'Larus sp.', 'Larus sp.',
          'Charadriiformes', 'Laridae', 107)
      ];
    }())
  };
})();
</script>`;

// ------------------------------------------------------------------- server
let onShot = null;
const assetResponses = new Map();
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/__harness') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#fff}'
      + 'iframe{width:' + WIDTH + 'px;height:' + HEIGHT + 'px;border:0;display:block}</style>'
      + '<iframe id="f" src="/index.html"></iframe>');
    return;
  }
  let rel = url.replace(/^\//, '') || 'index.html';
  const file = path.join(WWW, rel);
  if (!file.startsWith(WWW) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    if (url.startsWith('/assets/birds/')) {
      const rows = assetResponses.get(url) || [];
      rows.push({ status: 404, bytes: Buffer.byteLength('nope'), contentType: 'text/plain' });
      assetResponses.set(url, rows);
    }
    res.writeHead(404); res.end('nope'); return;
  }
  const ext = path.extname(file).toLowerCase();
  if (ext === '.html') {
    let html = fs.readFileSync(file, 'utf8');
    html = html.replace(/<head(\s[^>]*)?>/i, (m) => m + BOOTSTRAP.replace('__SCALE__', String(SCALE)));
    res.writeHead(200, { 'Content-Type': MIME[ext] });
    res.end(html); return;
  }
  const contentType = MIME[ext] || 'application/octet-stream';
  const content = fs.readFileSync(file);
  if (url.startsWith('/assets/birds/')) {
    const rows = assetResponses.get(url) || [];
    rows.push({ status: 200, bytes: content.length, contentType: contentType });
    assetResponses.set(url, rows);
  }
  res.writeHead(200, { 'Content-Type': contentType });
  res.end(content);
});

// ---------------------------------------------------------------------- CDP
function cdp(wsUrl) {
  let WebSocket;
  try { WebSocket = require('ws'); }
  catch (e) {
    console.error('mockups: needs the `ws` package (npm i -D ws)');
    process.exit(2);
  }

  const ws = new WebSocket(wsUrl);
  let id = 0; const waiting = new Map(), eventHandlers = new Map();
  ws.on('message', (m) => {
    const msg = JSON.parse(m.toString());
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
    else if (msg.method && eventHandlers.has(msg.method)) {
      eventHandlers.get(msg.method).forEach((handler) => handler(msg.params, msg.sessionId));
    }
  });
  const ready = new Promise((r) => ws.on('open', r));
  return {
    ready,
    send: (method, params, sessionId) => new Promise((res, rej) => {
      const n = ++id;
      waiting.set(n, (msg) => (msg.error ? rej(new Error(method + ': ' + msg.error.message)) : res(msg.result)));
      ws.send(JSON.stringify({ id: n, method, params, sessionId }));
    }),
    onEvent: (method, handler) => {
      const handlers = eventHandlers.get(method) || [];
      handlers.push(handler);
      eventHandlers.set(method, handlers);
      return () => {
        const index = handlers.indexOf(handler);
        if (index >= 0) handlers.splice(index, 1);
        if (!handlers.length) eventHandlers.delete(method);
      };
    },
    close: () => ws.close(),
  };
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(label + ' timed out after ' + ms + 'ms')), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function navigateMockupFrame(c, sessionId, params, label) {
  const loaded = new Set();
  let expected, finish;
  const unsubscribe = c.onEvent('Page.lifecycleEvent', (event, eventSession) => {
    if (eventSession !== sessionId || event.name !== 'load') return;
    const key = event.frameId + ':' + event.loaderId;
    loaded.add(key);
    if (key === expected && finish) finish();
  });
  try {
    return await withTimeout((async () => {
      const navigation = await c.send('Page.navigate', params, sessionId);
      if (navigation.errorText || !navigation.frameId || !navigation.loaderId) {
        throw new Error(label + ': navigation failed: '
          + (navigation.errorText || 'missing frame/loader identity'));
      }
      expected = navigation.frameId + ':' + navigation.loaderId;
      if (!loaded.has(expected)) await new Promise(resolve => { finish = resolve; });
      return navigation.frameId;
    })(), 10000, label + ' navigation');
  } finally {
    unsubscribe();
  }
}

async function main() {
  if (!CHROME) { console.error('mockups: no Chrome found (set CHROME_BIN)'); process.exit(2); }
  fs.mkdirSync(OUT, { recursive: true });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mockups-'));

  const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox',
    '--hide-scrollbars', '--force-device-scale-factor=1',
    '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--window-size=' + (WIDTH + 420) + ',' + (HEIGHT + 200),
    'about:blank'], { stdio: ['ignore', 'ignore', 'ignore'] });

  let cleaned = false;
  const kill = () => {
    if (cleaned) return;
    if (process.platform === 'win32') {
      try { spawnSync('taskkill', ['/PID', String(ch.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {}
      try {
        spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
          "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | "
          + "Where-Object { $_.CommandLine -like '*" + path.basename(profile)
          + "*' } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force "
          + "-ErrorAction Stop } catch {} }"], { stdio: 'ignore' });
      } catch (e) {}
    } else {
      try { process.kill(-ch.pid, 'SIGKILL'); }
      catch (e) { try { ch.kill('SIGKILL'); } catch (e2) {} }
      try { spawnSync('pkill', ['-9', '-f', path.basename(profile)], { stdio: 'ignore' }); }
      catch (e) {}
    }
    for (let i = 0; i < 10 && fs.existsSync(profile); i++) {
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
      if (fs.existsSync(profile)) {
        const until = Date.now() + 200;
        while (Date.now() < until) { /* wait for Windows file handles */ }
      }
    }
    cleaned = !fs.existsSync(profile);
    if (!cleaned) {
      console.error('MOCKUP CHROME LEAK: profile still exists at ' + profile);
    }
  };
  process.once('exit', kill);

  // ⚠️ READ THE PORT FROM THE PROFILE, NOT FROM stderr.
  //
  // Parsing the DevTools URL out of stderr is the documented trick and it does
  // not work on this build — `--headless=new` prints nothing there, so the
  // first version of this script timed out every run. Chrome always writes
  // `DevToolsActivePort` into its user-data-dir once the socket is up, which
  // is the same fact without the guesswork.
  const portFile = path.join(profile, 'DevToolsActivePort');
  const wsUrl = await (async () => {
    for (let i = 0; i < 120; i++) {
      try {
        const txt = fs.readFileSync(portFile, 'utf8').split('\n');
        if (txt.length >= 2 && txt[0].trim()) {
          return 'ws://127.0.0.1:' + txt[0].trim() + txt[1].trim();
        }
      } catch (e) { /* not written yet */ }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('Chrome never wrote DevToolsActivePort in ' + profile);
  })();

  const c = cdp(wsUrl);
  await c.ready;
  const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
  await c.send('Page.enable', {}, sessionId);
  await c.send('Page.setLifecycleEventsEnabled', { enabled: true }, sessionId);
  await c.send('Network.enable', {}, sessionId);
  await c.send('Runtime.enable', {}, sessionId);
  c.onEvent('Runtime.bindingCalled', async (event, eventSession) => {
    if (eventSession !== sessionId || event.name !== '__fixturePhotoBytes') return;
    let request, result;
    try {
      request = JSON.parse(event.payload);
      const url = new URL(request.source, origin + '/');
      const match = /^\/assets\/birds\/([a-z0-9_-]+)\.(jpg|png)$/.exec(url.pathname);
      if (url.origin !== origin || !match
          || BUNDLED_ICON_EXTENSIONS[match[1]] !== '.' + match[2]) {
        throw new Error('Unknown bundled fixture photo: ' + request.source);
      }
      const bytes = fs.readFileSync(path.join(BIRD_ICON_DIR, match[1] + '.' + match[2]));
      result = {source:'data:' + MIME['.' + match[2]] + ';base64,' + bytes.toString('base64')
        + (url.search ? '#' + url.search.slice(1) : '')};
    } catch (error) {
      result = {error:error.message};
    }
    try {
      await c.send('Runtime.evaluate', {
        expression:'window.__fixturePhotoResult(' + JSON.stringify(request && request.id)
          + ',' + JSON.stringify(result) + ')',
        contextId:event.executionContextId
      }, sessionId);
    } catch (error) {
      console.error('Fixture photo owner unavailable: ' + error.message);
    }
  });
  await c.send('Runtime.addBinding', {name:'__fixturePhotoBytes'}, sessionId);
  const birdRequests = new Map(), birdNetworkEvents = [];
  c.onEvent('Network.requestWillBeSent', (params, eventSession) => {
    if (eventSession !== sessionId || !params.request.url.includes('/assets/birds/')) return;
    birdRequests.set(params.requestId, params.request.url);
    birdNetworkEvents.push({ event: 'request', url: params.request.url });
  });
  c.onEvent('Network.responseReceived', (params, eventSession) => {
    if (eventSession !== sessionId || !params.response.url.includes('/assets/birds/')) return;
    birdNetworkEvents.push({
      event: 'response', url: params.response.url,
      status: params.response.status, mimeType: params.response.mimeType
    });
  });
  c.onEvent('Network.loadingFailed', (params, eventSession) => {
    if (eventSession !== sessionId || !birdRequests.has(params.requestId)) return;
    birdNetworkEvents.push({
      event: 'failed', url: birdRequests.get(params.requestId),
      errorText: params.errorText, canceled: params.canceled || false,
      blockedReason: params.blockedReason || ''
    });
  });
  await c.send('Emulation.setTimezoneOverride', {
    timezoneId: 'America/Los_Angeles',
  }, sessionId);
  const origin = 'http://127.0.0.1:' + port;
  await navigateMockupFrame(c, sessionId, { url: origin + '/__harness' }, 'mockup harness');
  const { frameTree } = await c.send('Page.getFrameTree', {}, sessionId);
  if (!frameTree.childFrames || frameTree.childFrames.length !== 1) {
    throw new Error('mockup harness must contain exactly one app iframe');
  }
  const appFrameId = frameTree.childFrames[0].frame.id;

  const shots = ONLY.length
    ? SHOTS.concat(REVIEW_SHOTS).filter((s) => ONLY.includes(s.id)) : SHOTS;
  const made = [], blank = [];
  for (const shot of shots) {
    const shotHeight = shot.viewportHeight || HEIGHT;
    let measuredHostHeight = null;
    if (shot.freshApp) {
      await navigateMockupFrame(c, sessionId, {
        url: origin + '/index.html?shot=' + encodeURIComponent(shot.id),
        frameId: appFrameId,
      }, shot.id);
    }
    // Everything runs INSIDE the iframe, which is the box with the real width.
    // ⚠️ Do NOT declare a local named `document` here: `var` hoists, so the
    // first line would dereference the local (undefined) rather than the outer
    // document, and the whole expression throws before it starts.
    const expr = `(async function () {
      var frame = window.document.getElementById('f');
      if (!frame) return 'no iframe';
      frame.style.height = ${shotHeight} + 'px';
      var w = frame.contentWindow;
      var A = w.__app, doc = w.document;
      if (!A) return 'no __app seam (the app did not boot)';
      try { await (async function (document, FIX) { ${shot.prep} })(doc, w.FIX); }
      catch (e) { return 'prep: ' + (e && e.message || e); }
      var scrollTarget = ${JSON.stringify(shot.scrollTo || '')}
        ? doc.querySelector(${JSON.stringify(shot.scrollTo || '')}) : null;
      if (scrollTarget && scrollTarget.scrollIntoView) {
        var scrollY = scrollTarget.getBoundingClientRect().top + w.scrollY;
        w.scrollTo(0, Math.max(0, scrollY - 180));
      } else {
        w.scrollTo(0, 0);
      }
      return 'ok';
    })()`;
    const r = await withTimeout(
      c.send('Runtime.evaluate', {
        expression: expr, returnByValue: true, awaitPromise: true
      }, sessionId),
      shot.prepTimeoutMs || 15000,
      shot.id + ' preparation'
    );
    const verdict = r.result && r.result.value;
    if (verdict !== 'ok') {
      console.error('  !! ' + shot.id + ': ' + verdict);
      const failedAsset = String(verdict).match(/\/assets\/birds\/[^ )]+/);
      if (failedAsset) {
        const assetPath = failedAsset[0].split('?')[0];
        console.error('  .. fixture asset responses: '
          + JSON.stringify(assetResponses.get(assetPath) || []));
        console.error('  .. browser asset network: '
          + JSON.stringify(birdNetworkEvents.filter((event) => event.url.includes(assetPath))));
      }
      continue;
    }
    await new Promise((r2) => setTimeout(r2, 700));
    if (shot.at) {
      const readyProbe = await c.send('Runtime.evaluate', {
        expression: `(function () {
          var d = document.getElementById('f').contentDocument;
          var w = d && d.defaultView;
          var anchor = d.getElementById(${JSON.stringify(shot.at)});
          var sec = anchor && anchor.closest ? anchor.closest('section') : null;
          if (!sec) return JSON.stringify({ error: 'missing section' });
          var host = d.getElementById(${JSON.stringify(shot.host || '')});
          if (!host) return JSON.stringify({ error: 'missing result host' });
          function visible(el) {
            if (!el || el.hidden) return false;
            var s = el.ownerDocument.defaultView.getComputedStyle(el);
            var r = el.getBoundingClientRect();
            return s.display !== 'none' && s.visibility !== 'hidden'
              && r.width > 0 && r.height > 0;
          }
          var hr = host.getBoundingClientRect();
          var globalLoading = visible(d.getElementById('loadBar'));
          var loading = [].slice.call(sec.querySelectorAll(
            '.status,.hint,[aria-busy="true"]')).filter(function (el) {
              return visible(el)
                && /^\\s*(loading|reading|ranking|sampling|scanning|collecting|finding|looking|refreshing)\\b/i
                  .test(el.textContent || '');
            }).map(function (el) { return (el.textContent || '').trim().slice(0, 80); });
          var allowedDisabled = ${JSON.stringify(shot.allowDisabled || [])};
          var disabled = [].slice.call(sec.querySelectorAll('button:disabled'))
            .filter(function (el) {
              return visible(el) && !allowedDisabled.some(function (selector) {
                return el.matches(selector);
              });
            }).map(function (el) { return el.id || el.textContent.trim(); });
          var map = ${JSON.stringify(shot.map || '')}
            ? d.getElementById(${JSON.stringify(shot.map || '')}) : null;
          var expected = ${JSON.stringify(shot.expects || [])};
          var missing = expected.filter(function (selector) {
            return !d.querySelector(selector);
          });
          var captureHeight = ${shot.fullPage ? 'Math.max(600, d.documentElement.scrollHeight)' : shotHeight};
          var captureExpected = ${JSON.stringify(shot.requiredInCapture || [])};
          var captureMissing = captureExpected.filter(function (selector) {
            var el = d.querySelector(selector);
            if (!el) return true;
            var rect = el.getBoundingClientRect();
            var top = rect.top + w.scrollY;
            var bottom = rect.bottom + w.scrollY;
            return top < 0 || bottom > captureHeight;
          });
          return JSON.stringify({
            at: sec.dataset.mockAt || '',
            ready: sec.dataset.mockReady === 'true',
            isStatic: sec.dataset.mockStatic === 'true',
            sectionVisible: visible(sec),
            hostVisible: visible(host),
            data: host.getAttribute('data-mock-data') === 'true',
            hostHeight: +hr.height.toFixed(1),
            text: (host.innerText || '').replace(/\\s+/g, ' ').trim().length,
            controls: host.querySelectorAll('button,input,select,a[href],details').length,
            inCapture: hr.bottom > 0 && hr.top < captureHeight,
            captureHeight: captureHeight,
            captureMissing: captureMissing,
            globalLoading: globalLoading,
            loading: loading,
            disabled: disabled,
            missing: missing,
            mapReady: !map || (visible(map) && map.getAttribute('data-mock-map') === 'true'),
            signature: host.innerHTML.length + ':' + host.childElementCount
          });
        })()`, returnByValue: true }, sessionId);
      const ready = JSON.parse(readyProbe.result.value || '{}');
      ready.expectedAt = shot.at;
      ready.maxHostHeight = shot.maxHostHeight || 0;
      ready.minControls = shot.minControls == null ? 3 : shot.minControls;
      measuredHostHeight = ready.hostHeight;
      const readinessProblems = shotReadinessProblems(ready);
      if (readinessProblems.length) {
        console.error('  !! ' + shot.id + ': STUB NOT READY — '
          + readinessProblems.join(', ') + ' · ' + JSON.stringify(ready)
          + '. The active section, not the footer, must '
          + 'carry representative data.');
        blank.push(shot.id);
        continue;
      }
      await new Promise((r2) => setTimeout(r2, 150));
      const stableProbe = await c.send('Runtime.evaluate', {
        expression: `(function () {
          var d = document.getElementById('f').contentDocument;
          var host = d.getElementById(${JSON.stringify(shot.host || '')});
          return host ? host.innerHTML.length + ':' + host.childElementCount : '';
        })()`, returnByValue: true }, sessionId);
      if (stableProbe.result.value !== ready.signature) {
        console.error('  !! ' + shot.id + ': FIXTURE CHANGED AFTER READY — '
          + ready.signature + ' -> ' + stableProbe.result.value);
        blank.push(shot.id);
        continue;
      }
    }
    if (shot.fullPage) {
      await c.send('Runtime.evaluate', {
        expression: `(function () {
          var f = document.getElementById('f');
          var d = f && f.contentDocument;
          if (!d) return 0;
          var h = Math.max(600, d.documentElement.scrollHeight);
          f.style.height = h + 'px';
          window.scrollTo(0, 0);
          return h;
        })()`,
        returnByValue: true
      }, sessionId);
    }
    if (shot.at === 'hotBtn' || shot.at === 'stakeHsBtn') {
      const reading = await c.send('Runtime.evaluate', {
        expression: `(function () {
          var d = document.getElementById('f').contentDocument;
          var measure = ${require('./card-readability').toString()};
          return Array.from(d.querySelectorAll(${JSON.stringify(shot.at === 'hotBtn'
            ? '#hotResults .busypatch' : '#stakeHsResults .hscard-lg')})).map(measure);
        })()`, returnByValue: true
      }, sessionId);
      const cards = reading.result.value;
      console.log('  hotspot readability ' + WIDTH + '/' + SCALE + ': ' + JSON.stringify(cards));
      if (!cards.length || cards.some(card => card.wordBroken || card.titleClipped)) {
        console.error('Hotspot title crushed inside its card: ' + JSON.stringify(cards));
        blank.push(shot.id);
        continue;
      }
    }
    // Measure the real painted height inside the frame so a short surface is
    // not padded with a screenful of background.
    const hr = await c.send('Runtime.evaluate', {
      expression: `(function () { var d = document.getElementById('f').contentDocument;
        return ${shot.fullPage ? 'Math.max(600, d.documentElement.scrollHeight)'
          : `Math.min(${shotHeight}, Math.max(600, d.documentElement.scrollHeight))`}; })()`,
      returnByValue: true }, sessionId);
    const h = Number(hr.result.value) || shotHeight;
    if (shot.at === 'myYearBody') {
      const readability = await c.send('Runtime.evaluate', {
        expression: `(function () {
          var d = document.getElementById('f').contentDocument;
          var measure = ${require('./card-readability').toString()};
          var cards = Array.from(d.querySelectorAll('#myYearList > li'));
          var results = cards.map(measure);
          var control = d.createElement('ul');
          control.className = 'obs big xl';
          control.innerHTML = d.defaultView.SpeciesCards.medium({
            name: 'American Robin', icon: '<span class="thumb"></span>',
            below: '<button class="secondary speciesWatchlistAction">Add to watchlist</button>'
          });
          cards[0].parentElement.parentElement.appendChild(control);
          var reference = measure(control.firstElementChild);
          control.remove();
          return {cards:results, control:reference};
        })()`, returnByValue: true
      }, sessionId);
      const metrics = readability.result.value;
      console.log('  readability ' + WIDTH + '/' + SCALE + ': ' + JSON.stringify(metrics));
      if (!metrics || [...metrics.cards, metrics.control].some(card =>
        card.wordBroken || card.titleClipped || card.actions.some(action => action.clipped))) {
        console.error('  !! ' + shot.id + ': internal card text breaks or clips');
        blank.push(shot.id);
      }
    }
    if (shot.id.startsWith('f1288-setup-loading')) {
      const geometry = await c.send('Runtime.evaluate', {
        expression: `(function () {
          var f = document.getElementById('f'), w = f.contentWindow, d = w.document;
          return { parentScroll: window.scrollY, frameTop: f.getBoundingClientRect().top,
            parentHeight: window.innerHeight, frameHeight: w.innerHeight,
            visualHeight: w.visualViewport.height, visualTop: w.visualViewport.offsetTop,
            headerTop: d.querySelector('#setupSheet .sheethead').getBoundingClientRect().top,
            footerBottom: d.getElementById('setupSheetActions').getBoundingClientRect().bottom };
        })()`, returnByValue: true
      }, sessionId);
      console.log('  loading capture geometry ' + JSON.stringify(geometry.result.value));
    }
    if (shot.id.startsWith('f1502-chooser-')) {
      const geometry = await c.send('Runtime.evaluate', {
        expression: `(function () {
          var f=document.getElementById('f'), w=f.contentWindow, d=w.document;
          var chooser=d.getElementById('regionChooser'), recent=d.getElementById('regionChooserRecent');
          return {parentScroll:window.scrollY, frameTop:f.getBoundingClientRect().top,
            appScroll:w.scrollY, chooserScroll:chooser.scrollTop, recentScroll:recent.scrollLeft,
            headingTop:d.getElementById('regionChooserTitle').getBoundingClientRect().top,
            recentCodes:Array.from(recent.children).map(function(button){return button.textContent;})};
        })()`, returnByValue: true
      }, sessionId);
      console.log('  chooser capture geometry ' + JSON.stringify(geometry.result.value));
      const metrics=geometry.result.value;
      if(!metrics||metrics.parentScroll!==0||metrics.frameTop!==0||metrics.chooserScroll!==0
          ||metrics.headingTop<0||metrics.headingTop>=shotHeight
          ||(shot.id.endsWith('no-recent')?metrics.recentCodes.length!==0:metrics.recentCodes.length!==4)) {
        console.error('  !! '+shot.id+': chooser heading or optional Recent is not ready for capture');
        blank.push(shot.id);
        continue;
      }
    }
    if (['spuhcompact','oldworldhierarchy','section-spLookupBtn'].includes(shot.id)) {
      await c.send('Emulation.setFocusEmulationEnabled',{enabled:true},sessionId);
      const focused = await c.send('Runtime.evaluate', {
        expression:`(function(){
          var d=document.getElementById('f').contentDocument;
          var s=d.querySelector('.spuhresultdetails > summary.spuhdetailslink, .spuhtaxdetails > summary.spuhdetailslink');
          if(!s || s.getBoundingClientRect().height<44 || s.parentElement.open) return false;
          s.focus({preventScroll:true});
          return d.activeElement===s && /Show Hierarchy Details/.test(s.textContent);
        })()`,returnByValue:true
      },sessionId);
      if (!focused.result.value) throw new Error('F1667 native hierarchy disclosure must be visible and keyboard focusable');
      for (const [key,code,value,open] of [['Enter','Enter',13,true],[' ','Space',32,false]]) {
        const text=code==='Enter'?'\r':' ';
        await c.send('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:value,
          nativeVirtualKeyCode:value,text,unmodifiedText:text},sessionId);
        await c.send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:value},sessionId);
        const state=await c.send('Runtime.evaluate',{
          expression:`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
            var d=document.getElementById('f').contentDocument;
            var s=d.querySelector('.spuhresultdetails > summary.spuhdetailslink, .spuhtaxdetails > summary.spuhdetailslink');
            resolve({open:s.parentElement.open,text:s.textContent.trim(),
              focused:d.activeElement===s,documentFocused:d.hasFocus()});
          })))`,awaitPromise:true,returnByValue:true
        },sessionId);
        if(state.result.value.open!==open
            || state.result.value.text!==(open?'Hide':'Show')+' Hierarchy Details')
          throw new Error('F1667 native '+code+' must '+(open?'open':'close')+' hierarchy details: '+JSON.stringify(state.result.value));
      }
      console.log('  F1667 native Enter opens and Space closes visible hierarchy details');
    }
    const png = await c.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width: WIDTH, height: h, scale: 2 },
      captureBeyondViewport: true,
    }, sessionId);
    const name = shot.id + '-' + WIDTH + 'px.png';
    // ⚠️ F248. A GENERATOR THAT SILENTLY EMITS A BLANK PAGE IS WORSE THAN
    // NONE — it is the F197 failure in picture form: a check that reports
    // success by never looking. A shot can go blank without any error at all
    // (a prep that no longer matches the DOM, a section that renders empty
    // offline), and a folder of white rectangles would be trusted exactly as
    // much as a folder of real ones.
    //
    // Measured on the surface, not on the file: PNG size is a poor proxy —
    // an all-white 393x1400 image compresses to a few KB, but so does a
    // legitimately sparse screen. What distinguishes them is CONTENT, so the
    // page is asked how much it actually painted.
    const probe = await c.send('Runtime.evaluate', {
      expression: `(function () {
        var d = document.getElementById('f').contentDocument;
        if (!d || !d.body) return JSON.stringify({ text: 0, nodes: 0 });
        var root = ${JSON.stringify(shot.at || '')}
          ? (function () {
              var a = d.getElementById(${JSON.stringify(shot.at || '')});
              return a && a.closest ? a.closest('section') : null;
            }())
          : d.getElementById('menuPanel');
        if (!root) return JSON.stringify({ text: 0, nodes: 0 });
        return JSON.stringify({
          text: (root.innerText || '').replace(/\\s+/g, ' ').trim().length,
          nodes: root.querySelectorAll('*').length
        });
      })()`, returnByValue: true }, sessionId);
    const seen = JSON.parse(probe.result.value || '{}');
    // The menu is a large grid; a section may intentionally be compact. The
    // stricter per-host readiness check above carries the data guarantee.
    if (shotLooksBlank(seen, !!shot.at || !!shot.menuState)) {
      console.error('  !! ' + shot.id + ': BLANK — only ' + (seen.text || 0)
        + ' chars and ' + (seen.nodes || 0) + ' elements painted. The shot was '
        + 'NOT written; fix the prep rather than shipping a white rectangle.'
        + ' (A previous good PNG is left in place — the run exits non-zero and'
        + ' says so, because destroying good output to record a failure would'
        + ' lose both.)');
      blank.push(shot.id);
      continue;
    }
    fs.writeFileSync(path.join(OUT, name), Buffer.from(png.data, 'base64'));
    made.push({ name, title: shot.title, h });
    console.log('  ' + name.padEnd(28) + WIDTH + 'x' + h
      + (shot.maxHostHeight ? ' · result host ' + measuredHostHeight + 'px' : ''));
  }

  // An index, so the folder is browsable rather than a pile of PNGs.
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  fs.writeFileSync(path.join(OUT, 'README.md'),
    '# UI mockups — ' + WIDTH + 'px\n\n'
    + 'Generated ' + stamp + ' UTC by `node assets/mockups.js`.\n\n'
    + '⚠️ Laid out inside an iframe of an exact CSS width. Chrome\'s\n'
    + '`--window-size` does **not** set the layout viewport on Windows — it\n'
    + 'lays out at 500px and crops the PNG, which looks exactly like a real\n'
    + 'right-edge clip. Do not replace this with `--screenshot`.\n\n'
    + '**Render profile:** ' + WIDTH + 'px at ' + SCALE + '× app text size.\n\n'
    + made.map((m) => '### ' + m.title + '\n\n![' + m.title + '](' + m.name + ')\n').join('\n')
    + '\n');

  c.close(); kill(); server.close();
  console.log(made.length + ' mockup(s) -> ' + OUT);
  if (blank.length) {
    console.error('BLANK SHOTS: ' + blank.join(', ')
      + ' — a mockup folder you cannot trust is worse than none.');
  }
  process.exit(mockupRunPassed(made.length, shots.length, blank) ? 0 : 1);
}

module.exports = {
  CONTRACT, STUB_SPEC, SECTION_SHOTS, EXTRA_SHOTS, REVIEW_SHOTS, SHOTS,
  fixtureIconPath, fixtureImageNeedsRefresh, isolateFixturePhotoSlot, decodeFixtureImage, preparePersonalFixture,
  shotReadinessProblems, shotLooksBlank,
  mockupRunPassed, withTimeout, navigateMockupFrame, cdp, server, CHROME
};

if (require.main === module) {
  main().catch((e) => {
    console.error('mockups: ' + (e && e.message || e));
    process.exit(1);
  });
}
