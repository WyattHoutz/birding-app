#!/usr/bin/env node
/**
 * Find what makes the page wider than the phone screen.
 *
 * Two blind fixes and one blind diagnostic all missed this bug for the same
 * reason: they only ever looked INSIDE `.panel`. The in-app reporter scanned
 * `.panel *`, and the containment fix was `.panel { overflow-x: clip }`. A
 * device screenshot then showed the whole page — navbar included — panning
 * sideways, which is chrome OUTSIDE any panel and therefore invisible to both.
 *
 * This drives real Chrome (jsdom has no layout engine, which is why the unit
 * suite cannot see this class of bug at all), serves www/ over HTTP so
 * localStorage behaves, walks every section, and reports EVERY element whose
 * right edge passes the viewport — not just the ones in a panel.
 *
 *   node assets/audit-overflow.js [width]
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');
const { withFixtureClock, advancingFixtureDate, capturedSeasonAt } = require('./fixture-clock');

const WWW = process.env.BIRDCHASER_WWW || path.join(__dirname, '..', 'www');
const WIDTH = +(process.argv[2] || 390);
const HEIGHT = 844;
const SCALE = process.argv[3] || '1';
const PROFILE = +SCALE > 1.3 ? 'high-visibility'
  : +SCALE > 1 ? 'large' : 'standard';
const BOUNDARY_PROBE = process.env.AUDIT_BOUNDARY_PROBE
  ? JSON.parse(fs.readFileSync(process.env.AUDIT_BOUNDARY_PROBE, 'utf8')) : null;

// F245/F251. LABELS WHOSE MID-WORD BREAK IS ACCEPTED.
//
// This must be EMPTY. The five entries previously here were manufactured by
// the harness: desktop Chrome's classic scrollbar consumed 15px, so a command
// labelled 393px actually measured documentElement.clientWidth == 378. The
// mockup generator already used --hide-scrollbars, and iOS uses non-consuming
// overlay scrollbars; both painted every word intact.
//
// Measured 2026-09-04, same worktree and browser:
//
//   without --hide-scrollbars  requested 393, measured 378 -> five breaks
//   with    --hide-scrollbars  requested 393, measured 393 -> zero breaks
//
// ANY label that splits mid-word now fails the sweep. A named device width that
// does not equal the measured app width fails separately below.
const MIDWORD_KNOWN = [];

// Windows dev box and Linux CI runner both have to find a browser. CHROME_BIN
// wins so a runner can point at whatever it actually installed.
const CHROME = [
  process.env.CHROME_BIN,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean).find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });

if (!CHROME) { console.error('No Chrome found (set CHROME_BIN)'); process.exit(2); }

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

// Injected before the app's own script: a key and a home so sections render,
// and a fetch stub so the sweep is offline and deterministic.
const BOOTSTRAP = `<script>
(function () {
  window.Date = (${advancingFixtureDate.toString()})(window.Date, ${capturedSeasonAt});
  var nativeConfirm = window.confirm;
  window.confirm = function (message) {
    return /^Are you sure you want to close setup\\?/.test(message) || nativeConfirm.call(window,message);
  };
  try {
    if (${process.env.AUDIT_FOCUS === 'debug-capture'}) {
      localStorage.setItem('ebird_debug_config_v1', ${JSON.stringify(process.env.AUDIT_DEBUG_CONFIG || '800|64|0|0')});
    }
    if (${process.env.AUDIT_FOCUS === 'logout'} && sessionStorage.getItem('logout-reload-probe')==='pending')
      throw new Error('Preserve the post-logout state instead of reseeding fixtures.');
    localStorage.setItem('ebird_api_key', 'AUDITKEY');
    localStorage.setItem('ebird_home_lat', '47.75');
    localStorage.setItem('ebird_home_lng', '-122.16');
    localStorage.setItem('ebird_report', 'wa');
    localStorage.setItem('bc_legacy_report_presets_v1', 'on');
    localStorage.setItem('ebird_species_v2:US-WA', JSON.stringify({t:Date.now(), rows:[
      {name:'Common Ringed Plover',code:'coripl'},
      {name:'American Golden-Plover',code:'amgplo'}
    ]}));
    localStorage.setItem('ebird_species_v3:2025.0:US-WA',
      localStorage.getItem('ebird_species_v2:US-WA'));
    localStorage.setItem('bc_display_profile', '__PROFILE__');
    // Layout-only, previously validated personal evidence; not a live source claim.
    var acquired = new Date(), pad = function (n) { return String(n).padStart(2, '0'); };
    var owner = {profile:'', identityRevision:0, region:'US-WA',
      period:'year:' + acquired.getFullYear(), taxonomy:'2025.0', schema:1};
    localStorage.setItem('bc_taxonomy_v1', JSON.stringify({edition:'2025.0',checkedAt:Date.now()}));
    localStorage.setItem('ebird_personal_list_v1:' + JSON.stringify(owner), JSON.stringify({
      owner:owner, coverage:'complete', declaredCount:1, unresolved:0, paginated:false,
      codes:['amerob'], rows:[{code:'amerob',name:'American Robin',observedAt:''}],
      source:'https://ebird.org/lifelist/US-WA?time=year', readAt:acquired.toISOString(),
      readDate:acquired.getFullYear() + '-' + pad(acquired.getMonth()+1) + '-' + pad(acquired.getDate())
    }));
  } catch (e) {}
  var realFetch = window.fetch;
  // Realistic-shaped eBird responses so sections actually RENDER. An empty
  // section cannot overflow, which is precisely how the first headless sweep
  // came back clean while the device kept side-scrolling.
  var LOC = [
    { locId: 'L1', locName: 'Edmonds Marsh & Willow Creek Hatchery (restricted access)', lat: 47.807, lng: -122.377 },
    { locId: 'L2', locName: 'Marymoor Park--Audubon Bird Loop', lat: 47.658, lng: -122.118 },
    { locId: 'L3', locName: 'Montlake Fill (Union Bay Natural Area)', lat: 47.657, lng: -122.291 }
  ];
  var SPP = [
    { speciesCode: 'rudtur', comName: 'Ruddy Turnstone', sciName: 'Arenaria interpres' },
    { speciesCode: 'bktgwa', comName: 'Black-throated Gray Warbler', sciName: 'Setophaga nigrescens' },
    { speciesCode: 'wesgre', comName: 'Western Grebe', sciName: 'Aechmophorus occidentalis' }
  ];
  function obsRows() {
    var out = [];
    for (var i = 0; i < 12; i++) {
      var s = SPP[i % SPP.length], l = LOC[i % LOC.length];
      out.push({
        speciesCode: s.speciesCode, comName: s.comName, sciName: s.sciName,
        locId: l.locId, locName: l.locName, lat: l.lat, lng: l.lng,
        obsDt: '2026-07-31 08:1' + (i % 10), howMany: i + 1,
        subId: 'S37840250' + i, userDisplayName: 'Eric Sandberg',
        obsValid: true, obsReviewed: false, locationPrivate: false
      });
    }
    return out;
  }
  window.fetch = function (url) {
    var u = String(url);
    if (/^https?:\\/\\/(localhost|127\\.)/.test(u) || /^[./]/.test(u)
      || u==='section-docs.json' || /^(region-boundaries|county-bounds)-(wa|hi)\\.json$/.test(u)) return realFetch.apply(this, arguments);
    window.__auditExternalCalls = (window.__auditExternalCalls || 0) + 1;
    var body = [];
    if (/ref\\/taxonomy/.test(u)) body = SPP;
    else if (/product\\/spplist/.test(u)) body = SPP.map(function (s) { return s.speciesCode; });
    else if (/ref\\/hotspot/.test(u)) body = LOC.map(function (l) {
      return { locId: l.locId, locName: l.locName, lat: l.lat, lng: l.lng, numSpeciesAllTime: 220, latestObsDt: '2026-07-31 08:00' };
    });
    else if (/product\\/lists/.test(u)) body = LOC.map(function (l, i) {
      return { subId: 'S9' + i, obsDt: new Date().toISOString().slice(0,10),
               isoObsDate: new Date().toISOString().slice(0,10) + ' 0' + i + ':00',
               numSpecies: 40 - i, userDisplayName: 'Eric Sandberg',
               loc: { locId: l.locId, locName: l.locName, latitude: l.lat, longitude: l.lng, isHotspot: true } };
    });
    else if (/data\\/obs|product\\/top100|product\\/stats/.test(u)) body = obsRows();
    return Promise.resolve({
      ok: true, status: 200,
      json: function () { return Promise.resolve(body); },
      text: function () { return Promise.resolve(JSON.stringify(body)); }
    });
  };
})();
</script>`;

const AUDIT = `<script>
(function () {
  var AUDIT_WIDTH = ${WIDTH};
  var AUDIT_SCALE = ${JSON.stringify(SCALE)};
  function sel(el) {
    if (!el || el === document.body) return 'body';
    var s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    var c = String(el.className || '').trim();
    if (c && typeof c === 'string') s += '.' + c.split(/\\s+/).slice(0, 3).join('.');
    return s;
  }
  function chain(el) {
    var out = [], n = el, i = 0;
    while (n && n !== document.body && i++ < 4) { out.push(sel(n)); n = n.parentElement; }
    return out.join(' < ');
  }
  function releaseLayoutChecks() {
    var panel = document.querySelector('section.panel:not([hidden])');
    if (!panel) return null;
    var host = document.createElement('div');
    host.innerHTML = '<h2><span class="fixturetitle">Leaderboard Ticks — Newest on board</span>'
      + '<button class="refreshbtn" type="button" aria-label="Reload">↻</button></h2>'
      + '<ul class="cklcards cklcards-sm"><li class="cklcard cklcard-sm">'
      + '<div class="cksummary"><div class="ckmain"><span class="cklead">2:00 PM</span>'
      + '<span class="ckmeta"><span class="fixtureplace">Discovery Park</span>'
      + '<span class="ckwho">Louis Kreemer AMEGFI ×30, AMEPIP ×2, AMRO ×18, '
      + 'BARSWA ×4, BCCH ×12, BEKI ×3, BHCO ×40, BLJA ×8, BOHEWA ×16</span>'
      + '<span class="ckage"><span class="ckageunit">12h</span> ago</span></span>'
      + '</div></div></li></ul>';
    panel.appendChild(host);
    var title = host.querySelector('.fixturetitle').getBoundingClientRect();
    var reload = host.querySelector('.refreshbtn').getBoundingClientRect();
    var summary = host.querySelector('.cksummary');
    function textRects(selector) {
      var range = document.createRange();
      range.selectNodeContents(host.querySelector(selector));
      return [].filter.call(range.getClientRects(), function (rect) { return rect.width > 0; });
    }
    var leadRects = textRects('.cklead'), placeRects = textRects('.fixtureplace');
    var lead = leadRects[leadRects.length - 1], place = placeRects[0];
    var age = host.querySelector('.ckage');
    var ageLineTops = {};
    var ageRange = document.createRange();
    ageRange.selectNodeContents(age);
    [].slice.call(ageRange.getClientRects()).forEach(function (rect) {
      if (rect.width || rect.height) ageLineTops[Math.round(rect.top)] = 1;
    });
    var result = {
      reloadInline: reload.top < title.bottom - 1,
      emptyMinHeight: parseFloat(getComputedStyle(summary).minHeight) || 0,
      ageLines: Object.keys(ageLineTops).length,
      ageHeight: age.getBoundingClientRect().height,
      ageLineHeight: parseFloat(getComputedStyle(age).lineHeight)
        || parseFloat(getComputedStyle(age).fontSize) * 1.2,
      metadataWrapped:
        Math.abs(place.top - lead.top) > Math.max(place.height, lead.height) * 0.5,
      metadataGap: place.left - lead.right
    };
    var cards = document.createElement('ul');
    cards.className = 'obs big xl';
    cards.innerHTML = window.SpeciesCards.medium({
      name: '<a href="#">Lewis\\'s Woodpecker</a>',
      icon: '<span class="thumb"></span>',
      distMi: 8.4,
      actions: '<button class="secondary speciesWatchlistAction">Remove from watchlist</button>'
    }) + window.SpeciesCards.medium({
      name: '<a href="#">Lewis\\'s Woodpecker</a>',
      icon: '<span class="thumb"></span>',
      below: '<button class="secondary speciesWatchlistAction">Remove from watchlist</button>'
    }) + window.SpeciesCards.medium({
      name: '<a href="#">American Robin</a>', icon: '<span class="thumb"></span>'
    });
    panel.appendChild(cards);
    if (panel.id === 'sec-myYearBody') {
      var readability = ${require('./card-readability').toString()};
      result.cardReadability = Array.from(cards.children).map(readability);
      if (innerWidth === 402 && Math.abs(parseFloat(getComputedStyle(document.documentElement)
          .getPropertyValue('--s')) - 1.2) < .01) {
        var oldTitle = document.createElement('style');
        oldTitle.textContent = '.obs.xl > li > .name > .ntext {grid-column:2!important;grid-row:1!important;margin-top:0!important;}';
        document.head.appendChild(oldTitle);
        result.cardReadabilityMutation = readability(cards.firstElementChild).wordBroken;
        oldTitle.remove();
        if (!result.cardReadabilityMutation) throw new Error('F1335 constrained-title mutation survived');
      }
    }
    cards.remove();
    host.remove();
    if (panel.id === 'sec-rankBtn') {
      result.rankColumns = [].map.call(panel.querySelectorAll('.rankrow'), function (row) {
        var stack = row.querySelector('.rankstack'), number = stack.querySelector('.hsnum, .rankna');
        var name = row.querySelector('.ntext'), link = row.querySelector('.rankbirdline a.splink');
        return {
          rank: number ? number.textContent : stack.textContent,
          reservedWidth: stack.getBoundingClientRect().width,
          contentWidth: Math.max.apply(Math, [].map.call(stack.children, function (child) {
            return child.getBoundingClientRect().width;
          })),
          gap: name.getBoundingClientRect().left - stack.getBoundingClientRect().right,
          decoration: link && getComputedStyle(link).textDecorationLine
        };
      });
      var icons = [].slice.call(panel.querySelectorAll('.rankbirdicon .thumb'));
      var reference = document.createElement('ul');
      reference.className = 'convoysppl';
      reference.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden';
      reference.innerHTML = '<li><span class="thumb"></span></li>';
      document.body.appendChild(reference);
      var compactSize = reference.querySelector('.thumb').getBoundingClientRect().width;
      reference.remove();
      result.latestBirdIcons = !icons.length && !panel.querySelector('.rankbirdline') ? null
        : compactSize > 0 && icons.length > 0
        && icons.length === panel.querySelectorAll('.rankbirdline').length && icons.every(function (icon) {
        var box = icon.getBoundingClientRect();
        return box.width >= compactSize * 1.25
          && Math.abs(box.height - box.width) < 0.5;
      });
    }
    return result;
  }
  function scan(label) {
    var setup = document.getElementById('setupSheet');
    if (setup && !setup.hidden) {
      var buttons = Array.from(setup.querySelectorAll('#setupSheetBody button, #setupSheetActions button')).filter(function (button) {
        return button.getBoundingClientRect().width > 0;
      });
      var viewport = window.visualViewport;
      var usableTop = viewport ? viewport.offsetTop : 0;
      var usableBottom = usableTop + (viewport ? viewport.height : window.innerHeight);
      buttons.filter(function (button) {
        return button.classList.contains('setupprimary')
          || ['setupContinueAvailable', 'setupSkipSeen', 'setupContinue', 'setupBack', 'setupReview'].indexOf(button.id) >= 0;
      }).forEach(function (button) {
        var rect = button.getBoundingClientRect();
        if (rect.top < usableTop - 0.5 || rect.bottom > usableBottom + 0.5)
          throw new Error('F1278 wizard action is outside the usable viewport: '
            + JSON.stringify({id:button.id,top:rect.top,bottom:rect.bottom,
              usableTop:usableTop,usableBottom:usableBottom}));
      });
      var footer = document.getElementById('setupSheetActions');
      var review = document.getElementById('setupReview');
      if (review) {
        var reviewBox = review.getBoundingClientRect();
        ['setupContinue', 'setupBack'].forEach(function (id) {
          var referenceBox = document.getElementById(id).getBoundingClientRect();
          if (Math.abs(reviewBox.left - referenceBox.left) > .5
              || Math.abs(reviewBox.right - referenceBox.right) > .5)
            throw new Error('F1301 Review setup must match the summary action edges');
        });
      }
      if (footer && footer.children.length
          && document.getElementById('setupSheetBody').getBoundingClientRect().bottom
            > footer.getBoundingClientRect().top + 0.5)
        throw new Error('F1278 scrolling content overlaps its action footer');
      var primary = buttons.filter(function (button) { return button.classList.contains('setupprimary'); });
      var options = document.getElementById('setupHomeOptions');
      var choosing = document.getElementById('setupSheetBody').dataset.setupStep === 'home'
        && options && options.children.length > 1;
      var seenStatus = document.getElementById('seenSetupStatus');
      var waiting = document.getElementById('setupSheetBody').dataset.setupStep === 'seen'
        && seenStatus && seenStatus.dataset.setupPending === 'true';
      var initial = document.getElementById('setupSheetBody').dataset.setupStep === 'loading';
      if (initial) {
        var activity = document.getElementById('setupPrefetchActivity');
        if (!activity || activity.getAttribute('role') !== 'status'
            || activity.dataset.setupPending !== 'true'
            || !/Setup continues automatically/.test(activity.textContent)
            || !/Close keeps this run/.test(activity.textContent)
            || !/Continue with available data stops pending checks/.test(activity.textContent))
          throw new Error('F1260 initial checks need announced automatic continuation');
      }
      if (waiting && (!document.getElementById('setupSkipSeen') || document.getElementById('setupContinue')))
        throw new Error('F1180 pending seen work needs Skip without a competing completion action');
      if (waiting && !/Please wait/.test(seenStatus.textContent))
        throw new Error('F1261 pending seen work needs immediate wait feedback');
      if (primary.length !== (choosing || waiting || initial ? 0 : 1))
        throw new Error('F1158 setup needs one recommended action except place choice or automatic acquisition: '
          + JSON.stringify({label:label,step:setup.dataset.setupStep,
            primary:primary.map(function(button){return button.id;})}));
      var reference = primary.length ? getComputedStyle(primary[0]) : null;
      var close = document.getElementById('setupSheetClose'), closeRect = close.getBoundingClientRect();
      if (closeRect.width >= setup.clientWidth / 2 || closeRect.width < 43.5 || closeRect.height < 43.5
        || (reference && parseFloat(getComputedStyle(close).fontSize) >= parseFloat(reference.fontSize)))
        throw new Error('F1157 Close must remain compact navigation with a usable touch target: '
          + JSON.stringify({width:closeRect.width,height:closeRect.height,
            closeFont:getComputedStyle(close).fontSize,primaryFont:reference&&reference.fontSize}));
      buttons.forEach(function (button) {
        var style = getComputedStyle(button), rect = button.getBoundingClientRect();
        if (button.id === 'setupHelp') {
          var circle=button.firstElementChild.getBoundingClientRect();
          if (Math.abs(rect.width - 44) > 0.5 || Math.abs(rect.height - 44) > 0.5
            || button.textContent !== '?' || button.scrollHeight > button.clientHeight + 1
            || Math.abs(circle.width-28)>0.5 || Math.abs(circle.height-28)>0.5
            || button.parentElement!==document.getElementById('setupStepTitle').parentElement)
            throw new Error('F1160 contextual help geometry: '+JSON.stringify({
              width:rect.width,height:rect.height,scrollHeight:button.scrollHeight,clientHeight:button.clientHeight,
              circleWidth:circle.width,circleHeight:circle.height,text:button.textContent}));
          return;
        }
        var main = button.classList.contains('setupprimary'), size = parseFloat(style.fontSize);
        var range = document.createRange(); range.selectNodeContents(button);
        var clipped = Array.from(range.getClientRects()).some(function (line) {
          return line.left < rect.left - 1 || line.right > rect.right + 1
            || line.top < rect.top - 1 || line.bottom > rect.bottom + 1;
        });
        if (style.textDecorationLine !== 'none' || rect.height < 43.5
          || button.scrollWidth > button.clientWidth + 1
          || clipped
          || (main && size < 20 * Number(AUDIT_SCALE) - 0.5)
          || (!main && reference && (size >= parseFloat(reference.fontSize)
            || style.backgroundColor === reference.backgroundColor)))
          throw new Error('F1155/F1158 competing or clipped setup button: ' + button.id
            + ' ' + JSON.stringify({width:rect.width,height:rect.height,font:size,
              clientWidth:button.clientWidth,scrollWidth:button.scrollWidth,whiteSpace:style.whiteSpace,clipped:clipped}));
      });
    }
    var vw = document.documentElement.clientWidth;
    var items = [], all = document.querySelectorAll('body *'), maxRight = 0;
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      // SVG className is an SVGAnimatedString, so a string test on it silently
      // never matches; getAttribute('class') works for HTML and SVG alike.
      // Ancestry catches the panes, the class catches an unparented tile.
      var cls = (el.getAttribute && el.getAttribute('class')) || '';
      if (/leaflet-/.test(cls)) continue;
      if (el.closest && el.closest('.leaflet-container')) continue;
      var r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      // These explicit surfaces scroll horizontally; their focused fixtures
      // verify every choice/column is reachable, not merely clipped.
      var recentStrip = el.closest && el.closest('#regionChooserRecent, .prosharedwrap');
      var recentBox = recentStrip && recentStrip.getBoundingClientRect();
      var recentClip = recentBox && ['auto', 'scroll'].indexOf(getComputedStyle(recentStrip).overflowX) >= 0
        && recentBox.left >= -0.5 && recentBox.right <= vw + 0.5;
      var right = recentClip ? Math.min(r.right, recentBox.right) : r.right;
      var left = recentClip ? Math.max(r.left, recentBox.left) : r.left;
      if (left > right) continue;
      if (right > maxRight) maxRight = right;
      var over = right - vw;
      if (over > 0.5) {
        items.push({ sel: chain(el), over: +over.toFixed(1), width: +r.width.toFixed(1), left: +r.left.toFixed(1) });
      }
      // The other half, never checked until now: a box that starts before the
      // left edge makes the page just as draggable, and the device screenshot
      // showed the panel's LEFT edge clipped.
      if (left < -0.5) {
        items.push({ sel: chain(el), over: +(-left).toFixed(1), width: +r.width.toFixed(1),
                     left: +r.left.toFixed(1), side: 'LEFT' });
      }
    }
    items.sort(function (a, b) { return b.over - a.over; });
    // A control that is hard to SEE is also hard to HIT. Measured rather than
    // asserted in CSS, because a later restyle can shrink a box without ever
    // touching the rule that promised 44px.
    // F142, the VoiceOver half. A control whose only content is an emoji is
    // perfectly legible on screen and useless through a screen reader: "lady
    // beetle button" instead of "Debug log". Emoji are matched by CODE POINT
    // range rather than by listing them, so a new icon cannot quietly slip in.
    var unnamed = [];
    var EMOJI = /[\u2190-\u2BFF\u2600-\u27BF\uFE0F\u{1F000}-\u{1FAFF}]/gu;
    var acts = document.querySelectorAll(
      'section.panel:not([hidden]) button, section.panel:not([hidden]) a[href],'
      + ' #navbar button, nav a, .toc a');
    for (var q = 0; q < acts.length; q++) {
      var ae = acts[q], ar = ae.getBoundingClientRect();
      if (ar.width === 0 && ar.height === 0) continue;
      var accessibleName = (ae.getAttribute('aria-label') || '').trim();
      if (accessibleName) continue;
      if (ae.getAttribute('aria-hidden') === 'true') continue;
      var txt = (ae.textContent || '').trim();
      var stripped = txt.replace(EMOJI, '').replace(/\s+/g, ' ').trim();
      if (!stripped) {
        unnamed.push({ sel: chain(ae), saw: txt.slice(0, 24) || '(empty)' });
      }
    }

    var small = [];
    if (document.documentElement.getAttribute('data-a11y') === 'on') {
      var tapsel = 'section.panel:not([hidden]) button, section.panel:not([hidden]) select, #navbar button';
      var taps = document.querySelectorAll(tapsel);
      for (var t = 0; t < taps.length; t++) {
        var te = taps[t], tr = te.getBoundingClientRect();
        if (tr.width === 0 && tr.height === 0) continue;   // not rendered
        if (tr.height < 43.5 || tr.width < 43.5) {
          small.push({ sel: chain(te), w: +tr.width.toFixed(1), h: +tr.height.toFixed(1) });
        }
      }
    }
    // F1422 retains Search, Go, Codes and Clear on one compact row.
    var controlRows = [];
    var searchInput = document.getElementById('spLookup');
    var searchBtn = document.getElementById('spLookupBtn');
    var codesBtn = document.getElementById('spCodesBtn');
    if (searchInput && searchBtn && codesBtn) {
      if (searchBtn.parentElement !== searchInput.parentElement) {
        controlRows.push({ kind: 'separate-authored-row' });
      }
      var inputRect = searchInput.getBoundingClientRect();
      var searchRect = searchBtn.getBoundingClientRect();
      var codesRect = codesBtn.getBoundingClientRect();
      if (searchRect.width && inputRect.width) {
        var searchCenter = (searchRect.top + searchRect.bottom) / 2;
        var inputCenter = (inputRect.top + inputRect.bottom) / 2;
        if (Math.abs(searchCenter - inputCenter) > 0.5) {
          controlRows.push({
            kind: 'not-same-line',
            center: +searchCenter.toFixed(1),
            actionCenter: +inputCenter.toFixed(1)
          });
        }
      }
      if (codesRect.width) {
        if (codesRect.width < 43.5 || codesRect.height < 43.5) {
          controlRows.push({
            kind: 'too-small',
            w: +codesRect.width.toFixed(1),
            h: +codesRect.height.toFixed(1)
          });
        }
      }
    }
    // F181. Text that is CRUSHED rather than clipped: a label broken in the
    // middle of a word. Invisible to every overflow check by construction —
    // the whole point of the collapse is that nothing passes the edge — and
    // invisible to jsdom, which has no line boxes at all. Measured from real
    // line boxes: a break is mid-word when a line ends on a non-space and the
    // next begins on one.
    var crushed = [];
    var midword = [];
    var tl = document.querySelectorAll('.tilelabel');
    for (var c = 0; c < tl.length; c++) {
      var cel = tl[c];
      if (!cel.offsetParent) continue;
      var rows = [], tw = document.createTreeWalker(cel, NodeFilter.SHOW_TEXT, null), tn;
      while ((tn = tw.nextNode())) {
        var tv = tn.nodeValue, curl = null;
        for (var ci = 0; ci < tv.length; ci++) {
          var rg = document.createRange(); rg.setStart(tn, ci); rg.setEnd(tn, ci + 1);
          var rr = rg.getBoundingClientRect(); if (!rr.height) continue;
          var rt = Math.round(rr.top);
          if (!curl || Math.abs(curl.top - rt) > 2) { curl = { top: rt, s: '' }; rows.push(curl); }
          curl.s += tv[ci];
        }
      }
      // A label needs at most one line per word — plus one, to allow a single
      // unavoidable split of one genuinely long word. Needing MORE lines than
      // that means words are being shredded, which is the collapse this
      // catches: measured at 320px/Easy read before the fix, five words were
      // rendered on 27 lines, one letter each, in a label column of 0px.
      var words = (cel.textContent || '').trim().split(/\\s+/).filter(Boolean).length;
      if (rows.length > words + 1) {
        crushed.push({ sel: chain(cel), lines: rows.length, words: words,
                       saw: rows.slice(0, 4).map(function (x) { return x.s; }).join('|'),
                       w: +cel.getBoundingClientRect().width.toFixed(1) });
      }
      // F245. A SINGLE mid-word break, which \`crushed\` above cannot see BY
      // CONSTRUCTION: one word split once is two lines for two words, which is
      // under its words+1 bar. That blind spot is why F232, F235 and F237 were
      // all reported from the device rather than caught here.
      //
      // Same line boxes, one extra test: a break is mid-word when a line ends
      // on a non-space AND the next begins on one. A hyphen is NOT counted —
      // "Under-birded" breaking at its hyphen is correct typography.
      var splitAt = null;
      for (var r2 = 0; r2 + 1 < rows.length; r2++) {
        if (/[^\\s-]$/.test(rows[r2].s) && /^\\S/.test(rows[r2 + 1].s)) {
          splitAt = rows[r2].s.trim() + ' | ' + rows[r2 + 1].s.trim();
          break;
        }
      }
      if (splitAt) {
        midword.push({ sel: chain(cel), broke: splitAt,
                       text: (cel.textContent || '').replace(/\\s+/g, ' ').trim(),
                       w: +cel.getBoundingClientRect().width.toFixed(1),
                       // F251. The audit says these break mid-word; a 393px
                       // render of the same menu and the owner's device photo
                       // both show clean wrapping. Three numbers settle which
                       // page each is looking at: the label's own box, its
                       // parent's box, and the computed font size. If they
                       // disagree with the render, the audit is measuring a
                       // state no reader ever sees.
                       fs: +parseFloat(getComputedStyle(cel).fontSize).toFixed(1),
                       pw: cel.parentElement
                         ? +cel.parentElement.getBoundingClientRect().width.toFixed(1) : -1,
                       liw: cel.closest && cel.closest('li')
                         ? +cel.closest('li').getBoundingClientRect().width.toFixed(1) : -1,
                       lines: rows.length,
                       // F251. A character Range and a word Range can disagree
                       // at a soft wrap boundary. The screenshot paints the
                       // word, so record the browser's rectangles for each
                       // WHOLE word beside the per-character line assignment.
                       // One rect means the word painted intact; two means it
                       // genuinely crossed the line.
                       wordRects: (function () {
                         var out = [], wt = document.createTreeWalker(
                           cel, NodeFilter.SHOW_TEXT, null), wn;
                         while ((wn = wt.nextNode())) {
                           var text = wn.nodeValue || '', wm;
                           var re = /\\S+/g;
                           while ((wm = re.exec(text))) {
                             var wr = document.createRange();
                             wr.setStart(wn, wm.index);
                             wr.setEnd(wn, wm.index + wm[0].length);
                             var rs = [].slice.call(wr.getClientRects())
                               .filter(function (x) { return x.width || x.height; })
                               .map(function (x) {
                                 return Math.round(x.top) + '@'
                                   + x.left.toFixed(1) + '+' + x.width.toFixed(1);
                               });
                             out.push(wm[0] + '=' + rs.join(','));
                           }
                         }
                         return out.join(' ');
                       })(),
                       // F251. What ELSE is inside the button, and how much of
                       // the 151px it takes. If the glyph plus padding leaves
                       // ~63px the label really is constrained; if it does not,
                       // the audit is measuring a layout the reader never sees.
                       sibs: (function () {
                         var out = [], pp = cel.parentElement;
                         if (!pp) return 'none';
                         for (var k = 0; k < pp.children.length; k++) {
                           var ch = pp.children[k];
                           out.push((ch.className || ch.tagName) + '='
                             + ch.getBoundingClientRect().width.toFixed(1));
                         }
                         var cs2 = getComputedStyle(pp);
                         out.push('pad=' + cs2.paddingLeft + '/' + cs2.paddingRight);
                         out.push('disp=' + cs2.display);
                         out.push('gap=' + (cs2.gap || cs2.columnGap || '-'));
                         return out.join(' ');
                       })(),
                       ww: getComputedStyle(cel).wordBreak + '/'
                         + getComputedStyle(cel).overflowWrap });
      }
    }
    // F232. Text CLIPPED on the left, which no overflow check can see by
    // construction: the glyphs fall outside an overflow:hidden ancestor, so
    // the document never gets wider and the sweep above reports 0.0px while
    // the phone shows "iscovery Park". Measured for real: a hanging indent
    // (a negative text-indent plus matching left padding) whose padding is won
    // by a more specific rule pulls its first line clean out of the row.
    // Only elements that OWN a negative indent or a negative left margin are
    // measured — text-indent inherits, so every inline descendant would
    // otherwise report the same cut three times — and only block boxes, since
    // a line box belongs to its block container.
    var clipped = [];
    var cands = document.querySelectorAll('section.panel:not([hidden]) *');
    for (var k = 0; k < cands.length; k++) {
      var ke = cands[k];
      // Leaflet positions marker panes with negative translated margins and
      // intentionally clips them to the map viewport during fit/zoom. Those
      // are map coordinates, not hanging-indent text; the overflow scan above
      // already excludes the same implementation detail.
      if (ke.closest && ke.closest('.leaflet-container')) continue;
      var kcs = getComputedStyle(ke);
      if (/^inline(?!-block|-flex|-grid)/.test(kcs.display) || kcs.display === 'none') continue;
      if (!(parseFloat(kcs.textIndent || '0') < -0.5
            || parseFloat(kcs.marginLeft || '0') < -0.5)) continue;
      var kr = ke.getBoundingClientRect();
      if (!kr.width || !kr.height) continue;
      var kfl = null;
      try {
        var krg = document.createRange();
        krg.selectNodeContents(ke);
        var krects = krg.getClientRects();
        for (var kj = 0; kj < krects.length; kj++) {
          if (!krects[kj].width && !krects[kj].height) continue;
          if (kfl == null || krects[kj].top <= krects[0].top + 1) {
            kfl = (kfl == null) ? krects[kj].left : Math.min(kfl, krects[kj].left);
          }
        }
      } catch (e) { kfl = null; }
      if (kfl == null) continue;
      // The nearest ancestor that actually clips, and the edge it clips at —
      // overflow clips at the PADDING box, so the border width is added on.
      var kclip = null, kn = ke;
      while (kn && kn !== document.documentElement) {
        var ncs = getComputedStyle(kn);
        if (ncs.overflowX && ncs.overflowX !== 'visible') {
          var nr = kn.getBoundingClientRect();
          kclip = { el: kn, left: nr.left + parseFloat(ncs.borderLeftWidth || 0) };
          break;
        }
        kn = kn.parentElement;
      }
      if (!kclip) continue;
      var kcut = kclip.left - kfl;
      if (kcut > 0.5) {
        clipped.push({ sel: chain(ke), cut: +kcut.toFixed(1),
                       ti: kcs.textIndent, pad: kcs.paddingLeft,
                       by: sel(kclip.el),
                       saw: (ke.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 34) });
      }
    }

    // F467. Shared state controls are a visual contract, not just class names.
    // Measure the actual rendered controls so a later flex rule cannot stretch
    // them across the row, clip a label, wrap one side of a joined pill, or
    // drift from the compact ordinary size or the 44px Easy-read size while
    // the DOM tests remain green.
    var sharedControls = [];
    var controls = document.querySelectorAll('.pressbtn, .twopill, .multipill');
    for (var sc = 0; sc < controls.length; sc++) {
      var control = controls[sc];
      if (!control.offsetParent) continue;
      var cr = control.getBoundingClientRect();
      var ccs = getComputedStyle(control);
      var problem = [];
      var labels = control.classList.contains('pressbtn')
        ? [control, control.querySelector('.presslabel')]
        : [].slice.call(control.querySelectorAll(':scope > .sortbtn'));
      if (labels.some(function (label) {
        return label && getComputedStyle(label).textDecorationLine !== 'none';
      })) problem.push('F902 button label must not be underlined');
      var expectedControlHeight = document.documentElement.getAttribute('data-a11y') === 'on'
        ? 44 : 30;
      var wrappingPicker = control.classList.contains('multipill');
      if (wrappingPicker ? cr.height < expectedControlHeight
        : Math.abs(cr.height - expectedControlHeight) > 0.5) {
        problem.push('SHARED CONTROL SIZE height ' + cr.height.toFixed(1) + 'px');
      }
      if (control.scrollWidth > control.clientWidth + 1) problem.push('content clipped: '
        + control.scrollWidth + ' into ' + control.clientWidth + ' (' + control.textContent.trim() + ')');
      if (parseFloat(ccs.flexGrow || '0') > 0) problem.push('flex-grow ' + ccs.flexGrow);
      if (cr.right > vw + 0.5 || cr.left < -0.5) problem.push('outside viewport');
      var typeEl = control.classList.contains('pressbtn')
        ? control : control.querySelector(':scope > .sortbtn');
      var typeSize = typeEl ? parseFloat(getComputedStyle(typeEl).fontSize || '0') : 0;
      var scale = parseFloat(getComputedStyle(document.documentElement)
        .getPropertyValue('--s') || '1');
      var expectedTypeSize = 12 * scale;
      if (Math.abs(typeSize - expectedTypeSize) > 0.25) {
        problem.push('SHARED CONTROL SIZE font ' + typeSize.toFixed(1)
          + 'px, expected ' + expectedTypeSize.toFixed(1) + 'px');
      }
      if (control.classList.contains('pressbtn')) {
        if (!control.querySelector('.pressicon') || !control.querySelector('.presslabel')) {
          problem.push('missing icon or text label');
        }
      } else {
        var sides = control.querySelectorAll(':scope > .sortbtn');
        if (control.classList.contains('multipill') ? sides.length < 3 : sides.length !== 2) {
          problem.push(sides.length + ' pill sides');
        }
        var top = null;
        for (var ss = 0; ss < sides.length; ss++) {
          var sr = sides[ss].getBoundingClientRect();
          if (top == null) top = sr.top;
          if (!wrappingPicker && Math.abs(sr.top - top) > 1) problem.push('sides wrapped');
          if (sr.left < cr.left - 1 || sr.right > cr.right + 1
            || sr.top < cr.top - 1 || sr.bottom > cr.bottom + 1) problem.push('side outside picker');
          if (Math.abs(sr.height - expectedControlHeight) > 0.5) {
            problem.push('side height ' + sr.height.toFixed(1) + 'px');
          }
          if (sides[ss].scrollWidth > sides[ss].clientWidth + 1) problem.push('side clipped');
          var range = document.createRange();
          range.selectNodeContents(sides[ss]);
          var lineTops = {};
          [].slice.call(range.getClientRects()).forEach(function (line) {
            if (line.width || line.height) lineTops[Math.round(line.top)] = 1;
          });
          if (Object.keys(lineTops).length > 1) problem.push('side label wrapped');
        }
      }
      if (problem.length) {
        sharedControls.push({
          sel: chain(control), issue: problem.join(', '),
          w: +cr.width.toFixed(1), h: +cr.height.toFixed(1)
        });
      }
    }

    var vis = document.querySelector('section.panel:not([hidden])');
    var hydrated = document.querySelector('[data-f740-fixture] .cktargets');
    var metadata = null;
    if (hydrated && hydrated.offsetParent) {
      var targetBox = hydrated.getBoundingClientRect();
      var cardBox = hydrated.closest('.cklcard').getBoundingClientRect();
      var metaBox = hydrated.closest('.ckmeta').getBoundingClientRect();
      metadata = {
        text: hydrated.textContent,
        targetRight: targetBox.right, metadataRight: metaBox.right,
        cardRight: cardBox.right, viewportRight: vw,
        whiteSpace: getComputedStyle(hydrated).whiteSpace
      };
    }
    var favoriteMap = null;
    var favoriteHeaders = [];
    if (label === 'sec-favResults') {
      var fm = document.getElementById('favMap'), fr = fm && fm.getBoundingClientRect();
      var smallReference = document.createElement('ul');
      smallReference.className = 'obs card-sm';
      smallReference.style.cssText = 'position:absolute;left:-10000px;visibility:hidden';
      smallReference.innerHTML = window.SpeciesCards.small({
        icon: '<span class="thumb"></span>',
        name: 'Shared small-card size reference'
      });
      document.body.appendChild(smallReference);
      var sharedSmallPhoto = smallReference.querySelector('.thumb').getBoundingClientRect();
      favoriteMap = {
        width: fr && fr.width, height: fr && fr.height,
        pins: fm ? fm.querySelectorAll('.leaflet-marker-icon').length : 0,
        controls: [].map.call(document.querySelectorAll('#favResults .favoritecard'), function (card) {
          var heading = card.querySelector(':scope > .name');
          var title = heading && heading.querySelector(':scope > .ntext');
          var button = heading && heading.querySelector(':scope > .favctl .favdel');
          var distance = heading && heading.querySelector(':scope > .hsdist');
          var br = button && button.getBoundingClientRect();
          var dr = distance && distance.getBoundingClientRect();
          var row = card.querySelector('.favspp > li:first-child > .name');
          var photo = row && row.querySelector('.thumb');
          var photoBox = photo && photo.getBoundingClientRect();
          var cardBox = card.getBoundingClientRect();
          var cardStyle = getComputedStyle(card);
          var expectedRight = cardBox.right - parseFloat(cardStyle.paddingRight)
            - parseFloat(cardStyle.borderRightWidth);
          var buttonStyle = button && getComputedStyle(button);
          return {
            inHeader: !!(button && button.closest('.name') === heading),
            geometry: {
              cardWidth: cardBox.width,
              titleClientWidth: title && title.clientWidth,
              titleScrollWidth: title && title.scrollWidth,
              buttonLeft: br && +br.left.toFixed(1),
              buttonRight: br && +br.right.toFixed(1),
              touchHeight: br && +br.height.toFixed(1),
              visibleHeight: button && +(button.querySelector('.favRemoveLabel') || button)
                .getBoundingClientRect().height.toFixed(1),
              distanceLeft: dr && +dr.left.toFixed(1),
              distanceRight: dr && +dr.right.toFixed(1),
              expectedRight: +expectedRight.toFixed(1)
            },
            betweenNameAndDistance: !!(title && br && dr
              && title.getBoundingClientRect().right <= br.left + 1
              && br.right <= dr.left + 1
              && (button.compareDocumentPosition(distance)
                & Node.DOCUMENT_POSITION_FOLLOWING)),
            distanceRight: !!(dr && Math.abs(dr.right - expectedRight) <= 1),
            distanceAligned: !!(br && dr && Math.abs(br.top - dr.top) <= 1),
            nameReadable: !!(title && title.clientWidth > 0
              && title.scrollWidth <= title.clientWidth + 1),
            exactPatch: !!(button && button.getAttribute('data-favorite-id')
              === card.getAttribute('data-favorite-id')),
            touchTarget: !!(br && br.width >= 44 && br.height >= 44),
            compactVisible: !!(button && button.querySelector('.favRemoveLabel')
              && button.querySelector('.favRemoveLabel').getBoundingClientRect().height
                < br.height - 1),
            noVerticalPadding: !!(buttonStyle
              && parseFloat(buttonStyle.paddingTop) <= 0.5
              && parseFloat(buttonStyle.paddingBottom) <= 0.5),
            photoMatchesSharedSmall: !photoBox || (
              Math.abs(photoBox.width - sharedSmallPhoto.width) <= 0.5
              && Math.abs(photoBox.height - sharedSmallPhoto.height) <= 0.5),
            noSpeciesRemoval: !card.querySelector('.favspp .favdel')
          };
        })
      };
      smallReference.remove();
      favoriteHeaders = [].map.call(document.querySelectorAll('#favResults .favoritecard'), function (card) {
        var title = card.querySelector('.ntext'), distance = card.querySelector('.hsdist');
        var number = card.querySelector('.hsnum'), facts = card.querySelector('.recentbox');
        var actualHeight = facts.getBoundingClientRect().top - number.getBoundingClientRect().top;
        var reference = card.cloneNode(true), action = reference.querySelector('.favctl');
        var referenceDistance = reference.querySelector('.hsdist');
        reference.querySelector('.name').appendChild(referenceDistance);
        if (action) action.remove();
        card.parentElement.appendChild(reference);
        var referenceHeight = reference.querySelector('.recentbox').getBoundingClientRect().top
          - reference.querySelector('.hsnum').getBoundingClientRect().top;
        reference.remove();
        return {
          height: actualHeight, reference: referenceHeight,
          distanceInHeader: distance.parentElement === card.querySelector('.name'),
          removalInHeader: !!card.querySelector(':scope > .name > .favctl .favdel')
            && !facts.querySelector('.favdel'),
          birdRows: facts.querySelectorAll('.favspp li').length,
          namesFit: [].every.call(facts.querySelectorAll('.favspp .ntext'), function (name) {
            var title = name.querySelector('a');
            if (!title) return false;
            var measure = document.createElement('canvas').getContext('2d');
            measure.font = getComputedStyle(title).font;
            return title.textContent.trim().split(/\\s+/).every(function (word) {
              return measure.measureText(word).width <= name.getBoundingClientRect().width + 0.5;
            });
          }),
          spacing: (function () {
            if (!facts.querySelector('.favspp > li')) return null;
            function geometry(c) {
              var text = c.querySelector('.name > .ntext').getBoundingClientRect();
              var meta = c.querySelector('.favmeta, .meta:not(:empty)').getBoundingClientRect();
              var first = c.querySelector('.sppl > li').getBoundingClientRect();
              var last = c.querySelector('.sppl > li:last-child').getBoundingClientRect();
              return {headerToFacts: meta.top - text.bottom,
                factsToBird: first.top - meta.bottom,
                birdToEnd: c.getBoundingClientRect().bottom - last.bottom,
                rowPadding: getComputedStyle(c.querySelector('.sppl > li')).paddingTop};
            }
            var favorite = geometry(card), control = card.cloneNode(true);
            var detail = control.querySelector('.recentbox');
            var meta = detail.querySelector('.favmeta'), list = detail.querySelector('.sppl');
            control.querySelector(':scope > .meta').innerHTML = meta.innerHTML;
            control.querySelector('.hslists').appendChild(list);
            list.classList.remove('favspp');
            detail.remove();
            card.parentElement.appendChild(control);
            var shared = geometry(control);
            control.remove();
            return {favorite: favorite, shared: shared};
          })(),
          titleTop: title.getBoundingClientRect().top - number.getBoundingClientRect().top,
          removalOnly: card.querySelectorAll('.favdel').length === 1
            && !!card.querySelector(':scope > .name > .favctl .favdel')
            && !facts.querySelector('.favdel') && !card.querySelector('.hsact')
            && !/Open in Maps|Open in eBird/.test(card.textContent)
        };
      });
    }
    var menuWarnings = [];
    var watchNames = [];
    var watchPhotos = [];
    var hotspotReadability = vis ? [].map.call(vis.querySelectorAll(
      '#hotResults .busypatch, #stakeHsResults .hscard-lg'),
      ${require('./card-readability').toString()}) : [];
    var busyScores = [].map.call(document.querySelectorAll('.surgehotspotmult'), function (score) {
      var box = score.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      var card = score.closest('li');
      var reference = card && (card.querySelector('.surge-essential')
        || card.querySelector('.busypatchreason') || card.querySelector('.surgeage'));
      var range = document.createRange(); range.selectNodeContents(score);
      var text = range.getBoundingClientRect();
      var icon = score.closest('.surgehotspotthumb').getBoundingClientRect();
      var title = card && card.querySelector('.surgealerttitle, .ntext > .hslink');
      var titleBox = title && title.getBoundingClientRect();
      return {text: score.textContent, width: box.width, textWidth: text.width,
        height: box.height, textHeight: text.height,
        iconWidth: icon.width, iconHeight: icon.height,
        topInset: text.top - box.top, bottomInset: box.bottom - text.bottom,
        lineHeight: getComputedStyle(score).lineHeight,
        font: parseFloat(getComputedStyle(score).fontSize),
        referenceFont: reference ? parseFloat(getComputedStyle(reference).fontSize) : 0,
        fits: [box, icon].every(function (bounds) {
          return text.left >= bounds.left - .5 && text.right <= bounds.right + .5
            && text.top >= bounds.top - .5 && text.bottom <= bounds.bottom + .5;
        }) && box.left >= icon.left - .5 && box.right <= icon.right + .5
          && box.top >= icon.top - .5 && box.bottom <= icon.bottom + .5
          && !(titleBox && text.right > titleBox.left + .5 && text.left < titleBox.right - .5
          && text.bottom > titleBox.top + .5 && text.top < titleBox.bottom - .5)};
    }).filter(Boolean);
    var flockHeading = null;
    if (label === 'sec-massBtn') {
      var heading = document.querySelector('#sec-massBtn > h2');
      var graphic = heading && heading.querySelector('.flockLogo');
      if (graphic) {
        var glyph = graphic.getBoundingClientRect(), parent = heading.getBoundingClientRect();
        var font = parseFloat(getComputedStyle(graphic).fontSize);
        flockHeading = {width: glyph.width, height: glyph.height, font: font,
          fits: glyph.width >= font * 1.5 && glyph.height >= font * .9
            && glyph.left >= parent.left - .5 && glyph.right <= parent.right + .5
            && glyph.top >= parent.top - .5 && glyph.bottom <= parent.bottom + .5};
      }
    }
    var progress = null;
    if (label.indexOf('(F1230') === 0) {
      var bar = document.getElementById('loadBar'), track = document.getElementById('loadBarTrack');
      var fill = document.getElementById('loadBarFill'), trackBox = track.getBoundingClientRect();
      var fillBox = fill.getBoundingClientRect(), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      var motion = reduced ? getComputedStyle(fill).animationName === 'none'
        : getComputedStyle(fill).animationName === 'loadBarSweep';
      var originalFillStyle = fill.style.cssText;
      // Exercise the real keyframes even on hosts that request reduced motion.
      fill.style.setProperty('animation', 'loadBarSweep 1s linear 1 both paused', 'important');
      var sweepSamples = [];
      [0, .25, .5, .75, 1].forEach(function (fraction) {
        fill.style.setProperty('animation-delay', -fraction + 's', 'important');
        var bounds = fill.getBoundingClientRect();
        sweepSamples.push({fraction: fraction, left: bounds.left,
          right: bounds.right, width: bounds.width});
      });
      fill.style.cssText = originalFillStyle;
      progress = {visible: !bar.hidden, mode: bar.dataset.progressMode,
        trackWidth: trackBox.width, fillWidth: fillBox.width,
        reduced: reduced, samples: sweepSamples,
        cycleContained: sweepSamples.length === 5 && sweepSamples.every(function (sample) {
          return sample.left >= trackBox.left - .5 && sample.right <= trackBox.right + .5;
        }),
        cycleMoves: sweepSamples.length === 5
          && Math.max.apply(null, sweepSamples.map(function (sample) { return sample.left; }))
            - Math.min.apply(null, sweepSamples.map(function (sample) { return sample.left; })) > 1,
        noPercentage: !track.hasAttribute('aria-valuenow'),
        motion: motion};
    }
    if (label === 'sec-nvResults') {
      var watchReadability = ${require('./card-readability').toString()};
      watchNames = [].map.call(document.querySelectorAll('#nvResults .nvrow'), function (row) {
        var reading = watchReadability(row);
        return { width: reading.width, required: reading.required };
      });
      watchPhotos = [].map.call(document.querySelectorAll('#nvResults .nvrow .thumb'), function (photo) {
        var box = photo.getBoundingClientRect();
        var row = photo.closest('.nvrow'), top = row.getBoundingClientRect().top;
        var button = row.querySelector('.nvdel'), action = button.getBoundingClientRect();
        var main = row.querySelector('.ntext'), text = main.getBoundingClientRect();
        var textBelow = getComputedStyle(row).display === 'grid'
          && getComputedStyle(main).gridRowStart === '2';
        var scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--s')) || 1;
        return {width: box.width, height: box.height,
          maximum: 80,
          topAligned: box.right <= text.left + 1 || box.bottom <= text.top + 1,
          usableRemove: button.textContent === 'Remove Watch' && action.width >= 44 && action.height >= 44};
      });
    }
    var savedSearch = [];
    if (label === 'sec-favResults' || label === 'sec-nvResults') {
      var prefix = label === 'sec-favResults' ? 'fav' : 'nv';
      var input = document.getElementById(prefix + 'Search');
      var search = document.getElementById(prefix + 'SearchBtn');
      var close = document.getElementById(prefix + 'SearchClear'), hidden = close.hidden;
      [true, false].forEach(function (closed) {
        close.hidden = closed;
        var ir = input.getBoundingClientRect(), br = search.getBoundingClientRect(), cr = close.getBoundingClientRect();
        savedSearch.push({favorite:prefix==='fav',closeHidden: closed, sameLine: Math.abs(
          (ir.top + ir.bottom) / 2 - (br.top + br.bottom) / 2) <= 1,
          inputOwnRow:br.top>=ir.bottom,actionsSameRow:favoriteActionsShareRow(br,cr),
          closeWidth:cr.width,closeHeight:cr.height,closeRight:cr.right,
          afterInput: br.left >= ir.right, inputWidth: ir.width,
          right: br.right, width: br.width, height: br.height});
      });
      close.hidden = hidden;
    }
    var migrationWords = [];
    if (label === 'sec-surgeBtn' || label === 'sec-bcBody') {
      var measureWord = document.createElement('canvas').getContext('2d');
      [].forEach.call(document.querySelectorAll('section.panel:not([hidden]) .birdcast-flight-label'), function (word) {
        var style = getComputedStyle(word), box = word.getBoundingClientRect();
        var range = document.createRange(); range.selectNodeContents(word);
        var lines = {};
        [].forEach.call(range.getClientRects(), function (rect) {
          if (rect.width) lines[Math.round(rect.top)] = true;
        });
        measureWord.font = style.font;
        var text = word.textContent.trim();
        var graphic = word.closest('.birdcast-alert-icon, .surgebirdcastthumb');
        var graphicStyle = getComputedStyle(graphic), graphicBox = graphic.getBoundingClientRect();
        var available = graphicBox.width - parseFloat(graphicStyle.borderLeftWidth)
          - parseFloat(graphicStyle.borderRightWidth);
        migrationWords.push({text: text, lines: Object.keys(lines).length,
          width: Math.min(box.width, available)
            - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          required: measureWord.measureText(text).width
            + (parseFloat(style.letterSpacing) || 0) * text.length});
      });
    }
    if (label === '(contents menu)') {
      ['excBtn'].forEach(function (at) {
        var tile = document.querySelector('#menuList .toclink[data-at="' + at + '"]');
        var subtitle = tile && tile.querySelector(':scope > .tilesub:not(.tileloadnotice)');
        var warning = tile && tile.querySelector(':scope > .tileextras > .tileloadnotice');
        function textRects(el) {
          if (!el) return [];
          var range = document.createRange();
          range.selectNodeContents(el);
          return [].slice.call(range.getClientRects()).filter(function (r) {
            return r.width || r.height;
          });
        }
        var sr = textRects(subtitle), wr = textRects(warning);
        var tr = tile && tile.getBoundingClientRect();
        var subtitleBottom = sr.length ? sr[sr.length - 1].bottom : 0;
        var warningTop = wr.length ? wr[0].top : 0;
        menuWarnings.push({
          at: at,
          subtitle: subtitle && subtitle.textContent.trim(),
          warning: warning && warning.textContent.trim(),
          title: tile && tile.querySelector('.tilelabel').textContent.trim(),
          withinTile: !!(tr && sr.length
            && sr.every(function (r) {
              return r.left >= tr.left && r.right <= tr.right
                && r.top >= tr.top && r.bottom <= tr.bottom;
            }) && wr.every(function (r) {
              return r.left >= tr.left && r.right <= tr.right
                && r.top >= tr.top && r.bottom <= tr.bottom;
            })),
          withinViewportWidth: !!(sr.length
            && sr.concat(wr).every(function (r) {
              return r.left >= 0 && r.right <= vw;
            }))
        });
      });
    }
    var alertEvidence = [];
    var patchHeader = null;
    if (label === 'sec-destBtn' || label === 'sec-excBtn' || label === 'sec-quickBtn') {
      var patchSection = document.getElementById(label), heading = patchSection.querySelector('h2');
      var next = heading.nextElementSibling;
      while (next && getComputedStyle(next).display === 'none') next = next.nextElementSibling;
      patchHeader = {
        toolbarNext: !!next && next.matches('.modeswitch'),
        actions: !!heading.querySelector('.docbtn') && !!heading.querySelector('.refreshbtn'),
        noBoilerplate: !patchSection.querySelector('.personalCoverageBox, #dayTripLoadNotice')
      };
    }
    var categoryFilter = null;
    if (label === '(F849 selected Mass Flock)') {
      var selected = document.querySelector('#surgeResults [data-count-kind="mass"]');
      var cards = [].slice.call(document.querySelectorAll('#surgeFeed > li'));
      var visibleCards = cards.filter(function (row) { return getComputedStyle(row).display !== 'none'; });
      categoryFilter = {
        pressed: selected.getAttribute('aria-pressed') === 'true',
        emphasized: selected.classList.contains('pressbtn')
          && getComputedStyle(selected.querySelector('.presslabel')).textDecorationLine === 'none',
        checkmark: getComputedStyle(selected, '::after').content.indexOf('\u2713') >= 0,
        onlyMass: visibleCards.length > 0 && visibleCards.every(function (row) {
          return row.getAttribute('data-alert-kind') === 'mass';
        }),
        otherKindsHidden: cards.some(function (row) {
          return row.getAttribute('data-alert-kind') !== 'mass' && getComputedStyle(row).display === 'none';
        })
      };
    }
    if (label === 'sec-surgeBtn') {
      [].forEach.call(document.querySelectorAll('#surgeFeed > li'), function (card) {
        var evidence = card.querySelector('template[data-surge-evidence]');
        if (!evidence || !evidence.content.querySelector('.surgefacts')) return;
        window.__app.showExcludedSheet('birdgen-alert-evidence', 'Alert evidence', '', evidence.innerHTML);
        var facts = document.querySelector('#appSheet .surgefacts');
        var extra = facts.closest('.surgeexplainextra');
        var style = getComputedStyle(facts);
        var extraStyle = extra && getComputedStyle(extra);
        var title = card.querySelector('.surgealerttitle');
        alertEvidence.push({
          belowHeadline: !!extra && extra.firstElementChild === facts
            && !facts.closest('.name'),
          matchesExtraStyle: !!extraStyle
            && ['fontSize','lineHeight','fontFamily','fontWeight','color'].every(function (key) {
              return style[key] === extraStyle[key];
            }),
          regularInlineEvidence: style.display === 'inline' && style.fontWeight === '400'
            && [].every.call(extra.querySelectorAll('*'), function (node) {
              var evidenceStyle = getComputedStyle(node);
              return evidenceStyle.fontWeight === '400'
                && evidenceStyle.fontSize === extraStyle.fontSize
                && evidenceStyle.display !== 'block' && evidenceStyle.display !== 'inline-block';
            }),
          selectiveHeadline: !!title && getComputedStyle(title).fontWeight === '400'
            && [].every.call(title.querySelectorAll('a'), function (link) {
              var named = link.matches('.splink,.hslink,.ppte-event-link')
                || link.closest('.surgebirdname');
              return getComputedStyle(link).fontWeight === (named ? '700' : '400')
                && getComputedStyle(link).textDecorationLine === 'none';
            })
            && [].every.call(title.querySelectorAll('.surgebirdname,.splink,.hslink,.ppte-event-link'), function (bird) {
              var birdStyle = getComputedStyle(bird);
              return birdStyle.fontWeight === '700'
                && birdStyle.color === getComputedStyle(card.querySelector('.name')).color;
            }),
          noInlineRarity: !card.querySelector('.surgebirdtag'),
          checklistLabeled: [].every.call(facts.querySelectorAll('.surgeabsolute a'), function (link) {
            var id = (link.getAttribute('data-href') || '').split('/').pop();
            return !!id && link.textContent.indexOf(id) >= 0;
          })
        });
        document.querySelector('#appSheet .sheetclose').click();
      });
    }
    var menuLayout = null;
    var menuList = document.getElementById('menuList');
    if (label === '(contents menu)' && menuList && menuList.getBoundingClientRect().width) {
      var menuBox = menuList.getBoundingClientRect();
      var fullRow = menuList.querySelector('.tocgroup').getBoundingClientRect();
      var birdGen = document.getElementById('recentBirdGen');
      var birdBox = birdGen && birdGen.getBoundingClientRect();
      var jargon = menuList.querySelector('.jargontip');
      var groups = [], menuOrder = [];
      [].forEach.call(menuList.children, function (li) {
        if (li.id === 'menuShortcutsTitle' || li.classList.contains('menuShortcut')
          || li.classList.contains('menuShortcutShelf')) return;
        if (li.classList.contains('tocgroup')) groups.push(li.textContent.trim());
        var link = li.querySelector('.toclink');
        if (link) menuOrder.push(link.dataset.at);
      });
      menuLayout = {
        groups: groups.slice(0, 2),
        order: menuOrder.slice(0, 8),
        gridWidth: menuBox.width,
        fullRowWidth: fullRow.width,
        birdWidth: birdBox && birdBox.width,
        leftDifference: birdBox && birdBox.left - menuBox.left,
        gridColumns: getComputedStyle(menuList).gridTemplateColumns,
        fullWidth: !!birdBox && Math.abs(birdBox.left - menuBox.left) <= 1
          && Math.abs(birdBox.width - menuBox.width) <= 1,
        regularTiles: [].every.call(menuList.querySelectorAll('.toclink'), function (link) {
          return getComputedStyle(link.closest('li')).gridColumnEnd === 'auto';
        }),
        shortcuts: Array.from(menuList.querySelectorAll('.menuShortcut .toclink')).map(function (button) {
          return button.dataset.at;
        }).join(',') === 'destBtn,stakeHsBtn,spLookupBtn,refreshBtn',
        frosted: ['light', 'dark'].every(function (theme) {
          var originalTheme = window.__app.getTheme();
          window.__app.setTheme(theme);
          var valid = [].every.call(menuList.querySelectorAll(':scope > li > .toclink'), function (tile) {
            var style = getComputedStyle(tile);
            return style.backgroundImage.indexOf('linear-gradient') >= 0
              && style.boxShadow.indexOf('inset') >= 0
              && style.backdropFilter === 'none' && style.animationName === 'none';
          }) && [].every.call(menuList.querySelectorAll('.menuShortcut .toclink'), function (tile) {
            return getComputedStyle(tile).boxShadow === 'none';
          });
          window.__app.setTheme(originalTheme);
          return valid;
        }),
        birdGenNormal: (function () {
          var bird = menuList.querySelector(':scope > li > .toclink[data-at="surgeBtn"]');
          var normal = menuList.querySelector(':scope > li > .toclink[data-at="destBtn"]');
          return !!bird && !!normal && !bird.querySelector('.menuPinnedIcon')
            && !!bird.querySelector('.tileicon')
            && Math.abs(bird.getBoundingClientRect().width - normal.getBoundingClientRect().width) <= .5;
        })(),
        jargonBetween: !!jargon && menuList.querySelectorAll('.jargontip').length === 1
          && jargon.previousElementSibling.querySelector('[data-at="stakeHsBtn"]') !== null
          && jargon.nextElementSibling.textContent.trim() === 'My Bird List'
      };
      window.__menuFirstGroupMargin = getComputedStyle(menuList.querySelector('.tocgroup')).marginTop;
    }
    var compactShortcuts = null, emptyShortcuts = null;
    if (label === '(F1036 compact shortcuts)') {
      compactShortcuts = (function () {
        var shelf = menuList.querySelector('.menuShortcutShelf');
        var items = shelf.querySelector('.menuShortcutItems');
        var shelfBox = shelf.getBoundingClientRect();
        var itemStyle = getComputedStyle(items);
        var columns = itemStyle.gridTemplateColumns.split(' ').filter(Boolean);
        var gap = parseFloat(itemStyle.columnGap);
        var scale = parseFloat(itemStyle.getPropertyValue('--s'));
        var expectedColumns = Math.max(1, Math.min(4, Math.floor(
          (items.getBoundingClientRect().width + gap + .01) / (64 * scale + gap))));
        var colourProbe = document.createElement('span');
        colourProbe.style.color = 'var(--safe-blue)';
        document.body.appendChild(colourProbe);
        var safeBlue = getComputedStyle(colourProbe).color;
        colourProbe.remove();
        var originalButtons = Array.from(menuList.querySelectorAll(':scope > li > .toclink'));
        var originalBorder = getComputedStyle(originalButtons[0]).borderColor;
        return {
          columns: columns.length,
          expectedColumns: expectedColumns,
          checks: {
            responsive: columns.length === expectedColumns,
            fourPins: items.children.length === 4,
            shown: !shelf.hidden && !document.getElementById('menuShortcutsTitle').hidden,
            contained: shelfBox.left >= menuList.getBoundingClientRect().left - .5
              && shelfBox.right <= menuList.getBoundingClientRect().right + .5,
            originalBorders: originalButtons.every(function (button) {
              return getComputedStyle(button).borderColor === originalBorder;
            })
          },
          tiles: Array.from(items.querySelectorAll('.toclink')).map(function (button) {
            var box = button.getBoundingClientRect();
            var labelNode = button.querySelector('.tilelabel'), labelBox = labelNode.getBoundingClientRect();
            var icon = button.querySelector('.tileicon'), style = getComputedStyle(button);
            var original = menuList.querySelector(':scope > li > .toclink[data-at="' + button.dataset.at + '"]');
            var wordsIntact = Array.from(labelNode.textContent.matchAll(/\\S+/g)).every(function (match) {
              var range = document.createRange();
              range.setStart(labelNode.firstChild, match.index);
              range.setEnd(labelNode.firstChild, match.index + match[0].length);
              return range.getClientRects().length === 1;
            });
            return {
              at: button.dataset.at,
              target: box.width >= 44 && box.height >= 44,
              titleInside: labelBox.left >= box.left && labelBox.right <= box.right
                && labelBox.bottom <= box.bottom - 2,
              wordsIntact: wordsIntact,
              contained: box.left >= shelfBox.left - .5 && box.right <= shelfBox.right + .5,
              iconSize: !!original && getComputedStyle(icon).fontSize
                === getComputedStyle(original.querySelector('.tileicon')).fontSize,
              vertical: style.flexDirection === 'column' && labelBox.top >= icon.getBoundingClientRect().bottom,
              border: style.borderStyle === 'dashed' && parseFloat(style.borderTopWidth) === 3,
              colour: style.borderColor === safeBlue,
              flat: style.boxShadow === 'none',
              subtitleHidden: getComputedStyle(button.querySelector('.tilesub')).display === 'none',
              pin: !!button.querySelector('.menuPinnedIcon'),
              noExtraBadge: !button.querySelector('.menuShortcutBadge')
            };
          })
        };
      })();
    }
    if (label === '(F1039 empty shortcuts)') {
      emptyShortcuts = (function () {
        var emptyHeading = document.getElementById('menuShortcutsTitle');
        var emptyShelf = menuList.querySelector('.menuShortcutShelf');
        var firstVisible = Array.from(menuList.children).find(function (row) {
          return getComputedStyle(row).display !== 'none';
        });
        return {
          headingHidden: emptyHeading.hidden && getComputedStyle(emptyHeading).display === 'none',
          shelfHidden: emptyShelf.hidden && getComputedStyle(emptyShelf).display === 'none',
          noTiles: !menuList.querySelector('.menuShortcut'),
          noGap: emptyHeading.getBoundingClientRect().height === 0 && emptyShelf.getBoundingClientRect().height === 0
            && getComputedStyle(firstVisible).marginTop === window.__menuFirstGroupMargin,
          originalTools: menuList.querySelectorAll(':scope > li > .toclink').length > 0,
          savedEmpty: localStorage.getItem('bc_menu_shortcuts_v1') === '[]'
        };
      })();
    }
    return {
      label: label, vw: vw, n: all.length,
      menuLayout: menuLayout,
      compactShortcuts: compactShortcuts,
      emptyShortcuts: emptyShortcuts,
      alertEvidence: alertEvidence,
      patchHeader: patchHeader,
      categoryFilter: categoryFilter,
      sectionId: vis ? vis.id : '',
      crushed: crushed.slice(0, 8),
      midword: midword.slice(0, 12),
      clipped: clipped.slice(0, 8),
      maxRight: +maxRight.toFixed(1),
      text: vis ? (vis.textContent || '').replace(/\\s+/g, ' ').trim().length : -1,
      docScrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body.scrollWidth,
      over: document.documentElement.scrollWidth - vw,
      items: items.slice(0, 8),
      small: small.slice(0, 8),
      unnamed: unnamed.slice(0, 10),
      controlRows: controlRows,
      sharedControls: sharedControls.slice(0, 12),
      menuWarnings: menuWarnings,
      favoriteMap: favoriteMap,
      favoriteHeaders: favoriteHeaders,
      watchNames: watchNames,
      watchPhotos: watchPhotos,
      hotspotReadability: hotspotReadability,
      busyScores: busyScores,
      flockHeading: flockHeading,
      progress: progress,
      savedSearch: savedSearch,
      migrationWords: migrationWords,
      watchRows: label === 'sec-nvResults'
        ? document.querySelectorAll('#nvResults .nvrow').length : 0,
      hydratedMetadata: metadata,
      releaseLayout: releaseLayoutChecks()
    };
  }
  async function run() {
    if (${process.env.AUDIT_FOCUS === 'logout'}) {
      var logoutOut=[];
      try {
        var LA=window.__app;
        if(sessionStorage.getItem('logout-reload-probe')==='pending') {
          for(var attempt=0;attempt<100 && document.getElementById('setupSheet').hidden;attempt++)
            await new Promise(function(resolve){setTimeout(resolve,10);});
          if(document.getElementById('setupSheet').hidden
              || document.getElementById('setupSheetBody').dataset.setupStep!=='account'
              || localStorage.getItem('ebird_api_key') || LA.getHome() || LA.getDisplayName())
            throw new Error('F1366 actual browser reload did not open a clean account step');
          if(localStorage.getItem('bc_ref:logout-neutral')!=='public'
              || localStorage.getItem('bcp:2:ebird_api_key')!=='OTHER-AUDIT-KEY')
            throw new Error('F1366 actual reload lost unrelated or neutral data');
          var verified=scan('(F1366 actual automatic reload)');
          verified.logoutReload=true;logoutOut.push(verified);
          return finish(logoutOut);
        }
        LA.applyCapturedIdentity({status:'ok',displayName:'Synthetic logout observer'});
        localStorage.setItem('bc_setup_step_v1','loading');
        localStorage.setItem('bc_ref:logout-neutral','public');
        localStorage.setItem('bcp:2:ebird_api_key','OTHER-AUDIT-KEY');
        window.Capacitor={Plugins:{
          CapgoInAppBrowser:{clearAllBrowsingData:function(){return Promise.resolve();}},
          BirdGenNotifications:{disable:function(){return Promise.resolve({enabled:false,active:false});}}
        }};
        window.confirm=function(){return true;};
        sessionStorage.setItem('logout-reload-probe','pending');
        LA.showSection('settingsPanel',{load:false});
        LA.showSettingsCategory('account');
        document.getElementById('ebirdSignOut').click();
        var completed=await LA.logoutActiveProfile();
        if(!completed)throw new Error(document.getElementById('settingsLogoutStatus').textContent);
        setTimeout(function(){
          finish([{label:'F1366 automatic reload',fixtureError:'Successful Logout did not navigate the browser.'}]);
        },2500);
        return;
      } catch(error) {
        logoutOut.push({label:'F1366 automatic reload',fixtureError:error.message});
        return finish(logoutOut);
      }
    }
    auditStage('run started');
    var A = window.__app, out = [];
    if (${process.env.AUDIT_FOCUS === 'pro-history'}) {
      try { out.push(...await proHistoryLayout(scan)); }
      catch(error) { out.push({label:'F1645 F1653 Pro history',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'debug-capture'}) {
      try { out.push(await debugCaptureLayout(scan)); }
      catch(error) { out.push({label:'F1648 F1650 diagnostics',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'setup-acquisition'}) {
      try {
        A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',profileId:'representative-owner'});
        await preparePersonalFixture(A,window,window.__SEED_BIRDLIST__.seenByReport.wa);
        auditStage('F1599 quiet then forced setup acquisition');
        await setupAcquisitionRegression(out);
      } catch(error) {
        out.push({label:'F1599 setup acquisition',fixtureError:String(error.stack || error)});
      }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'nearby-loading'}) {
      try { out.push(...await nearbyLoadingLayout(scan,preparePersonalFixture,auditStage)); }
      catch(error) { out.push({label:'F1566 Nearby loading',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'vnext-controls'}) {
      try { out.push(...await vnextControlsLayout(scan,preparePersonalFixture)); }
      catch(error) { out.push({label:'vNext controls',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'checklist-observers'}) {
      try { out.push(...await checklistObserverLayout(scan)); }
      catch(error) { out.push({label:'F1591 checklist observers',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'retained-writer'}) {
      try { out.push(...await retainedWriterLayout(scan,preparePersonalFixture,auditStage)); }
      catch(error) { out.push({label:'F1567 retained writer',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'today-loading'}) {
      try { out.push(...await todayLoadingLayout(scan,preparePersonalFixture,auditStage)); }
      catch(error) { out.push({label:'F1562 Today loading',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'cold-patches'}) {
      try { out.push(...await coldPatchLayout(scan,preparePersonalFixture,auditStage)); }
      catch(error) { out.push({label:'F1532 cold patches',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'patches-forward'}) {
      try { out.push(...await patchesForwardLayout(scan)); }
      catch(error) { out.push({label:'Forward patches',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'current-release'}) {
      try { out.push(...await currentReleaseLayout(scan,preparePersonalFixture,readCurrentCard)); }
      catch(error) { out.push({label:'Current release consumers',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'rank-birds'}) {
      try { out.push(...await rankBirdLayout(scan, prepareRankBirdReview,
        ${JSON.stringify(process.env.AUDIT_RANK_BIRDS_MUTATION || '')}, auditStage, preparePersonalFixture)); }
      catch(error) { out.push({label:'F1528 observed bird history',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'candidate-alerts'}) {
      try { out.push(...await candidateAlertsLayout(scan,preparePersonalFixture)); }
      catch(error) { out.push({label:'Candidate alert changes',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'submenu-brand'}) {
      try { out.push(...await submenuBrandLayout(scan)); }
      catch(error) { out.push({label:'F1583 submenu bird',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'bird-gen-render'}) {
      try { out.push(...await birdGenRenderLayout(scan, ${withFixtureClock.toString()})); }
      catch(error) { out.push({label:'F1578 Bird Gen rendering',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'top100-sync'}) {
      try { out.push(...await top100SyncLayout(scan)); }
      catch(error) { out.push({label:'F1493 Top 100 sync',fixtureError:String(error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'recent-checklists'}) {
      try { out.push(recentChecklistLocationLayout(scan)); }
      catch(error) { out.push({label:'F1627 checklist locations',fixtureError:String(error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'bird-reports'}) {
      try {
        out.push(...await birdReportLayout(scan,null,auditStage,preparePersonalFixture));
        if (${process.env.AUDIT_COMPOSE_APPROVED === '1'}) {
          A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder',
            profileId:'representative-owner'});
          await approvedReleaseRegression(out);
        }
      }
      catch(error) { out.push({label:'F1491 F1492 bird reports',fixtureError:String(error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'release-review'}) {
      out.push(...await releaseReviewLayout(scan, ${JSON.stringify(process.env.AUDIT_REVIEW_MUTATION || '')}, auditStage));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'alert-locations'}) {
      out.push(...await alertLocationLayout(scan, ${JSON.stringify(process.env.AUDIT_ALERT_MUTATION || '')}));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'patch-boundaries'}) {
      out.push(...await patchBoundaryLayout(scan, ${JSON.stringify(process.env.AUDIT_PATCH_MUTATION || '')}));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'home-here'}) {
      out.push(...await homeHereLayout(scan, ${JSON.stringify(process.env.AUDIT_HOME_HERE_MUTATION || '')}));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'settings-locations'}) {
      out.push(...await settingsLocationsLayout(scan, ${JSON.stringify(process.env.AUDIT_SETTINGS_MUTATION || '')}));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'saved-locations'}) {
      out.push(...await savedLocationLayout(scan, ${JSON.stringify(process.env.AUDIT_SAVED_MUTATION || '')},
        ${JSON.stringify(BOUNDARY_PROBE)}, auditStage));
      finish(out);
      return;
    }
    if (${['next-release','scope-headers'].includes(process.env.AUDIT_FOCUS)}) {
      out.push(...await nextReleaseLayout(scan, ${JSON.stringify(process.env.AUDIT_NEXT_MUTATION || '')},
        ${JSON.stringify(process.env.AUDIT_FOCUS || '')}));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'hotfix'}) {
      out.push(...await hotfixLayout(scan));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'maps'}) {
      out.push.apply(out, await mapLayout(scan, ${JSON.stringify(process.env.AUDIT_MAP_MUTATION || '')}));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'rank-climb'}) {
      try { out.push(...await rankClimbLayout(scan, ${JSON.stringify(process.env.AUDIT_RANK_MUTATION || '')})); }
      catch(error) { out.push({label:'F1398 actual rank ladder',fixtureError:String(error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'forward'}) {
      out.push.apply(out, await forwardLayout(scan, verifiedNotableFixture,
        ${JSON.stringify(process.env.AUDIT_FORWARD_MUTATION || '')}, auditStage));
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'ticks'}) {
      try { await tickSettingsLayout(out); }
      catch(error) { out.push({label:'F247 Ticks settings',fixtureError:String(error.stack || error)}); }
      finish(out);
      return;
    }
    if (${process.env.AUDIT_FOCUS === 'batch'}) {
      try { await batchRegression(out); } catch (error) {
        out.push({label:'batch geometry',fixtureError:error.message});
      }
      finish(out);
      return;
    }
    if (${!!process.env.AUDIT_DIAGNOSTICS}) setInterval(function () {
      var request = new XMLHttpRequest();
      request.open('POST', '/__audit-diagnostics', true);
      request.send(JSON.stringify({queue:A.fgState(), costs:A.costReport()}));
    }, 10000);
    // Geometry fixtures use warm synthetic feeds, not real-time API pacing.
    var profile = A.chaseProfile(), logic = window.BirdLogic;
    var fixtureFeeds = logic.planFeeds(profile).concat(logic.planConvoyFeeds(profile),
      logic.planSpeciesFeeds(profile, ['rudtur', 'bktgwa', 'wesgre']));
    await Promise.all(fixtureFeeds.map(function (feed) {
      var path = logic.requestUrl(feed);
      return fetch('https://api.ebird.org/v2/' + path).then(function (response) {
        return response.json();
      }).then(function (rows) { A.seedEbirdCache(path, rows); });
    }));
    A.openSetupSheet();
    out.push(scan('(F1067 setup account)'));
    document.getElementById('setupSkip').click();
    out.push(scan('(F1067 setup API key)'));
    document.getElementById('setupSkip').click();
    out.push(scan('(F1084 required setup Home)'));
    var setupPoint = A.getHome();
    localStorage.setItem('bc_setup_home_draft_v1',JSON.stringify({
      profile:A.bcProfile(),point:{lat:setupPoint.lat,lng:setupPoint.lng,label:'Example city center'},
      approved:true,region:{status:'ok',code:'US-WA',label:'Washington',
        lat:setupPoint.lat,lng:setupPoint.lng}
    }));
    localStorage.setItem('bc_setup_step_v1','region');
    A.renderSetupSheet();
    out.push(scan('(F1084 setup matching region)'));
    document.getElementById('setupNext').click();
    var setupDeadline = Date.now() + 5000;
    while (document.getElementById('setupSheetBody').dataset.setupStep !== 'seen'
        && Date.now() < setupDeadline) await new Promise(function(resolve){setTimeout(resolve,25);});
    if (document.getElementById('setupSheetBody').dataset.setupStep !== 'seen') {
      throw new Error('F1084 fixture pair confirmation did not advance');
    }
    out.push(scan('(F1067 setup seen birds)'));
    (document.getElementById('setupContinue') || document.getElementById('setupSkipSeen')).click();
    out.push(scan('(F1180 setup seen result review)'));
    document.getElementById('appSheet').querySelector('[data-setup-confirm-continue]').click();
    if (document.getElementById('setupSheetBody').dataset.setupStep !== 'favorites')
      throw new Error('F1280 verified seen review must precede Favorite choices');
    var favoriteCacheKey='ebird_hotspots_v2:'+String(A.getReport().stateCode || '');
    var favoriteCache=localStorage.getItem(favoriteCacheKey), savedFavorites=JSON.stringify(A.getFavs());
    try {
      localStorage.setItem(favoriteCacheKey,JSON.stringify({at:Date.now(),rows:[
        {locId:'L128001',locName:'Synthetic searchable first patch',lat:47.6,lng:-122.3,n:20},
        {locId:'L128002',locName:'Synthetic searchable second patch',lat:47.7,lng:-122.4,n:10}
      ]}));
      var favoriteInput=document.getElementById('setupFavoriteSearch');
      favoriteInput.value='searchable';
      favoriteInput.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('setupFavoriteSearchBtn').click();
      for(var favoriteWait=0;favoriteWait<100
          && !document.querySelector('[data-setup-favorite="L128002"]');favoriteWait++)
        await new Promise(function(resolve){setTimeout(resolve,10);});
      var favoriteChoice=document.querySelector('[data-setup-favorite="L128002"]');
      if(!favoriteChoice)throw new Error('F1280 actual hotspot choices did not load');
      var countBefore=Number(document.getElementById('setupFavoriteCount').textContent.split(' ')[0]);
      favoriteChoice.click();
      if(Number(document.getElementById('setupFavoriteCount').textContent.split(' ')[0])!==countBefore+1)
        throw new Error('F1280 selected count must reflect the actual checkbox');
      var favoriteScan=scan('(F1280 setup Favorite multiselection)');
      favoriteScan.setupFavorites={choices:document.querySelectorAll('[data-setup-favorite]').length,
        selected:Number(document.getElementById('setupFavoriteCount').textContent.split(' ')[0])};
      document.querySelectorAll('[data-setup-favorite]').forEach(function(input){
        var rect=input.getBoundingClientRect();
        if(rect.width<43.5||rect.height<43.5)
          throw new Error('F1280 Favorite checkbox lost its tap target');
      });
      out.push(favoriteScan);
      setupKeyboardRegression(out,'setupFavoriteSearch','Favorites');
      document.getElementById('setupSkipFavorites').click();
      if(JSON.stringify(A.getFavs())!==savedFavorites)
        throw new Error('F1280 Skip replaced saved Favorite choices');
    } finally {
      if(favoriteCache===null)localStorage.removeItem(favoriteCacheKey);
      else localStorage.setItem(favoriteCacheKey,favoriteCache);
    }
    out.push(scan('(F1067 setup summary)'));
    document.getElementById('setupSheetClose').click();
    A.openRegionChooser();
    var chooser = document.getElementById('regionChooser');
    chooser.scrollTop = 800;
    document.getElementById('regionChooserClose').click();
    A.openRegionChooser();
    var chooserScan = scan('(F728 region chooser)');
    var current = document.getElementById('regionChooserCurrent').getBoundingClientRect();
    var recent = document.getElementById('regionChooserRecent').getBoundingClientRect();
    var header = document.querySelector('#regionChooser .sheethead').getBoundingClientRect();
    chooserScan.regionOpening = {
      scrollTop: chooser.scrollTop,
      focus: document.activeElement.id,
      headerTop: header.top,
      currentTop: current.top,
      recentTop: recent.top,
      viewportHeight: window.innerHeight
    };
    out.push(chooserScan);
    var majorSearch = document.getElementById('regionChooserSearch');
    majorSearch.value = 'Australasia';
    majorSearch.dispatchEvent(new Event('input'));
    var unsupportedMajor = document.getElementById('regionChooserUnsupported');
    var majorItems = Array.from(document.getElementById('regionChooserUnsupportedList').children)
      .filter(function (item) { return !item.hidden; });
    if (unsupportedMajor.hidden || !unsupportedMajor.open || majorItems.length !== 2)
      throw new Error('F1397 search lost distinct unsupported Major Regions');
    unsupportedMajor.scrollIntoView({block:'start'});
    var majorSummary = unsupportedMajor.querySelector('summary').getBoundingClientRect();
    var majorClose = document.getElementById('regionChooserClose').getBoundingClientRect();
    if (majorSummary.height < 43.5 || majorClose.top < 0 || majorClose.bottom > window.innerHeight)
      throw new Error('F1397 unsupported-region disclosure or Close lost its usable target');
    out.push(scan('(F1397 searched unsupported Major Regions)'));
    document.getElementById('regionChooserClose').click();
    out.push(scan('(contents menu)'));
    var savedShortcuts = localStorage.getItem('bc_menu_shortcuts_v1');
    localStorage.setItem('bc_menu_shortcuts_v1', JSON.stringify(['destBtn', 'refreshBtn', 'spLookupBtn', 'stakeHsBtn']));
    A.showMenu();
    out.push(scan('(F1036 compact shortcuts)'));
    localStorage.setItem('bc_menu_shortcuts_v1', '[]');
    A.showMenu();
    out.push(scan('(F1039 empty shortcuts)'));
    if (savedShortcuts === null) localStorage.removeItem('bc_menu_shortcuts_v1');
    else localStorage.setItem('bc_menu_shortcuts_v1', savedShortcuts);
    A.showMenu();
    var savedFavorites = A.getFavs();
    [false, true].forEach(function (saved) {
      A.setFavs(saved ? [{ id: 'L828', locId: 'L828', locName: 'Layout hotspot', region: 'US-WA' }] : []);
      A.showSection('sec-stakeHsBtn');
      A.renderStakeHs('L828', 'Crescent Lake Wildlife Area--Long wrapped hotspot title and river access',
        [], [], { lat: 47.7, lng: -122.1 }, undefined, 'loaded');
      var root = document.getElementById('stakeHsResults');
      var fav = root.querySelector('.stakeHsFav');
      var title = root.querySelector('.hscardhead').getBoundingClientRect();
      var qrNode = root.querySelector('.hscardhead .qrbtn:not(.stakeEbird)');
      var qr = qrNode && qrNode.getBoundingClientRect();
      var externalNode = root.querySelector('.hscardhead .stakeEbird');
      var external = externalNode && externalNode.getBoundingClientRect();
      var qrIcon = qrNode && qrNode.querySelector('svg').getBoundingClientRect();
      var externalIcon = externalNode && externalNode.querySelector('svg').getBoundingClientRect();
      var titleText = root.querySelector('.hscardhead > .ntext').getBoundingClientRect();
      var favorite = fav.getBoundingClientRect();
      var identity = root.querySelector('.stakeHsIdentity').getBoundingClientRect();
      var facts = root.querySelector('.stakeHsFacts').getBoundingClientRect();
      var actions = root.querySelector('.stakeHsIntroActions').getBoundingClientRect();
      var detailScan = scan('(F828 hotspot favorite ' + (saved ? 'Remove' : 'Add') + ')');
      detailScan.hotspotQr = {
        headingRight: title.right, qrLeft: qr && qr.left, qrRight: qr && qr.right,
        externalLeft: external && external.left, externalRight: external && external.right,
        inHeading: !!qrNode,
        separated: !!qr && (qr.left >= titleText.right || qr.top >= titleText.bottom),
        rightAligned: !!qr && !!external && qrNode.nextElementSibling === externalNode
          && qr.right <= external.left && Math.abs(external.right - title.right) <= 1,
        sameHeader: !!qr && qr.top >= title.top - 1 && qr.bottom <= title.bottom + 1,
        externalGlyph: !!externalIcon && !!qrIcon && externalIcon.width >= qrIcon.width - 1
          && externalIcon.height >= qrIcon.height - 1
          && externalIcon.left >= external.left && externalIcon.right <= external.right
          && externalNode.scrollWidth <= externalNode.clientWidth,
        readableTitle: !(${require('./card-readability').toString()})(root.querySelector('.hscard-lg')).wordBroken
      };
      detailScan.hotspotFavorite = {
        saved: saved, pressed: fav.getAttribute('aria-pressed'),
        titleBottom: title.bottom, favoriteTop: favorite.top, favoriteBottom: favorite.bottom,
        favoriteHeight: favorite.height, favoriteWidth: favorite.width,
        identityTop: identity.top, identityBottom: identity.bottom,
        summaryTop: facts.top, actionsTop: actions.top, actionsBottom: actions.bottom,
        ownRow: !!fav.closest('.stakeHsFavoriteRow'),
        noNavigation: !fav.parentNode.querySelector('.maplink, .extlink')
      };
      out.push(detailScan);
    });
    A.setFavs(savedFavorites);
    var secs = [].slice.call(document.querySelectorAll('section.panel'))
      .map(function (s) { return s.id; }).filter(Boolean);
    var i = 0;
    // ⚠️ F261. SAMPLED ACROSS TIME, because the bug that prompted this was
    // TRANSIENT and a single sample could not see it.
    //
    // Reported from the device with a reproduction: open Twitches today and
    // the whole page — navbar included — renders at about 80% width and left
    // aligned; pull to refresh and it is correct. Measured off the screenshot
    // at 402px: the content column is 300px, a uniform 0.746 scale. A uniform
    // scale that includes the navbar is not a card that is too narrow, it is
    // WKWebView fitting the page to something wider than the viewport — and
    // once the content settles and the wide thing is gone, it fits again.
    //
    // The audit scanned ONCE, 350 ms after opening, and reported "nothing
    // overflows" for six viewports while this shipped. It was measuring a
    // moment, not the section. A CHECK THAT LOOKS ONCE CANNOT SEE A FLICKER.
    var TICKS = [80, 350, 1200];
    function step() {
      if (i >= secs.length) return finalFixtures();
      var id = secs[i++];
      auditStage('section ' + id);
      try { A.showSection(id); } catch (e) { return step(); }
      var fixtureReady = Promise.resolve();
      if (id === 'sec-excBtn') {
        var trip = document.createElement('ul');
        trip.className = 'obs dest';
        document.getElementById(id).appendChild(trip);
        var fixture = document.createElement('li');
        fixture.setAttribute('data-f740-fixture', '1');
        fixture.setAttribute('data-hsloc', 'L2');
        fixture.setAttribute('data-unseen-n', '9');
        fixture.setAttribute('data-unseen-subs', 'S9');
        fixture.setAttribute('data-unseen-codes', JSON.stringify({
          S9: ['AMEGFI ×30', 'AMEPIP ×2', 'AMRO ×18', 'BARSWA ×4',
            'BCCH ×12', 'BEKI ×3', 'BHCO ×40', 'BLJA ×8', 'BOHEWA ×16']
            .map(function (label, index) { return { code: 'fixture' + index, label: label }; })
        }));
        fixture.innerHTML = '<div class="hsckl"></div>';
        trip.appendChild(fixture);
        fixtureReady = A.hydrateHotspotChecklists(trip).catch(function (error) {
          fixture.textContent = 'Fixture hydration failed: ' + error.message;
        });
      }
      // F303 needs all three actions rendered simultaneously. Close normally
      // appears only after a search, but showing it for the audit changes no
      // layout rule and lets the row contract be measured directly.
      if (id === 'sec-spLookupBtn') {
        var close = document.getElementById('spLookupClear');
        if (close) close.hidden = false;
      }
      // showSection triggers autoLoad, which paints asynchronously. Scanning
      // immediately measures an empty panel, which cannot overflow — so the
      //early tick is not a replacement for the later ones, it is an addition.
      var worst = null, k = 0;
      function tick() {
        if (k >= TICKS.length) { out.push(worst); return step(); }
        var at = TICKS[k], prev = k ? TICKS[k - 1] : 0;
        k++;
        setTimeout(function () {
          if (id === 'sec-favResults') {
            A.setFavs([
              { id: 'L-F1', locId: 'L-F1', locName: 'Long Favorite patch name for the visible map control',
                lat: 47.65, lng: -122.29, region: 'US-WA' },
              { id: 'L-F2', locId: 'L-F2', locName: 'Distant Favorite patch',
                lat: 47.66, lng: -122.42, region: 'US-WA' }
            ]);
            A.renderFavs();
          }
          if (id === 'sec-nvResults') {
            A.setWatchlist([
              { code: 'baisan', name: "Baird's Sandpiper" },
              { code: 'amerob', name: 'American Robin' }
            ]);
            A.renderWatch();
            var regionToggle = document.querySelector('#nvScope .nvscopebtn[aria-pressed="true"]');
            if (regionToggle) regionToggle.click();
          }
          if (id === 'sec-rankBtn') {
            var rankPair = { boards: {
              spp: {region:'US-WA', metric:'spp', period:'2026', rows:[
                {rank:1,profileId:'F811A',name:'Leaderboard fixture one',species:356,checklists:484,
                  recent:'Black-throated Gray Warbler (Oct. 1, 2026)'},
                {rank:2,profileId:'F811B',name:'Leaderboard fixture two',species:300,checklists:400,
                  recent:'Marbled Godwit (Oct. 1, 2026)'}
              ]},
              cl: {region:'US-WA', metric:'cl', period:'2026', rows:[
                {rank:1,profileId:'F811C',name:'Other board fixture with a long wrapped name',species:200,checklists:800,
                  recent:'Marbled Godwit (Oct. 1, 2026)'},
                {rank:2,profileId:'F811A',name:'Leaderboard fixture one',species:356,checklists:484,
                  recent:'Black-throated Gray Warbler (Oct. 1, 2026)'}
              ]}
            },failures:{},stale:{},coverage:'Same-scope, same-period verified fixture boards.'};
            function scanMetricFallback(label) {
              var actions = document.querySelector('.rankmetric-actions');
              var font = actions.style.fontFamily;
              actions.style.fontFamily = 'sans-serif';
              out.push(scan(label));
              actions.style.fontFamily = font;
            }
            A.renderRankPair(rankPair,'US-WA','2026','');
            out.push(scan('(F811 Species board)'));
            scanMetricFallback('(F1246 Species metric sans-serif fallback)');
            document.querySelector('[data-rank-metric="cl"]').click();
            out.push(scan('(F811 Checklists board)'));
            scanMetricFallback('(F1246 Checklists metric sans-serif fallback)');
          }
          if (id === 'sec-surgeBtn') {
            (${withFixtureClock.toString()})(window, Date.UTC(2026,8,15,19), function () {
            var now = new Date(), pad = function (n) { return String(n).padStart(2, '0'); };
            var stamp = now.getFullYear() + '-' + pad(now.getMonth() + 1)
              + '-' + pad(now.getDate()) + ' 00:01';
            A.setBirdcastSnapshot({
              forecast: {level: 'High', date: stamp.slice(0, 10)}, count: null
            });
            A.renderSurge([], [], [], [], [], {
              observations: 'ok', mega: 'ok', leaderboard: 'ok', hotspots: 'ok',
              favorites: 'partial', mass: 'partial',
              massCoverage: '12 of 15 candidate species; 6 of 7 daily samples; capped coverage'
            }, [], [{
              code: 'bktgwa', name: 'Black-throated Gray Warbler',
              count: 2, when: stamp, time: +now, checklistId: 'S123456789',
              locId: 'L2', locName: 'Marymoor Park--Audubon Bird Loop'
            }], [{
              code: 'margod', name: 'Marbled Godwit', minCount: 600, maxCount: 750,
              evidenceCount: 3, supportingLowRows: 1, when: stamp, time: +now,
              locId: 'L257970', locName: 'Tokeland--marina', distanceMi: 125,
              found: { day: stamp.slice(0, 10), days: 0 },
              insideChase: false, checklistId: 'SFLOCK',
              locations: [
                { locId: 'L257970', locName: 'Tokeland--marina', count: 750 },
                { locId: 'L257976', locName: 'Tokeland--Graveyard Spit', count: 3 }
              ]
            }]);
            var massToggle = document.querySelector('#surgeResults [data-count-kind="mass"]');
            massToggle.click();
            out.push(scan('(F849 selected Mass Flock)'));
            massToggle.click();
            });
          }
          if (id === 'sec-bcBody') {
            A.renderBirdcast(new Date('2026-09-15T19:00:00Z'),
              {forecast:{level:'High'},count:null});
          }
          var s = scan(id);
          s.atMs = at;
          // WORST, not last: the widest moment is the one the reader saw.
          if (!worst || (s.items.length && s.items[0].over > (worst.items[0] ? worst.items[0].over : 0))
                     || (!worst.items.length && s.items.length)) worst = s;
          if (!worst) worst = s;
          fixtureReady.then(function () {
            if (id === 'sec-excBtn') A.setDayTripRange('from8plus');
            tick();
          });
        }, at - prev);
      }
      tick();
    }
    async function finalFixtures() {
      auditStage('final fixtures');
      A.showSection('sec-rankBtn');
      var rankFixtureSpecies=[
        {name:'Common Ringed Plover',code:'coripl'},
        {name:'American Golden-Plover',code:'amgplo'}
      ];
      localStorage.setItem(A.speciesCacheKey(A.getObsRegion()), JSON.stringify({
        t:Date.now(), rows:rankFixtureSpecies
      }));
      A.renderRankings({rows:[
        {rank:1,name:'Birder with a long display name',species:356,checklists:484,
          recent:rankFixtureSpecies[0].name+' (Oct. 1, 2026)'},
        {rank:100,name:'Another birder',species:200,checklists:800,
          recent:rankFixtureSpecies[1].name+' (Oct. 1, 2026)'}
      ]},'US-WA','https://ebird.org/top100','');
      var populatedRankBirds=Array.from(document.querySelectorAll('#rankResults .rankrow .rankbirdline'));
      if(populatedRankBirds.length!==rankFixtureSpecies.length || populatedRankBirds.some(function(bird,index){
        var links=Array.from(bird.querySelectorAll('a.splink'));
        return !bird.querySelector('.rankbirdicon a.splink') || !links.some(function(link){
            return link.textContent.trim()===rankFixtureSpecies[index].name;
          }) || links.some(function(link){
            return link.dataset.sp!==rankFixtureSpecies[index].code;
          });
      }))
        throw new Error('F1289 actual populated Top 100 links are required before geometry: '
          +JSON.stringify(populatedRankBirds.map(function(bird){
            return Array.from(bird.querySelectorAll('a.splink')).map(function(link){return link.dataset.sp;});
          })));
      out.push(scan('(F851 compact Top100)'));
      var previousIdentity=localStorage.getItem(A.IDENTITY_META_KEY);
      localStorage.setItem(A.IDENTITY_META_KEY,JSON.stringify({profileId:'F857-owner'}));
      var neighborRows=[220,219,217,215,213,209,208,207,205,204,202].map(function(species,i){
        return {rank:177+i,name:i===5?'You':'Representative birder '+i,species:species,
          profileId:i===5?'F857-owner':'F857-'+i,checklists:100};
      });
      neighborRows=[
        {rank:1,name:'Top birder',species:356,checklists:484,
          recent:'Common Ringed Plover (Oct. 1, 2026)'},
        {rank:100,name:'Cutoff birder',species:250,checklists:800,
          recent:'American Golden-Plover (Oct. 1, 2026)'}
      ].concat(neighborRows);
      A.renderRankPair({boards:{spp:{region:'US-WA',period:'2026',metric:'spp',
        rows:neighborRows,me:neighborRows[7],readAt:'2026-10-09T12:00:00Z'}},
        failures:{},stale:{},coverage:'REPRESENTATIVE DATA'},
        'US-WA','2026','You');
      document.querySelector('.rankcurrent-widget [data-rank-metric="spp"]').click();
      var nearbyScan=scan('(F857 compact neighbor tables)');
      var neighborPanel=document.querySelector('.ranknearby');
      nearbyScan.nearbyRows=neighborPanel.querySelectorAll(
        '[aria-label="Five birders above and below you"] tbody tr').length;
      out.push(nearbyScan);
      if(previousIdentity===null) localStorage.removeItem(A.IDENTITY_META_KEY);
      else localStorage.setItem(A.IDENTITY_META_KEY,previousIdentity);
      A.showSection('sec-destBtn');
      var wrapCard=A.hotspotCard({n:1,locId:'L-WRAP',locName:'Representative patch',
        distMi:6.1,species:[],seenSpecies:[]});
      wrapCard.querySelector('.hslists').innerHTML=A.speciesListHtml([
        {code:'wesgre',comName:'Western Grebe',count:2,dateStr:'2026-10-07 14:00',
          tag:'<span class="watchflag">WATCH</span>'},
        {code:'amepip',comName:'American Pipit',count:3,dateStr:'2026-10-08 07:21',
          tag:'<span class="watchflag">WATCH</span>'},
        {code:'gresca',comName:'Greater Scaup',count:3,dateStr:'2026-10-08 13:18',
          tag:'<span class="watchflag">WATCH</span>'}
      ]);
      document.getElementById('destResults').replaceChildren(wrapCard);
      var wrapping=scan('(F865 patch unseen names)');
      wrapping.patchNames=[].map.call(wrapCard.querySelectorAll('.ntext > a.splink'),function(link){
        var range=document.createRange();range.selectNodeContents(link);
        var lines=new Set([].map.call(range.getClientRects(),function(r){return r.top;})).size;
        var style=getComputedStyle(link), canvas=document.createElement('canvas').getContext('2d');
        canvas.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
        return {name:link.textContent,display:style.display,lines:lines,
          required:canvas.measureText(link.textContent).width,
          available:link.parentNode.getBoundingClientRect().width};
      });
      out.push(wrapping);
      A.showSection('sec-myYearBody');
      var yearOwner = A.personalListOwner();
      var savedYear = localStorage.getItem(A.personalListKey(yearOwner));
      var yearRows = [
        {code:'amerob',name:'American Robin',observedAt:A.todayStr()+' 08:00'},
        {code:'bktgwa',name:'Black-throated Gray Warbler',observedAt:A.todayStr()+' 08:00'},
        {code:'lewwoo',name:"Lewis's Woodpecker",observedAt:A.todayStr()+' 08:00'}
      ];
      localStorage.setItem(A.personalListKey(yearOwner),JSON.stringify({
        owner:yearOwner,coverage:'complete',declaredCount:3,unresolved:0,paginated:false,
        codes:yearRows.map(function(row){return row.code;}),rows:yearRows,
        readAt:new Date().toISOString(),readDate:A.todayStr()
      }));
      var priorWatch = A.getWatchlist();
      var yearSpeciesKey=A.speciesCacheKey(A.getObsRegion()), savedYearSpecies=localStorage.getItem(yearSpeciesKey);
      var yearSpecies=A.cachedSpeciesIndex(A.getObsRegion()) || {rows:[]};
      var scientificNames={amerob:'Turdus migratorius',bktgwa:'Setophaga nigrescens',lewwoo:'Melanerpes lewis'};
      yearSpecies.rows=(yearSpecies.rows || []).filter(function(row){return !scientificNames[row.code];})
        .concat(yearRows.map(function(row){return {code:row.code,name:row.name,sci:scientificNames[row.code]};}));
      localStorage.setItem(yearSpeciesKey,JSON.stringify(yearSpecies));
      A.setWatchlist([{code:'amerob',name:'American Robin'}]);
      A.updateMyYear();
      var yearScan = scan('(F1275 two-row Year/Life WATCH layout)');
      var cardReadability = ${require('./card-readability').toString()};
      yearScan.watchActions=[].map.call(document.querySelectorAll('#myYearList .myYearWatchlist'),function(button){
        var card=button.closest('li'),photo=card.querySelector('.thumb');
        var name=card.querySelector('.ntext');
        var font=getComputedStyle(name).fontSize;
        var titleRect=name.getBoundingClientRect(), cardRect=card.getBoundingClientRect();
        var meta=card.querySelector('.meta').getBoundingClientRect();
        var rect=button.getBoundingClientRect(),image=photo.getBoundingClientRect();
        var style=getComputedStyle(button);
        var words=[], walker=document.createTreeWalker(button,NodeFilter.SHOW_TEXT),wordNode;
        while((wordNode=walker.nextNode())){
          var wordPattern=/\\S+/g,wordMatch;
          while((wordMatch=wordPattern.exec(wordNode.textContent))){
            var wordRange=document.createRange();
            wordRange.setStart(wordNode,wordMatch.index);
            wordRange.setEnd(wordNode,wordMatch.index+wordMatch[0].length);
            var wordRects=Array.from(wordRange.getClientRects()).filter(function(box){return box.width>0;});
            words.push({word:wordMatch[0],lines:wordRects.length,
              inside:wordRects.every(function(box){
                return box.left>=rect.left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft)-.5
                  && box.right<=rect.right-parseFloat(style.borderRightWidth)-parseFloat(style.paddingRight)+.5;
              })});
          }
        }
        return {label:button.textContent,width:rect.width,height:rect.height,
          words:words,
          pressed:button.getAttribute('aria-pressed'),textAlign:style.textAlign,
          background:style.backgroundColor,color:style.color,
          right:rect.right,left:rect.left,photoRight:image.right,
          primary:button.parentElement.classList.contains('spprimary'),
          belowName:rect.top>=titleRect.bottom-.5,
          besideMeta:Math.abs(rect.top-meta.top)<=.5 && rect.left>=meta.right-.5,
          rightAligned:Math.abs(rect.right-cardRect.right)<=.5,
          imageSpans:getComputedStyle(photo).gridRow==='1 / 3'
            || getComputedStyle(photo).gridRow==='1',
          nameSpans:getComputedStyle(name).gridColumn==='2 / 4'
            || getComputedStyle(name).gridColumn==='1 / -1',
          identifiersBelow:!!card.querySelector('.meta > .spidline')
            && !card.querySelector('.ntext > .spsci, .ntext > .spidline'),
          science:card.querySelector('.meta > .spsci') && card.querySelector('.meta > .spsci').textContent,
          sameFont:getComputedStyle(name).fontSize===font,
          title:cardReadability(card),clipped:cardReadability(card).actions.some(function(action){return action.clipped;}),
          wordBroken:cardReadability(card).wordBroken};
      });
      var watchTheme = A.getTheme();
      function watchLuminance(color) {
        var rgb = color.match(/\\d+/g).slice(0,3).map(function(value) {
          value=Number(value)/255;
          return value<=0.04045?value/12.92:Math.pow((value+0.055)/1.055,2.4);
        });
        return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
      }
      try {
        yearScan.watchThemes=['light','dark'].map(function(theme) {
          A.setTheme(theme);
          document.querySelectorAll('#myYearList .myYearWatchlist').forEach(function(button) {
            var watched=button.getAttribute('aria-pressed')==='true',style=getComputedStyle(button);
            var bg=watchLuminance(style.backgroundColor),fg=watchLuminance(style.color);
            if(style.backgroundColor!==(watched?'rgb(213, 94, 0)':'rgb(0, 158, 115)')
              ||style.color!=='rgb(0, 0, 0)'
              ||style.borderStyle!=='solid'
              ||style.borderColor!=='rgb(0, 0, 0)'
              ||(Math.max(bg,fg)+0.05)/(Math.min(bg,fg)+0.05)<4.5)
              throw new Error('F1224 F1265 live Watch palette, border or AA contrast failed in '+theme);
          });
          return theme;
        });
      } finally { A.setTheme(watchTheme); }
      out.push(yearScan);
      if(savedYearSpecies===null)localStorage.removeItem(yearSpeciesKey);
      else localStorage.setItem(yearSpeciesKey,savedYearSpecies);
      var readingRows = Array.from({length:200},function (_,index) {
        return {code:'reading' + index,name:'Reading position bird ' + String(index).padStart(3,'0'),
          observedAt:''};
      });
      localStorage.setItem(A.personalListKey(yearOwner),JSON.stringify({
        owner:yearOwner,coverage:'complete',declaredCount:200,unresolved:0,paginated:false,
        codes:readingRows.map(function(row){return row.code;}),rows:readingRows,
        readAt:new Date().toISOString(),readDate:A.todayStr()
      }));
      A.updateMyYear();
      await new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(resolve);});});
      var readingButton=document.querySelectorAll('#myYearList .myYearWatchlist')[115];
      var readingCode=readingButton.dataset.code;
      window.scrollBy(0,readingButton.closest('li').getBoundingClientRect().top-180);
      readingButton.focus({preventScroll:true});
      await new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(resolve);});});
      var readingBefore=readingButton.closest('li').getBoundingClientRect().top;
      if(Math.abs(readingBefore-180)>1) throw new Error('F1148 invalid offscreen baseline '+readingBefore);
      readingButton.click();
      await new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(resolve);});});
      var readingAfter=document.querySelector('#myYearList .myYearWatchlist[data-code="'+readingCode+'"]');
      var readingMeasurement={before:readingBefore,after:readingAfter.closest('li').getBoundingClientRect().top,
        focus:document.activeElement===readingAfter,sameNode:readingButton===readingAfter,
        rows:document.querySelectorAll('#myYearList > li').length};
      var readingResult=scan('(F1148 Year List reading position)');
      readingResult.yearReading=readingMeasurement;
      out.push(readingResult);
      if(Math.abs(readingMeasurement.after-readingMeasurement.before)>1 || !readingMeasurement.focus)
        throw new Error('F1148 lost tapped rank-85 bird or keyboard focus: '+JSON.stringify(readingMeasurement));
      readingAfter.click();
      if(Math.abs(document.querySelector('#myYearList .myYearWatchlist[data-code="'+readingCode+'"]')
        .closest('li').getBoundingClientRect().top-readingBefore)>1)
        throw new Error('F1148 repeated Remove moved the same bird');
      window.scrollBy(0,100);
      var userTop=readingButton.closest('li').getBoundingClientRect().top;
      A.updateMyYear();
      await new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(resolve);});});
      if(Math.abs(readingButton.closest('li').getBoundingClientRect().top-userTop)>1
        || document.querySelector('#myYearList .myYearWatchlist[data-code="'+readingCode+'"]')!==readingButton)
        throw new Error('F1148 late unchanged source update replaced or moved the reader');
      window.scrollTo(0,0);
      A.setWatchlist(priorWatch);
      if(savedYear===null)localStorage.removeItem(A.personalListKey(yearOwner));
      else localStorage.setItem(A.personalListKey(yearOwner),savedYear);
      await tickSettingsLayout(out);
      A.showSection('sec-surgeBtn',{load:false});
      A.cancelStalledWork();
      document.getElementById('surgeResults').innerHTML='<ul id="surgeFeed" class="obs card-sm surgefeed">'
        + A.surgeAlertCard({kind:'need',icon:window.BirdIcons.photoSlot('Western Grebe','wesgre'),
          name:'Western Grebe',code:'wesgre',when:A.todayStr(),time:Date.now(),
          why:'Representative needed bird',where:'Representative location'},0)+'</ul>';
      var birdGenScan=scan('(F873 larger left bird image)');
      birdGenScan.birdPhoto=document.querySelector('#surgeFeed .thumb').getBoundingClientRect().width;
      birdGenScan.rightIcon=document.querySelector('#surgeFeed .surgekindtile').getBoundingClientRect().width;
      out.push(birdGenScan);
      var previewNow = Date.now();
      function previewStamp(minutes) {
        var date = new Date(previewNow - minutes * 60000);
        var pad = function (value) { return String(value).padStart(2, '0'); };
        return date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate())
          + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
      }
      A.progressStage('Preparing production progress fixture', 0);
      out.push(scan('(F1230 unmeasured progress)'));
      A.progressStage('Finishing production progress fixture', 1);
      A.progressStep();
      out.push(scan('(F1230 counted stage still finishing)'));
      A.progressEnd();
      A.renderSurge([], [], [
        {loc:'Integer multiplier fixture',locId:'LF1237INT',observers:12,baseline:1,ratio:12},
        {loc:'Fractional multiplier fixture',locId:'LF1237FRAC',observers:26,baseline:4,ratio:6.5},
        {loc:'Wide multiplier fixture',locId:'LF1237WIDE',observers:100,baseline:.75,ratio:100/.75}
      ].map(function (row) { row.latest=previewStamp(1); return row; }), [], [], {
        hotspots:'ok', suppressNotifications:true, deferPhotos:true
      });
      A.showSection(document.getElementById('surgeBtn').closest('section').id,{load:false});
      out.push(scan('(F1237 full multiplier fit)'));
      A.showMenu();
      out.push(scan('(F1237 Recent multiplier fit)'));
      A.renderSurge([], [], Array.from({length:7}, function (_, i) {
        return {loc:'Representative public patch '+i,locId:'LPREVIEW'+i,locationPrivate:false,observers:10,
          baseline:2,ratio:5,reason:'surge',latest:previewStamp(i+1)};
      }), [], [], {
        mega:'notApplicable',observations:'ok',hotspots:'ok',
        twitchRows:[{code:'verfly',name:'Vermilion Flycatcher',firstAt:previewNow-50*60000,
          reports:3,lowerBound:true,unreviewed:true,
          latest:{dateStr:previewStamp(60),loc:'Representative rarity patch',
            locId:'LTWITCHPREVIEW',lat:47.75,lon:-122.16,subId:'SPREVIEW',count:1}}]
      });
      A.showMenu();
      var recentScan=scan('(F987 Recent Bird Gen)');
      var previewRows=[].slice.call(document.querySelectorAll('#recentBirdGenRows > li'));
      var recentHeading=getComputedStyle(document.querySelector('#recentBirdGen h2'));
      var menuHeading=getComputedStyle(document.querySelector('#menuList .tocgroup'));
      var headingScale=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--s'));
      recentScan.recentBirdGen={
        five:previewRows.length===5,
        headingTypography:Math.abs(parseFloat(menuHeading.fontSize)-16*headingScale)<.2
          && Math.abs(parseFloat(recentHeading.fontSize)-(innerWidth<=360?14:16)*headingScale)<.2
          && (innerWidth<=360 || recentHeading.letterSpacing===menuHeading.letterSpacing)
          && ['fontWeight','color','textTransform'].every(function(property){
            return recentHeading[property]===menuHeading[property];
          }),
        newestFirst:previewRows.every(function(row,i){
          var place=row.querySelector('.hslink');
          return place && place.textContent==='Representative public patch '+i;
        }),
        iconOnly:document.getElementById('recentBirdGenRefresh').textContent.trim()==='↻'
          && document.getElementById('recentBirdGenRefresh').getAttribute('aria-label')==='Refresh Recent Bird Gen',
        listOnly:!document.querySelector('#recentBirdGen > p')
          && document.getElementById('recentBirdGenStatus').classList.contains('vh')
          && document.getElementById('recentBirdGenStatus').getAttribute('aria-live')==='polite',
        outcome:!document.getElementById('recentBirdGenFeedback')
          && document.querySelectorAll('.recent-birdgen-actions button').length===2
          && !document.getElementById('recentBirdGenLatest'),
        actionGeometry:['recentBirdGenOpen','recentBirdGenRefresh'].map(function(id){
          var button=document.getElementById(id);
          var range=document.createRange();range.selectNodeContents(button);
          return {id:id,rect:button.getBoundingClientRect().toJSON(),label:button.getAttribute('aria-label'),
            text:Array.from(range.getClientRects()).map(function(rect){return rect.toJSON();})};
        }),
        compactActions:['recentBirdGenOpen','recentBirdGenRefresh'].every(function(id){
          var button=document.getElementById(id), rect=button.getBoundingClientRect();
          var range=document.createRange();range.selectNodeContents(button);
          var textFits=[].every.call(range.getClientRects(),function(line){
            return line.left>=rect.left-.5 && line.right<=rect.right+.5
              && line.top>=rect.top-.5 && line.bottom<=rect.bottom+.5;
          });
          return document.querySelector('.recent-birdgen-head').contains(button)
            && rect.height>=44 && rect.width>=44
            && rect.width<document.getElementById('recentBirdGen').getBoundingClientRect().width-1
            && textFits
            && button.getAttribute('aria-label');
        }),
        contentSizedAges:previewRows.every(function(row,i){
          var age=row.querySelector('.recent-birdgen-time'), original=age.innerHTML;
          var labels=['1m','59m','2h','23h','Date only','Time unknown'];
          age.textContent=labels[i];
          var range=document.createRange();range.selectNodeContents(age);
          var box=age.getBoundingClientRect(), glyph=range.getBoundingClientRect();
          var sized=Math.abs(box.width-glyph.width)<1
            && Math.abs(box.right-row.querySelector(':scope > .name').getBoundingClientRect().right)<1
            && getComputedStyle(age).textAlign==='right';
          age.innerHTML=original;
          return sized;
        }),
        geometry:previewRows.every(function(row){
          var head=row.querySelector(':scope > .name'), icon=head.firstElementChild;
          var age=head.lastElementChild, tail=age.querySelector('small');
          var rect=head.getBoundingClientRect(), photo=icon.getBoundingClientRect();
          var busy=row.getAttribute('data-recent-kind')==='hotspot';
          var size=busy ? 48*headingScale : 42;
          var name=head.querySelector('.ntext').getBoundingClientRect();
          return head.children.length===3 && photo.width>=size-.5
            && (busy || Math.abs(photo.width-size)<.5)
            && Math.abs(photo.height-size)<.5 && name.left>=photo.right-.5
            && rect.height>=44 && rect.left>=0
            && rect.right<=document.documentElement.clientWidth+.5
            && parseFloat(getComputedStyle(row).paddingTop)>=3
            && parseFloat(getComputedStyle(row).paddingBottom)>=3
            && parseFloat(getComputedStyle(age).fontWeight)>=700
            && tail && tail.textContent==='ago' && getComputedStyle(tail).display==='block';
        })
      };
      var categoryFeed=document.getElementById('surgeFeed');
      var originalRows=Array.from(categoryFeed.children);
      categoryFeed.innerHTML=['ppte','foy'].map(function(kind){
        return A.surgeAlertCard({kind:kind,name:'Representative bird',
          when:previewStamp(5),time:previewNow-300000},0);
      }).join('');
      A.updateRecentBirdGen();
      var originalTheme=document.documentElement.getAttribute('data-theme');
      recentScan.recentBirdGen.evidenceThemes=['light','dark'].every(function(theme){
        A.applyTheme(theme);
        var annualFirst=categoryFeed.querySelector('.surgebadge-foy');
        var annualStyle=getComputedStyle(annualFirst);
        var previewTag=document.querySelector('#recentBirdGenRows .surgebadge-ppte');
        var fullTag=categoryFeed.querySelector('.surgebadge-ppte');
        var ppte=getComputedStyle(previewTag), full=getComputedStyle(fullTag);
        return annualFirst.textContent==='FOY'
          && annualStyle.color!==annualStyle.backgroundColor
          && ppte.borderTopWidth==='3px' && ppte.borderTopStyle==='solid'
          && ppte.borderTopColor===full.borderTopColor
          && ppte.backgroundColor===full.backgroundColor
          && previewTag.textContent==='PATAGONIA';
      });
      A.applyTheme(originalTheme || 'light');
      categoryFeed.replaceChildren.apply(categoryFeed,originalRows);
      A.updateRecentBirdGen();
      out.push(recentScan);
      A.renderSurge([],[],[],[],[],{
        observations:'ok',hotspots:'ok',suppressNotifications:true,deferPhotos:true
      },[{
        locId:'LF1311YIELD',
        locName:'Representative Estuary and Upper Woodland Wildlife Observation Reserve',
        species:[
          {code:'snogoo',comName:'Snow Goose',dateStr:previewStamp(1),count:3},
          {code:'amepip',comName:'American Pipit',dateStr:previewStamp(1),count:1}
        ]
      }]);
      A.showMenu();
      var yieldSource=document.querySelector('#surgeFeed [data-alert-kind="patch"]');
      var yieldNote=document.querySelector('#recentBirdGenRows .recent-patch-yield');
      if(!yieldSource || !yieldNote) throw new Error('F1311 TOP PATCH explanation is missing');
      var yieldBox=yieldNote.getBoundingClientRect();
      var yieldColumn=yieldNote.closest('.ntext').getBoundingClientRect();
      var yieldRange=document.createRange();yieldRange.selectNodeContents(yieldNote);
      if(yieldNote.textContent!==yieldSource.getAttribute('data-patch-yield')
          || !yieldNote.textContent.trim() || yieldBox.height<=0
          || parseFloat(getComputedStyle(yieldNote).fontSize)<13*headingScale-.2
          || Array.from(yieldRange.getClientRects()).some(function(rect){
            return rect.left<yieldColumn.left-.5 || rect.right>yieldColumn.right+.5
              || rect.top<yieldColumn.top-.5 || rect.bottom>yieldColumn.bottom+.5;
          })) throw new Error('F1311 TOP PATCH explanation must remain readable inside its column: '
            + JSON.stringify({note:yieldBox.toJSON(),column:yieldColumn.toJSON(),
              font:getComputedStyle(yieldNote).fontSize,scale:headingScale,
              lines:Array.from(yieldRange.getClientRects()).map(function(rect){return rect.toJSON();})}));
      out.push(scan('(F1311 TOP PATCH high-yield context)'));
      (${withFixtureClock.toString()})(window, Date.UTC(2026,8,15,19), function () {
      var alignmentNow=new Date(), alignmentLocal=A.birdcastLocalParts(alignmentNow,A.getReport());
      var alignmentDate=new Date(Date.UTC(alignmentLocal.year,alignmentLocal.month-1,alignmentLocal.day))
        .toISOString().slice(0,10);
      A.setBirdcastSnapshot({forecast:{level:'High',date:alignmentDate},
        fetchedAt:alignmentNow.getTime(),forecastFetchedAt:alignmentNow.getTime(),
        sourceScope:A.getReportSlug()});
      A.renderSurge([],[],[
        'Meadowbrook Pond','Carkeek Park',
        'Washington Park Arboretum and Foster Island Wildlife Viewing Area'
      ].map(function(name,index){
        return {loc:name,locId:'LF1258ALIGN'+index,observers:24-index*2,
          baseline:1,ratio:24-index*2,latest:new Date(Date.now()-(index+1)*3600000).toISOString(),
          lat:47.7,lng:-122.2};
      }),[],[],{mega:'notApplicable',observations:'ok',hotspots:'ok',
        twitchRows:[],suppressNotifications:true,deferPhotos:true});
      A.showMenu();
      A.updateRecentBirdGen();
      var alignmentRows=Array.from(document.querySelectorAll('#recentBirdGenRows > li'));
      if(alignmentRows.length!==4 || !alignmentRows.some(function(row){
        return row.querySelector('.recent-birdgen-time').textContent==='Current';
      }))throw new Error('F1258 actual Busy/Current alignment fixture did not render');
      var alignmentScan=scan('(F1258 first-row timestamps and reserved text column)');
      alignmentScan.recentAlignment=alignmentRows.map(function(row){
        var head=row.querySelector(':scope > .name'),text=head.querySelector('.ntext');
        var age=head.querySelector('.recent-birdgen-time'),photo=head.firstElementChild;
        var h=head.getBoundingClientRect(),t=text.getBoundingClientRect();
        var a=age.getBoundingClientRect(),p=photo.getBoundingClientRect();
        var walker=document.createTreeWalker(text,NodeFilter.SHOW_TEXT),node,glyphRight=t.left;
        while(node=walker.nextNode()){
          var range=document.createRange();range.selectNodeContents(node);
          Array.from(range.getClientRects()).forEach(function(rect){
            glyphRight=Math.max(glyphRight,rect.right);
            if(rect.bottom>t.bottom+.5)throw new Error('F1258 text was clipped');
          });
        }
        var measured={title:text.textContent,age:age.textContent,ageTopDelta:a.top-t.top,
          extraHeight:h.height-Math.max(t.height,p.height,a.height),reservedGap:a.left-glyphRight};
        if(measured.ageTopDelta<-.5 || measured.ageTopDelta>4.5)
          throw new Error('F1258 timestamp left the first text row: '+JSON.stringify(measured));
        if(measured.reservedGap<.5)
          throw new Error('F1258 text exceeded the reserved timestamp column: '+JSON.stringify(measured));
        if(measured.extraHeight>1 || h.height<44
          || (age.tagName==='BUTTON' && (a.width<44 || a.height<44)))
          throw new Error('F1258 blank spacing or touch target regression: '+JSON.stringify(measured));
        return measured;
      });
      out.push(alignmentScan);
      });
      A.renderSurge([],[],[],[],[],{
        mega:'notApplicable',observations:'ok',suppressNotifications:true,
        twitchRows:[{code:'verfly',name:'Vermilion Flycatcher',firstAt:previewNow-60000,
          reports:3,latest:{dateStr:previewStamp(2),locId:'LF1111LAYOUT',locationPrivate:false,
            loc:'Representative long public wetland and wildlife viewing area',subId:'S1111LAYOUT'}}]
      });
      A.showMenu();
      var twitchPreviewScan=scan('(F1111 Recent Twitch source hotspot)');
      var twitchPreview=document.querySelector('#recentBirdGenRows [data-recent-kind="twitch"]');
      var twitchPlace=twitchPreview && twitchPreview.querySelector('.hslink');
      var twitchBird=twitchPreview && twitchPreview.querySelector('.splink');
      var twitchAge=twitchPreview && twitchPreview.querySelector('button.recent-birdgen-time');
      if (!twitchPlace || twitchPlace.getAttribute('data-loc')!=='LF1111LAYOUT'
          || twitchPlace.textContent!=='Representative long public wetland and wildlife viewing area'
          || !twitchBird || !twitchAge
          || twitchAge.getBoundingClientRect().width<44 || twitchAge.getBoundingClientRect().height<44
          || [twitchPlace,twitchBird].some(function(link){
            var age=twitchAge.getBoundingClientRect();
            return link.tabIndex!==0 || link.getAttribute('role')!=='link'
              || Array.from(link.getClientRects()).some(function(rect){
                return rect.width<=0 || rect.left<0 || rect.right>twitchPreviewScan.vw+.5
                  || rect.left<age.right && rect.right>age.left && rect.top<age.bottom && rect.bottom>age.top;
              });
          })) throw new Error('F1111 Recent Twitch source actions overlap, clip or lose their destination');
      twitchPreviewScan.twitchPlace=twitchPlace.textContent;
      out.push(twitchPreviewScan);
      categoryFeed=document.getElementById('surgeFeed');
      categoryFeed.replaceChildren.apply(categoryFeed,originalRows);
      A.updateRecentBirdGen();
      var savedFeed=Array.from(categoryFeed.children);
      var sensitiveNow=new Date(), sensitiveScope=A.activeScope();
      var sensitiveParts=A.birdcastLocalParts(sensitiveNow,A.getReport());
      var sensitiveMonth=sensitiveParts.year+'-'+String(sensitiveParts.month).padStart(2,'0');
      var sensitiveSaved=localStorage.getItem(A.sensitiveJournalKey());
      localStorage.removeItem(A.sensitiveJournalKey());
      var sensitiveSource={
        source:'highCountPage',sourceOwner:A.surgeRetainedContext(),
        sourceRegion:sensitiveScope.effectiveRegion,sourceMonth:sensitiveMonth,
        acquiredAt:sensitiveNow.getTime(),state:'ok',acquired:true,inventoryComplete:true,
        sensitiveRows:[{code:'grgowl',name:'Great Gray Owl',region:sensitiveScope.effectiveRegion}]
      };
      await A.birdGenSensitiveJournalAsync(Object.assign({},sensitiveSource,{
        acquiredAt:sensitiveNow.getTime()-1,sensitiveRows:[]}),sensitiveNow);
      await A.birdGenSensitiveJournalAsync(sensitiveSource,sensitiveNow);
      var sensitiveRows=A.birdGenSensitiveRows(sensitiveNow);
      var sensitivePeriod=new Date(sensitiveMonth+'-01T12:00:00Z').toLocaleDateString('en-US',
        {month:'long',year:'numeric',timeZone:'UTC'});
      if(sensitiveRows.length!==1) throw new Error('F1110 owned Sensitive fixture was not admitted');
      categoryFeed.innerHTML=A.surgeAlertCard(sensitiveRows[0],0);
      A.showSection('sec-surgeBtn',{load:false});
      var sensitiveCard=categoryFeed.firstElementChild;
      categoryFeed.insertAdjacentHTML('afterbegin',A.surgeAlertCard({
        kind:'cascade',name:'<a class="splink" data-sp="amerob">American Robin</a>'
          +' reported at a representative public patch',time:0,why:'Previous-row target control'
      },1));
      var sensitivePrevious=categoryFeed.firstElementChild;
      var sensitiveTag=sensitiveCard.querySelector('.surge-leading-tag');
      var sensitivePaint=sensitiveTag.querySelector('.surgebadge-sensitive');
      var sensitiveTitle=sensitiveCard.querySelector('.surgealerttitle');
      var sensitiveLink=sensitiveTitle.querySelector('a'), sensitiveLinkStyle=getComputedStyle(sensitiveLink);
      var sensitiveRange=document.createRange(), sensitiveText=document.createTreeWalker(sensitiveTitle,NodeFilter.SHOW_TEXT);
      var sensitiveLines=[], sensitiveNode;
      while((sensitiveNode=sensitiveText.nextNode())) {
        sensitiveRange.selectNodeContents(sensitiveNode);
        Array.from(sensitiveRange.getClientRects()).forEach(function(rect){
          if(rect.width>0 && rect.height>0) sensitiveLines.push(rect.top);
        });
      }
      sensitiveLines.sort(function(a,b){return a-b;});
      var sensitiveLineHeight=parseFloat(getComputedStyle(sensitiveCard.querySelector('.ntext')).lineHeight);
      if(!isFinite(sensitiveLineHeight)) throw new Error('F1110 headline line height is not measurable');
      var sensitiveGap=sensitiveLines.some(function(top,index){
        return index && top-sensitiveLines[index-1]>sensitiveLineHeight*1.5;
      });
      if(sensitiveTitle.textContent!=='Great Gray Owl reported in Washington region in '+sensitivePeriod
          || sensitiveTitle.querySelectorAll('a').length!==2 || sensitiveTitle.querySelector('br')
          || sensitiveLink.textContent!=='Great Gray Owl'
          || sensitiveLink.getAttribute('href')!=='https://ebird.org/species/grgowl/'+sensitiveScope.effectiveRegion
          || sensitiveLinkStyle.display!=='inline' || parseFloat(sensitiveLinkStyle.marginTop)!==0
          || sensitiveGap) {
        throw new Error('F1110 Sensitive headline, bird-only link or contiguous wrapping regressed: '
          +JSON.stringify({title:sensitiveTitle.textContent,period:sensitivePeriod,
            href:sensitiveLink.getAttribute('href'),display:sensitiveLinkStyle.display,
            margin:sensitiveLinkStyle.marginTop,lineHeight:sensitiveLineHeight,lines:sensitiveLines}));
      }
      var sensitiveArea=sensitiveTitle.querySelector('.sensitive-region-link');
      if(!sensitiveArea || sensitiveArea.textContent!=='Washington region'
          || sensitiveArea.getAttribute('href')!=='https://ebird.org/region/'
            +sensitiveScope.effectiveRegion+'/bird-list?yr=curM&rank=hc&hs_sortBy=count&locale=en'
          || getComputedStyle(sensitiveArea).fontWeight!=='700'
          || getComputedStyle(sensitiveArea).textDecorationLine!=='none') {
        throw new Error('F1110 Sensitive area must link to its acquired current-month source');
      }
      var sensitiveWord=document.createRange();
      sensitiveWord.setStart(sensitiveTitle.querySelector('.surgebirdname').firstChild,0);
      sensitiveWord.setEnd(sensitiveTitle.querySelector('.surgebirdname').firstChild,5);
      var sensitiveWordBox=sensitiveWord.getBoundingClientRect();
      var sensitivePaintBox=sensitivePaint.getBoundingClientRect();
      var sensitiveCanFit=sensitiveTag.getBoundingClientRect().width+sensitiveWordBox.width+15
        <=sensitiveCard.querySelector('.ntext').getBoundingClientRect().width;
      var sensitiveStart=sensitiveCard.querySelector('.ntext').getBoundingClientRect().top;
      if(sensitivePaintBox.top-sensitiveStart>sensitiveLineHeight/2
          || sensitiveCanFit && sensitiveWordBox.top-sensitiveStart>sensitiveLineHeight/2) {
        throw new Error('F1110 Sensitive headline has an empty leading line: '
          +JSON.stringify({start:sensitiveStart,chip:sensitivePaintBox.top,
            bird:sensitiveWordBox.top,lineHeight:sensitiveLineHeight}));
      }
      if(sensitiveCanFit && (sensitiveWordBox.top>=sensitivePaintBox.bottom
          || sensitiveWordBox.bottom<=sensitivePaintBox.top)) {
        throw new Error('F1110 Sensitive chip must share the opening bird text line when it fits');
      }
      sensitiveRange.selectNodeContents(sensitiveTitle.querySelector('.surgebirdname'));
      var sensitiveNameLines=Array.from(sensitiveRange.getClientRects());
      var sensitiveTextLeft=sensitiveCard.querySelector('.ntext').getBoundingClientRect().left
        +parseFloat(getComputedStyle(sensitiveCard.querySelector('.ntext')).paddingLeft);
      if(sensitiveNameLines.length>1 && sensitiveNameLines[1].left
          >sensitiveTextLeft+1) {
        throw new Error('F1110 Sensitive headline must wrap back beneath its tag like other alerts');
      }
      var sensitiveTarget=sensitiveTag.getBoundingClientRect();
      sensitiveText.currentNode=sensitiveTitle;
      while((sensitiveNode=sensitiveText.nextNode())) {
        sensitiveRange.selectNodeContents(sensitiveNode);
        if(Array.from(sensitiveRange.getClientRects()).some(function(rect){
          return Math.min(rect.right,sensitiveTarget.right)-Math.max(rect.left,sensitiveTarget.left)>.5
            && Math.min(rect.bottom,sensitiveTarget.bottom)-Math.max(rect.top,sensitiveTarget.top)>.5;
        })) throw new Error('F1110 Sensitive evidence target overlaps headline text or links');
      }
      sensitiveText=document.createTreeWalker(sensitivePrevious.querySelector('.ntext'),NodeFilter.SHOW_TEXT);
      while((sensitiveNode=sensitiveText.nextNode())) {
        sensitiveRange.selectNodeContents(sensitiveNode);
        if(Array.from(sensitiveRange.getClientRects()).some(function(rect){
          return Math.min(rect.right,sensitiveTarget.right)-Math.max(rect.left,sensitiveTarget.left)>.5
            && Math.min(rect.bottom,sensitiveTarget.bottom)-Math.max(rect.top,sensitiveTarget.top)>.5;
        })) throw new Error('F1110 Sensitive evidence target overlaps the preceding alert');
      }
      sensitivePrevious.remove();
      categoryFeed.insertAdjacentHTML('beforeend',A.surgeAlertCard({
        kind:'cascade',name:'Representative badge peer',time:0,why:'Geometry control'
      },1));
      var badgePeer=categoryFeed.lastElementChild;
      var peerPaint=badgePeer.querySelector('.surgebadge');
      var sensitiveStyle=getComputedStyle(sensitivePaint), peerStyle=getComputedStyle(peerPaint);
      var compactPaint=Math.abs(sensitivePaint.getBoundingClientRect().height
        - peerPaint.getBoundingClientRect().height)<1
        && ['fontSize','fontWeight','lineHeight','paddingTop','paddingRight',
          'paddingBottom','paddingLeft'].every(function(key) {
          return sensitiveStyle[key]===peerStyle[key];
        });
      badgePeer.remove();
      var sensitiveAge=sensitiveCard.querySelector('.surgeage');
      var monthRange=document.createRange();monthRange.selectNodeContents(sensitiveAge);
      var monthBox=sensitiveAge.getBoundingClientRect();
      var monthFits=Array.from(monthRange.getClientRects()).every(function(line){
        return line.left>=monthBox.left-.5 && line.right<=monthBox.right+.5;
      });
      if (!monthFits || sensitiveTag.getBoundingClientRect().height<44
          || sensitiveTag.getBoundingClientRect().width<44 || !compactPaint
          || sensitiveStyle.borderTopWidth!=='2px'
          || sensitiveStyle.borderTopColor!=='rgb(0, 114, 178)') {
        throw new Error('F1092/F1097 Sensitive paint, independent target or source month is clipped');
      }
      out.push(scan('(F1092 Sensitive monthly evidence)'));
      categoryFeed.innerHTML=A.surgeAlertCard({
        kind:'twitch',name:'Representative rarity',when:previewStamp(5),time:previewNow-300000,
        reports:1,lowerBound:true,unreviewed:true,extra:'At least 1 independent report in 24h'
      },0);
      A.updateRecentBirdGen();
      A.showMenu();
      var compactRow=document.querySelector('#recentBirdGenRows > li');
      var compactHeight=compactRow.getBoundingClientRect().height;
      var oldSub=document.createElement('span');oldSub.className='sub';
      oldSub.textContent='At least 1 report in 24h Unreviewed report';
      compactRow.querySelector('.ntext').appendChild(oldSub);
      var oldHeight=compactRow.getBoundingClientRect().height;
      oldSub.remove();
      if (!(oldHeight>compactHeight) || compactRow.querySelector('.sub')) {
        throw new Error('F1086 compact preview did not remove the supplemental row height');
      }
      var compactScan=scan('(F1086 compact preview height)');
      compactScan.previewHeight={compact:compactHeight,withFormerSub:oldHeight};
      out.push(compactScan);
      (${withFixtureClock.toString()})(window, Date.UTC(2026,8,15,19), function () {
      var migrationNow=new Date(), migrationLocal=A.birdcastLocalParts(migrationNow,A.getReport());
      function migrationDay(offset) {
        return new Date(Date.UTC(migrationLocal.year,migrationLocal.month-1,
          migrationLocal.day+offset)).toISOString().slice(0,10);
      }
      function migrationCopyFits(card, state) {
        if(!card) throw new Error('F1135 missing '+state+' migration card');
        var title=card.querySelector('.surgealerttitle'), age=card.querySelector('.surgeage');
        var box=card.getBoundingClientRect(), ageBox=age.getBoundingClientRect();
        if(box.width<=0 || box.height<=0 || age.textContent!==state
            || title.querySelector('b,strong') || getComputedStyle(title).fontWeight!=='400') {
          throw new Error('F1135 migration status, visibility or ordinary weight changed');
        }
        var range=document.createRange(), walker=document.createTreeWalker(title,NodeFilter.SHOW_TEXT), node;
        function fits(rect) {
          return rect.left>=box.left-.5 && rect.right<=box.right+.5
            && rect.left>=-.5 && rect.right<=innerWidth+.5;
        }
        range.selectNodeContents(age);
        if(Array.from(range.getClientRects()).some(function(rect) {
          return !fits(rect) || rect.left<ageBox.left-.5 || rect.right>ageBox.right+.5;
        })) throw new Error('F1135 '+state+' status clips');
        while((node=walker.nextNode())) {
          range.selectNodeContents(node);
          if(Array.from(range.getClientRects()).some(function(rect) {
            return !fits(rect) || Math.min(rect.right,ageBox.right)-Math.max(rect.left,ageBox.left)>.5
              && Math.min(rect.bottom,ageBox.bottom)-Math.max(rect.top,ageBox.top)>.5;
          })) throw new Error('F1135 '+state+' text clips or overlaps status');
        }
      }
      [
        {level:'Low',state:'Current',offset:-1},
        {level:'Low',state:'Saved',offset:-1},
        {level:'Medium',state:'Saved',offset:-4},
        {level:'High',state:'Current',offset:-1,high:true}
      ].forEach(function(fixture) {
        var source={forecast:{level:fixture.level,date:migrationDay(0)},fetchedAt:+migrationNow,
          forecastError:fixture.state==='Saved'?'Representative refresh failure':'',
          count:{birds:38500,night:migrationDay(fixture.offset),countyLabel:'King County',high:!!fixture.high}};
        var rows=A.birdcastSurgeRows(migrationNow,source);
        categoryFeed.innerHTML=rows.map(function(row,i){return A.surgeAlertCard(row,i);}).join('');
        A.showSection('sec-surgeBtn',{load:false});
        var full=categoryFeed.querySelector('[data-alert-kind="migration"]');
        migrationCopyFits(full,fixture.state);
        if(fixture.offset===-4 && /last night/.test(full.querySelector('.surgealerttitle').textContent)) {
          throw new Error('F1135 stale count mislabeled last night');
        }
        if(fixture.high && (rows.length!==2
            || !/source night.*\(est\.\)/.test(categoryFeed.lastElementChild.querySelector('.surgealerttitle').textContent))) {
          throw new Error('F1135 separate High measured-count semantics changed');
        }
        out.push(scan('(F1135 '+fixture.state+' '+fixture.level+' full migration copy)'));
        A.updateRecentBirdGen();
        A.showMenu();
        migrationCopyFits(document.querySelector('#recentBirdGenRows [data-recent-kind="migration"]'),fixture.state);
        out.push(scan('(F1135 '+fixture.state+' '+fixture.level+' Recent migration copy)'));
      });
      });
      categoryFeed.replaceChildren.apply(categoryFeed,savedFeed);
      if(sensitiveSaved===null) localStorage.removeItem(A.sensitiveJournalKey());
      else localStorage.setItem(A.sensitiveJournalKey(),sensitiveSaved);
      A.updateRecentBirdGen();
      document.querySelector('#surgeFeed [data-surge-details]').click();
      out.push(scan('(F991 Alert evidence)'));
      document.querySelector('#appSheet .sheetclose').click();
      A.showMenu();
      var brandScan=scan('(F875 main menu brand)');
      brandScan.brandSize=parseFloat(getComputedStyle(document.querySelector('header .brandtext h1')).fontSize);
      out.push(brandScan);
      var savedPeriod = localStorage.getItem(A.PERSONAL_PERIOD_KEY);
      var savedName = localStorage.getItem('ebird_display_name');
      var savedRanks = localStorage.getItem(A.RANK_CACHE_KEY);
      var sampleName = 'Sample Observer with a long display name';
      localStorage.setItem('ebird_display_name', sampleName);
      for (var mode of ['current', 'all', 'unavailable', 'current-short', 'all-short', 'unavailable-short']) {
        var shortName = /-short$/.test(mode);
        mode = mode.replace(/-short$/, '');
        sampleName = shortName ? 'Birder Wyatt' : 'Sample Observer with a long display name';
        localStorage.setItem('ebird_display_name', sampleName);
        localStorage.setItem(A.PERSONAL_PERIOD_KEY, mode === 'all' ? 'all' : 'current');
        var period = A.personalBoardPeriod();
        if (mode === 'unavailable') {
          localStorage.removeItem(A.RANK_CACHE_KEY);
          await A.loadRankCache(true);
        }
        for (var metric of ['spp', 'cl']) {
          if (mode === 'unavailable') continue;
          var me = {name:sampleName, rank:145, species:mode === 'all' ? 536 : 356,
            checklists:mode === 'all' ? 34759 : 484};
          await A.rankCachePut('F812-audit-' + mode + '-' + metric, {
            region:A.activeScope().effectiveRegion, period:period, metric:metric, profile:A.bcProfile(),
            ownerRevision:A.identityRevision(), me:me, rows:[me]
          });
        }
        A.renderMenuIdentity();
        var header = scan('(F805/F812 shared header ' + mode + ')');
        var brand = document.querySelector('header .brand').getBoundingClientRect();
        var name = document.querySelector('#hdrId .hdrname').getBoundingClientRect();
        var scope = document.getElementById('hdrScope').getBoundingClientRect();
        var homeBox = document.getElementById('hdrHome').getBoundingClientRect();
        var identity = document.getElementById('hdrId');
        var identityBox = identity.getBoundingClientRect();
        var headerNode = document.querySelector('header');
        var compactHeight = headerNode.getBoundingClientRect().height;
        var previousInlineStyle = headerNode.getAttribute('style');
        headerNode.style.rowGap = '4px';
        headerNode.style.paddingBottom = '8px';
        var spacedHeight = headerNode.getBoundingClientRect().height;
        if (previousInlineStyle == null) headerNode.removeAttribute('style');
        else headerNode.setAttribute('style', previousInlineStyle);
        var cells = [identity.querySelector('.hdrname')].concat(
          [].slice.call(identity.querySelector('.hdrstat').children));
        var cellBoxes = cells.map(function (cell) { return cell.getBoundingClientRect(); });
        if (parseFloat(getComputedStyle(headerNode).paddingTop)!==2
            || parseFloat(getComputedStyle(headerNode).paddingLeft)!==12
            || getComputedStyle(identity).rowGap!=='2px') {
          throw new Error('F1087 padding-only header spacing changed');
        }
        header.personalHeader = {
          mode:mode, basis:document.getElementById('hdrScope').textContent.split(' ')[0],
          paddingOnly:parseFloat(getComputedStyle(headerNode).paddingTop)===2
            && parseFloat(getComputedStyle(headerNode).paddingLeft)===12
            && getComputedStyle(identity).rowGap==='2px',
          region:document.getElementById('hdrScope').textContent,
          homeBeforeScope:homeBox.right <= scope.left && homeBox.width >= 44
            && homeBox.height >= 44 && scope.width >= 44 && scope.height >= 44,
          rowGap:identityBox.top - Math.max(brand.bottom, scope.bottom, homeBox.bottom),
          headerHeight:compactHeight, spacingControlHeight:spacedHeight,
          topBorder:parseFloat(getComputedStyle(headerNode).borderTopWidth),
          spacingSaved:spacedHeight - compactHeight,
          identityBelowControls:name.top >= Math.max(brand.bottom, scope.bottom, homeBox.bottom) - 1,
          gridRows:getComputedStyle(headerNode).gridTemplateRows.split(/\\s+/).length,
          nameWidth:name.width,
          nameClipped:identity.querySelector('.hdrname').scrollWidth > name.width + 1,
          displayName:sampleName,
          justified: getComputedStyle(identity).justifyContent === 'space-between',
          fullWidth: Math.abs(cellBoxes[0].left - identityBox.left) < 1
            && Math.abs(Math.max.apply(null,cellBoxes.map(function(b){return b.right;}))
              - identityBox.right) < 1,
          compact: getComputedStyle(document.querySelector('header')).paddingBottom === '0px'
            && getComputedStyle(document.querySelector('header')).rowGap === '0px',
          fullCounts:[].every.call(identity.querySelectorAll('.hdrcount span'), function (span) {
            return span.scrollWidth <= span.clientWidth + 1;
          }),
          regionFirst:document.querySelector('.quicksettings').children[1].classList.contains('regionquickpick')
            && document.querySelector('.quicksettings').children[2].classList.contains('periodpick'),
          controls:['hdrRankJump','hdrSpeciesJump','hdrChecklistJump'].filter(function (id) {
            return !!document.getElementById(id);
          }).map(function (id) {
            var button = document.getElementById(id), box = button.getBoundingClientRect();
            return {id:id, text:button.textContent, label:button.getAttribute('aria-label'),
              width:box.width, height:box.height, right:box.right,
              underlined:getComputedStyle(button).textDecorationLine.indexOf('underline') >= 0,
              bold:parseFloat(getComputedStyle(button).fontWeight) >= 700};
          })
        };
        out.push(header);
      }
      if (savedPeriod == null) localStorage.removeItem(A.PERSONAL_PERIOD_KEY);
      else localStorage.setItem(A.PERSONAL_PERIOD_KEY, savedPeriod);
      if (savedName == null) localStorage.removeItem('ebird_display_name');
      else localStorage.setItem('ebird_display_name', savedName);
      if (savedRanks == null) localStorage.removeItem(A.RANK_CACHE_KEY);
      else localStorage.setItem(A.RANK_CACHE_KEY, savedRanks);
      await A.loadRankCache(true);
      A.renderMenuIdentity();
      var savedRecentRegions = localStorage.getItem('bc_recent_regions_v1');
      localStorage.setItem('bc_recent_regions_v1', JSON.stringify([
        'wa', 'county:wa:US-WA-033', 'county:wa:US-WA-061', 'lower48', 'aba'
      ]));
      A.showMenu(); A.renderMenuIdentity();
      var recentRegionHost = document.getElementById('menuRecentRegions');
      var recentRegionBox = recentRegionHost.getBoundingClientRect();
      var recentRegionButtons = Array.from(recentRegionHost.querySelectorAll('button'));
      var regionGroup = recentRegionHost.closest('fieldset');
      var periodGroup = document.querySelector('.quicksettings .periodpick');
      if (!regionGroup || regionGroup.querySelector('legend').textContent !== 'Region'
          || document.getElementById('menuScope').parentElement !== regionGroup
          || Math.abs(regionGroup.getBoundingClientRect().left - periodGroup.getBoundingClientRect().left) > 1
          || Math.abs(regionGroup.getBoundingClientRect().right - periodGroup.getBoundingClientRect().right) > 1
          || parseFloat(getComputedStyle(regionGroup).borderLeftWidth) <= 0) {
        throw new Error('F1415 recent regions need a labelled boundary aligned with Time period');
      }
      if (recentRegionButtons.length < 4 || !recentRegionButtons.every(function (button) {
        var rect = button.getBoundingClientRect();
        var first = recentRegionButtons[0].getBoundingClientRect();
        return rect.width > 0 && rect.left >= recentRegionBox.left - 1
          && rect.right <= recentRegionBox.right + 1
          && Math.abs(rect.left - first.left) <= 1
          && Math.abs(rect.right - first.right) <= 1
          && button.scrollWidth <= button.clientWidth + 1;
      })) throw new Error('F1404 recent-region choices are missing, clipped or outside Quick Settings');
      out.push(scan('(F1404 production recent-region shortcuts)'));
      if (savedRecentRegions == null) localStorage.removeItem('bc_recent_regions_v1');
      else localStorage.setItem('bc_recent_regions_v1', savedRecentRegions);
      A.renderMenuIdentity();
      A.showSection('sec-surgeBtn',{load:false});
      var localStamp = A.todayStr() + ' 08:20';
      A.renderSurge([], [{code:'pacloo', species:'Pacific Loon', latest:localStamp,
        earliest:localStamp, birders:Array.from({length:5}, function (_, index) {
          return {name:'Synthetic birder ' + index, rank:index + 1};
        }), publicHotspots:[{locId:'LF1401LOCAL',locName:'Ocean Ave (Water St), Edmonds'}],
        recent:[{locId:'LF1401LOCAL',locName:'Ocean Ave (Water St), Edmonds',
          lat:A.getHome().lat,lng:A.getHome().lng,obsDt:localStamp,howMany:9,subId:'SF1401'}]
      }], [], []);
      var localAlert = document.querySelector('[data-alert-kind="cascade"][data-species-code="pacloo"]');
      if (!localAlert || !/Pacific Loon recently seen at Ocean Ave/.test(
        localAlert.querySelector('.surgealerttitle').textContent)) {
        throw new Error('F1401 production qualified local headline is missing');
      }
      out.push(scan('(F1401 production qualified local alert)'));
      var tickThumb = localAlert.querySelector(':scope > .name > .surgetickthumb');
      var tickBadge = tickThumb && tickThumb.querySelector('.surgetickcount');
      if (!tickBadge || tickBadge.textContent !== '5\u2714'
          || localAlert.querySelector('.surgekindtile').textContent !== '🏆'
          || localAlert.querySelector('.surgealerttitle').textContent !== 'Leaderboard has 5 ticks for Pacific Loon recently seen at Ocean Ave (Water St), Edmonds') {
        throw new Error('F1442 count must overlay the bird icon and leave the trophy and plain headline intact');
      }
      var thumbRect = tickThumb.getBoundingClientRect(), badgeRect = tickBadge.getBoundingClientRect();
      var photoRect = tickThumb.querySelector('.thumb[data-bird]').getBoundingClientRect();
      if (Math.abs(photoRect.width - thumbRect.width) > 1 || Math.abs(photoRect.height - thumbRect.height) > 1) {
        throw new Error('F1442 hydrated bird photo must fill its count-overlay frame');
      }
      if (badgeRect.width <= 0 || badgeRect.height <= 0
          || badgeRect.left < thumbRect.left - .5 || badgeRect.right > thumbRect.right + .5
          || badgeRect.top < thumbRect.top - .5 || badgeRect.bottom > thumbRect.bottom + .5
          || tickBadge.scrollWidth > tickBadge.clientWidth + 1
          || getComputedStyle(tickBadge).position !== 'absolute') {
        throw new Error('F1442 visible tick count must stay over and inside the bird image');
      }
      A.renderSurge([], [], [], [{code:'buggna',name:'Blue-gray Gnatcatcher',
        reports:4,knownParties:4,nPlaces:1,distMi:2,whenStr:localStamp,
        locName:'North Creek Park',locId:'LF1441PUBLIC',subId:'SF1441',count:1,locationPrivate:false}], []);
      var celebrity = document.querySelector('[data-alert-kind="need"] .surgealerttitle');
      if (!celebrity
          || celebrity.textContent !== 'Celebrity bird Blue-gray Gnatcatcher recently at North Creek Park'
          || celebrity.querySelector('.splink').dataset.sp !== 'buggna'
          || celebrity.querySelector('.hslink').dataset.loc !== 'LF1441PUBLIC') {
        throw new Error('F1441 Celebrity must say recently without a bullet and retain both destinations');
      }
      out.push(scan('(F1441 production Celebrity recently headline)'));
      A.renderSurge([], [], [], [], [], {
        mega:'notApplicable', observations:'ok', leaderboard:'notApplicable',
        hotspots:'notApplicable', favorites:'notApplicable', mass:'notApplicable',
        foy:'notApplicable'
      });
      await A.toggleSectionDoc(document.getElementById('sec-surgeBtn'));
      var infoBody = document.querySelector('#appSheet .sheetbody');
      var technical = infoBody.querySelector('details.doctechnical');
      if (infoBody.firstElementChild.textContent!=='Alert-type key'
          || !infoBody.querySelector('.docintro') || !technical || technical.open)
        throw new Error('F1359 key and plain-language introduction must precede closed technical details');
      technical.querySelector('summary').click();
      if (!technical.open) throw new Error('F1151 native technical disclosure did not open');
      out.push(scan('(F1151 open technical information)'));
      technical.querySelector('summary').click();
      if (technical.open) throw new Error('F1151 native technical disclosure did not close');
      var alertKey = document.querySelector('#appSheet [data-alert-type-key]');
      if (!alertKey) throw new Error('F933 Bird Gen information button did not open its key');
      var keyScan = scan('(F933 Bird Gen alert-type key)');
      keyScan.alertKey = {
        expected:Object.keys(window.BirdInfoDialogs.alertKinds).sort(),
        actual:[].map.call(alertKey.querySelectorAll('[data-alert-key-kind]'), function (row) {
          return row.getAttribute('data-alert-key-kind');
        }).sort(),
        clipped:[].some.call(alertKey.querySelectorAll('li'), function (row) {
          return row.scrollWidth > row.clientWidth + 1;
        })
      };
      out.push(keyScan);
      document.querySelector('#appSheet .sheetclose').click();
      var ppteDate = new Date(A.todayStr() + 'T12:00:00'); ppteDate.setDate(ppteDate.getDate() - 2);
      var ppteDay = ppteDate.getFullYear() + '-' + String(ppteDate.getMonth()+1).padStart(2,'0')
        + '-' + String(ppteDate.getDate()).padStart(2,'0');
      var ppteEvidence = [];
      ['verfly','swaspa'].forEach(function(code,bird) {
        [0,1].forEach(function(person) {
          ppteEvidence.push({kind:'Rarity',code:code,
            name:bird ? 'Swamp Sparrow' : 'Vermilion Flycatcher',
            obsId:'OBS-AUDIT-' + bird + person,subId:'S' + (81001+person),
            observer:'Sample reporter ' + person,dateStr:ppteDay+' '
              + String(9+person).padStart(2,'0') + ':00',
            loc:person ? '123 Sample St SE' : 'Sample Street SE',
            lat:47+person*.00018,lon:-122});
        });
      });
      var pptePrior = new Date(ppteDate); pptePrior.setDate(pptePrior.getDate()-1);
      var pptePriorDay = pptePrior.getFullYear() + '-' + String(pptePrior.getMonth()+1).padStart(2,'0')
        + '-' + String(pptePrior.getDate()).padStart(2,'0');
      ppteEvidence.push(Object.assign({},ppteEvidence[1],{
        obsId:'OBS-AUDIT-support',subId:'S81003',observer:'Sample reporter 2',dateStr:ppteDay+' 11:00'}));
      ppteEvidence.push(Object.assign({},ppteEvidence[0],{
        obsId:'OBS-AUDIT-earlier',subId:'S81004',dateStr:pptePriorDay+' 08:00'}));
      ppteEvidence=A.ppteQualifiedRows(ppteEvidence,ppteEvidence.map(function(row){
        return {speciesCode:row.code,comName:row.name,obsDt:row.dateStr,subnational1Code:'US-WA'};
      }),'US-WA',Date.now());
      var ppteEvents = A.ppteEvents(ppteEvidence);
      if (ppteEvents.length !== 1 || ppteEvents[0].anchorSightings !== 4) {
        throw new Error('F943 PPTE fixture must establish one Celebrity-style event');
      }
      A.renderSurge([],[],[],[],[],{ppte:'ok',ppteRows:ppteEvents});
      var ppteScan = scan('(F931 Patagonia picnic table effect)');
      var ppteCard = document.querySelector('#surgeFeed [data-alert-kind="ppte"]');
      if (!ppteCard) throw new Error('F943 qualified PPTE fixture did not render');
      var ppteTitle = ppteCard.querySelector('.surgealerttitle');
      var ppteDetails = ppteCard.querySelector('template[data-surge-evidence]').content;
      var ppteTime = ppteDetails.querySelector('.ppte-evidence time');
      var ppteDistance = ppteCard.getAttribute('data-ppte-distance');
      var ppteDistanceText = ppteDetails.querySelector('[data-ppte-distance-text]');
      ppteScan.ppte = {
        cards:document.querySelectorAll('#surgeFeed [data-alert-kind="ppte"]').length,
        species:document.querySelectorAll('#surgeFeed .surgealerttitle .splink').length,
        fullNames:!!ppteTitle && ['Swamp Sparrow','Vermilion Flycatcher','Sample Street SE']
          .every(function(name) { return ppteTitle.textContent.indexOf(name) >= 0; }),
        rareTags:ppteCard.querySelectorAll('.surgealerttitle .surgebirdtag-rare').length,
        date:!!ppteTime && ppteTime.getAttribute('datetime') === ppteDay,
        reports:[].map.call(ppteDetails.querySelectorAll('[data-ppte-report-code]'), function(row) {
          return row.getAttribute('data-ppte-report-code') + ':' + row.getAttribute('data-ppte-report-count');
        }).join(','),
        distance:ppteDistance == null || ppteDistance === '' ? !ppteDistanceText
          : !!ppteDistanceText && ppteDistanceText.textContent === Number(ppteDistance).toFixed(1)+'mi away',
        composite:ppteCard.querySelectorAll('.ppte-bird-composite > .thumb').length,
        actions:[].map.call(ppteCard.querySelectorAll('.surgealerttitle a'), function(link) {
          var rect=link.getBoundingClientRect(), text=link.firstChild, words=/[A-Za-z]+/g, match, broken=false;
          while (text && (match=words.exec(text.textContent))) {
            var range=document.createRange();
            range.setStart(text,match.index); range.setEnd(text,match.index+match[0].length);
            if (range.getClientRects().length > 1) broken=true;
          }
          return {width:rect.width,height:rect.height,tabIndex:link.tabIndex,wordBroken:broken,
            underlined:document.defaultView.getComputedStyle(link).textDecorationLine !== 'none',
            clipped:rect.left < 0 || rect.right > ppteScan.vw + 0.5};
        })
      };
      out.push(ppteScan);
      A.renderSurge([],[],[],[],[],{ppte:'ok',ppteRows:[Object.assign({},ppteEvents[0],{
        latest:previewStamp(1)
      })]});
      A.showMenu();
      var pptePreviewScan=scan('(F1021 Recent PATAGONIA links)');
      var pptePreview=document.querySelector('#recentBirdGenRows [data-recent-kind="ppte"]');
      var previewLinks=pptePreview && Array.from(pptePreview.querySelectorAll('.surgealerttitle .splink'));
      var previewAge=pptePreview && pptePreview.querySelector('button.recent-birdgen-time');
      var previewAgeStyle=previewAge && getComputedStyle(previewAge);
      if (!previewLinks || previewLinks.length!==ppteScan.ppte.species
          || pptePreview.querySelector(':scope > .name').getAttribute('role')!=='group'
          || !previewAge || previewAge.getBoundingClientRect().height<44
          || previewAge.getBoundingClientRect().width<44
          || previewAge.classList.contains('refreshbtn')
          || parseFloat(previewAgeStyle.borderTopWidth)!==0
          || parseFloat(previewAgeStyle.borderRadius)!==0
          || previewAgeStyle.backgroundColor!=='rgba(0, 0, 0, 0)'
          || getComputedStyle(previewAge.querySelector('small')).display!=='block'
          || previewLinks.some(function(link){
            var rect=link.getBoundingClientRect();
            return link.tabIndex!==0 || link.getAttribute('role')!=='link'
              || !link.getAttribute('aria-label') || !link.getAttribute('data-sp')
              || rect.width<=0 || rect.left<0 || rect.right>pptePreviewScan.vw+.5;
          })) throw new Error('F1021/F1027 Recent PATAGONIA links or plain full-alert age failed real layout: '
            + JSON.stringify({profile:A.getDisplayProfile(),links:previewLinks && previewLinks.map(function(link){
              return {code:link.getAttribute('data-sp'),role:link.getAttribute('role'),
                tabIndex:link.tabIndex,label:link.getAttribute('aria-label'),
                rect:link.getBoundingClientRect().toJSON()};
            }),group:pptePreview && pptePreview.querySelector(':scope > .name').getAttribute('role'),
            age:previewAge && previewAge.getBoundingClientRect().toJSON()}));
      pptePreviewScan.pptePreviewLinks=previewLinks.length;
      out.push(pptePreviewScan);
      A.showSection('helpPanel');
      var feeds = window.BirdLogic.planSpeciesFeeds(A.chaseProfile(),
        Array.from({ length: 60 }, function (_, index) { return 'eta' + index; }));
      A.progressStage('Finding where your missing birds are', feeds.length, 2, 2,
        { feeds: feeds, work: { current: function () { return true; } } });
      A.progressDetail('Shared queue can change the estimate; useful results remain visible');
      var countdown = scan('(F749 estimated loader)');
      countdown.etaFixture = document.getElementById('loadBarText').textContent;
      out.push(countdown);
      A.progressEnd();
      var rows = Array.from({ length: 8993 }, function (_, index) {
        return { speciesCode: 'localetax' + index, comName: 'Synthetic bird ' + index,
          sciName: 'Synthetic taxon ' + index, category: 'species' };
      });
      rows.push(
        { speciesCode: 'rudtur', comName: 'Ruddy Turnstone',
          sciName: 'Arenaria interpres', category: 'species' },
        { speciesCode: 'bktgwa', comName: 'Black-throated Gray Warbler',
          sciName: 'Setophaga nigrescens', category: 'species' },
        { speciesCode: 'wesgre', comName: 'Western Grebe',
          sciName: 'Aechmophorus occidentalis', category: 'species' },
        { speciesCode: 'amerob', comName: 'American Robin',
          sciName: 'Turdus migratorius', category: 'species' },
        { speciesCode: 'bohwax', comName: 'Bohemian Waxwing',
          sciName: 'Bombycilla garrulus', category: 'species' },
        { speciesCode: 'baisan', comName: "Baird's Sandpiper",
          sciName: 'Calidris bairdii', category: 'species' },
        { speciesCode: 'verfly', comName: 'Vermilion Flycatcher',
          sciName: 'Pyrocephalus rubinus', category: 'species' },
        { speciesCode: 'localeaudit', comName: 'Synthetic locale bird',
          sciName: 'Synthetic localeaudit', category: 'species' },
        { speciesCode: 'localefallback',
          comName: 'Synthetic English fallback with a long name describing a bird and its habitat',
          sciName: 'Synthetic localefallback', category: 'species' }
      );
      var at = Date.now();
      Promise.all([
        A.taxonomyStore('put', 'identity:2025.0', window.BirdTaxonomy.create(rows, '2025.0')),
        A.taxonomyStore('put', 'names:2025.0:fr', {
          edition: '2025.0', locale: 'fr', at: at,
          names: { localeaudit: 'Nom francais de demonstration pour un oiseau avec une longue description de ses formes et de son habitat' }
        })
      ]).then(function () {
        localStorage.setItem('bc_taxonomy_v1', JSON.stringify({ edition: '2025.0', checkedAt: at }));
        localStorage.setItem('bc_taxa_locales_v1', JSON.stringify({ at: at,
          rows: [{ code: 'en', name: 'English' }, { code: 'fr', name: 'French (synthetic)' }] }));
        localStorage.setItem('bc_name_locale', 'fr');
        return A.restoreTaxonomyNames();
      }).then(function (restored) {
        if (!restored) throw new Error('Synthetic locale fixture did not restore.');
        var panel = document.querySelector('section.panel:not([hidden])');
        var list = document.createElement('ul');
        list.className = 'obs big xl';
        list.innerHTML = window.SpeciesCards.medium({
          name: 'Synthetic locale bird', code: 'localeaudit', distMi: 123, count: 7
        }) + window.SpeciesCards.medium({
          name: 'Synthetic fallback bird', code: 'localefallback', distMi: 12, count: 3
        });
        panel.appendChild(list);
        var locale = scan('(F736 long localized names)');
        locale.localeFixture = list.textContent;
        out.push(locale);
        A.showSection('sec-favResults');
        ['L-F1','L-F2'].forEach(function (id) {
          A.seedFavDetail(id, [
            {locId:id,speciesCode:'baisan',comName:"Baird's Sandpiper",howMany:2,
              subnational1Code:'US-WA',subnational2Code:'US-WA-033',
              obsDt:new Date().toISOString().slice(0,10)+' 08:00',subId:'SFAVAUDIT1'},
            {locId:id,speciesCode:'solsan',comName:'Solitary Sandpiper',howMany:1,
              subnational1Code:'US-WA',subnational2Code:'US-WA-033',
              obsDt:new Date().toISOString().slice(0,10)+' 07:00',subId:'SFAVAUDIT2'}
          ]);
        });
        return A.loadFavs().then(function () {
          var favorite = scan('sec-favResults');
          favorite.populatedFixture = true;
          out.push(favorite);
          var profile = A.chaseProfile();
          A.setRarityInflight(null);
          A.seedChase(profile.slug, verifiedNotableFixture(profile, {
            t: Date.now(), rarity: false,
            fetchBaseKey: A.chaseFetchBaseKey(profile),
            geoNotableKm: window.BirdLogic.geoNotableDistKm(profile),
            speciesCodes: ['baisan', 'amerob'],
            rows: {'king-notable.json': [
              { speciesCode: 'baisan', comName: "Baird's Sandpiper",
                locName: 'Marymoor Park--Audubon Bird Loop', locId: 'L2',
                lat: 47.658, lng: -122.118, howMany: 2,
                obsDt: new Date().toISOString().slice(0, 10) + ' 08:00', subId: 'SAUDIT' },
              { speciesCode: 'amerob', comName: 'American Robin',
                locName: 'Long Favorite patch name for the visible map control', locId: 'L-F1',
                lat: 47.65, lng: -122.29, howMany: 1,
                obsDt: new Date().toISOString().slice(0, 10) + ' 07:00', subId: 'SAUDIT2' }
            ]}
          }));
          A.showSection('sec-nvResults');
          return A.LOADERS.nvResults.fn();
        }).then(function (ready) {
          if (!ready || !/Marymoor Park/.test(A.watchEvidence().rows.baisan?.loc || '')
              || /Marymoor Park/.test(document.getElementById('nvResults').textContent)) {
            throw new Error('Populated Watch fixture did not acquire actual details.');
          }
          var watch = scan('sec-nvResults');
          watch.populatedFixture = true;
          out.push(watch);
          A.showSection('sec-bcBody');
          ['None', 'Low', 'Medium', 'High', ''].forEach(function (level) {
            A.renderBirdcast(new Date('2026-09-10T19:00:00Z'),
              {forecast: level ? {level: level} : null, count: null});
            var migration = scan('sec-bcBody');
            migration.expectedMigrationWord = level ? level.toUpperCase() : 'LOADING';
            out.push(migration);
          });
          var profile = A.chaseProfile();
          A.setWatchlist([{code:'shtsan', name:'Sharp-tailed Sandpiper'},
            {code:'solsan', name:'Solitary Sandpiper'}]);
          A.setRarityInflight(null);
          A.seedChase(profile.slug, verifiedNotableFixture(profile, {
            t: Date.now(), rarity: false,
            fetchBaseKey: A.chaseFetchBaseKey(profile),
            geoNotableKm: window.BirdLogic.geoNotableDistKm(profile),
            speciesCodes: ['shtsan', 'solsan'],
            rows: {'king-notable.json': [
              { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
                sciName: 'Calidris acuminata', locName: 'Long numbered hotspot name',
                locId: 'L-TWITCH', lat: 47.7, lng: -122.2, howMany: 2,
                obsDt: new Date().toISOString().slice(0, 10) + ' 08:00',
                subId: 'S-TWITCH', obsReviewed: false, obsValid: false },
              { speciesCode: 'solsan', comName: 'Solitary Sandpiper',
                locName: 'Second hotspot', locId: 'L-TWITCH2', lat: 47.7, lng: -122.2,
                obsDt: new Date().toISOString().slice(0, 10) + ' 09:00',
                subId: 'S-TWITCH2', obsReviewed: true },
              { speciesCode: 'shtsan', comName: 'Sharp-tailed Sandpiper',
                sciName: 'Calidris acuminata', locName: 'Third hotspot',
                locId: 'L-TWITCH3', lat: 47.71, lng: -122.21, howMany: 1,
                obsDt: new Date().toISOString().slice(0, 10) + ' 10:00',
                subId: 'S-TWITCH3', obsReviewed: true, obsValid: true }
            ]}
          }));
          localStorage.setItem('ebird_rarity_filters_v1', JSON.stringify({year:'unseen',distance:'near'}));
          localStorage.setItem('ebird_twitch_view_v1', 'grouped');
          A.showSection('sec-refreshBtn');
          A.refresh();
          return new Promise(function (resolve) { setTimeout(resolve, 1000); }).then(function () {
            var twitch = scan('(F785 F786 production grouped Twitches)');
            var controls = document.getElementById('todayControls');
            var bar = document.getElementById('todayView');
            var cards = [].slice.call(document.querySelectorAll('#results > li')).filter(function (row) {
              return !!row.querySelector('.thumb');
            });
            twitch.twitchGeometry = {
              large: document.getElementById('results').classList.contains('card-lg'),
              fullWidth: bar && Math.abs(bar.getBoundingClientRect().width
                - controls.getBoundingClientRect().width) <= 1,
              topBar: bar && bar.parentElement.firstElementChild === bar
                && bar.getBoundingClientRect().bottom
                  <= document.querySelector('.twitchhead').getBoundingClientRect().top,
              cards: cards.map(function (card) {
                var name = card.querySelector('.bcname');
                var hotspot = card.querySelector('.hscard-sm .ntext');
                var heading = card.querySelector('.bcheading');
                var primary = card.querySelector('.bcheading > .spprimary');
                var status = card.querySelector('.bcstatus');
                var places = card.querySelector('.birdreportplaces');
                var first = places && places.querySelector('.hscard-sm');
                return {
                  birdFont: name && parseFloat(getComputedStyle(name).fontSize),
                  hotspotFont: hotspot && parseFloat(getComputedStyle(hotspot).fontSize),
                  metricAligned: !!primary && Math.abs(primary.getBoundingClientRect().top
                    - heading.getBoundingClientRect().top) <= 1,
                  lowerStatus: !!status && /RARE/.test(status.textContent)
                    && status.getBoundingClientRect().top >= heading.getBoundingClientRect().bottom,
                  emptySub: !!card.querySelector('.bcsub:empty'),
                  gap: first && status ? first.getBoundingClientRect().top
                    - status.getBoundingClientRect().bottom : null,
                  rhythm: places ? parseFloat(getComputedStyle(places).marginTop) : 0
                };
              })
            };
            var todayBarRect = bar && bar.getBoundingClientRect();
            var todaySummary = controls && controls.querySelector('.twitchhead');
            var todaySummaryRect = todaySummary && todaySummary.getBoundingClientRect();
            var todayStyle = controls && getComputedStyle(controls);
            twitch.twitchControlGeometry = {
              barHeight: todayBarRect && todayBarRect.height,
              summaryGap: todayBarRect && todaySummaryRect
                ? todaySummaryRect.top - todayBarRect.bottom : null,
              marginTop: todayStyle ? parseFloat(todayStyle.marginTop) : null,
              flexGap: todayStyle ? parseFloat(todayStyle.gap) : null
            };
            out.push(twitch);
            A.setTwitchView('list');
            A.refresh();
            return new Promise(function (resolve) { setTimeout(resolve, 1000); }).then(async function () {
            var megaRows = [
              { speciesCode: 'tersan', comName: 'Terek Sandpiper', sciName: 'Xenus cinereus',
                subnational1Code: 'US-WA',
                obsDt: '2026-09-24 10:00', locName: 'Long numbered hotspot name',
                locId: 'L-MEGA', lat: 47.7, lng: -122.2, subId: 'S-MEGA', howMany: 2 },
              { speciesCode: 'tersan', comName: 'Terek Sandpiper', sciName: 'Xenus cinereus',
                subnational1Code: 'US-WA',
                obsDt: '2026-09-23 09:00', locName: 'Second hotspot',
                locId: 'L-MEGA2', lat: 47.6, lng: -122.3, subId: 'S-MEGA2', howMany: 1 }
            ];
            A.setTwitchView('list');
            localStorage.setItem('ebird_mega_view_v1', 'list');
            A.showSection('sec-abaBtn');
            function paintMega() {
              A.renderAbaAlert(megaRows, 'https://ebird.org/alert/summary?sid=X',
                true, false, paintMega);
            }
            paintMega();
            var megaListAudit = scan('(F790 production Mega List)');
            var megaBar = document.getElementById('abaViewPick');
            var megaList = document.getElementById('abaReportResults');
            var megaControls = document.getElementById('abaControls');
            var megaSummary = document.getElementById('abaStatus');
            var megaFilters = megaSummary && megaSummary.nextElementSibling;
            var megaStyle = getComputedStyle(megaControls);
            var megaBarRect = megaBar.getBoundingClientRect();
            var megaSummaryRect = megaSummary.getBoundingClientRect();
            var twitchControlGeometry = twitch.twitchControlGeometry;
            megaListAudit.megaControlGeometry = {
              insideRarityControls: megaBar.parentElement === megaControls
                && megaControls.classList.contains('raritycontrols'),
              beforeSummary: megaBar.nextElementSibling === megaSummary,
              summaryBeforeFilters: !!(megaFilters
                && megaFilters.classList.contains('abascoperow')),
              barHeight: megaBarRect.height,
              twitchBarHeight: twitchControlGeometry.barHeight,
              summaryGap: megaSummaryRect.top - megaBarRect.bottom,
              twitchSummaryGap: twitchControlGeometry.summaryGap,
              marginTop: parseFloat(megaStyle.marginTop),
              twitchMarginTop: twitchControlGeometry.marginTop,
              flexGap: parseFloat(megaStyle.gap),
              twitchFlexGap: twitchControlGeometry.flexGap,
              listSelected: !!megaBar.querySelector(
                '[data-megaview="list"][aria-pressed="true"]')
            };
            function listSnapshot(list, selector, codeAttr) {
              return [].map.call(list.querySelectorAll(selector), function (card) {
                var name = card.querySelector('.megajump, .name .ntext a, .bcname a');
                var metric = card.querySelector('.spmetricstack');
                var evidence = card.querySelector('.spmetric-age');
                var alpha = card.querySelector('.spalpha');
                var megaCode = card.querySelector('[data-mega-code]');
                return {
                  code: card.getAttribute(codeAttr)
                    || card.getAttribute('data-ev-code')
                    || (megaCode && megaCode.getAttribute('data-mega-code'))
                    || (alpha && alpha.textContent.trim()) || '',
                  name: (name && name.textContent || '').replace(/\s+/g, ' ').trim(),
                  metric: (metric && metric.textContent || '').replace(/\s+/g, ' ').trim(),
                  evidence: evidence && (evidence.getAttribute('href')
                    || evidence.textContent.replace(/\s+/g, ' ').trim())
                };
              });
            }
            var originalProfile = A.getDisplayProfile();
            var profiles = ['standard', 'large', 'high-visibility'];
            A.setDisplayProfile('standard');
            megaList = document.getElementById('abaReportResults');
            var twitchList = document.getElementById('results');
            var twitchBaseline = listSnapshot(twitchList, ':scope > li.twitchcard',
              'data-species-code');
            var megaBaseline = listSnapshot(megaList, ':scope > li[data-mega-code]',
              'data-mega-code');
            var preferenceBaseline = JSON.stringify({
              twitch: localStorage.getItem('ebird_twitch_view_v1'),
              mega: localStorage.getItem('ebird_mega_view_v1'),
              filters: localStorage.getItem('ebird_rarity_filters_v1'),
              scope: A.abaScope(), sort: A.abaSort()
            });
            function profileGeometry(kind, list, selector, codeAttr, baseline, expectedCount) {
              var cards = list.querySelectorAll(selector);
              var snapshot = listSnapshot(list, selector, codeAttr);
              var codes = snapshot.map(function (item) { return item.code; });
              var repeatedCode = codes.some(function (code, index) {
                return codes.indexOf(code) !== index;
              });
              var preferencesUnchanged = preferenceBaseline === JSON.stringify({
                twitch: localStorage.getItem('ebird_twitch_view_v1'),
                mega: localStorage.getItem('ebird_mega_view_v1'),
                filters: localStorage.getItem('ebird_rarity_filters_v1'),
                scope: A.abaScope(), sort: A.abaSort()
              });
              return {
                profile: A.getDisplayProfile(),
                largeExpected: A.getDisplayProfile() === 'high-visibility',
                large: list.classList.contains('card-lg'),
                reportCount: cards.length,
                expectedReportCount: expectedCount,
                heroCount: list.querySelectorAll(':scope > li > .hero').length,
                listSelected: kind === 'mega'
                  ? !!document.querySelector(
                    '#abaViewPick [data-megaview="list"][aria-pressed="true"]')
                  : !!document.querySelector(
                    '#todayView [data-twitchview="list"][aria-pressed="true"]')
                    && A.twitchView() === 'list',
                separateReports: cards.length === expectedCount && repeatedCode,
                identityAndEvidence: snapshot.length > 0 && snapshot.every(function (item) {
                  return !!item.code && !!item.name && !!item.metric && !!item.evidence;
                }),
                profileSwitchPreserved: JSON.stringify(snapshot) === JSON.stringify(baseline)
                  && preferencesUnchanged
              };
            }
            var megaListGeometry = [], twitchListGeometry = [];
            profiles.forEach(function (profileName) {
              A.setDisplayProfile(profileName);
              A.showSection('sec-refreshBtn');
              out.push(watchTagCheck('#results', '(F892 Twitches ' + profileName + ')'));
              A.showSection('sec-abaBtn');
              megaList = document.getElementById('abaReportResults');
              megaListGeometry.push(profileGeometry('mega', megaList,
                ':scope > li[data-mega-code]', 'data-mega-code', megaBaseline, megaRows.length));
              twitchListGeometry.push(profileGeometry('twitch', twitchList,
                ':scope > li.twitchcard', 'data-species-code', twitchBaseline, 3));
            });
            A.setDisplayProfile(originalProfile);
            megaList = document.getElementById('abaReportResults');
            megaListAudit.megaListGeometry = megaListGeometry;
            megaListAudit.twitchListGeometry = twitchListGeometry;
            out.push(megaListAudit);
            document.querySelector('#abaViewPick [data-megaview="grouped"]').click();
            var mega = scan('(F790 production Mega Group)');
            megaList = document.getElementById('abaReportResults');
            var megaHost = document.getElementById('abaControls');
            megaBar = document.getElementById('abaViewPick');
            mega.megaGeometry = {
              large: megaList.classList.contains('card-lg'),
              hero: !!megaList.querySelector(':scope > li > .hero'),
              fullWidth: Math.abs(megaBar.getBoundingClientRect().width
                - megaHost.getBoundingClientRect().width) <= 1,
              topBar: megaHost.firstElementChild === megaBar,
              groupCount: megaList.querySelectorAll(':scope > li[data-mega-code]').length,
              checklists: megaList.querySelectorAll('.cklcard-sm').length,
              independentMode: A.twitchView() === 'list'
            };
            out.push(mega);
            A.showSection('sec-foyBtn');
            var foyCtx = A.foyContext(), foyNow = new Date();
            var foyDay = foyNow.getFullYear() + '-'
              + String(foyNow.getMonth() + 1).padStart(2, '0') + '-'
              + String(foyNow.getDate()).padStart(2, '0');
            var foySnapshot = await A.firstYearWrite(foyCtx.region, foyCtx.year, {
              valid:true,declared:3,evidenceComplete:true,
              source:{kind:'annual-first',region:foyCtx.region,year:foyCtx.year,
                url:A.firstYearUrl(foyCtx.region),updatedAt:foyNow.toISOString()},
              rows:[
                {code:'bktgwa',name:'Black-throated Gray Warbler',sci:'Setophaga nigrescens',
                  date:foyDay,observedAt:foyDay + ' 08:00',subId:'S-FOY-1',
                  locName:'Marymoor Park--Audubon Bird Loop',locId:'L2'},
                {code:'comnig',name:'Common Nighthawk',date:foyDay,subId:'S-FOY-2'},
                {code:'gyrfal',name:'Gyrfalcon',sensitive:true,date:''}
              ]
            });
            A.renderFoy({snapshot:foySnapshot,record:null,saved:true,initial:true});
            var foy = scan('(F815 populated annual-first cards)');
            var foyPhotoGeometry = [];
            profiles.forEach(function (profileName) {
              A.setDisplayProfile(profileName);
              A.showSection(document.getElementById('refreshBtn').closest('section').id);
              var twitchPhoto = document.querySelector('#results li.twitchcard .thumb');
              var twitchBox = twitchPhoto.getBoundingClientRect();
              A.showSection('sec-foyBtn');
              A.renderFoy({snapshot:foySnapshot,record:null,saved:true,initial:true});
              var foyBox = document.querySelector('#foyBirds li.twitchcard .thumb').getBoundingClientRect();
              foyPhotoGeometry.push({profile:profileName,twitchWidth:twitchBox.width,
                foyWidth:foyBox.width,twitchHeight:twitchBox.height,foyHeight:foyBox.height});
            });
            A.setDisplayProfile(originalProfile);
            foy.foyGeometry = {
              rows:document.querySelectorAll('#foyResults li.twitchcard').length,
              mediumLists:document.querySelectorAll('#foyResults .card-md').length,
              largeLists:document.querySelectorAll('#foyResults .card-lg').length,
              photoParity:foyPhotoGeometry
            };
            if (foy.foyGeometry.rows !== 3
                || !/Date and location withheld/.test(document.getElementById('foyResults').textContent)) {
              foy.fixtureError = 'FOY layout fixture did not render dated and withheld evidence.';
            }
            if (foyPhotoGeometry.some(function (p) {
              return p.foyWidth <= 0 || Math.abs(p.foyWidth-p.twitchWidth)>1
                || Math.abs(p.foyHeight-p.twitchHeight)>1;
            })) foy.fixtureError = 'FOY photo dimensions differ from Twitches.';
            out.push(foy);
            A.showMenu();
            ['county', 'aba'].forEach(function (scopeMode) {
              if (scopeMode === 'county') A.setCountyView('US-WA-033');
              else A.setActiveReport('aba');
              A.headerScopeRefresh();
              var scoped = scan('(F853 ' + scopeMode + ' shortcuts)');
              var homeNode = document.getElementById('hdrHome');
              var regionNode = document.getElementById('hdrScope');
              var hb = homeNode.getBoundingClientRect(), rb = regionNode.getBoundingClientRect();
              scoped.scopeHeader = {
                region:regionNode.textContent,
                expected:(A.personalPeriod()==='all'?'All':String(new Date().getFullYear()))
                  +' '+(scopeMode === 'county' ? 'US-WA-033' : 'ABA'),
                homeBeforeScope:hb.right <= rb.left,
                touch:hb.width >= 44 && hb.height >= 44 && rb.width >= 44 && rb.height >= 44,
                within:rb.right <= document.documentElement.clientWidth
              };
              out.push(scoped);
            });
            A.setActiveReport('wa');
            finish(out);
            });
          });
        });
      }).catch(function (error) {
        out.push({ label: 'Required locale fixture failed', fixtureError: error.message });
        finish(out);
      });
    }
    function birdGenCalls() {
      return A.costReport().filter(function (row) {
        return row.id === 'sec-surgeBtn';
      }).reduce(function (sum, row) { return sum + row.calls; }, 0);
    }
    var beforeBirdGen = birdGenCalls();
    A.showSection('sec-surgeBtn');
    var shell = document.querySelector('#surgeResults [data-surge-loading]');
    requestAnimationFrame(function () {
      var rect = shell && shell.getBoundingClientRect();
      var firstFrame = !!(rect && rect.width > 0 && rect.height > 0
        && !document.getElementById('sec-surgeBtn').hidden);
      var noEarlyRequests = birdGenCalls() === beforeBirdGen;
      requestAnimationFrame(function () {
        var frameCheck = scan('(F801 initial Bird Gen render frame)');
        frameCheck.birdGenFrame = { visibleShell: firstFrame, noEarlyRequests: noEarlyRequests };
        if (!firstFrame || !noEarlyRequests) {
          frameCheck.fixtureError = 'Bird Gen pre-acquisition frame failed: '
            + JSON.stringify(frameCheck.birdGenFrame);
        }
        out.push(frameCheck);
        document.getElementById('navBack').click();
        step();
      });
    });
  }
  function watchTagCheck(selector, label) {
    var host = document.querySelector(selector);
    var watch = host && host.querySelector('.tag.watchflag');
    var result = scan(label);
    result.watchTag = true;
    if (!watch) throw new Error(label + ': real WATCH control missing');
    var reference = document.createElement('span');
    reference.className = 'tag';
    reference.textContent = 'WATCH';
    watch.parentElement.appendChild(reference);
    var w = getComputedStyle(watch), r = getComputedStyle(reference);
    result.watchStyle = {font:w.fontSize, reference:r.fontSize,
      decoration:w.textDecorationLine, height:watch.getBoundingClientRect().height};
    reference.remove();
    if (result.watchStyle.font !== result.watchStyle.reference || w.textDecorationLine !== 'none'
        || watch.textContent !== 'WATCH' || !watch.getAttribute('aria-label')
        || watch.tagName !== 'SPAN' || watch.closest('a,button') || watch.hasAttribute('data-sec')) {
      throw new Error(label + ': WATCH must use compact tag typography and remain non-interactive: '
        + JSON.stringify(result.watchStyle));
    }
    return result;
  }
  async function stakeoutRegression(out) {
    var A = window.__app, logic = window.BirdLogic;
    var pause = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
    function require(ok, message) { if (!ok) throw new Error('F891/F896 ' + message); }
    async function until(predicate, message) {
      for (var i = 0; i < 60; i++) {
        if (predicate()) return;
        await pause(50);
      }
      throw new Error('F891 ' + message);
    }
    function visible(host) {
      return [].filter.call(host.querySelectorAll('.cklcard-sm[data-ev-sub]'),
        function (row) { return !row.hidden && row.getBoundingClientRect().height; });
    }
    function placeAnchor(row) {
      var top = document.getElementById('navbar').getBoundingClientRect().bottom + 20;
      window.scrollTo(0, window.scrollY + row.getBoundingClientRect().top - top);
      return {id:row.dataset.evSub, top:row.getBoundingClientRect().top};
    }
    function retained(host, anchor, message) {
      var row = visible(host).find(function (item) { return item.dataset.evSub === anchor.id; });
      require(row && Math.abs(row.getBoundingClientRect().top - anchor.top) <= 2,
        message + ': reading anchor ' + anchor.id + ' moved from ' + anchor.top
        + ' to ' + (row && row.getBoundingClientRect().top));
    }
    function progressReflow(host, anchor) {
      var bar = document.getElementById('loadBar');
      var before = bar.getBoundingClientRect().height;
      A.progressStage('Synthetic source progress with a long wrapped explanation. '.repeat(4),3,1,2);
      require(Math.abs(bar.getBoundingClientRect().height - before) > 2,
        'progress control did not change the global bar height');
      retained(host, anchor, 'shared progress bar grew');
      A.progressEnd();
      retained(host, anchor, 'shared progress bar shrank');
    }
    var stamp = Date.now() - 86400000;
    function observation(i, newer) {
      return {speciesCode:'verfly', comName:'Vermilion Flycatcher',
        subId:'S891-AUDIT-' + (newer ? 'NEW-' : '') + i, locId:'L891-AUDIT',
        locName:'Synthetic public locality along the river and neighboring trails',
        lat:47.8, lng:-122.16,
        obsDt:new Date(stamp + (newer ? 3600000 : 0) - i * 60000).toISOString().slice(0,19),
        howMany:1, userDisplayName:'Synthetic observer with a wrapping name ' + i,
        numSpecies:3, obsValid:i !== 0, obsReviewed:i !== 0,
        __notable:true, locationPrivate:false};
    }
    var rows = Array.from({length:60}, function (_, i) { return observation(i, false); });
    var newer = Array.from({length:6}, function (_, i) { return observation(i, true); });
    rows.concat(newer).forEach(function (row) {
      A.seedChecklistView(row.subId,
        {subId:row.subId, userDisplayName:row.userDisplayName,
          obsDt:row.obsDt, numSpecies:3, durationHrs:1, obs:[]});
    });
    A.clearSpeciesLookup();
    A.setActiveReport('wa');
    A.setCountyView('');
    A.showSection('sec-spLookupBtn');
    var refreshBird = document.getElementById('spLookupRefresh');
    require(refreshBird && refreshBird.matches('#sec-spLookupBtn > h2 > .refreshbtn')
      && refreshBird.textContent === '\u21bb'
      && refreshBird.getAttribute('aria-label') === 'Reload Stakeout Birds'
      && refreshBird.previousElementSibling.matches('.docbtn'),
      'F1422 selected-bird Refresh must use the named heading icon beside Info');
    var refreshRect = refreshBird.getBoundingClientRect();
    require(refreshRect.width >= 44 && refreshRect.height >= 44
      && refreshRect.left >= 0 && refreshRect.right <= innerWidth,
      'F1057 selected-bird Refresh must remain a contained touch target: '
      + JSON.stringify({width:refreshRect.width, height:refreshRect.height,
        left:refreshRect.left, right:refreshRect.right, viewport:innerWidth}));
    A.setWatchlist([{code:'verfly', name:'Vermilion Flycatcher'}]);
    var profile = A.chaseProfile();
    A.seedChase(profile.slug, {t:Date.now(), rarity:false,
      fetchBaseKey:A.chaseFetchBaseKey(profile), geoNotableKm:logic.geoNotableDistKm(profile),
      speciesCodes:['verfly'], rows:{}, cv:{merged:logic.mergeSnapshot([
        {kind:'notable', src:'synthetic', rows:rows}]).map(function (row) {
          return Object.assign({}, row, {__notable:true});
        })}});
    var release;
    A.seedEbirdCache(A.speciesLookupPath('US-WA','verfly',A.SP_LOOKUP_BACK),
      new Promise(function (resolve) { release = resolve; }));
    var lookup = A.lookupSpecies('verfly','Vermilion Flycatcher');
    A.setSpeciesLookupGrouped(false);
    await pause(500);
    var host = document.getElementById('spLookupRecent');
    require(visible(host).length >= 10, 'held evidence must render before the late species response');
    var pendingStatus=document.getElementById('spLookupStatus');
    var pendingHeading=pendingStatus.querySelector('strong');
    var pendingProgress=pendingStatus.querySelector('progress:not([value])');
    var pendingBox=pendingStatus.getBoundingClientRect();
    if(pendingStatus.hidden || !pendingHeading || !pendingProgress
        || !pendingHeading.textContent.includes('Loading hotspot data')
        || pendingStatus.getAttribute('role')!=='status'
        || pendingStatus.getAttribute('aria-live')!=='polite'
        || getComputedStyle(pendingStatus).display==='none'
        || pendingBox.width<=0 || pendingBox.height<=0
        || pendingBox.left<0 || pendingBox.right>innerWidth+.5
        || pendingStatus.scrollWidth>pendingStatus.clientWidth+1)
      throw new Error('F1315 pending hotspot acquisition needs a visible contained loading status');
    out.push(scan('(F1315 actual hotspot acquisition pending)'));
    var watchAction=document.querySelector('#spLookupResults .spLookupWatchlist');
    var plainHeading=document.querySelector('#spLookupResults .bcname').cloneNode(true);
    plainHeading.querySelectorAll('.localeFallback,.taxonomyUnresolved').forEach(function(note){note.remove();});
    require(watchAction && watchAction.textContent==='Remove Watch'
      && watchAction.getAttribute('aria-pressed')==='true'
      && watchAction.getAttribute('aria-label')==='Remove Watch for Vermilion Flycatcher'
      && plainHeading.textContent.trim()==='Vermilion Flycatcher'
      && !document.querySelector('#spLookupResults .spdist')
      && !document.querySelector('#spLookupResults .watchflag,#spLookupResults .surgebirdtag'),
      'F1421 Stakeout must show watch state through its action, not title badges: '
        + JSON.stringify({action:watchAction && watchAction.outerHTML,
          heading:document.querySelector('#spLookupResults .bcname')?.textContent,
          distance:!!document.querySelector('#spLookupResults .spdist'),
          tag:document.querySelector('#spLookupResults .watchflag,#spLookupResults .surgebirdtag')?.outerHTML}));
    var watchedBird=scan('(F1421 Stakeout watch action)');
    watchedBird.stakeoutWatchAction=true;
    out.push(watchedBird);
    var first = visible(host)[0], main = first.querySelector('.ckmain');
    await A.hydrateChecklistEvidence(host, true);
    await until(function () {
      return visible(host).every(function (row) { return row.querySelector('.cksp'); });
    }, 'cached visible checklist facts did not settle before reading-anchor measurement');
    var observer = first.querySelector('.ckwho'), age = first.querySelector('.ckage');
    if (!observer || !age || getComputedStyle(observer).fontSize !== getComputedStyle(age).fontSize
        || getComputedStyle(observer).fontWeight !== getComputedStyle(age).fontWeight)
      throw new Error('F1433 observer must inherit the surrounding checklist sentence typography');
    var birdCount = first.querySelector('.ckcount'), speciesTotal = first.querySelector('.cksp');
    if (!birdCount || !speciesTotal || speciesTotal.textContent !== '3sp'
        || !(birdCount.compareDocumentPosition(speciesTotal) & Node.DOCUMENT_POSITION_FOLLOWING))
      throw new Error('F1435/F1436 actual checklist must keep bird-count-first compact species totals: '
        + JSON.stringify({count:birdCount && birdCount.textContent,
          species:speciesTotal && speciesTotal.textContent, row:first.dataset.evSub}));
    if (!/3sp\\s+1h/.test(first.querySelector('.ckmeta').textContent))
      throw new Error('F1439 hydrated species total and duration must remain separate facts: '
        + JSON.stringify({text:first.querySelector('.ckmeta').textContent,
          duration:first.querySelector('.ckduration') && first.querySelector('.ckduration').textContent}));
    if (host.querySelector('.rareflag'))
      throw new Error('F1434 single-bird checklist rows must omit redundant RARE badges');
    out.push(scan('(F1433-F1436 actual checklist presentation)'));
    var date = main.querySelector('.ckdate').getBoundingClientRect();
    var lead = main.querySelector('.cklead'), range = document.createRange();
    range.selectNodeContents(lead);
    var wrapped = [].filter.call(range.getClientRects(), function (rect) {
      return rect.width > 0 && rect.top > date.bottom;
    });
    var mainRect = main.getBoundingClientRect();
    var indent = parseFloat(getComputedStyle(main).fontSize);
    require(main.firstElementChild.classList.contains('ckdate')
      && main.children[1] === lead && Math.abs(date.left - mainRect.left) <= 1
      && wrapped.length > 0
      && Math.abs(Math.min.apply(null, wrapped.map(function (r) { return r.left; }))
        - mainRect.left - indent) <= 1,
      'F898 timestamp-first hanging indent geometry failed');
    var hanging = scan('(F898 timestamp-first hanging indent)');
    hanging.stakeoutHanging = {indent:indent, wrapped:wrapped.length};
    out.push(hanging);
    var measurements = [];
    for (var pass = 0; pass < 2; pass++) {
      var before = visible(host), anchor = placeAnchor(before[before.length - 1]);
      await until(function () { return visible(host).length > before.length; },
        'automatic append did not run');
      retained(host, anchor, 'automatic append ' + pass);
      measurements.push({append:pass, before:before.length, after:visible(host).length});
      await A.hydrateChecklistEvidence(host, true);
      await until(function () {
        return visible(host).every(function (row) { return row.querySelector('.cksp'); });
      }, 'appended cached checklist facts did not settle');
    }
    var expanded = visible(host);
    document.documentElement.style.overflowAnchor = 'none';
    document.body.style.overflowAnchor = 'none';
    var loadedHero = document.querySelector('#spLookupResults [data-hero]');
    loadedHero.style.aspectRatio = '0.8';
    var anchor = placeAnchor(expanded[expanded.length - 3]);
    A.renderSpeciesLookup();
    retained(host, anchor, 'immediate unchanged refresh');
    require(visible(host).length >= expanded.length, 'refresh lost expanded rows');
    await new Promise(function (resolve) { requestAnimationFrame(resolve); });
    retained(host, anchor, 'next-frame unchanged refresh');
    var refreshedHero = document.querySelector('#spLookupResults [data-hero]');
    refreshedHero.style.aspectRatio = '0.8';
    retained(host, anchor, 'F903 portrait photo settling without browser scroll anchoring');
    require(refreshedHero === loadedHero, 'F904 loaded portrait photo was replaced');
    A.setWatchlist([]);
    A.renderSpeciesLookup();
    require(document.querySelector('#spLookupResults [data-hero]') === loadedHero,
      'F904 a changed species title replaced the loaded portrait photo');
    retained(host, anchor, 'F903 changed species metadata without browser scroll anchoring');
    progressReflow(host, anchor);
    release(newer.concat(rows));
    await lookup;
    retained(host, anchor, 'late source prepended newer reports');
    await pause(250);
    retained(host, anchor, 'settled late-source refresh');
    var pendingReview = host.querySelector('[data-ev-sub="S891-AUDIT-0"] .revpend');
    var confirmedReview = host.querySelector('[data-ev-sub="S891-AUDIT-1"] .revok');
    if (!pendingReview || pendingReview.textContent !== '?'
        || !pendingReview.getAttribute('aria-label').startsWith('Unconfirmed;')
        || !confirmedReview || confirmedReview.textContent !== '\uD83D\uDEE1\uFE0F Confirmed'
        || !confirmedReview.getAttribute('aria-label').startsWith('Confirmed by'))
      throw new Error('F1437 compact checklist review requires labelled question-mark and shield icons');
    var confirmedRow = confirmedReview.closest('.cklcard-sm');
    await A.hydrateChecklistEvidence(confirmedRow);
    if (!confirmedRow.querySelector('.ckmeta').textContent.trim().endsWith('\uD83D\uDEE1\uFE0F Confirmed')
        || [].some.call(confirmedRow.querySelectorAll('.ckwho,.ckcount,.cksp,.ckduration,.ckevid'),
          function (fact) { return !(fact.compareDocumentPosition(confirmedReview) & Node.DOCUMENT_POSITION_FOLLOWING); }))
      throw new Error('F1440 confirmed status must end the hydrated checklist facts');
    out.push(scan('(F1437/F1440 actual acquired trailing confirmation)'));
    A.setSpeciesLookupGrouped(true);
    var placeHeading = host.querySelector('.spLookupPlaceList > .hscard-md > .name');
    if (!placeHeading || /\u26a0/.test(placeHeading.textContent))
      throw new Error('F1434 Stakeout place headings must not repeat the report warning');
    out.push(scan('(F1434 actual grouped heading warning omission)'));
    var more = host.querySelector('.stakeoutChecklistMore');
    require(more, 'grouped inner expansion control missing');
    more.click();
    expanded = visible(host);
    anchor = placeAnchor(expanded[expanded.length - 2]);
    A.renderSpeciesLookup();
    retained(host, anchor, 'grouped inner expansion refresh');
    require(visible(host).length >= expanded.length, 'grouped refresh hid expanded reports');
    A.showSection('sec-nvResults');
    require(!document.getElementById('sec-nvResults').hidden, 'intentional Watch List navigation failed');
    window.scrollTo(0,0);
    A.renderSpeciesLookup();
    require(window.scrollY === 0, 'hidden Stakeout refresh undid navigation');
    A.showSection('sec-stakeHsBtn');
    document.getElementById('stakeHsClear').click();
    var patch = rows.map(function (row) {
      return {subId:row.subId, isoObsDate:row.obsDt, numSpecies:3,
        userDisplayName:row.userDisplayName, durationHrs:1};
    });
    function renderPatch(lists) {
      A.renderStakeHs('L891-AUDIT','Synthetic patch',lists,[],{},false,'loaded');
    }
    renderPatch(patch);
    document.getElementById('stakeHsShowMore').click();
    host = document.getElementById('stakeHsResults');
    expanded = visible(host);
    anchor = placeAnchor(expanded[expanded.length - 2]);
    renderPatch(newer.map(function (row) {
      return {subId:row.subId, isoObsDate:row.obsDt, numSpecies:3, durationHrs:1};
    }).concat(patch));
    retained(host, anchor, 'Patch late-prepend refresh');
    progressReflow(host, anchor);
    require(visible(host).length >= expanded.length + newer.length, 'Patch lost expanded prefix');
    var personal = logic.mergeSnapshot([{kind:'notable',src:'synthetic',
      rows:rows.slice(0,36)}]).map(function (row, i) {
        return Object.assign({}, row, {subId:'S900AUDIT'+i, location_private:true,
          lat:47.8+i%3/1000, lon:-122.1, loc:'Synthetic personal source '+(i%3)});
      });
    personal.forEach(function (row) {
      A.seedEbirdCache('product/checklist/view/'+row.subId,
        {obsDt:row.dateStr,numSpecies:3,durationHrs:1,obs:[]});
    });
    function nearbyPatch(records) {
      A.renderStakeHs('L900-AUDIT','Synthetic public hotspot',patch.slice(0,4),[],
        {lat:47.8,lng:-122.1},false,'loaded',null,
        {rba:[],twitches:records,rbaStatus:'loaded',twitchesStatus:'loaded'});
    }
    nearbyPatch(personal);
    host = document.getElementById('stakeHsResults');
    for (var batch=0; batch<4; batch++) {
      var nearbyMore=host.querySelector('.stakeHsNearbyMore');
      if (!nearbyMore) break;
      nearbyMore.click();
    }
    await until(function () {
      return host.querySelectorAll('.stakeHsNearbyChecklists .cklcard-sm').length === 36;
    }, 'F900 manual progressive append did not finish');
    expanded = [].slice.call(host.querySelectorAll('.stakeHsNearbyChecklists .cklcard-sm'));
    require(expanded.length === 36, 'F900 all nearby checklist batches must be available');
    anchor = placeAnchor(expanded[expanded.length-2]);
    nearbyPatch(personal.concat(personal.slice(0,6).map(function (row,i) {
      return Object.assign({},row,{subId:'S900NEW'+i,dateStr:newer[i].obsDt});
    })));
    retained(host,anchor,'nearby personal Patch late-prepend refresh');
    require(host.querySelectorAll('.stakeHsNearbyChecklists .cklcard-sm').length === 42,
      'F900 nearby refresh lost expanded prefix');
    var nearbyResult = scan('(F900 nearby personal Patch evidence)');
    nearbyResult.nearbyPatch = true;
    out.push(nearbyResult);
    for (var prefix of ['spLookup','stakeHs']) {
      A.showSection(prefix === 'spLookup' ? 'sec-spLookupBtn' : 'sec-stakeHsBtn');
      document.getElementById(prefix + 'Clear').click();
      window.scrollTo(0,0);
      var go = document.getElementById(prefix + 'Btn').getBoundingClientRect();
      var clear = document.getElementById(prefix + 'Clear').getBoundingClientRect();
      var input = document.getElementById(prefix).getBoundingClientRect();
      require(Math.abs(go.top - clear.top) <= 1 && go.width >= 44 && go.height >= 44
        && clear.width >= 44 && clear.height >= 44 && clear.right <= window.innerWidth
        && input.width >= 44 && input.left >= 0, prefix + ' inline Go/Clear geometry failed: '
          + JSON.stringify({go:go.toJSON(), clear:clear.toJSON(), input:input.toJSON()}));
      out.push(scan('(F896 ' + prefix + ' inline Clear)'));
    }
    var settlePatchLoad;
    A.seedEbirdCache('product/lists/L1409-AUDIT?maxResults=' + A.STAKE_HS_LISTS,
      new Promise(function (resolve) { settlePatchLoad = resolve; }));
    var patchLoad = A.stakeHsOpen('L1409-AUDIT', 'Synthetic public hotspot awaiting checklist and bird reports');
    try {
      var loadingStatus = document.getElementById('stakeHsStatus');
      var progress = loadingStatus.querySelector('progress:not([value])');
      require(progress && progress.getBoundingClientRect().width > 0
        && progress.getBoundingClientRect().right <= window.innerWidth,
        'F1409 loading progress must be visible and contained');
      out.push(scan('(F1409 Stakeout Patch loading notice)'));
    } finally {
      document.getElementById('stakeHsClear').click();
      settlePatchLoad([]);
      await patchLoad;
    }
    var readingResult = scan('(F891 production reading retention)');
    readingResult.stakeoutReading = true;
    readingResult.measurements = measurements;
    out.push(readingResult);
    var sourceRows = [
      {locId:'L1029-A',locName:'Representative Park -- public source Alpha',lat:47.8,lng:-122.16},
      {locId:'L1029-B',locName:'Representative Park -- public source Beta with a longer location name',lat:47.801,lng:-122.161},
      {locId:'P1029-A',locName:'Private source one',lat:47.802,lng:-122.162,locationPrivate:true},
      {locId:'P1029-B',locName:'Private source two',lat:47.803,lng:-122.163,locationPrivate:true},
      {locId:'P1029-C',locName:'Private source two',lat:47.803,lng:-122.163,locationPrivate:true}
    ].map(function(source,index){
      return Object.assign({speciesCode:'mallar3',comName:'Mallard',
        subId:'S1029-AUDIT-'+index,obsDt:new Date(Date.now()-index*60000).toISOString().slice(0,19),
        howMany:1,obsValid:true},source);
    });
    for (var scenario of ['group','public','private']) {
      var sourceFixture=scenario==='group' ? sourceRows
        : [sourceRows[scenario==='public' ? 0 : 2]];
      A.clearSpeciesLookup();
      A.seedEbirdCache(A.speciesLookupPath('US-WA','mallar3',A.SP_LOOKUP_BACK),sourceFixture);
      A.showSection('sec-spLookupBtn');
      await A.lookupSpecies('mallar3','Mallard');
      A.setSpeciesLookupWithinChase(false);
      A.setSpeciesLookupGrouped(true);
      A.setSpeciesLookupNotes(false);
      var card=document.querySelector('#spLookupRecent .spLookupPlaceList > .hscard-md');
      require(card,'F1029 '+scenario+' fixture must render');
      var checklist=card.querySelector('.stakeoutPlaceDetails .cklcard-sm');
      require(checklist && getComputedStyle(checklist,'::before').content.indexOf('•')>=0,
        'F1029 checklist bullets must be painted');
      var members=card.querySelector('.stakeoutIncludedLocations');
      if (scenario==='group') {
        require(members && members.querySelectorAll('.hscard-sm').length===3,
          'F1511 group must list only the three additional deduplicated sources');
        var primary=card.querySelector(':scope > .name .hslink');
        require(primary && primary.dataset.loc==='L1029-B'
          && !members.querySelector('[data-loc="L1029-B"]'),
          'F1511 the public primary belongs in the linked header, not repeated below');
        var name=members.querySelector('.hslink');
        var checklistText=checklist.querySelector('.ckmain');
        require(Math.abs(name.getBoundingClientRect().left-checklistText.getBoundingClientRect().left)<=.5,
          'F1029 location and checklist text must have matching indentation');
        var locationHeading=getComputedStyle(members.querySelector('.rankhead'));
        var checklistHeading=getComputedStyle(card.querySelector('.stakeoutPlaceDetails .rankhead'));
        require(['fontSize','fontWeight','color'].every(function(property){
          return locationHeading[property]===checklistHeading[property];
        }),'F1029 section headings must share typography');
        require(getComputedStyle(members.querySelector('.hscard-sm'),'::before').content.indexOf('•')>=0,
          'F1029 source bullets must be painted');
      } else {
        require(!members && !card.querySelector('summary'),'F1029 singleton must not repeat Locations');
        var head=card.querySelector(':scope > .name');
        require(scenario==='public' ? !!head.querySelector('.hslink')
          : !head.querySelector('.hslink') && !!head.querySelector('.privateflag')
            && !!head.querySelector('.stakeoutSourceMap'),
          'F1029 singleton source actions must preserve privacy');
      }
      window.scrollTo(0,0);
      out.push(scan('(F1029 '+scenario+' source locations)'));
    }
  }
  function verifiedNotableFixture(profile, result) {
    result.feedStates = {};
    result.feedTimes = {};
    window.BirdLogic.planFeeds(profile).filter(function (feed) {
      return feed.kind === 'notable';
    }).forEach(function (feed) {
      if (!result.rows[feed.file]) result.rows[feed.file] = [];
      result.feedStates[feed.file] = 'ok';
      result.feedTimes[feed.file] = result.t;
    });
    window.__app.seedEbirdCache('data/obs/' + window.__app.activeScope().effectiveRegion
      + '/recent/notable?back=' + window.BirdLogic.CONST.FETCH_BACK
      + '&detail=full&maxResults=10000', Object.values(result.rows).flat());
    (profile.counties || []).forEach(function (county) {
      window.__app.seedEbirdCache('data/obs/' + county.code
        + '/recent/notable?back=' + window.BirdLogic.CONST.FETCH_BACK
        + '&detail=full&maxResults=10000', result.rows[county.slug + '-notable.json'] || []);
    });
    return result;
  }
  async function twitchRegression(out) {
    var A = window.__app, logic = window.BirdLogic, errors = [], measurements = [];
    var profileName = ${JSON.stringify(PROFILE)};
    var result = scan('(F908 production Twitches reading retention)');
    result.measurements = measurements;
    out.push(result);
    var pause = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
    var painted = function () { return new Promise(function (resolve) {
      requestAnimationFrame(function () { requestAnimationFrame(resolve); });
    }); };
    async function until(fn, label) {
      for (var i = 0; i < 100; i++) {
        if (fn()) return;
        await pause(30);
      }
      throw new Error('F908 timeout: ' + label + '; ' + JSON.stringify({
        cards: host && cards(host).length, initialCards: before && before.length,
        scrollY: window.scrollY, viewportHeight: window.innerHeight,
        host: host && host.getBoundingClientRect().toJSON()
      }));
    }
    function check(ok, label) { if (!ok) errors.push(label); }
    function cards(host) {
      return [].filter.call(host.children, function (row) { return !!row.querySelector('.thumb[data-code]'); });
    }
    function anchor(row, atEnd) {
      var top = document.getElementById('navbar').getBoundingClientRect().bottom + 20;
      window.scrollTo(0, window.scrollY + (atEnd
        ? row.getBoundingClientRect().bottom - window.innerHeight + 200
        : row.getBoundingClientRect().top - top));
      return {node:row, photo:row.querySelector('.thumb'), code:row.querySelector('.thumb').dataset.code,
        top:row.getBoundingClientRect().top, scrollY:window.scrollY,
        sectionTop:row.closest('section').getBoundingClientRect().top + window.scrollY,
        sectionHeight:row.closest('section').getBoundingClientRect().height};
    }
    function retained(host, saved, label, identity) {
      var row = cards(host).find(function (r) { return r.querySelector('.thumb').dataset.code === saved.code; });
      var top = row && row.getBoundingClientRect().top;
      measurements.push({event:label, before:saved.top, after:top, scrollY:window.scrollY,
        beforeSectionTop:saved.sectionTop, sectionTop:host.closest('section').getBoundingClientRect().top + window.scrollY,
        beforeSectionHeight:saved.sectionHeight, sectionHeight:host.closest('section').getBoundingClientRect().height,
        sameNode:row === saved.node, samePhoto:!!row && row.querySelector('.thumb') === saved.photo});
      check(!!row && Math.abs(top - saved.top) <= 2, label + ': anchor moved ' + saved.top + ' -> ' + top);
      if (identity) check(row === saved.node && row.querySelector('.thumb') === saved.photo,
        label + ': replaced existing row/photo');
    }
    A.setActiveReport('wa'); A.setCountyView('');
    await A.setRarityFilter('year','all'); await A.setRarityFilter('distance','near'); A.setRaritySort('date');
    document.documentElement.style.overflowAnchor = 'none';
    document.body.style.overflowAnchor = 'none';
    var stamp = Date.now() - 3600000;
    function obs(i, newer) {
      return {speciesCode:'f908bird' + i, comName:'Synthetic rarity ' + i,
        subId:'S908AUDIT' + i + mode, locId:'L908AUDIT', locName:'Synthetic public marsh',
        lat:47.8, lng:-122.16, howMany:1, userDisplayName:'Synthetic observer ' + i,
        obsDt:new Date(stamp + (newer ? 1800000 : -i * 60000)).toISOString().slice(0,19),
        obsValid:true, locationPrivate:false};
    }
    function snapshot(raw) {
      var profile = A.chaseProfile();
      var files = {'king-notable.json':raw}, codes = raw.map(function(r){return r.speciesCode;});
      return verifiedNotableFixture(profile, {t:Date.now(), rarity:false, fetchBaseKey:A.chaseFetchBaseKey(profile),
        geoNotableKm:logic.geoNotableDistKm(profile), speciesCodes:codes,
        rows:files, cv:A.computeChaseRows(profile,'wa',files,codes)});
    }
    for (var mode of ['list','grouped']) {
      var rows = Array.from({length:45}, function (_, i) { return obs(i, false); });
      rows.forEach(function (row) {
        A.seedEbirdCache('product/checklist/view/' + row.subId,
          {obsDt:row.obsDt, durationHrs:1, obs:[{speciesCode:row.speciesCode, comments:'Synthetic short note.'}]});
      });
      A.setRarityInflight(null);
      A.seedChase('wa',snapshot(rows));
      A.setTwitchView(mode === 'grouped' ? 'grouped' : 'list');
      var host = document.getElementById('results');
      var button = document.getElementById('refreshBtn');
      var load = A.refresh;
      A.showSection('sec-refreshBtn');
      load();
      await until(function () { return !button.disabled && cards(host).length >= 10; }, mode + ' initial');
      var refresh = button.closest('section').querySelector('.refreshbtn');
      check(!document.getElementById('twitchFetchLatest'),
        'F1322 the existing RBA refresh icon must not have a duplicate action');
      check(refresh && refresh.textContent.trim() === '\u21bb' && refresh.getAttribute('aria-label'),
        'F1322 selected notable source needs its accessible heading refresh icon');
      [false, true].forEach(function (pending) {
        if (pending) load();
        check(refresh.disabled === pending && refresh.getAttribute('aria-busy') === String(pending),
          'F1322 RBA heading must expose acquisition busy state');
        var rect = refresh.getBoundingClientRect(), range = document.createRange();
        range.selectNodeContents(refresh);
        check(rect.width >= 44 && rect.height >= 44 && rect.left >= 0
          && rect.right <= innerWidth && refresh.scrollWidth <= refresh.clientWidth + 1
          && Array.from(range.getClientRects()).every(function (line) {
            return line.left >= rect.left - 1 && line.right <= rect.right + 1
              && line.top >= rect.top - 1 && line.bottom <= rect.bottom + 1;
          }), 'F1322 heading refresh must remain readable and touchable: '+JSON.stringify({
            mode:mode,pending:pending,rect:rect.toJSON(),width:innerWidth,
            text:Array.from(range.getClientRects()).map(function(line){return line.toJSON();})}));
        out.push(scan('(F1322 ' + mode + (pending ? ' pending' : ' ready') + ')'));
      });
      await until(function () { return !button.disabled; }, mode + ' heading state settles');
      var before = cards(host), saved = anchor(before[before.length - 1],true);
      await until(function () { return cards(host).length > before.length; }, mode + ' auto append');
      await painted();
      retained(host,saved,mode + ' automatic append',true);
      var expanded = cards(host).length;
      saved = anchor(cards(host)[expanded - 3]);
      load();
      await until(function () { return !button.disabled; }, mode + ' warm refresh');
      await painted();
      retained(host,saved,mode + ' warm refresh',true);
      check(cards(host).length >= expanded, mode + ': warm refresh lost expanded prefix');

      saved = anchor(cards(host)[6]);
      A.progressStage('Synthetic source progress with a long wrapped explanation. '.repeat(4),3,1,2);
      check(Math.abs(host.closest('section').getBoundingClientRect().top + window.scrollY
        - saved.sectionTop) > 20, mode + ': progress chrome did not change geometry');
      retained(host,saved,mode + ' progress chrome wraps',true);
      A.progressEnd();
      retained(host,saved,mode + ' progress chrome settles',true);

      // Hold the actual shared source promise across frames, not a synthetic DOM replacement.
      var release;
      var sourcePending = new Promise(function (resolve) { release = resolve; });
      A.setRarityInflight(sourcePending);
      A.seedEbirdCache('data/obs/' + A.activeScope().effectiveRegion
        + '/recent/notable?back=' + logic.CONST.FETCH_BACK + '&detail=full&maxResults=10000',
        sourcePending.then(function (value) { return Object.values(value.rows).flat(); }));
      saved = anchor(cards(host)[Math.min(6,cards(host).length - 1)]);
      A.onRarityEarly('wa');
      await pause(100);
      retained(host,saved,mode + ' source pending',true);
      saved = anchor(cards(host)[8]);
      await pause(50);
      var releaseNote;
      A.seedChecklistView(obs(90,true).subId, new Promise(function (resolve) { releaseNote = resolve; }));
      release(snapshot([obs(90,true),obs(91,true)].concat(rows)));
      await until(function () { return !button.disabled; }, mode + ' source release');
      await pause(100);
      retained(host,saved,mode + ' source prepend',true);

      var noteCard = cards(host)[0], detail = noteCard.querySelector('details');
      if (detail) detail.open = true;
      await pause(30);
      var noteRow = noteCard.matches('[data-ev-sub]') ? noteCard : noteCard.querySelector('[data-ev-sub]');
      check(!!noteRow, mode + ': note evidence missing');
      noteRow.dataset.evShowNotes = '1';
      var hydrate = A.hydrateChecklistEvidence(noteRow);
      saved = anchor(cards(host)[6]);
      await pause(50);
      var noteHeight = noteCard.getBoundingClientRect().height;
      releaseNote({durationHrs:2, obs:[{speciesCode:'f908bird90',
        comments:'Delayed synthetic checklist evidence with a detailed description. '.repeat(12)}]});
      await hydrate;
      await until(function () { return /Delayed synthetic/.test(noteRow.textContent); }, mode + ' note paint');
      await pause(80);
      check(noteCard.getBoundingClientRect().height > noteHeight + 20, mode + ': note did not change geometry');
      retained(host,saved,mode + ' delayed checklist note',true);

      {
        saved = anchor(cards(host)[6]);
        A.setDisplayProfile(profileName === 'standard' ? 'high-visibility' : 'standard');
        await pause(100);
        retained(host,saved,mode + ' display repaint',false);
        A.setDisplayProfile(profileName);
        await pause(50);
        if (mode === 'grouped' || profileName === 'high-visibility') {
          var hero = cards(host)[0].querySelector('[data-hero]');
          saved = anchor(cards(host)[6]);
          await pause(50);
          window.BirdIcons.fitHeroFrame(hero,{classList:{contains:function(){return false;}},
            naturalWidth:800,naturalHeight:1000});
          await pause(80);
          check(parseFloat(hero.style.aspectRatio) === 0.8, mode + ': production portrait fitting did not run');
          retained(host,saved,mode + ' delayed portrait photo',true);
        }
      }
      var removed = cards(host)[6], removedCode = removed.querySelector('.thumb').dataset.code;
      saved = anchor(removed);
      var neighbors = [cards(host)[5],cards(host)[7]].sort(function (a,b) {
        return Math.abs(a.getBoundingClientRect().top - saved.top)
          - Math.abs(b.getBoundingClientRect().top - saved.top);
      });
      var neighbor = neighbors[0], neighborSaved = {node:neighbor,photo:neighbor.querySelector('.thumb'),
        code:neighbor.querySelector('.thumb').dataset.code,top:neighbor.getBoundingClientRect().top};
      A.setRarityInflight(null);
      A.seedChase('wa',snapshot(rows.filter(function (row) { return row.speciesCode !== removedCode; })));
      load();
      await until(function () { return !button.disabled; }, mode + ' removed row refresh');
      retained(host,neighborSaved,mode + ' removed anchor keeps neighbor',true);
      A.showSection('sec-nvResults'); window.scrollTo(0,0);
      load();
      await until(function () { return !button.disabled; }, mode + ' hidden repaint');
      check(window.scrollY === 0 && !document.getElementById('sec-nvResults').hidden,
        mode + ': hidden refresh undid navigation');
    }
    for (var groupedMode of ['grouped']) {
      A.setRarityInflight(null);
      A.setTwitchView('grouped');
      mode = 'expanded-' + groupedMode;
      var groupRows = Array.from({length:32}, function (_,i) {
        var row = obs(i,false);
        if (i < 20) { row.speciesCode = 'f908bird0'; row.comName = 'Synthetic rarity 0'; }
        return row;
      });
      A.seedChase('wa',snapshot(groupRows));
      var groupHost = document.getElementById('results');
      var groupBtn = document.getElementById('refreshBtn');
      var groupLoad = A.refresh;
      A.showSection('sec-refreshBtn'); groupLoad();
      await until(function () { return !groupBtn.disabled && groupHost.querySelector('.ckmore'); },
        mode + ' collapsed group');
      var group = cards(groupHost)[0];
      group.querySelector('.ckmore > summary').click();
      var sub = groupRows[18].subId;
      var evidence = group.querySelector('[data-ev-sub="' + sub + '"]');
      check(!!evidence, mode + ': expanded checklist absent');
      window.scrollTo(0, window.scrollY + evidence.getBoundingClientRect().top
        - document.getElementById('navbar').getBoundingClientRect().bottom - 20);
      await pause(50);
      var evidenceTop = evidence.getBoundingClientRect().top;
      var addition = Object.assign({},groupRows[0],{subId:'S908ADDED' + mode,
        obsDt:new Date(stamp + 1800000).toISOString().slice(0,19)});
      A.seedChase('wa',snapshot([addition].concat(groupRows)));
      groupLoad();
      await until(function () { return !groupBtn.disabled; }, mode + ' new report');
      await pause(50);
      var nextEvidence = groupHost.querySelector('[data-ev-sub="' + sub + '"]');
      check(nextEvidence === evidence, mode + ': replaced existing expanded checklist');
      check(!!nextEvidence && Math.abs(nextEvidence.getBoundingClientRect().top - evidenceTop) <= 2,
        mode + ': expanded checklist reading offset changed');
      measurements.push({event:mode + ' same-bird prepend',before:evidenceTop,
        after:nextEvidence && nextEvidence.getBoundingClientRect().top,sameNode:nextEvidence === evidence});
    }
    A.setRarityInflight(null);
    Object.assign(result,scan(result.label));
    result.twitchReading = true;
    if (errors.length) result.fixtureError = errors.join('; ');
  }
  async function proHistoryLayout(scan) {
    auditStage('Pro history fixture setup');
    await new Promise(function(resolve){setTimeout(resolve,0);});
    var A=window.__app, places={}, birders=[];
    for(var i=0;i<16;i++) {
      var id='L165300'+i;
      places[id]=['Representative public destination with a long place name '+i,20,47.76+i/1000,-122.16];
      birders.push({id:'person-'+i,n:'Representative Contributor '+i,r:i+1,t:10,
        p:[[id,3,Date.now(),2]]});
    }
    birders.forEach(function (birder,index) {
      birder.p.push(['L165300'+((index+1)%16),2,Date.now(),2]);
    });
    var data={v:4,populationKind:'region-top100',region:A.activeScope().effectiveRegion,
      scope:'Washington',generated:new Date().toISOString(),counties:['US-WA'],
      places:places,birders:birders,board:16,matched:16,grand:80,cohort:250};
    A.showSection('sec-patchBtn',{load:false});
    A.cancelStalledWork();
    A.renderRegionChoicePatches(data);
    auditStage('Pro history initial render');
    await new Promise(function(resolve){setTimeout(resolve,0);});
    if(document.querySelectorAll('[data-pro-shared]').length!==10
        || document.querySelectorAll('[data-pro-birder]').length!==16
        || document.getElementById('proMorePersonal')) throw new Error('Initial Shared/Personal disclosure failed');
    var out=[scan('F1653 F1662 Pro initial Shared ten and complete small Personal cohort')];
    auditStage('Pro history initial scan');
    await new Promise(function(resolve){setTimeout(resolve,0);});
    document.getElementById('proMoreDestinations').click();
    if(document.querySelectorAll('[data-pro-shared]').length!==16
        || document.querySelectorAll('[data-pro-birder]').length!==16) throw new Error('Show more lost qualified rows');
    out.push(scan('F1653 Pro expanded rows'));
    auditStage('Pro history expanded scan');
    await new Promise(function(resolve){setTimeout(resolve,0);});
    document.querySelector('[data-pro-members]').click();
    if(!document.querySelector('#appSheet .pro-member')) throw new Error('Shared member sheet is empty');
    document.querySelector('#appSheet .pro-member').click();
    if(document.getElementById('patchDetail').hidden) throw new Error('Contributor action did not open detail');
    out.push(scan('F1653 Pro contributor detail'));
    auditStage('Pro history detail scan');
    out.forEach(function (row) {row.proHistory=true;});
    A.showMenu();
    auditStage('Pro history complete');
    return out;
  }
  async function debugCaptureLayout(scan) {
    var A=window.__app, debug=window.__dbg, errors=[], copied='';
    var started=performance.now(), initial=debug.buf.length, first=debug.buf[0] && debug.buf[0].msg;
    function check(ok,message) { if(!ok) errors.push(message); }
    for (var at of ['settingsPanel','helpBody','refreshBtn','easyBtn']) {
      A.showMenu();
      var menu=document.querySelector('#menuList .toclink[data-at="'+at+'"]');
      check(!!menu,'Missing actual menu '+at);
      if(menu) menu.click();
      await new Promise(function(resolve){setTimeout(resolve,30);});
      A.cancelStalledWork();
    }
    A.showSection('settingsPanel',{load:false});
    var suffix=' END_OF_FULL_DIAGNOSTIC_1650';
    debug.push('info',['workflow '+('source detail '.repeat(100))+suffix]);
    var openStart=performance.now();
    document.getElementById('openDebugBtn').click();
    await new Promise(function(resolve){setTimeout(resolve,120);});
    var openMs=performance.now()-openStart;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:function(text){copied=text;return Promise.resolve();}
    }});
    var copyStart=performance.now();
    document.getElementById('dbgCopy').click();
    await new Promise(function(resolve){setTimeout(resolve,0);});
    var copyMs=performance.now()-copyStart;
    check(copied.includes(suffix),'Copy lost the message ending');
    check(copied.includes('workflow '),'Copy lacks the retained workflow');
    check(initial>0 && !!first,'Startup capture missing');
    var beforeConfig=debug.config(),entry=document.getElementById('dbgEntryLimit');
    document.getElementById('dbgMore').click();
    document.getElementById('dbgAdvanced').open=true;
    entry.value=beforeConfig.entries===800?'12000':'800';
    entry.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(function(resolve){setTimeout(resolve,30);});
    check(debug.config().entries===Number(entry.value)
      && debug.config().timing===beforeConfig.timing && debug.config().durable===beforeConfig.durable
      && /^Saved\./.test(document.getElementById('dbgConfigStatus').textContent),
      'F1703 actual Advanced selection must autosave without enabling independent capture');
    check(!document.getElementById('dbgSaveConfig'),'F1703 redundant Save must stay removed');
    var advancedGeometry=[];
    for(var id of ['dbgEntryLimit','dbgSampleLimit','dbgDurable','dbgDefaults','dbgConfigStatus']){
      var control=document.getElementById(id);
      control.scrollIntoView({block:'nearest'});
      var box=control.getBoundingClientRect();
      advancedGeometry.push({id:id,left:box.left,right:box.right,top:box.top,bottom:box.bottom});
      check(box.width>0 && box.left>=0 && box.right<=innerWidth+.5
        && box.top>=0 && box.bottom<=innerHeight+.5,
        'F1703 Advanced control/status must remain reachable: '+JSON.stringify(advancedGeometry.at(-1)));
    }
    entry.value=String(beforeConfig.entries);
    entry.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(function(resolve){setTimeout(resolve,30);});
    document.getElementById('dbgMore').click();
    var writeStart=performance.now();
    await debug.flush();
    var writeMs=performance.now()-writeStart, metrics=debug.metrics();
    check(metrics.durable ? metrics.persistWrites>0 : metrics.persistWrites===0,'Durability default/opt-in mismatch');
    check(!/failed/i.test(metrics.storage),'Storage operation failed: '+metrics.storage);
    check(debug.config().timing || debug.phaseSnapshot().samples.length===0,'Timing Off still captured');
    var report=scan('F1648 F1650 app-open menus and Copy all');
    report.debugCapture=true;
    report.measurement={configuration:debug.config(),startupEntries:initial,first:first,
      entries:debug.buf.length,bytes:metrics.bytes,copyChars:copied.length,
      menuAndCopyMs:performance.now()-started,openIncluding120msWait:openMs,
      copyIncludingTaskTurnMs:copyMs,explicitFlushMs:writeMs,timings:debug.phaseSnapshot().samples.length,
      writes:metrics.persistWrites,advancedAutosave:advancedGeometry};
    var stressStart=performance.now();
    for(var i=0;i<13000;i++) debug.push('info',['bounded source detail '+i+' '+suffix]);
    report.measurement.capture13000Ms=performance.now()-stressStart;
    debug.push('info',['x'.repeat(metrics.byteLimit)]);
    var stress=debug.metrics();
    check(stress.droppedEntries>0 && stress.bytes<=stress.byteLimit,'Byte/count safeguard did not disclose loss');
    report.measurement.safeguards=stress;
    report.debugErrors=errors;
    if(errors.length) throw new Error(errors.join('; '));
    return report;
  }
  function recentChecklistLocationLayout(scan) {
    var A = window.__app;
    function require(value, message) { if (!value) throw new Error(message); }
    A.showSection('sec-recentBtn', {load:false});
    A.renderRecentChecklistBatch([],1,1);
    ['#recentDistanceFilter [data-distance="1"]','#recentDateFilter [data-days="3"]'].forEach(function (selector) {
      var control=document.querySelector(selector);
      require(control && control.getBoundingClientRect().height>0 && control.scrollWidth<=control.clientWidth+1,
        'F1851 Recent filter hidden or clipped: '+selector);
    });
    var recentAnchor = document.querySelector('#sec-recentBtn .modeswitch[data-modes="anchor"]');
    require(recentAnchor, 'F1627 Recent checklists location selector missing');
    var buttons = Array.from(recentAnchor.querySelectorAll('[data-anchor]'));
    require(buttons.map(function (button) { return button.dataset.anchor; }).join(',')
      === 'here,home,find', 'F1627 Recent checklists location options changed');
    buttons.forEach(function (button) {
      var rect = button.getBoundingClientRect(), range = document.createRange();
      range.selectNodeContents(button.querySelector('.mbtxt'));
      require(rect.width > 0 && rect.height >= 30 && button.scrollWidth <= button.clientWidth + 1,
        'F1627 location control is hidden, undersized or clipped');
      require(Array.from(range.getClientRects()).every(function (line) {
        return line.left >= rect.left - 1 && line.right <= rect.right + 1
          && line.top >= rect.top - 1 && line.bottom <= rect.bottom + 1;
      }), 'F1627 location label extends outside its button');
    });
    var result = scan('(F1627 Recent checklist locations)');
    result.recentChecklistLocations = true;
    return result;
  }
  async function approvedReleaseRegression(out) {
    var A = window.__app;
    function require(value, message) { if (!value) throw new Error(message); }
    A.cancelStalledWork();
    A.fgSchedReset(Date.now());
    A.applyCapturedIdentity({status:'ok',displayName:'Sample Birder'});
    A.setActiveReport('wa'); A.setCountyView('');
    await preparePersonalFixture(A,window,{yearList:[{code:'amerob',name:'American Robin'}]},[
      {code:'amerob',name:'American Robin'},{code:'bohwax',name:'Bohemian Waxwing'}
    ]);
    A.setWatchlist([]);
    var measurements = [];
    function measurePill(host, expectedSides) {
      require(host && host.getBoundingClientRect().width > 0, 'F1051/F1052 visible picker missing');
      var buttons = Array.from(host.querySelectorAll(':scope > .sortbtn'));
      require(buttons.length === expectedSides, 'F1051/F1052 picker options changed');
      var expected = document.documentElement.getAttribute('data-a11y') === 'on' ? 44 : 30;
      buttons.forEach(function (button) {
        var rect = button.getBoundingClientRect(), range = document.createRange();
        range.selectNodeContents(button);
        require(rect.width > 0 && Math.abs(rect.height - expected) <= .5,
          'F1051/F1052 wrong button height: ' + rect.height);
        require(button.scrollWidth <= button.clientWidth + 1, 'F1051/F1052 clipped option');
        require(rect.left >= host.getBoundingClientRect().left - 1
          && rect.right <= host.getBoundingClientRect().right + 1, 'F1051/F1052 option outside picker');
        require(Array.from(range.getClientRects()).every(function (line) {
          return line.top >= rect.top - 1 && line.bottom <= rect.bottom + 1;
        }), 'F1051/F1052 clipped text');
      });
      measurements.push({id:host.id || host.getAttribute('aria-label'),
        height:host.getBoundingClientRect().height, buttonHeight:expected, sides:buttons.length});
    }
    A.showSection('sec-easyBtn', {load:false});
    A.renderEasyMisses([{code:'bohwax',name:'Bohemian Waxwing',freq:.8,days:8,
      latest:new Date().toISOString(),spots:[{name:'A long named public marsh and river access',
        locId:'L1',lat:47.75,lng:-122.16,when:new Date().toISOString()}]}],7);
    measurePill(document.querySelector('#easyControls .sortpick'),2);
    var referencePillHeight = document.querySelector('#easyControls .sortbtn')
      .getBoundingClientRect().height;
    var referencePillStyle = getComputedStyle(document.querySelector('#easyControls .sortbtn'));
    var referencePadding = ['paddingTop','paddingRight','paddingBottom','paddingLeft']
      .map(function (side) { return parseFloat(referencePillStyle[side]); });
    out.push(scan('(F1051 populated Common birds)'));
    out.push(recentChecklistLocationLayout(scan));
    A.renderRecentChecklistBatch([
      {subId:'SF1074NEAR',isoObsDate:'2026-10-23 08:00',numSpecies:30,subnational1Code:'US-WA',
        locId:'LF1074NEAR',loc:{name:'Public nearby park',latitude:47.751,longitude:-122.16}},
      {subId:'SF1074FAR',isoObsDate:'2026-10-23 09:00',numSpecies:50,subnational1Code:'US-WA',
        locId:'LF1074FAR',loc:{name:'Public distant park',latitude:48.99,longitude:-122.3}}
    ],1,1);
    var recentPicker = document.getElementById('recentSortPick');
    measurePill(recentPicker,3);
    require(Array.from(recentPicker.querySelectorAll('button')).every(function (button) {
      var style = getComputedStyle(button);
      return Math.abs(button.getBoundingClientRect().height - referencePillHeight) <= .5
        && ['paddingTop','paddingRight','paddingBottom','paddingLeft'].every(function (side,index) {
          return Math.abs(parseFloat(style[side]) - referencePadding[index]) <= .5;
        });
    }), 'F1074 Recent sort sizing differs from the established three-way picker');
    out.push(scan('(F1074 populated Recent checklist sort)'));
    A.showSection('sec-cklBtn', {load:false});
    A.LOADERS.cklBtn.fn();
    var deadline = Date.now() + 10000;
    while (!document.querySelector('#cklResults .bigdaycard .cklneed') && Date.now() < deadline) {
      await new Promise(function (resolve) { setTimeout(resolve,50); });
    }
    var card = document.querySelector('#cklResults .bigdaycard');
    require(card, 'F1053 production Big days fixture missing: ' + JSON.stringify({
      base:A.activeSavedBase(),scope:A.activeScope(),limiter:A.fgState(),
      status:document.getElementById('cklStatus').textContent,
      diagnostics:window.__dbg.buf.slice(-8)
    }));
    var radius = document.getElementById('cklRadius');
    measurePill(radius,4);
    require(Array.from(radius.querySelectorAll('button')).every(function (button) {
      return /^\\d+ mi$/.test(button.textContent);
    }), 'F1052 Big days radius must show distances only');
    var slot = card.querySelector('.cklneed'), tax = {
      nameByCode:{bohwax:'Bohemian Waxwing',amerob:'American Robin'},parentOf:{}};
    A.renderChecklistSplit(slot,['bohwax','amerob'],tax);
    var unseen = slot.querySelector('details.hsunseen'), seen = slot.querySelector('details.hsseen');
    require(unseen && unseen.open && seen && !seen.open, 'F1053 disclosure defaults changed: '
      + JSON.stringify({unseen:unseen && unseen.textContent,seen:seen && seen.textContent,
        unknown:!!slot.querySelector('.hsunknown'),evidence:A.personalListEvidence()}));
    var thumb = unseen.querySelector('.thumb'), originalThumb = thumb.getBoundingClientRect();
    var reference = document.createElement('div');
    reference.innerHTML = window.HotspotCards.medium({num:1,name:'Reference patch',
      below:'<div class="hslists">' + window.HotspotCards.splitLists({
        unseen:A.speciesListHtml([{code:'bohwax',comName:'Bohemian Waxwing'}],{unseen:true})
      }) + '</div>'});
    var referenceCard = reference.firstElementChild;
    card.parentNode.appendChild(referenceCard);
    var heading = getComputedStyle(card.querySelector('.ntext'));
    require(heading.fontSize === getComputedStyle(referenceCard.querySelector('.ntext')).fontSize,
      'F1053 Big days heading differs from shared patch heading');
    var referenceThumb = referenceCard.querySelector('.thumb').getBoundingClientRect();
    require(referenceThumb.width > 0 && Math.abs(originalThumb.width - referenceThumb.width) <= .5
      && Math.abs(originalThumb.height - referenceThumb.height) <= .5,
      'F1053 Big days bird icons differ from shared patch icons');
    referenceCard.remove();
    require(originalThumb.width > 0 && originalThumb.height > 0,
      'F1042/F1053 bird photo must have positive dimensions');
    require(Math.abs(originalThumb.width - originalThumb.height) < .5,
      'F1042 BOWA must remain square, not distorted');
    unseen.open = false;
    A.renderChecklistSplit(slot,['bohwax','amerob'],tax);
    require(!slot.querySelector('details.hsunseen').open, 'F1053 repaint reopened a collapsed list');
    slot.querySelector('details.hsunseen').open = true;
    out.push(scan('(F1052/F1053 populated Big days)'));
    A.showSection('sec-convoyBtn', {load:false});
    A.seedChecklistView('SF1055',{obs:[{speciesCode:'bohwax'},{speciesCode:'amerob'}]});
    A.seedEbirdCache('ref/taxonomy/ebird?fmt=json&locale=en&species=bohwax%2Camerob',[
      {speciesCode:'bohwax',comName:'Bohemian Waxwing'},{speciesCode:'amerob',comName:'American Robin'}]);
    var box = document.createElement('div');
    box.className = 'convoysppbox';
    document.getElementById('convoyResults').appendChild(box);
    await A.loadConvoySpecies('SF1055',box);
    var convoyUnseen = box.querySelector('.hsunseen');
    require(convoyUnseen && /Unseen birds/.test(convoyUnseen.textContent),
      'F1055 production Unseen birds list missing');
    require(box.querySelector('.hsseen') && !box.querySelector('.hsseen').open,
      'F1055 recorded birds must remain collapsed');
    var convoyThumb = convoyUnseen.querySelector('.thumb').getBoundingClientRect();
    require(convoyThumb.width > 0 && Math.abs(convoyThumb.width - originalThumb.width) <= .5,
      'F1053/F1055 compact bird icon sizes differ');
    var result = scan('(F1040-F1055 approved release geometry)');
    result.approvedRelease = {controls:measurements,bigDaysPhoto:originalThumb.width,
      convoyPhoto:convoyThumb.width};
    out.push(result);
  }
  async function personalBackupRegression(out) {
    var A = window.__app, raw = localStorage.getItem('ebird_favs');
    var bundle = localStorage.getItem('ebird_personal_choices_v1');
    try {
      A.setFavs([{id:'L126601',locId:'L126601',locName:'Representative other-region patch',
        lat:43.1,lng:-75.2,region:'US-NY'}]);
      document.querySelector('#menuList .toclink[data-at="settingsPanel"]').click();
      A.showSettingsCategory('backup');
      document.getElementById('personalListBackup').open = true;
      document.getElementById('personalBackupAdvanced').open = true;
      document.getElementById('personalBackupRestore').open = true;
      document.getElementById('personalBackupWatch').checked = false;
      document.getElementById('personalBackupExport').click();
      document.getElementById('personalBackupReview').click();
      for (var attempt=0;attempt<200 && document.getElementById('personalBackupSave').disabled;attempt++) {
        await new Promise(function(resolve){setTimeout(resolve,10);});
      }
      if (document.getElementById('personalBackupSave').disabled) {
        throw new Error('F1266 actual selected-list preview did not complete');
      }
      var result = scan('(F1266 expanded Settings backup)');
      result.personalBackup = Array.from(document.querySelectorAll(
        '#personalListBackup button, #personalListBackup select, #personalBackupText, '
        + '#personalListBackup > summary, #personalListBackup label:has(input[type="checkbox"])'))
        .filter(function(el){return el.getBoundingClientRect().width > 0;})
        .map(function(el){
          var box=el.getBoundingClientRect();
          return {id:el.id || el.textContent.trim(),width:box.width,height:box.height,
            left:box.left,right:box.right};
        });
      out.push(result);
    } finally {
      if(raw===null)localStorage.removeItem('ebird_favs');else localStorage.setItem('ebird_favs',raw);
      if(bundle===null)localStorage.removeItem('ebird_personal_choices_v1');
      else localStorage.setItem('ebird_personal_choices_v1',bundle);
      document.getElementById('personalListBackup').open=false;
    }
  }
  async function mixedSetupRegression(out, baseline) {
    var A=window.__app, step=localStorage.getItem('bc_setup_step_v1');
    var dismissed=localStorage.getItem('bc_setup_dismissed_v1'), release, pending;
    var verified='bc_api_verified_v1:'+A.bcProfile(), savedVerified=localStorage.getItem(verified);
    var identity=localStorage.getItem(A.IDENTITY_META_KEY), display=localStorage.getItem('ebird_display_name');
    var personalKey, personal;
    try {
      localStorage.setItem(A.IDENTITY_META_KEY,JSON.stringify({source:'ebird-bird-list'}));
      localStorage.setItem('ebird_display_name','Representative observer');
      var owner=A.personalListOwner();
      personalKey=A.personalListKey(owner); personal=localStorage.getItem(personalKey);
      localStorage.setItem(personalKey,JSON.stringify({owner:owner,coverage:'complete',declaredCount:1,
        unresolved:0,paginated:false,codes:['amerob'],rows:[{code:'amerob',name:'American Robin'}],
        source:A.personalListUrl(owner),readAt:new Date().toISOString(),readDate:A.todayStr()}));
      A.getReportSeen();
      localStorage.setItem(verified,localStorage.getItem('ebird_api_key'));
      localStorage.setItem('bc_setup_step_v1','loading');
      var tasks=A.acquireInitialDatasetTasks(A.activeScope(),{current:function(){return true;}},baseline);
      var pendingKey=baseline?'birdcast':'busy';
      Object.keys(tasks).forEach(function(key){
        tasks[key].acquire=function(){
          if(key===pendingKey)return new Promise(function(resolve){release=resolve;});
          return {state:key==='rankings'||key==='mass'||baseline&&key==='patches'?'failed':'ready',value:{}};
        };
      });
      pending=A.startSetupPrefetch(tasks);
      A.openSetupSheet();
      for(var attempt=0;attempt<200&&!release;attempt++){
        await new Promise(function(resolve){setTimeout(resolve,10);});
      }
      var body=document.getElementById('setupSheetBody');
      var continuation=document.getElementById('setupContinueAvailable');
      if(body.dataset.setupStep!=='loading'||!continuation)throw new Error('F1270 actual mixed loading component missing');
      var result=scan(baseline?'(F1364 default baseline checks)':'(F1269/F1270 full-catalog stress checks)');
      var sourceRows=Array.from(document.querySelectorAll('#setupPrefetchRows > [data-source]'));
      var headings=Array.from(document.querySelectorAll('#setupPrefetchRows .prefetch-group'));
      if(headings.length || /Independent checks|Dependent checks/.test(body.textContent))
        throw new Error('F1326 actual initial checks need one unified source list');
      sourceRows.forEach(function(row){
        (tasks[row.dataset.source].depends||[]).forEach(function(key){
          var prerequisite=sourceRows.findIndex(function(other){return other.dataset.source===key;});
          if(prerequisite>=sourceRows.indexOf(row))
            throw new Error('F1298 dependent appears before '+key);
        });
      });
      var count=document.getElementById('setupPrefetchCount');
      var estimate=document.getElementById('setupActivityEstimate');
      var guidance=document.getElementById('setupPrefetchActivity');
      if(body.firstElementChild!==count || body.querySelector('#setupActivityStage, .setupactivityheading')
          || /Checking initial data|Please wait/.test(body.textContent))
        throw new Error('F1327 finished checks must be first without duplicate loading prose');
      if(!estimate || !count.contains(estimate)
          || document.getElementById('setupPrefetchReady') || document.getElementById('setupActivityElapsed')
          || !/^\\d+ of \\d+ done\\. Est:/.test(count.textContent))
        throw new Error('F1332 needs one done/total counter and remaining estimate without the former visit timer');
      var elapsed=document.getElementById('setupPrefetchElapsed');
      if(!elapsed || elapsed.parentElement!==estimate.parentElement
          || !/^Elap: (?:\\d+m\\d{2}|\\d+)s\\.$/.test(elapsed.textContent)
          || elapsed.getAttribute('aria-live')!=='off')
        throw new Error('F1355 needs retained inline Elap beside Est');
      var savedEstimate=estimate.textContent;
      var savedElapsed=elapsed.textContent;
      estimate.textContent='Est: 40m07s.';
      elapsed.textContent='Elap: 1666m39s.';
      var savedFont=count.style.fontFamily;
      var estimateGeometry=['', 'Arial, sans-serif'].map(function(font){
        count.style.fontFamily=font;
        var pair=count.getBoundingClientRect();
        var measurement={font:font||'platform',pair:pair.toJSON(),body:body.getBoundingClientRect().toJSON(),
          text:count.textContent};
        if(pair.left<body.getBoundingClientRect().left-.5
            || pair.right>Math.min(innerWidth,body.getBoundingClientRect().right)+1)
          throw new Error('F1330 long remaining estimate must fit the body: '+JSON.stringify(measurement));
        return measurement;
      });
      count.style.fontFamily=savedFont;
      estimate.textContent=savedEstimate;
      elapsed.textContent=savedElapsed;
      var labelGeometry=sourceRows.flatMap(function(row){
        var name=row.querySelector('.prefetch-name'),range=document.createRange();
        var saved=name.style.fontFamily;
        var measurements=['','Arial, sans-serif'].map(function(font){
          name.style.fontFamily=font;
          range.selectNodeContents(name.firstChild);
          var text=range.getBoundingClientRect(),box=name.getBoundingClientRect();
          var lines=Array.from(range.getClientRects()).filter(function(rect){return rect.width>0;}).length;
          if(text.left<box.left-.5||text.right>box.right+.5||text.bottom>box.bottom+.5)
            throw new Error('F1331 full source name is clipped: '+name.firstChild.textContent);
          return {name:name.firstChild.textContent,font:font||'platform',lines:lines};
        });
        name.style.fontFamily=saved;
        return measurements;
      });
      if(sourceRows.some(function(row){
        return Array.from(row.querySelectorAll('.prefetch-detail,.prefetch-dependencies')).some(function(note){
          var style=getComputedStyle(note);
          return style.position!=='absolute'||style.clipPath==='none';
        });
      }))throw new Error('F1331 source rows must show only their full name and distinct status icon');
      function readableSetupRows() {
        return sourceRows.map(function(row){
          var name=row.querySelector('.prefetch-name'),style=getComputedStyle(name);
          var icon=row.querySelector('.prefetch-icon').getBoundingClientRect();
          if(parseFloat(style.fontSize)<19*Number('${SCALE}')-.5)
            throw new Error('F1356 larger source labels missing');
          if(icon.width<31.5||icon.height<31.5)
            throw new Error('F1356 larger status icons missing');
          if(parseFloat(style.paddingTop)<4||parseFloat(style.paddingBottom)<4)
            throw new Error('F1356 source box padding missing');
          return {fontSize:style.fontSize,paddingTop:style.paddingTop,icon:icon.width,
            height:name.getBoundingClientRect().height};
        });
      }
      var sourceSizing=readableSetupRows(),sizeMutations=[];
      var mutant=document.createElement('style');document.head.appendChild(mutant);
      try {
        [
          ['labels','.prefetch-row{font-size:calc(17px * var(--s))!important}', 'larger source labels'],
          ['icons','.prefetch-row .prefetch-icon{width:26px!important;height:26px!important}', 'larger status icons'],
          ['padding','.prefetch-name{padding-top:2px!important;padding-bottom:2px!important}', 'source box padding']
        ].forEach(function(control){
          mutant.textContent=control[1];
          var failure=null;
          try { readableSetupRows(); } catch(error) { failure=error.message; }
          if(!failure||failure.indexOf(control[2])<0)
            throw new Error('F1356 geometry mutation survived: '+control[0]);
          sizeMutations.push(control[0]);
        });
      } finally { mutant.remove(); }
      readableSetupRows();
      var previousScroll=body.scrollTop;
      body.scrollTop=body.scrollHeight;
      var lastSource=sourceRows[sourceRows.length-1].getBoundingClientRect();
      var bodyBox=body.getBoundingClientRect();
      var closeBox=document.getElementById('setupSheetClose').getBoundingClientRect();
      var continueBox=continuation.getBoundingClientRect();
      if(lastSource.bottom>bodyBox.bottom+1||lastSource.bottom<bodyBox.top
          ||closeBox.top<0||closeBox.bottom>innerHeight
          ||continueBox.top<0||continueBox.bottom>innerHeight)
        throw new Error('F1356 all sources and sheet actions must remain reachable');
      body.scrollTop=previousScroll;
      var compactFit=null;
      if(baseline&&innerWidth>=393&&Number('${SCALE}')<=1){
        var sheet=document.getElementById('setupSheet');
        var oldTop=sheet.style.paddingTop,oldBottom=sheet.style.paddingBottom;
        sheet.style.paddingTop='62px';sheet.style.paddingBottom='34px';
        compactFit={clientHeight:body.clientHeight,scrollHeight:body.scrollHeight,
          simulatedTop:62,simulatedBottom:34};
        if(body.scrollHeight>body.clientHeight+1||labelGeometry.some(function(label){return label.lines!==1;}))
          throw new Error('F1356 compact checks must fit without scrolling at normal text: '
            + JSON.stringify({fit:compactFit,labels:labelGeometry.filter(function(label){return label.lines!==1;})}));
        sheet.style.paddingTop=oldTop;sheet.style.paddingBottom=oldBottom;
      }
      if(!guidance || body.querySelectorAll('.setupduration').length!==1
          || getComputedStyle(guidance).fontStyle!=='italic'
          || !(document.getElementById('setupPrefetchRows').compareDocumentPosition(guidance)&Node.DOCUMENT_POSITION_FOLLOWING)
          || (guidance.textContent.match(/[.!?](?=\\s|$)/g)||[]).length!==1)
        throw new Error('F1329 one italic guidance sentence must follow the source list');
      var box=continuation.getBoundingClientRect();
      var states=Object.values(A.setupPrefetchEngine().states);
      result.mixedSetup={count:document.getElementById('setupPrefetchFinished').textContent,
        estimate:estimate.textContent,
        estimateGeometry:estimateGeometry,
        labelGeometry:labelGeometry,
        sourceSizing:sourceSizing,sizeMutations:sizeMutations,
        compactFit:compactFit,
        total:Object.keys(tasks).length,
        finished:states.filter(function(item){
          return ['ready','partial','failed','blocked','notApplicable','cancelled'].includes(item.state);
        }).length,
        ready:states.filter(function(item){return item.state==='ready';}).length,
        activity:sourceRows.find(function(row){return row.dataset.source===pendingKey;}).textContent,
        baseline:!!baseline,
        width:box.width,height:box.height,right:box.right};
      out.push(result);
      release({state:'ready',value:{}});
      release=null;
      await pending;
      if (!document.getElementById('setupReview'))
        throw new Error('F1301 complete setup with partial initial data must expose Review setup');
      out.push(scan('(F1301 completed setup with partial initial data)'));
    } finally {
      if(A.setupPrefetchEngine()){
        localStorage.setItem('bc_setup_step_v1','loading');
        A.showSetupPrefetch();
      }
      var continuation=document.getElementById('setupContinueAvailable');
      if(continuation)continuation.click();
      if(release)release({state:'ready',value:{}});
      if(pending)await pending;
      if(!document.getElementById('setupSheet').hidden)
        document.getElementById('setupSheetClose').click();
      [[verified,savedVerified],['bc_setup_step_v1',step],['bc_setup_dismissed_v1',dismissed]]
        .forEach(function(pair){if(pair[1]===null)localStorage.removeItem(pair[0]);else localStorage.setItem(pair[0],pair[1]);});
      [[A.IDENTITY_META_KEY,identity],['ebird_display_name',display],[personalKey,personal]]
        .forEach(function(pair){if(!pair[0])return;if(pair[1]===null)localStorage.removeItem(pair[0]);else localStorage.setItem(pair[0],pair[1]);});
      A.getReportSeen();
    }
  }
  async function tickSettingsLayout(out) {
    var A=window.__app;
    A.showSection('sec-lastNewBtn',{load:false});
    await A.setLastNewSetting('sort','date');
    await A.setLastNewSetting('hideSeen',false);
    var tickEarlier = new Date(); tickEarlier.setDate(tickEarlier.getDate()-20);
    A.renderLastNew({'Western Grebe':{birders:[
      {name:'Representative with a long contributor name',profileId:'F868',rank:120,date:A.todayStr()},
      {name:'Earlier representative',profileId:'F970',rank:2,date:tickEarlier.toISOString().slice(0,10)}
    ],latest:A.todayStr()}},
      {'Western Grebe':{code:'wesgre',obs:[]}},'US-WA',{});
    var tickScan=scan('(F868 compact ticks)');
    tickScan.tickPhoto=document.querySelector('#lastNewResults .thumb').getBoundingClientRect().width;
    var tickReference=document.createElement('ul');
    tickReference.className='obs big xl';
    tickReference.innerHTML=SpeciesCards.medium({name:'Shared medium image reference',
      icon:'<span class="thumb"></span>'});
    document.getElementById('sec-lastNewBtn').appendChild(tickReference);
    tickScan.tickSharedPhoto=tickReference.querySelector('.thumb').getBoundingClientRect().width;
    tickReference.remove();
    var tickPrimary=document.querySelector('#lastNewResults .spprimary');
    tickScan.tickPrimaryOffset=A.getDisplayProfile()==='high-visibility' ? null
      : tickPrimary.getBoundingClientRect().top
        -document.querySelector('#lastNewResults .thumb').getBoundingClientRect().top;
    out.push(tickScan);
    var tickRoster = document.querySelector('#lastNewResults details.tickwho');
    if (!tickRoster || tickRoster.open) throw new Error('F970 roster must start collapsed');
    tickRoster.querySelector('summary').click();
    var expandedTicks=scan('(F970 expanded contributors)');
    expandedTicks.tickContributors={
      open:tickRoster.open,
      ranks:[].map.call(tickRoster.querySelectorAll('[data-tick-birder-rank]'),function(row){
        return row.getAttribute('data-tick-birder-rank');
      }).join(','),
      recent:tickRoster.querySelectorAll('[data-tick-recent="true"]').length,
      total:tickRoster.querySelector('[data-tick-total]').getAttribute('data-tick-total'),
      tapHeight:tickRoster.querySelector('summary').getBoundingClientRect().height,
      visibleRows:[].every.call(tickRoster.querySelectorAll('.tickcontributors > li'),function(row){
        var rect=row.getBoundingClientRect();
        return rect.height>0 && rect.left>=0 && rect.right<=expandedTicks.vw+0.5;
      })
    };
    out.push(expandedTicks);
    document.querySelector('#lastNewSort [data-ticksort="count"]').click();
    await document.getElementById('lastNewControlsHost')._lastNewSave;
    await Promise.resolve();
    var countRoster=document.querySelector('#lastNewResults details.tickwho');
    var countTicks=scan('(F974 Count contributors)');
    countTicks.tickRankOrder=[].map.call(countRoster.querySelectorAll('[data-tick-birder-rank]'),function(row){
      return row.getAttribute('data-tick-birder-rank');
    }).join(',');
    countTicks.tickRosterOpen=countRoster.open;
    countTicks.tickMetric=document.querySelector('#lastNewResults [data-tick-metric]').getAttribute('data-tick-metric');
    var receipt=localStorage.getItem(A.bcReal(A.LAST_NEW_DISPLAY_KEY));
    countTicks.tickSettingsReceipt=receipt && receipt.startsWith('j:')
      && JSON.parse(receipt.slice(2)).sort==='count';
    out.push(countTicks);
    document.querySelector('#lastNewSort [data-ticksort="date"]').click();
    await document.getElementById('lastNewControlsHost')._lastNewSave;
    await Promise.resolve();
  }
  async function batchRegression(out) {
    var A=window.__app;
    localStorage.removeItem('bc_menu_shortcuts_v1');
    A.showMenu();
    var menu=document.getElementById('menuList');
    var pins=Array.from(menu.querySelectorAll('.menuShortcut .toclink'));
    if(JSON.stringify(pins.map(function(button){return button.dataset.at;}))
        !==JSON.stringify(['destBtn','stakeHsBtn','spLookupBtn','refreshBtn']))
      throw new Error('F1380 fresh shortcut order differs from the approved destinations');
    var heads=Array.from(menu.querySelectorAll(':scope > .tocgroup'))
      .filter(function(node){return node.id!=='menuShortcutsTitle';});
    var mine=heads.findIndex(function(node){return node.textContent==='My Bird List';});
    if(mine<0||heads[mine+1].textContent!=='Rankings'
        ||heads[mine].getBoundingClientRect().top>=heads[mine+1].getBoundingClientRect().top)
      throw new Error('F1379 visible group order must match reading order');
    pins.forEach(function(button,index){
      button.focus();
      var box=button.getBoundingClientRect();
      if(document.activeElement!==button||box.width<44||box.height<44)
        throw new Error('F1380 shortcut is not a readable keyboard/touch target: '+button.dataset.at);
      if(index){
        var previous=pins[index-1].getBoundingClientRect();
        if(box.top<previous.top-.5||Math.abs(box.top-previous.top)<.5&&box.left<previous.left)
          throw new Error('F1380 visual shortcut order differs from keyboard/DOM order');
      }
    });
    pins[0].scrollIntoView();
    out.push(scan('(F1379 F1380 actual menu order and shortcut geometry)'));
    A.showSection('settingsPanel',{load:false});
    var probe=document.createElement('div');
    probe.innerHTML=ChecklistCards.list('small',[
      ChecklistCards.small({date:'Nov 13',who:'Observer Name',sp:12}),
      ChecklistCards.small({date:'Nov 13',who:'LongObserver'.repeat(40),sp:12})
    ]);
    document.getElementById('settingsPanel').appendChild(probe);
    function baseline(node) {
      var marker=document.createElement('i');
      marker.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline;padding:0;margin:0';
      node.appendChild(marker);
      var y=marker.getBoundingClientRect().top;marker.remove();return y;
    }
    var row=probe.querySelector('.cklcard'), who=row.querySelector('.ckwho'), sp=row.querySelector('.cksp');
    var actual=baseline(who)-baseline(sp), old=who.getAttribute('style');
    who.style.cssText='display:inline!important;overflow:visible!important;white-space:normal!important';
    var inline=baseline(who)-baseline(sp);
    if(old===null)who.removeAttribute('style');else who.setAttribute('style',old);
    var result=scan('(F1368 shared observer baseline)');
    result.batchGeometry={actual:actual,inlineControl:inline,controlDelta:actual-inline,
      visible:probe.getBoundingClientRect().height,hidden:document.getElementById('settingsPanel').hidden,
      who:who.getBoundingClientRect().toJSON(),display:getComputedStyle(who).display};
    out.push(result);
    if(Math.abs(actual-inline)>.5)throw new Error('F1368 baseline differs from normal inline flow: '+JSON.stringify(result.batchGeometry));
    who.style.cssText='display:inline-block!important;overflow:hidden!important;white-space:nowrap!important';
    var mutant=baseline(who)-baseline(sp);
    if(old===null)who.removeAttribute('style');else who.setAttribute('style',old);
    if(Math.abs(mutant-inline)<=.5)throw new Error('F1368 hidden-overflow atomic-inline mutation survived');
    result.batchGeometry.mutant=mutant;
    probe.remove();
    ['account','app','backup','advanced'].forEach(function(category){
      A.showSettingsCategory(category);
      var section=document.getElementById('settingsCategory-'+category);
      if(category==='advanced')section.querySelectorAll('details').forEach(function(details){details.open=true;});
      var checked=scan('(F1274 '+category+')');checked.batchCategory=category;out.push(checked);
    });
    A.showSettingsCategory('');
    A.showMenu();
    var menuCopyright=document.getElementById('menuCopyright');
    var menuWebsite=menuCopyright && menuCopyright.querySelector('a');
    if(document.getElementById('menuAbout') || !menuWebsite
        ||menuCopyright.parentElement.lastElementChild!==menuCopyright
        ||!menuCopyright.textContent.includes('Wyatt Houtz')
        ||menuWebsite.href!=='https://birdchaser.app/')
      throw new Error('F1416 menu needs copyright and website instead of an About button');
    menuCopyright.scrollIntoView();
    menuWebsite.focus();
    if(document.activeElement!==menuWebsite||menuWebsite.getBoundingClientRect().height<44
        ||menuCopyright.scrollWidth>menuCopyright.clientWidth+1)
      throw new Error('F1416 copyright website must remain unclipped and keyboard/touch accessible');
    out.push(scan('(F1416 main-menu copyright)'));
    A.showSection('settingsPanel');
    A.showSettingsCategory('');
    var about=document.getElementById('aboutBirdChaser');
    about.scrollIntoView();
    if(about.getBoundingClientRect().height<=0
        ||about.closest('[data-settings-category]')
        ||!about.textContent.includes('Wyatt Houtz'))
      throw new Error('F1370 About must remain visible outside Settings categories');
    function verifyAboutLink(link,control){
      link.focus();
      var box=link.getBoundingClientRect(),style=getComputedStyle(link);
      if(document.activeElement!==link||box.height<44)
        throw new Error('F1370 About links need keyboard access and a 44px touch target: '
          +JSON.stringify({control:control,href:link.getAttribute('href'),
            focused:document.activeElement===link,height:box.height,
            font:style.font,lineHeight:style.lineHeight}));
    }
    about.querySelectorAll('a').forEach(function(link){
      verifyAboutLink(link,'platform');
      var previousLineHeight=link.style.lineHeight;
      try{
        link.style.lineHeight='16px';
        verifyAboutLink(link,'compact line metrics');
      }finally{link.style.lineHeight=previousLineHeight;}
    });
    out.push(scan('(F1370 Settings About)'));
    auditStage('Bird Gen Info layout');
    await new Promise(resolve=>setTimeout(resolve,0));
    A.showSection('sec-surgeBtn',{load:false});
    A.renderSurge([],[],[],[],[],{mega:'failed',mass:'partial',suppressNotifications:true});
    A.showInfoSheet('bird-gen-feed',{});
    var body=document.querySelector('#appSheet .sheetbody');
    if(body.querySelectorAll('[data-alert-key-kind]').length!==Object.keys(BirdInfoDialogs.alertKinds).length)
      throw new Error('F1359 incomplete alert key');
    body.querySelectorAll('[data-alert-key-kind]').forEach(function(row){
      var link=row.querySelector('a'),icon=row.querySelector('.alertkeyicon');
      if(Math.abs(icon.getBoundingClientRect().height-2*parseFloat(getComputedStyle(link).lineHeight))>.5)
        throw new Error('F1359 key icon must span two text lines');
    });
    var sources=body.querySelector('.surgesources');
    if(!sources||sources.open)throw new Error('F1359 source disclosure must start closed');
    out.push(scan('(F1359 linked alert key and contents)'));
    var link=body.querySelector('[data-alert-key-kind="ppte"] a');
    link.click();
    if(document.activeElement.id!=='alert-doc-ppte')throw new Error('F1359 linked detail lost focus');
    var heading=document.activeElement.getBoundingClientRect(), header=document.querySelector('#appSheet .sheethead').getBoundingClientRect();
    if(heading.top<header.bottom-.5)throw new Error('F1359 destination '+heading.top
      +' is hidden behind sticky header '+header.bottom+', margin '+document.activeElement.style.scrollMarginTop);
    sources.open=true;sources.scrollIntoView();
    out.push(scan('(F1359 expanded source recovery)'));
    function checkInfoScroll(name) {
      auditStage('F1758 '+name+' scroll');
      var sheet=document.querySelector('#appSheet .sheet'), head=sheet.querySelector('.sheethead');
      var text=sheet.querySelector('.sheetbody'), close=head.querySelector('.sheetclose');
      var max=sheet.scrollHeight-sheet.clientHeight;
      if(max<50)throw new Error(name+' needs a scrolling control');
      var gaps=[];
      for(var offset of [0,37,Math.floor(max/2),max]){
        sheet.scrollTop=offset;
        var rect=sheet.getBoundingClientRect(), h=head.getBoundingClientRect(), c=close.getBoundingClientRect();
        gaps.push(Math.round(h.top-rect.top));
        if(!close.contains(document.elementFromPoint(c.left+c.width/2,c.top+c.height/2)))
          throw new Error(name+' close unreachable at '+offset);
        if(!offset&&text.getBoundingClientRect().top<h.bottom-.5)throw new Error(name+' first line obscured');
        if(offset===max&&text.getBoundingClientRect().bottom>rect.bottom+1)throw new Error(name+' last line obscured');
        if(offset&&!head.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+2)))
          throw new Error('F1758 '+name+' exposed scroll strip at '+offset+': '+gaps+' px');
      }
    }
    checkInfoScroll('Bird Gen');
    await new Promise(resolve=>setTimeout(resolve,0));
    A.hideSheet();
    A.showInfoSheet('settings-help',{});
    checkInfoScroll('Settings');
    A.hideSheet();
    auditStage('F1758 scroll complete');
  }
  function sourceIconRegression(out) {
    var A=window.__app;
    A.showSection('sec-surgeBtn',{load:false});
    A.renderSurge([],[],[],[],[],{birdcast:'partial',mega:'failed',mass:'partial',ppte:'partial',suppressNotifications:true});
    A.showInfoSheet('bird-gen-feed',{});
    var sources=document.querySelector('#birdGenSourceStatus .surgesources');
    if(!sources)throw new Error('F1271 actual mixed source list missing');
    sources.open=true;
    var result=scan('(F1271 expanded canonical source icons)');
    result.sourceIcons=sources.querySelectorAll('[data-source-kind]').length;
    out.push(result);
    sources.open=false;
    A.hideSheet();
  }
  async function setupAcquisitionRegression(out) {
    var A = window.__app, scope = A.activeScope(), owner = A.personalListOwner(scope);
    var key = A.personalListKey(owner), saved = localStorage.getItem(key);
    var originalFetch = window.fetch, release, request, requestCount=0, quietFailure;
    function require(condition, message) {
      if (!condition) throw new Error('F1067/F1068 ' + message);
    }
    function record(surface, state, csvExpected) {
      var csv = surface === 'setup' ? document.getElementById('setupSeenCsv')
        : document.getElementById('seenBannerBtn');
      require(!!csv === csvExpected, surface + ' ' + state + ' has the wrong CSV action');
      if (surface === 'setup' && state === 'saved') {
        require(!/\\bCSV\\b/i.test(document.getElementById('setupSheetBody').textContent),
          'ready setup mentions CSV recovery');
      }
      var result = scan('(F1067/F1068 ' + surface + ' ' + state + ')');
      result.setupAcquisition = {surface:surface,state:state,csv:!!csv};
      out.push(result);
    }
    function openSeen() {
      localStorage.setItem('bc_setup_step_v1','seen');
      A.openSetupSheet();
    }
    function main() {
      document.getElementById('setupSheetClose').click();
      A.showMenu();
    }
    try {
      localStorage.setItem('ebird_seen_setup_skipped','1');
      if (!A.getDisplayName()) localStorage.setItem('ebird_display_name','Setup layout example');
      localStorage.setItem(A.homeKey('lat'),'47.75');
      localStorage.setItem(A.homeKey('lng'),'-122.16');
      localStorage.removeItem(key);
      var heldResponse = new Promise(function(resolve){release=resolve;});
      window.fetch = function (url) {
        if (/\\/lifelist\\//.test(String(url))) {
          requestCount++;
          return heldResponse;
        }
        return originalFetch.apply(this,arguments);
      };
      A.ensurePersonalList(scope,true,null,{quiet:true,allowBrowser:false})
        .catch(function(error){quietFailure=error;});
      openSeen();
      request = A.ensurePersonalList(scope,true);
      var requestFailure;
      request.catch(function (error) { requestFailure = error; });
      for (var turn=0;turn<120&&!requestCount&&!requestFailure;turn++)
        await new Promise(requestAnimationFrame);
      require(requestCount>0,'the exact-list read did not start'
        + (requestFailure ? ': ' + requestFailure.message : ''));
      localStorage.removeItem('ebird_seen_setup_skipped');
      record('setup','pending',false);
      main();
      record('main','pending',false);
      openSeen();
      release({ok:false,status:503});
      var rejected = false;
      try { await request; }
      catch (error) {
        if (!/503/.test(error.message)) throw error;
        rejected = true;
      }
      require(rejected,'the failed exact-list read unexpectedly succeeded');
      require(requestCount>=2 && quietFailure && /503/.test(quietFailure.message),
        'quiet read and queued forced read must both observe the server failure');
      record('setup','fallback',true);
      main();
      record('main','fallback',true);
      var previous = saved || JSON.stringify({
        owner:owner,coverage:'complete',declaredCount:1,unresolved:0,paginated:false,
        codes:['amerob'],rows:[{code:'amerob',name:'American Robin'}],
        source:A.personalListUrl(owner),readAt:new Date().toISOString(),readDate:A.todayStr()
      });
      localStorage.setItem(key,previous);
      await A.readPersonalListCache(key);
      require(A.personalListEvidence().complete,'matching last-good evidence must remain usable');
      A.renderKeyBanner();
      record('main','saved',false);
      openSeen();
      record('setup','saved',false);
      main();
      localStorage.setItem('bc_setup_step_v1','key');
      A.openSetupSheet();
      var keyInput=document.getElementById('setupApiKey'), heldKey, validationSignal;
      keyInput.value='SYNTHETIC-LAYOUT-F1603';
      keyInput.dispatchEvent(new Event('input',{bubbles:true}));
      window.fetch=function(url,options){
        if (/ref\\/region\\/info\\/US-WA/.test(String(url))) {
          validationSignal=options.signal;
          return new Promise(function(resolve){heldKey=resolve;});
        }
        return originalFetch.apply(this,arguments);
      };
      document.getElementById('setupVerifyKey').click();
      for(var keyTurn=0;keyTurn<20&&!heldKey;keyTurn++)await new Promise(requestAnimationFrame);
      var cancelKey=document.querySelector('[data-key-validation-cancel]');
      require(heldKey&&cancelKey,'F1603 pending validation must expose Cancel check');
      require(/Elapsed this visit/.test(document.getElementById('setupActionStatus').textContent),
        'F1603 pending validation must show elapsed feedback');
      cancelKey.scrollIntoView({block:'center'});
      await new Promise(requestAnimationFrame);
      var cancelRect=cancelKey.getBoundingClientRect();
      require(cancelRect.height>=44&&cancelRect.width>=44,'F1603 Cancel check touch target');
      out.push({...scan('(F1603 held key validation)'),
        setupAcquisition:{surface:'setup',state:'key-validation',csv:false}});
      cancelKey.click();
      for(var cancelTurn=0;cancelTurn<20&&document.getElementById('setupVerifyKey').disabled;cancelTurn++)
        await new Promise(requestAnimationFrame);
      require(validationSignal.aborted&&!document.getElementById('setupVerifyKey').disabled,
        'F1603 cancellation restores verification');
      heldKey({ok:true,status:200});
      main();
      A.showSection('settingsPanel');
      A.showSettingsCategory('advanced');
      document.getElementById('settingsAccountAdvanced').open=true;
      document.getElementById('apiKey').value='SYNTHETIC-SETTINGS-LAYOUT-F1603';
      heldKey=null;
      document.getElementById('keyTestBtn').click();
      for(var settingsTurn=0;settingsTurn<20&&!heldKey;settingsTurn++)await new Promise(requestAnimationFrame);
      var settingsCancel=document.querySelector('#keyStatus [data-key-validation-cancel]');
      require(heldKey&&settingsCancel,'F1603 Settings validation must expose Cancel check');
      settingsCancel.scrollIntoView({block:'center'});
      await new Promise(requestAnimationFrame);
      require(settingsCancel.getBoundingClientRect().height>=44,'F1603 Settings Cancel check touch target: '
        +JSON.stringify({height:settingsCancel.getBoundingClientRect().height,
          width:settingsCancel.getBoundingClientRect().width,display:getComputedStyle(settingsCancel).display}));
      out.push({...scan('(F1603 held Settings validation)'),
        setupAcquisition:{surface:'settings',state:'key-validation',csv:false}});
      settingsCancel.click();
      await new Promise(requestAnimationFrame);
      require(validationSignal.aborted,'F1603 Settings cancellation aborts validation');
      heldKey({ok:true,status:200});
      A.showMenu();
    } finally {
      if(release)release({ok:false,status:503});
      window.fetch = originalFetch;
      if (saved) localStorage.setItem(key,saved);
      else localStorage.removeItem(key);
    }
  }
  function setupKeyboardRegression(out, fieldId, state) {
    var field=document.getElementById(fieldId), body=document.getElementById('setupSheetBody');
    var sheet=document.getElementById('setupSheet'), form=field.closest('.setupsearch');
    var paddingTop=sheet.style.paddingTop, paddingBottom=sheet.style.paddingBottom;
    var descriptor=Object.getOwnPropertyDescriptor(window,'visualViewport');
    var focus=document.activeElement, scroll=body.scrollTop;
    try {
      if(form) {sheet.style.paddingTop='62px';sheet.style.paddingBottom='34px';}
      Object.defineProperty(window,'visualViewport',{configurable:true,value:{
        height:form?(state==='Home'?504:478):400,offsetTop:form?0:24,scale:1
      }});
      field.focus();
      window.dispatchEvent(new Event('resize'));
      var area=body.getBoundingClientRect(), input=field.getBoundingClientRect();
      if(document.activeElement!==field || area.height<input.height
          || input.top<area.top-.5 || input.bottom>area.bottom+.5)
        throw new Error('F1278 focused field is not usable in the contracted viewport: '
          +JSON.stringify({state:state,bodyTop:area.top,bodyBottom:area.bottom,
            inputTop:input.top,inputBottom:input.bottom}));
      var result=scan('(F1278 '+state+' contracted editing viewport)');
      if(form) {
        var submit=form.querySelector('button[type="submit"]');
        var controls=[field,submit,document.getElementById('setupBack'),
          document.getElementById('setupSheetClose')];
        controls.forEach(function(control) {
          var rect=control.getBoundingClientRect();
          var hit=document.elementFromPoint((rect.left+rect.right)/2,(rect.top+rect.bottom)/2);
          if(rect.height<43.5||rect.left<-.5||rect.right>innerWidth+.5
              || !hit || !control.contains(hit)
              || (form.contains(control)&&(rect.top<area.top-.5||rect.bottom>area.bottom+.5))
              || (control.tagName==='BUTTON'&&control.scrollWidth>control.clientWidth+1))
            throw new Error('F1295/F1296 search control is clipped or obscured: '
              +JSON.stringify({state:state,id:control.id,rect:rect.toJSON(),body:area.toJSON()}));
        });
        var painted=getComputedStyle(field);
        if(painted.outlineStyle!=='none'||painted.borderLeftStyle==='none'
            || parseFloat(painted.borderLeftWidth)<1
            || !painted.boxShadow.includes('inset'))
          throw new Error('F1295/F1296 focused input needs an internally painted edge');
        result.setupSearch={state:state,fieldHeight:input.height,
          buttonHeight:submit.getBoundingClientRect().height,matchedUsableHeight:window.visualViewport.height};
      }
      var draft=field.value, next=document.getElementById('setupBack');
      next.focus({preventScroll:true});
      window.dispatchEvent(new Event('resize'));
      if(document.activeElement!==next || field.value!==draft)
        throw new Error('F1278 footer focus lost the editing draft');
      scan('(F1278 '+state+' editing footer focus)');
      result.setupKeyboard={state:state,bodyHeight:area.height,inputHeight:input.height};
      out.push(result);
    } finally {
      sheet.style.paddingTop=paddingTop;sheet.style.paddingBottom=paddingBottom;
      if(descriptor)Object.defineProperty(window,'visualViewport',descriptor);
      else delete window.visualViewport;
      window.dispatchEvent(new Event('resize'));
      body.scrollTop=scroll;
      if(focus && focus.isConnected)focus.focus({preventScroll:true});
    }
  }
  async function homeApprovalRegression(out) {
    var A = window.__app, fetch = window.fetch;
    var descriptor = Object.getOwnPropertyDescriptor(navigator,'geolocation');
    var step = localStorage.getItem('bc_setup_step_v1');
    var draft = localStorage.getItem('bc_setup_home_draft_v1');
    var savedHome = JSON.stringify(A.getHome()), requests = 0;
    function require(value,message) { if (!value) throw new Error('F1079/F1080 ' + message); }
    async function until(predicate,message) {
      var deadline = Date.now() + 10000;
      while (!predicate() && Date.now() < deadline) {
        await new Promise(function (resolve) { setTimeout(resolve,25); });
      }
      require(predicate(),message);
    }
    function record(state) {
      var dialog = document.getElementById('appSheet');
      var root = dialog && !dialog.hidden && /^setup-/.test(dialog.dataset.infoId || '')
        ? dialog.querySelector('.sheetbody') : document.getElementById(state === 'Settings Home candidate'
          ? 'settingsPanel' : 'setupSheet');
      require(root.getBoundingClientRect().width > 0,state + ' is hidden');
      var controls = Array.from(root.querySelectorAll('button')).filter(function (button) {
        return button.getBoundingClientRect().width > 0;
      });
      require(controls.length >= 2,state + ' has no usable controls');
      var geometry = controls.map(function (button) {
        var rect = button.getBoundingClientRect(), range = document.createRange();
        require(rect.height > 0 && button.scrollWidth <= button.clientWidth + 1,
          state + ': clipped control ' + button.id);
        if (document.documentElement.getAttribute('data-a11y') === 'on') {
          require(rect.width >= 43.5 && rect.height >= 43.5,
            state + ': undersized control ' + button.id + ' ' + rect.width + 'x' + rect.height);
        }
        range.selectNodeContents(button);
        require(Array.from(range.getClientRects()).every(function (line) {
          return line.left >= rect.left - 1 && line.right <= rect.right + 1
            && line.top >= rect.top - 1 && line.bottom <= rect.bottom + 1;
        }),state + ': clipped control text ' + button.id);
        return {id:button.id,width:rect.width,height:rect.height};
      });
      var back = root.querySelector('#setupBack, [data-setup-confirm-back]');
      var primary = root.querySelector('button.setupprimary');
      if (back && primary) {
        var backRect = back.getBoundingClientRect(), primaryRect = primary.getBoundingClientRect();
        require(Math.abs(backRect.width-primaryRect.width)<=1
          && Math.abs(backRect.left-primaryRect.left)<=1,'F1176 Back does not match primary edges');
        require(getComputedStyle(back).backgroundColor !== 'rgba(0, 0, 0, 0)',
          'F1176 Back lost its pale secondary fill');
      }
      var result = scan('(F1079/F1080 ' + state + ')');
      result.homeApprovalGeometry = {state:state,locationRequests:requests,controls:geometry};
      out.push(result);
    }
    try {
      Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
        getCurrentPosition:function (success) {
          requests++;
          success({coords:{latitude:47.6,longitude:-122.3}});
        }
      }});
      window.fetch = function (url) {
        if (/photon\\.komoot\\.io\\/(reverse|api)/.test(String(url))) {
          var features = [
            {properties:{name:'Springfield Public Nature Reserve',state:'Washington',
              country:'United States',countrycode:'US'},
              geometry:{type:'Point',coordinates:[-122.3,47.6]}},
            {properties:{name:'Springfield Public Nature Reserve',state:'Oregon',
              country:'United States',countrycode:'US'},
              geometry:{type:'Point',coordinates:[-123,44]}}
          ];
          return Promise.resolve({ok:true,status:200,json:function () {
            return Promise.resolve({features:/\\/reverse/.test(String(url)) ? features.slice(0,1) : features});
          }});
        }
        return fetch.apply(this,arguments);
      };
      localStorage.removeItem('bc_setup_home_draft_v1');
      localStorage.setItem('bc_setup_step_v1','home');
      A.openSetupSheet();
      require(requests === 0,'opening setup requested device permission');
      record('Home choices');
      document.getElementById('setupHomeHere').click();
      await until(function () {
        var result=document.getElementById('appSheet');
        return result && !result.hidden && result.dataset.infoId==='setup-home-confirmed';
      },'missing selected Home confirmation');
      var confirmation=document.getElementById('appSheet');
      require(!confirmation.hidden && confirmation.dataset.infoId==='setup-home-confirmed',
        'F1172 automatic Home did not present its selected-result confirmation');
      require(parseFloat(getComputedStyle(confirmation.querySelector('.sheetbody')).fontSize)
        >=18*Number(AUDIT_SCALE)-0.5,'F1172 result prose ignores the selected text size');
      require(document.getElementById('setupConfirmationMap').children.length>0
        && !document.getElementById('setupConfirmationMap').closest('details'),
        'F1173 selected Home map is not visible without another click');
      require(confirmation.querySelector('[data-setup-confirm-map]').href.indexOf('47.6')>=0,
        'F1173 Open Maps link does not target the selected Home');
      require(document.getElementById('setupConfirmationMap').querySelector('.mapcredits')
        .getBoundingClientRect().top>=document.getElementById('setupConfirmationMap').querySelector('.mapcanvas')
        .getBoundingClientRect().bottom-.5,'F1173 attribution obscures the selected-point map');
      confirmation.querySelectorAll('.setupconfirmation button').forEach(function(button) {
        var rect=button.getBoundingClientRect();
        require(rect.top>=confirmation.querySelector('.sheethead').getBoundingClientRect().bottom-1
          && rect.bottom<=innerHeight+1,'F1172 confirmation action is outside the visible dialog');
      });
      record('Home selected-result confirmation');
      confirmation.querySelector('[data-setup-confirm-back]').click();
      require(requests === 1 && JSON.stringify(A.getHome()) === savedHome,'candidate saved itself');
      require(/Current location found/.test(document.getElementById('setupActionStatus').textContent),
        'F1152 GPS success is not announced');
      require(/Home candidate/.test(document.getElementById('setupHomeCandidate').textContent)
        && /Current location \\(GPS\\)/.test(document.getElementById('setupHomeCandidate').textContent),
        'F1152 candidate is not labeled separately from saved Home');
      var candidateFrame=document.getElementById('setupHomeCandidate').getBoundingClientRect();
      require(candidateFrame.top<innerHeight && candidateFrame.bottom>0,'F1152 candidate remains offscreen');
      require(document.getElementById('setupHomePreview').tagName==='A','F1177 explicit Open Maps link missing');
      require(document.getElementById('setupHomePlace').value==='47.60000, -122.30000',
        'F1165 GPS did not fill the Home field');
      require(!document.getElementById('setupHomeDiscard'),'F1165 redundant change button remains');
      require(document.getElementById('setupHomeMap').children.length
        && !document.getElementById('setupHomeMap').closest('details'),'F1177 map is not immediately visible');
      require(document.getElementById('setupStepTitle').parentElement.nextElementSibling
        ===document.getElementById('setupHomeMapPreview'),'F1177 map is not first below the heading');
      var homeMapRect=document.getElementById('setupHomeMap').getBoundingClientRect();
      require(homeMapRect.width>100 && homeMapRect.height>=179,'F1177 Home map has no painted area');
      document.getElementById('setupHomeEdit').click();
      require(document.activeElement===document.getElementById('setupHomePlace'),
        'F1177 Edit Home did not focus the actual field');
      record('Home candidate');
      setupKeyboardRegression(out,'setupHomePlace','Home');
      document.getElementById('setupHomeApprove').click();
      require(!confirmation.hidden && confirmation.dataset.infoId==='setup-home-confirmed',
        'F1172 manual Home review bypassed its confirmation');
      var regionFetch=window.fetch, releaseRegion;
      window.fetch=function(url,options){
        if(/photon\\.komoot\\.io\\/reverse/.test(String(url))){
          return new Promise(function(resolve,reject){
            releaseRegion=function(){Promise.resolve(regionFetch(url,options)).then(resolve,reject);};
          });
        }
        return regionFetch(url,options);
      };
      confirmation.querySelector('[data-setup-confirm-continue]').click();
      await until(function(){return releaseRegion && document.getElementById('setupRegionStatus');},
        'F1353 region screen must open before the held lookup settles');
      var regionStatus=document.getElementById('setupRegionStatus');
      var regionFooter=document.getElementById('setupSheetActions');
      var statusRect=regionStatus.getBoundingClientRect(), footerRect=regionFooter.getBoundingClientRect();
      require(regionFooter.contains(regionStatus) && /Checking region/.test(regionStatus.textContent)
        && statusRect.top>=footerRect.top-1 && statusRect.bottom<=Math.min(innerHeight,footerRect.bottom)+1,
        'F1353 pending status is not visible beside the region actions');
      require(document.getElementById('setupNext').disabled
        && !document.getElementById('setupBack').disabled
        && !document.getElementById('setupRegionCancel').hidden && !document.getElementById('setupSheet').inert,
        'F1353 pending lookup must not block navigation or cancellation');
      record('F1353 pending region');
      window.fetch=regionFetch;
      releaseRegion();
      await until(function () { return document.getElementById('setupNext') && !document.getElementById('setupNext').disabled
        || !confirmation.hidden && confirmation.dataset.infoId==='setup-home-replace'; },'missing Home consent or region');
      if (!confirmation.hidden && confirmation.dataset.infoId==='setup-home-replace') {
        record('Home replacement confirmation');
        confirmation.querySelector('[data-setup-confirm-continue]').click();
      }
      await until(function () { return document.getElementById('setupNext') && !document.getElementById('setupNext').disabled; },
        'missing matching pair confirmation');
      require(!document.getElementById('setupHomeReplace'),'F1178 region still has a replacement checkbox');
      require(JSON.stringify(A.getHome()) === savedHome,'suggestion saved Home before confirmation');
      require(!document.getElementById('setupHomeOutside'),'region mismatch override remains');
      require(/Washington/.test(document.getElementById('setupHomeSuggested').textContent),
        'Home region was not derived');
      record('Home region confirmation');
      document.getElementById('setupBack').click();
      var place = document.getElementById('setupHomePlace');
      place.value = 'Springfield';
      place.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('setupHomeFind').click();
      await until(function () {
        return document.getElementById('setupHomeOptions').children.length === 2;
      },'missing ambiguous manual choices');
      record('Home manual choices');
      document.getElementById('setupSheetClose').click();
      A.openSavedLocationEditor('home');
      document.getElementById('homeCurrentLocation').click();
      await until(function () { return !document.getElementById('homeDeviceSave').hidden; },
        'missing Settings approval');
      require(requests === 2 && JSON.stringify(A.getHome()) === savedHome,'Settings candidate saved itself');
      record('Settings Home candidate');
      document.getElementById('clearHomeBtn').click();
      require(JSON.stringify(A.getHome()) === savedHome,'cancellation changed saved Home');
    } finally {
      window.fetch = fetch;
      if (descriptor) Object.defineProperty(navigator,'geolocation',descriptor);
      else delete navigator.geolocation;
      if (!document.getElementById('setupSheet').hidden) document.getElementById('setupSheetClose').click();
      if (step === null) localStorage.removeItem('bc_setup_step_v1');
      else localStorage.setItem('bc_setup_step_v1',step);
      if (draft === null) localStorage.removeItem('bc_setup_home_draft_v1');
      else localStorage.setItem('bc_setup_home_draft_v1',draft);
    }
  }
  function apiApplicationRegression(out) {
    var A = window.__app, step = localStorage.getItem('bc_setup_step_v1');
    function record(root,surface) {
      var guide = root.querySelector('[data-birdchaser-api-help]');
      if (!guide) throw new Error('F1083 missing ' + surface + ' guidance');
      guide.open = true;
      var answers = Array.from(guide.querySelectorAll('dd'),function(node) {return node.textContent;});
      if (JSON.stringify(answers) !== JSON.stringify([
        'None','Personal use','General','Personal use','Personal, non-commercial use of eBird data.'
      ])) throw new Error('F1083 changed minimal generic examples in ' + surface);
      var frame = guide.getBoundingClientRect(), summary = guide.querySelector('summary');
      if (frame.width <= 0 || frame.left < -1 || frame.right > window.innerWidth + 1
          || summary.getBoundingClientRect().height < 43.5) {
        throw new Error('F1083 clipped guidance or undersized disclosure in ' + surface);
      }
      guide.querySelectorAll('summary,p,dt,dd').forEach(function(node) {
        var range = document.createRange();
        range.selectNodeContents(node);
        if (Array.from(range.getClientRects()).some(function(line) {
          return line.left < frame.left - 1 || line.right > frame.right + 1;
        })) throw new Error('F1083 clipped ' + surface + ' example: ' + node.textContent);
      });
      var result = scan('(F1083 ' + surface + ' application guidance)');
      result.apiApplicationGeometry = {surface:surface,answers:answers,width:frame.width};
      out.push(result);
      guide.open = false;
    }
    try {
      ['account','summary'].forEach(function (state) {
        localStorage.setItem('bc_setup_step_v1',state);
        A.openSetupSheet();
        out.push(scan('(F1155/F1156 ' + state + ' setup actions)'));
      });
      localStorage.setItem('bc_setup_step_v1','key');
      A.openSetupSheet();
      var manualKey = document.getElementById('setupApiKey');
      manualKey.value = '';
      manualKey.dispatchEvent(new Event('input',{bubbles:true}));
      var keyButton=document.getElementById('setupGetKey'), keyStyle=getComputedStyle(keyButton);
      var keyFrame=keyButton.getBoundingClientRect();
      if(keyButton.tagName!=='BUTTON' || keyButton.tabIndex!==0
        || keyStyle.textDecorationLine!=='none' || parseFloat(keyStyle.fontSize)<20*Number(AUDIT_SCALE)-0.5
        || keyFrame.height<48 || keyButton.scrollWidth>keyButton.clientWidth+1)
        throw new Error('F1153 key acquisition lost its large non-link button treatment');
      var previousTheme=A.getTheme();
      ['light','dark'].forEach(function(theme){
        A.setTheme(theme);
        var canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        canvas.width=canvas.height=1;
        function luminance(rgb) {
          rgb=Array.from(rgb).slice(0,3).map(function(v){
            v/=255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4);
          });
          return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
        }
        document.querySelectorAll('#setupSheetBody button, #setupSheetActions button').forEach(function(button){
          if(!button.getBoundingClientRect().height || button.disabled) return;
          var chain=[],node=button;
          while(node){chain.unshift(node);node=node.parentElement;}
          ctx.fillStyle='#fff';ctx.fillRect(0,0,1,1);
          chain.forEach(function(parent){
            ctx.fillStyle=getComputedStyle(parent).backgroundColor;ctx.fillRect(0,0,1,1);
          });
          var bg=luminance(ctx.getImageData(0,0,1,1).data);
          ctx.fillStyle=getComputedStyle(button).color;ctx.fillRect(0,0,1,1);
          var fg=luminance(ctx.getImageData(0,0,1,1).data);
          var ratio=(Math.max(bg,fg)+0.05)/(Math.min(bg,fg)+0.05);
          if(ratio<4.5) throw new Error('F1159 '+button.id+' text contrast '+ratio.toFixed(2)+' in '+theme);
        });
      });
      A.setTheme(previousTheme);
      out.push(scan('(F1155/F1156 key setup actions)'));
      setupKeyboardRegression(out,'setupApiKey','API key');
      document.getElementById('setupHelp').click();
      record(document.getElementById('appSheet'),'setup Help');
      document.getElementById('appSheet').querySelector('.sheetclose').click();
      document.getElementById('setupSheetClose').click();
      A.showSection('settingsPanel');
      A.showSettingsCategory('advanced');
      document.getElementById('settingsAccountAdvanced').open=true;
      out.push(scan('(F1284 Settings controls)'));
      document.getElementById('keyApplicationInfo').focus();
      document.getElementById('keyApplicationInfo').click();
      record(document.getElementById('appSheet'),'Settings');
      var settingsHelp=document.getElementById('appSheet');
      var topics=Array.from(settingsHelp.querySelectorAll('[data-settings-jump]'));
      var topicHeadings=settingsHelp.querySelectorAll('h3[id^="settings-help-"]');
      if(!topics.length || topics.length!==topicHeadings.length)
        throw new Error('F1284 Settings topic index must cover every active help heading');
      topics.forEach(function(link){
        var heading=document.getElementById(link.getAttribute('href').slice(1));
        if(!heading||heading.textContent!==link.textContent||link.getBoundingClientRect().height<43.5)
          throw new Error('F1284 topic links must match setting labels and retain tap targets');
      });
      var settingsResult=scan('(F1284 organized Settings Info)');
      settingsResult.settingsHelp={topics:topics.length,complete:true};
      out.push(settingsResult);
      settingsHelp.querySelector('[data-settings-jump="advanced"]').click();
      if(document.activeElement.id!=='settings-help-advanced')
        throw new Error('F1284 topic jump must focus its actual heading');
      out.push(scan('(F1284 Advanced help jump)'));
      settingsHelp.querySelector('.sheetclose').click();
      if(document.activeElement.id!=='keyApplicationInfo')
        throw new Error('F1284 Settings help must restore the opening action');
    } finally {
      if (!document.getElementById('setupSheet').hidden) {
        document.getElementById('setupSheetClose').click();
      }
      if (step === null) localStorage.removeItem('bc_setup_step_v1');
      else localStorage.setItem('bc_setup_step_v1',step);
    }
  }
  function annualFirstGroupRegression(out) {
    var A=window.__app, date=A.todayStr();
    var members=Array.from({length:26},function(_,index) {
      return {code:'auditannual'+index,name:'Example annual bird '+index,
        date:date,observedAt:date+' 08:00',previousReadDate:date};
    });
    A.showSection('sec-surgeBtn',{load:false});
    A.renderSurge([],[],[],[],[],{
      observations:'ok',mega:'ok',leaderboard:'ok',hotspots:'ok',birdcast:'notApplicable',
      favorites:'ok',mass:'ok',ppte:'ok',foy:'ok',pendingSources:{},foyRows:members,
      deferPhotos:true,suppressNotifications:true
    });
    var root=document.getElementById('surgeResults');
    var groups=root.querySelectorAll('#surgeFeed > [data-alert-kind="foy"]');
    var group=groups[0];
    var count=root.querySelector('[data-count-kind="foy"]');
    var evidence=group && group.querySelector('template[data-surge-evidence]').content;
    if (groups.length!==1 || group.querySelector('details')
        || !count || count.textContent.replace(/[^0-9]/g,'')!=='26'
        || count.getAttribute('aria-label').indexOf('26 FOY')!==0
        || !/and 24 more/.test(group.querySelector('.surgealerttitle').textContent)) {
      throw new Error('F1102 compact same-day group lost complete annual-first membership');
    }
    out.push(scan('(F1102 26-member annual-first group)'));
    if (evidence.querySelectorAll('.foymembers > li').length!==26
        || members.some(function(bird) {return evidence.textContent.indexOf(bird.name)<0;})) {
      throw new Error('F1102 grouped evidence action lost an annual-first member');
    }
    group.querySelector(':scope > .name').click();
    if (document.getElementById('sec-foyBtn').hidden) {
      throw new Error('F1410 grouped annual-first card did not open FOY Ticks');
    }
    A.showSection('sec-surgeBtn',{load:false});
    out.push(scan('(F1102 complete annual-first evidence)'));
    ['00:04','12:04'].forEach(function(time) {
      (${withFixtureClock.toString()})(window, new Date(date+'T'+time+':00').getTime(), function () {
        A.renderSurge([],[],[],[],[],{foy:'ok',foyRows:[Object.assign({},members[0],{
          observedAt:'',locId:'LF1431',locName:'Example Public Park'
        })],deferPhotos:true,suppressNotifications:true});
        var full=document.querySelector('#surgeFeed [data-alert-kind="foy"]');
        var recent=document.querySelector('#recentBirdGenRows [data-recent-kind="foy"]');
        if (!full || !recent) throw new Error('F1431 full and Recent FOY must both render at '+time);
        var themeBefore=document.documentElement.dataset.theme;
        try {
          ['light','dark'].forEach(function(theme) {
            document.documentElement.dataset.theme=theme;
            [full,recent].forEach(function(card) {
              var title=card.querySelector('.surgealerttitle');
              var walker=title && document.createTreeWalker(title,NodeFilter.SHOW_TEXT), text;
              while (walker && (text=walker.nextNode()) && !text.textContent.includes('First of the year ')) {}
              var intro=text && getComputedStyle(text.parentElement);
              var location=title && title.querySelector('[data-foy-location]');
              var ink=getComputedStyle(document.body).color;
              if (!intro || intro.fontWeight!=='400' || intro.color!==ink
                  || location && (getComputedStyle(location).fontWeight!=='400'
                    || getComputedStyle(location).color!==ink
                    || getComputedStyle(location.querySelector('.hslink')).fontWeight!=='700'))
                throw new Error('F1431 FOY introduction and at must use regular body ink, retaining the place link');
            });
          });
        } finally {
          if (themeBefore===undefined) delete document.documentElement.dataset.theme;
          else document.documentElement.dataset.theme=themeBefore;
        }
        out.push(scan('(F1431 plain FOY introduction and connector at '+time+')'));
      });
    });
  }
  async function refreshHitRegression(out) {
    var A = window.__app, navigation = document.getElementById('navRegion');
    var originalLabel = navigation.getAttribute('aria-label'), originalTitle = navigation.title;
    var originalMarkup = navigation.innerHTML;
    var originalScale = document.documentElement.style.getPropertyValue('--s');
    var originalA11y = document.documentElement.dataset.a11y;
    var originalWidth = window.frameElement.style.width;
    var panels = Array.from(document.querySelectorAll('section > h2 .refreshbtn'))
      .filter(function (button) { return button.closest('section')._enabled !== false; });
    if (panels.length < 20) throw new Error('F1140 refresh-menu enumeration is incomplete');
    var override = document.createElement('style'), probes = 0, actions = 0, directActions = 0;
    async function probe(label, exercise) {
      var wrong = [];
      for (var refresh of panels) {
        var sec = refresh.closest('section');
        A.showSection(sec.id, {load:false});
        navigation.setAttribute('aria-label', label);
        navigation.title = label;
        if (navigation.innerHTML !== originalMarkup)
          throw new Error('F1502 scope metadata must preserve the year-region link');
        window.scrollTo(0, 0);
        await new Promise(function (resolve) { requestAnimationFrame(resolve); });
        var rect = refresh.getBoundingClientRect();
        if (!rect.width || rect.top < 0 || rect.bottom > window.innerHeight)
          throw new Error('F1140 refresh is not visibly testable: ' + sec.id);
        // Find mode leaves both retained anchor buttons secondary.
        var load = sec.id === 'sec-quickBtn' ? document.getElementById('quickBtn')
          : sec.querySelector(':scope > .row[hidden] button:not(.secondary):not(.pressbtn):not(.sortbtn):not([hidden])');
        var direct = (!load && /^(stakeHsRefresh|spLookupRefresh)$/.test(refresh.id))
          || (load && load.id === 'refreshBtn');
        if (direct) load = refresh;
        if (!load) throw new Error('F1140 original refresh action missing: ' + sec.id);
        var forwarded = 0, disabled = load.disabled;
        function capture(event) {
          forwarded++; event.preventDefault(); event.stopImmediatePropagation();
        }
        load.disabled = false;
        load.addEventListener('click', capture, true);
        try {
          var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
          var points = [[cx, cy], [rect.left + 4, cy], [rect.right - 4, cy],
            [cx, rect.top + 4], [cx, rect.bottom - 4]];
          for (var point of points) {
            var hit = document.elementFromPoint(point[0], point[1]);
            probes++;
            if (!hit || hit.closest('button') !== refresh) {
              wrong.push({section:sec.id,point:point,hit:hit && (hit.id || hit.className)});
              continue;
            }
            if (exercise) {
              var before = forwarded;
              hit.dispatchEvent(new MouseEvent('click', {bubbles:true,cancelable:true,
                clientX:point[0],clientY:point[1]}));
              if (forwarded !== before + 1 || !document.getElementById('regionChooser').hidden)
                throw new Error('F1140 tap did not exclusively refresh ' + sec.id);
              if (direct) directActions++;
              else actions++;
            }
          }
        } finally {
          load.removeEventListener('click', capture, true); load.disabled = disabled;
        }
      }
      return wrong;
    }
    try {
      for (var label of [originalLabel, 'Newfoundland and Labrador / Western coastal islands']) {
        var failures = await probe(label, true);
        if (failures.length) throw new Error('F1140 intercepted refresh taps: '
          + JSON.stringify(failures.slice(0, 8)));
      }
      window.frameElement.style.width = '402px';
      document.documentElement.style.setProperty('--s', '1.35');
      document.documentElement.dataset.a11y = 'off';
      override.textContent = '#navRegion { position: fixed !important; inset: 0 !important; '
        + 'width: 100vw !important; height: 100vh !important; max-width: none !important; '
        + 'opacity: 0 !important; z-index: 9999 !important; }';
      document.head.appendChild(override);
      var mutant = await probe('Newfoundland and Labrador / Western coastal islands', false);
      if (!mutant.length) throw new Error('F1140 oversized transparent header mutation was not detected');
    } finally {
      override.remove();
      navigation.setAttribute('aria-label', originalLabel);
      navigation.title = originalTitle;
      window.frameElement.style.width = originalWidth;
      document.documentElement.style.setProperty('--s', originalScale);
      document.documentElement.dataset.a11y = originalA11y;
    }
    var globe = navigation.getBoundingClientRect();
    var globeHit = document.elementFromPoint(globe.left + globe.width / 2, globe.top + globe.height / 2);
    if (!globeHit || globeHit.closest('button') !== navigation)
      throw new Error('F1140 deliberate region button is not hit-testable');
    globeHit.click();
    if (document.getElementById('regionChooser').hidden)
      throw new Error('F1140 deliberate globe tap did not open the chooser');
    document.getElementById('regionChooserClose').click();
    out.push(Object.assign(scan('(F1140 all-menu refresh hit targets)'), {
      refreshHitTargets:{menus:panels.length,probes:probes,forwardedActions:actions,directActions:directActions,
        mutationIntercepts:mutant.length,globeOpens:true}
    }));
  }
  async function checklistCodeRegression(out) {
    var A=window.__app, key, saved, taxonomy=localStorage.getItem('bc_taxonomy_v1');
    var previousModel=await A.taxonomyStore('get','identity:2025.0');
    try {
      var taxa=[
        {speciesCode:'baisan',comName:"Baird's Sandpiper",category:'species',bandingCodes:['BASA']},
        {speciesCode:'hawama',comName:'Hawaii Amakihi',category:'species',bandingCodes:['HAAM']}
      ];
      for(var taxon=0;taxa.length<9000;taxon++)
        taxa.push({speciesCode:'fixturetax'+taxon,comName:'Synthetic taxon '+taxon,category:'species'});
      await A.taxonomyStore('put','identity:2025.0',window.BirdTaxonomy.create(taxa,'2025.0'));
      localStorage.setItem('bc_taxonomy_v1',JSON.stringify({edition:'2025.0',checkedAt:Date.now(),previousEdition:''}));
      if(!await A.restoreTaxonomyNames())throw new Error('F1281 checked taxonomy did not restore');
      key=A.personalListKey(A.personalListOwner());saved=localStorage.getItem(key);
      var owner=A.personalListOwner();
      localStorage.setItem(key,JSON.stringify({owner:owner,coverage:'empty',declaredCount:0,
        unresolved:0,paginated:false,codes:[],rows:[],readAt:new Date().toISOString(),readDate:A.todayStr()}));
      A.showSection('sec-stakeHsBtn',{load:false});
      var observations=[
        {speciesCode:'baisan',comName:"Baird's Sandpiper",subId:'S128001',howMany:2},
        {speciesCode:'hawama',comName:'Hawaii Amakihi',subId:'S128001',howMany:5}
      ];
      A.seedChecklistView('S128001',{locId:'L128001',subId:'S128001',obs:observations});
      A.renderStakeHs('L128001','Synthetic code-link patch',[
        {subId:'S128001',obsDt:A.todayStr()+' 08:00',numSpecies:2,userDisplayName:'Observer'}
      ],observations,{lat:47.6,lng:-122.3},false,'loaded');
      var links=Array.from(document.querySelectorAll('.stakeHsChecklistCards .cktargets .splink'));
      if(JSON.stringify(links.map(function(link){return link.dataset.sp;}))!=='["baisan","hawama"]')
        throw new Error('F1281 actual canonical checklist targets missing: '+JSON.stringify({
          codes:links.map(function(link){return link.dataset.sp;}),
          evidence:A.personalListEvidence().state
        }));
      links.forEach(function(link){
        var rect=link.getBoundingClientRect();
        if(rect.width<43.5||rect.height<43.5||!link.hasAttribute('href'))
          throw new Error('F1281 target link lost readable keyboard/tap access');
      });
      var result=scan('(F1281 actual checklist bird links)');
      result.checklistCodes={codes:links.map(function(link){return link.dataset.sp;}),count:links.length};
      function textBox(node) {
        var walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT),text;
        while((text=walker.nextNode())) {
          if(!text.textContent.trim())continue;
          var range=document.createRange();range.selectNodeContents(text);
          return range.getClientRects()[0];
        }
      }
      var checklist=links[0].closest('.cklcard');
      var dateText=textBox(checklist.querySelector('.ckdate'));
      var observerText=textBox(checklist.querySelector('.ckwho'));
      var speciesText=textBox(checklist.querySelector('.cksp'));
      result.checklistCodes.baselines={date:dateText.bottom,observer:observerText.bottom,
        species:speciesText.bottom};
      // Glyph bounds can overlap slightly across adjacent wrapped text lines.
      var lineOverlap=Math.min(dateText.bottom,observerText.bottom)-Math.max(dateText.top,observerText.top);
      var sameLine=lineOverlap>Math.min(dateText.height,observerText.height)/2;
      if(sameLine && Math.abs(dateText.bottom-observerText.bottom)>1)
        throw new Error('F1341 same-line date and observer text baselines staggered: '
          +JSON.stringify(result.checklistCodes.baselines));
      var witnessWidth=window.frameElement.style.width;
      var witnessScale=document.documentElement.style.getPropertyValue('--s');
      var oldAlignment=document.createElement('style');
      try {
        // Keep the 44px targets on the text line; wrapping can mask the old defect.
        window.frameElement.style.width='1200px';
        document.documentElement.style.setProperty('--s','1');
        var controlDate=textBox(checklist.querySelector('.ckdate'));
        var controlObserver=textBox(checklist.querySelector('.ckwho'));
        if(Math.abs(controlDate.bottom-controlObserver.bottom)>1)
          throw new Error('F1341 same-line baseline control staggered');
        oldAlignment.textContent='.cklcards-sm .cksummary .ckmeta > span.ckwho {'
          +'overflow:hidden!important;vertical-align:bottom!important;}';
        document.head.appendChild(oldAlignment);
        var mutantDate=textBox(checklist.querySelector('.ckdate'));
        var mutantObserver=textBox(checklist.querySelector('.ckwho'));
        if(Math.abs(mutantDate.bottom-mutantObserver.bottom)<=1)
          throw new Error('F1341 old-alignment mutation survived');
        result.checklistCodes.alignmentMutationKilled=true;
        result.checklistCodes.alignmentWitness={
          control:Math.abs(controlDate.bottom-controlObserver.bottom),
          mutant:Math.abs(mutantDate.bottom-mutantObserver.bottom)
        };
      } finally {
        oldAlignment.remove();
        window.frameElement.style.width=witnessWidth;
        if(witnessScale)document.documentElement.style.setProperty('--s',witnessScale);
        else document.documentElement.style.removeProperty('--s');
      }
      out.push(result);
      var find=document.getElementById('stakeHsUnseen');
      if(!find || find.scrollHeight>find.clientHeight+1)throw new Error('F1860 search action missing or clipped');
      find.click();
      await new Promise(function(resolve){setTimeout(resolve,0);});
      if(!document.getElementById('stakeHsSearchStatus').textContent.includes('1 match')
          || find.scrollHeight>find.clientHeight+1 || find.scrollWidth>find.clientWidth+1)
        throw new Error('F1860 search did not settle or its return action clips');
      out.push(scan('(F1860 filtered Stakeout checklists)'));
      links=Array.from(document.querySelectorAll('.stakeHsChecklistCards .cktargets .splink'));
      var event=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
      links[1].focus();links[1].dispatchEvent(event);
      if(!event.defaultPrevented||document.getElementById('spLookup').value!=='Hawaii Amakihi')
        throw new Error('F1281 keyboard must navigate the independently selected bird');
    } finally {
      if(key) {
        if(saved===null)localStorage.removeItem(key);else localStorage.setItem(key,saved);
      }
      if(previousModel)await A.taxonomyStore('put','identity:2025.0',previousModel);
      if(taxonomy===null)localStorage.removeItem('bc_taxonomy_v1');else localStorage.setItem('bc_taxonomy_v1',taxonomy);
      await A.restoreTaxonomyNames();
    }
  }
  function reportPresentationRegression(out) {
    var A=window.__app, width=window.frameElement.style.width;
    var scale=document.documentElement.style.getPropertyValue('--s');
    var profile=A.getDisplayProfile(), host=document.getElementById('results'), hostClass=host.className;
    var row={code:'amerob',name:'American Robin',sci:'Turdus migratorius',
      subId:'S134501',dateStr:A.todayStr()+' 08:00',observer:'Synthetic Observer',
      count:2,durationHrs:1.5,evidence:'P',county:'US-WA-033',countyName:'Synthetic',
      loc:'Synthetic patch',locId:'L134501',lat:47,lon:-122};
    function check(ok,message) { if(!ok)throw new Error('F1342-F1349 '+message); }
    function textBox(node) {
      var range=document.createRange();range.selectNodeContents(node);
      return range.getClientRects()[0];
    }
    function measure() {
      var card=host.querySelector('[data-ev-sub]');
      var place=card.querySelector('.reportplace'), facts=card.querySelector('.reportfacts');
      var date=textBox(facts.querySelector('.when'));
      check(date.top>=place.getBoundingClientRect().bottom-.5,'checklist must explicitly start below place');
      var fields=['.ckduration','.reportid','.ckevid','.rbalink'];
      check(fields.every(function(selector) {
        return ['inline','inline-block','inline-flex'].indexOf(
          getComputedStyle(facts.querySelector(selector)).display)>=0;
      }),'checklist fields cannot force individual block rows');
      check(facts.textContent.indexOf('1h30m')<facts.textContent.indexOf('S134501')
        && facts.querySelector('.reportid').nextElementSibling.matches('.ckevid')
        && facts.querySelector('.ckevid').nextElementSibling.matches('.rbalink'),
        'duration, checklist ID, media and source order');
      var link=facts.querySelector('.rbalink'), style=getComputedStyle(link);
      check(style.textDecorationLine==='none' && Number(style.fontWeight)>=600
        && link.hasAttribute('href'),'source must remain a non-underlined semantic action');
      link.focus();
      check(document.activeElement===link && getComputedStyle(link).outlineStyle!=='none',
        'source must retain visible keyboard focus');
      var rect=card.getBoundingClientRect();
      check(rect.left>=0 && rect.right<=innerWidth+.5
        && card.scrollWidth<=card.clientWidth+1,'card must remain contained');
      return {place:place.getBoundingClientRect().bottom,date:date.top,
        fields:fields.map(function(selector) { return textBox(facts.querySelector(selector)).top; })};
    }
    try {
      A.showSection('sec-refreshBtn',{load:false});
      host.className=profile==='high-visibility'?'obs cards':'obs big xl';
      host.innerHTML=A.birdReportListCard(row,{rare:true,cls:'twitchcard'});
      var narrow=measure();
      window.frameElement.style.width='1200px';
      A.setDisplayProfile('standard');
      document.documentElement.style.setProperty('--s','1');
      host.className='obs big xl';
      host.innerHTML=A.birdReportListCard(row,{rare:true,cls:'twitchcard'});
      var wide=measure();
      check(Math.max.apply(null,wide.fields)-Math.min.apply(null,wide.fields)<=2,
        'wide checklist facts must share the same line');
      var science=host.querySelector('.spsci'), codes=science.querySelector('.spcodes-inline');
      var latin=document.createRange();latin.selectNode(science.firstChild);
      check(getComputedStyle(science).fontStyle==='italic' && getComputedStyle(codes).fontStyle==='normal',
        'Latin must remain italic and identifiers upright');
      check(Math.abs(latin.getBoundingClientRect().top-textBox(codes).top)<=2,
        'identifiers must follow Latin inline when width permits');
      var mutation=document.createElement('style');
      mutation.textContent='.reportplace {display:inline!important;} .reportfacts {display:inline!important;}';
      document.head.appendChild(mutation);
      var killed=false;
      try { measure(); } catch(error) { killed=/explicitly start below place/.test(error.message); }
      mutation.remove();
      check(killed,'forced-newline removal mutation survived');
      mutation.textContent='.spcodes-inline {display:block!important;}';
      document.head.appendChild(mutation);
      check(Math.abs(latin.getBoundingClientRect().top-textBox(codes).top)>2,
        'forced identifier-line mutation survived');
      mutation.remove();
      mutation.textContent='.rarewhere .rbalink {text-decoration:underline!important;}';
      document.head.appendChild(mutation);
      killed=false;
      try { measure(); } catch(error) { killed=/non-underlined semantic action/.test(error.message); }
      mutation.remove();
      check(killed,'restored underline mutation survived');
      mutation.textContent='.rarewhere .rbalink:focus {outline:none!important;}';
      document.head.appendChild(mutation);
      killed=false;
      try { measure(); } catch(error) { killed=/visible keyboard focus/.test(error.message); }
      mutation.remove();
      check(killed,'removed focus mutation survived');
      window.frameElement.style.width=width;
      A.setDisplayProfile(profile);
      document.documentElement.style.setProperty('--s',scale);
      var logo=document.getElementById('navMain'), menus=0;
      function returnToMenu(section) {
        var box=logo.getBoundingClientRect();
        check(box.width>=44 && box.height>=44,'submenu '+section.id+' logo needs a 44px target');
        logo.click();
        check(!document.getElementById('menuPanel').hidden
          && section.hidden && document.getElementById('navbar').hidden,'logo must display main menu');
      }
      Array.from(document.querySelectorAll('section[id^="sec-"], #settingsPanel')).forEach(function(section) {
        if(A.showSection(section.id,{load:false})===false) return;
        returnToMenu(section);menus++;
      });
      var section=document.getElementById('sec-refreshBtn');
      A.showSection(section.id,{load:false});
      logo.disabled=true;killed=false;
      try { returnToMenu(section); } catch(error) { killed=/logo must display main menu/.test(error.message); }
      logo.disabled=false;
      check(killed,'inert logo mutation survived');
      returnToMenu(section);
      var result=scan('(F1336 F1342-F1349 shared presentation)');
      result.reportPresentation={narrow:narrow,wide:wide,menus:menus};
      out.push(result);
    } finally {
      window.frameElement.style.width=width;A.setDisplayProfile(profile);
      document.documentElement.style.setProperty('--s',scale);
      host.className=hostClass;
    }
  }
    async function queuePresentationRegression(out) {
      var A=window.__app, key=A.chaseMiKey(), distance=localStorage.getItem(key);
      var identity=localStorage.getItem(A.IDENTITY_META_KEY);
      var create=window.SetupPrefetch.createEstimate;
      function check(ok,message) { if(!ok)throw new Error('F1350-F1352 '+message); }
      function contained(node) {
        check(node && node.getBoundingClientRect().width>0,
          'expected visible actual consumer: '+(node?node.className:'missing node'));
        var range=document.createRange();range.selectNodeContents(node);
        check(Array.from(range.getClientRects()).every(function(rect) {
          return rect.left>=-.5 && rect.right<=innerWidth+.5;
        }) && node.scrollWidth<=node.clientWidth+1,'copy must wrap without overflow');
      }
      try {
        localStorage.setItem(key,'35');
        var lookupPanel=document.getElementById('spLookupStatus').closest('section');
        A.showSection(lookupPanel.id,{load:false});
        A.setSpeciesLookupWithinChase(true);
        A.seedEbirdCache(A.speciesLookupPath('US-WA','amerob',A.SP_LOOKUP_BACK),[{
          speciesCode:'amerob',comName:'American Robin',subId:'S135101',locId:'L135101',
          locName:'Synthetic distant patch',lat:40,lng:-120,obsDt:A.todayStr()+' 08:00'
        }]);
        await A.lookupSpecies('amerob','American Robin');
        var offer=document.getElementById('spLookupDistanceOffer');
        contained(offer);
        function distanceChoices() {
          Array.from(offer.querySelectorAll('button')).forEach(function(button) {
            var rect=button.getBoundingClientRect();
            check(rect.width>=44 && rect.height>=44 && rect.left>=0 && rect.right<=innerWidth+.5,
              'distance choices must remain contained touch targets: '+JSON.stringify({
                width:rect.width,height:rect.height,left:rect.left,right:rect.right}));
          });
        }
        distanceChoices();
        var result=scan('(F1351 actual opt-in distance prompt)');
        if(innerWidth===393 && A.getDisplayProfile()==='standard') {
          var oldTarget=document.createElement('style'), killed=false;
          oldTarget.textContent='#spLookupDistanceOffer button {min-height:0!important;}';
          document.head.appendChild(oldTarget);
          try { distanceChoices(); } catch(error) { killed=/contained touch targets/.test(error.message); }
          oldTarget.remove();
          check(killed,'undersized distance-choice mutation survived');
          result.queueTouchMutation=true;
        }
        result.queuePresentation='distance';out.push(result);
        offer.querySelector('[data-distance-keep]').click();

        var period=String(new Date().getFullYear());
        var rows=Array.from({length:3500},function(_,i) {
          return {rank:Math.floor(i/8)*8+1,species:701-Math.floor(i/8),
            profileId:i===3064?'synthetic-owner':'synthetic-'+i,name:'Synthetic birder',
            recent:i<2?'Black-throated Gray Warbler (Oct. 1, 2026)':''};
        });
        var board={region:'US-WA',period:period,metric:'spp',rows:rows,me:rows[3064]};
        localStorage.setItem(A.IDENTITY_META_KEY,JSON.stringify({profileId:'synthetic-owner'}));
        A.showSection('sec-rankBtn',{load:false});
        A.renderRankPair({boards:{spp:board},failures:{},stale:{}},'US-WA',period,'Synthetic birder');
        var speciesMetric=document.querySelector('[data-rank-metric="spp"]');
        if(speciesMetric && speciesMetric.getAttribute('aria-pressed')!=='true')speciesMetric.click();
        check(!document.querySelector('.ranknearby .rankclimb-next'),'next-step copy belongs in Info');
        var rankSection=document.getElementById('sec-rankBtn');
        var rankInfo=rankSection.querySelector('.sectiondoc');
        if(rankInfo.hidden)rankSection.querySelector('.docbtn').click();
        var infoDeadline=performance.now()+4000;
        while(!rankInfo.querySelector('.rankclimb-next') && performance.now()<infoDeadline) {
          await new Promise(function(resolve){setTimeout(resolve,50);});
        }
        contained(rankInfo.querySelector('.rankclimb-next'));
        check(rankInfo.querySelector('.rankclimb-next').textContent.indexOf('Next step')>=0,'exact next-step label in Info');
        result=scan('(F1352 actual rank goals)');
        result.queuePresentation='rank';out.push(result);

        for(var numeric of [false,true]) {
          A.showSection('sec-excBtn',{load:false});
          window.SetupPrefetch.createEstimate=function(options) {
            check(options.rangeMs[0]===0 && options.rangeMs[1]===0,'Day Trips cannot borrow setup prior');
            var estimate=create(options);
            estimate.read=function() {
              return numeric?{minMs:5000000,maxMs:5226000,prior:false}:{phase:'source-checks'};
            };
            return estimate;
          };
          var loading=A.loadExcursions();
          window.SetupPrefetch.createEstimate=create;
          var estimateNode=document.getElementById('dayTripEstimate');
          check(!estimateNode.hidden && estimateNode.textContent.indexOf('Plan generation:')===0,
            'generation owns its visible estimate');
          contained(estimateNode);
          result=scan('(F1350 actual generation '+(numeric?'numeric stress':'unknown phase')+')');
          result.queuePresentation=numeric?'plan-numeric':'plan-unknown';out.push(result);
          A.showMenu();
          await loading.catch(function() {});
        }
      } finally {
        window.SetupPrefetch.createEstimate=create;
        if(distance===null)localStorage.removeItem(key);else localStorage.setItem(key,distance);
        if(identity===null)localStorage.removeItem(A.IDENTITY_META_KEY);else localStorage.setItem(A.IDENTITY_META_KEY,identity);
        A.showMenu();
      }
    }
  function favoriteActionsShareRow(first, second) {
    return Math.abs((first.top + first.bottom) / 2 - (second.top + second.bottom) / 2) <= 0.5;
  }
  async function favoriteSearchRegression(out) {
    var A = window.__app, input = document.getElementById('favSearch');
    var search = document.getElementById('favSearchBtn'), close = document.getElementById('favSearchClear');
    var found = document.getElementById('favFound');
    var key = 'ebird_hotspots_v2:' + String(A.getReport().stateCode || '');
    var cached = localStorage.getItem(key), favorites = JSON.stringify(A.getFavs());
    try {
      A.showSection(input.closest('section').id, {load:false});
      if (!close.hidden) close.click();
      if (!close.hidden || found.children.length) throw new Error('F1286 initial Close state is not empty');
      localStorage.setItem(key, JSON.stringify({at:Date.now(),rows:[
        {locId:'L-F1286',locName:'Synthetic searchable marsh',lat:47.75,lng:-122.16,n:100}
      ]}));
      input.value = 'searchable';
      search.click();
      for (var wait = 0; wait < 100 && close.hidden; wait++)
        await new Promise(function (resolve) { setTimeout(resolve, 10); });
      if (close.hidden || found.children.length !== 1) throw new Error('F1286 actual first search did not return its match');
      var first = search.getBoundingClientRect(), second = close.getBoundingClientRect();
      if (!favoriteActionsShareRow(first, second))
        throw new Error('F1286 Search and Close must share an action row: '
          + JSON.stringify({searchTop:first.top,closeTop:second.top,
            searchHeight:first.height,closeHeight:second.height}));
      var previousHeight = close.style.minHeight;
      try {
        close.style.minHeight = (Math.ceil(first.height) + 44) + 'px';
        var unequalSearch = search.getBoundingClientRect(), unequalClose = close.getBoundingClientRect();
        if (unequalClose.height <= unequalSearch.height + 1
            || !favoriteActionsShareRow(unequalSearch, unequalClose))
          throw new Error('F1286 unequal-height actions must retain their shared row');
      } finally { close.style.minHeight = previousHeight; }
      [search,close].forEach(function (button) {
        var rect = button.getBoundingClientRect(), range = document.createRange(), style = getComputedStyle(button);
        var measure = document.createElement('canvas').getContext('2d');
        measure.font = style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
        var available = button.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
        var widest = Math.max.apply(null, button.textContent.trim().split(/\\s+/).map(function (word) {
          return measure.measureText(word).width;
        }));
        range.selectNodeContents(button);
        if (rect.width < 43.5 || rect.height < 43.5
            || style.fontSize !== getComputedStyle(document.getElementById('nvSearchBtn')).fontSize
            || widest > available+0.5
            || Array.from(range.getClientRects()).some(function (line) {
              return line.left < rect.left-0.5 || line.right > rect.right+0.5;
            })) throw new Error('F1286 search actions must preserve text and tap targets: '
              + JSON.stringify({id:button.id,width:rect.width,height:rect.height,font:style.fontSize,
                wordRequired:widest,wordAvailable:available}));
      });
      out.push(Object.assign(scan('(F1286 actual Favorite search action row)'), {
        favoriteSearch:{matches:found.children.length,searchTop:first.top,closeTop:second.top}
      }));
      close.click();
      if (!close.hidden || found.children.length || input.value
          || JSON.stringify(A.getFavs()) !== favorites)
        throw new Error('F1286 Close must dismiss the search without changing Favorites');
      if (getComputedStyle(document.getElementById('nvSearchClear')).gridColumnStart !== '1')
        throw new Error('F1286 Favorite styles must not change Watch search');
    } finally {
      if (cached === null) localStorage.removeItem(key); else localStorage.setItem(key,cached);
    }
  }
  const forwardLayout = ${require('./forward-layout').toString()};
  const rankClimbLayout = ${require('./rank-climb-layout').toString()};
  const mapLayout = ${require('./map-layout').toString()};
  const nextReleaseLayout = ${require('./next-release-layout').toString()};
  const hotfixLayout = ${require('./hotfix-layout').toString()};
  const alertLocationLayout = ${require('./alert-location-layout').toString()};
  const patchBoundaryLayout = ${require('./patch-boundary-layout').toString()};
  const coldPatchLayout = ${require('./cold-patch-layout').toString()};
  const patchesForwardLayout = ${require('./patches-forward-layout').toString()};
  const currentReleaseLayout = ${require('./current-release-layout').toString()};
  const readCurrentCard = ${require('./card-readability').toString()};
  const todayLoadingLayout = ${require('./today-loading-layout').toString()};
  const retainedWriterLayout = ${require('./retained-writer-layout').toString()};
  const savedLocationLayout = ${require('./saved-location-layout').toString()};
  const settingsLocationsLayout = ${require('./settings-locations-layout').toString()};
  const homeHereLayout = ${require('./home-here-layout').toString()};
  const releaseReviewLayout = ${require('./release-review-layout').toString()};
  const birdReportLayout = ${require('./bird-report-layout').toString()};
  const preparePersonalFixture = ${require('./mockups').preparePersonalFixture.toString()};
  const top100SyncLayout = ${require('./top100-sync-layout').toString()};
  const birdGenRenderLayout = ${require('./birdgen-render-layout').toString()};
  const checklistObserverLayout = ${require('./checklist-observer-layout').toString()};
  const nearbyLoadingLayout = ${require('./nearby-loading-layout').toString()};
  const vnextControlsLayout = ${require('./vnext-controls-layout').toString()};
  const submenuBrandLayout = ${require('./submenu-brand-layout').toString()};
  const candidateAlertsLayout = ${require('./candidate-alerts-layout').toString()};
  const prepareRankBirdReview = ${require('./rank-bird-review').toString()};
  const rankBirdLayout = ${require('./rank-bird-layout').toString()};
  async function finish(out) {
    if (!${['pro-history','debug-capture','batch','logout','forward','ticks','maps','rank-climb','next-release','scope-headers','hotfix','release-review','bird-reports','top100-sync','bird-gen-render','submenu-brand','candidate-alerts','rank-birds','alert-locations','patch-boundaries','cold-patches','patches-forward','current-release','today-loading','retained-writer','saved-locations','settings-locations','home-here','checklist-observers','nearby-loading','vnext-controls','setup-acquisition','recent-checklists'].includes(process.env.AUDIT_FOCUS)}) {
    try { out.push(...await proHistoryLayout(scan)); }
    catch(error) { out.push({label:'F1653 Pro history',fixtureError:String(error.stack || error)}); }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await coldPatchLayout(scan,preparePersonalFixture,auditStage)); }
      catch(error) { out.push({label:'F1532 cold patches',fixtureError:String(error.stack || error)}); }
      try { out.push(...await patchesForwardLayout(scan)); }
      catch(error) { out.push({label:'Forward patches',fixtureError:String(error.stack || error)}); }
      try { out.push(...await currentReleaseLayout(scan,preparePersonalFixture,readCurrentCard)); }
      catch(error) { out.push({label:'Current release consumers',fixtureError:String(error.stack || error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await savedLocationLayout(scan, '', ${JSON.stringify(BOUNDARY_PROBE)}, auditStage)); }
      catch(error) { out.push({label:'F1515 F1517 saved locations and region scroll',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await birdReportLayout(scan,null,auditStage,preparePersonalFixture)); }
      catch(error) { out.push({label:'F1491 F1492 bird reports',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await top100SyncLayout(scan)); }
      catch(error) { out.push({label:'F1493 Top 100 sync',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { await approvedReleaseRegression(out); }
      catch (error) { out.push({label:'(F1040-F1055 regression)',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { await stakeoutRegression(out); }
      catch (error) { out.push({label:'(Stakeout regression)', fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { await twitchRegression(out); }
      catch (error) { out.push({label:'(F908 regression)', fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { await checklistCodeRegression(out); }
      catch(error) { out.push({label:'F1281 checklist code links',fixtureError:String(error)}); }
      try { reportPresentationRegression(out); }
      catch(error) { out.push({label:'F1336 F1342-F1349 shared presentation',fixtureError:String(error)}); }
      try { await queuePresentationRegression(out); }
      catch(error) { out.push({label:'F1350-F1352 actual presentation',fixtureError:String(error)}); }
      try { out.push(...await rankClimbLayout(scan)); }
      catch(error) { out.push({label:'F1398 actual rank ladder',fixtureError:String(error)}); }
      auditStage('F1286 Favorite search');
      try { await favoriteSearchRegression(out); }
      catch(error) { out.push({label:'F1286 Favorite search',fixtureError:String(error)}); }
      auditStage('F1266 personal backup');
      try { await personalBackupRegression(out); }
      catch(error) { out.push({label:'F1266 personal backup',fixtureError:String(error)}); }
      auditStage('F1269/F1270 mixed setup');
      try { await mixedSetupRegression(out,false); await mixedSetupRegression(out,true); }
      catch(error) { out.push({label:'F1269/F1270 mixed setup',fixtureError:String(error)}); }
      auditStage('F1067/F1068 setup acquisition');
      try { await setupAcquisitionRegression(out); }
      catch (error) { out.push({label:'(F1067/F1068 regression)',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { await homeApprovalRegression(out); }
      catch (error) { out.push({label:'(F1079/F1080 regression)',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { apiApplicationRegression(out); }
      catch (error) { out.push({label:'(F1083 regression)',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { annualFirstGroupRegression(out); }
      catch(error) { out.push({label:'F1102 annual-first groups',fixtureError:String(error)}); }
      try { sourceIconRegression(out); }
      catch (error) { out.push({label:'(F1271 source icons)',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { await refreshHitRegression(out); }
      catch (error) { out.push({label:'(F1140 regression)',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { await batchRegression(out); }
      catch (error) { out.push({label:'F1274 F1359-F1368 geometry',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      out.push.apply(out, await forwardLayout(scan, verifiedNotableFixture, '', auditStage));
      out.push.apply(out, await mapLayout(scan, ''));
      out.push.apply(out, await nextReleaseLayout(scan, ''));
      out.push.apply(out, await hotfixLayout(scan));
      out.push.apply(out, await alertLocationLayout(scan, ''));
      out.push.apply(out, await patchBoundaryLayout(scan, ''));
      out.push.apply(out, await releaseReviewLayout(scan, '', auditStage));
      try { out.push.apply(out, await rankBirdLayout(scan, prepareRankBirdReview, '', auditStage, preparePersonalFixture)); }
      catch(error) { out.push({label:'F1528 observed bird history',fixtureError:String(error.stack || error)}); }
      try {
        var aggregateApp = window.__app;
        aggregateApp.setActiveReport('lower48');
        aggregateApp.showSection('sec-surgeBtn',{load:false});
        aggregateApp.renderSurge([], [], [], [], [], {
          observations:'ok', favorites:'notApplicable', mega:'unavailable',
          leaderboard:'unavailable', hotspots:'unavailable', mass:'unavailable',
          ppte:'unavailable', birdcast:'unavailable', foy:'unavailable'
        });
        if (!document.querySelector('[data-birdgen-local-coverage]')) {
          throw new Error('F1403 empty aggregate feed lost its visible coverage');
        }
        out.push(scan('(F1403 production aggregate local coverage)'));
      } catch (error) {
        out.push({label:'F1403 aggregate local coverage',fixtureError:String(error)});
      }
    }
    // The actual loader retires section work; manual legacy fixtures run first.
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await settingsLocationsLayout(scan,'')); }
      catch(error) { out.push({label:'F1594 compact Settings',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await homeHereLayout(scan,'')); }
      catch(error) { out.push({label:'F1595 Home Here',fixtureError:String(error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await checklistObserverLayout(scan)); }
      catch(error) { out.push({label:'F1591 checklist observers',fixtureError:String(error.stack || error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await nearbyLoadingLayout(scan,preparePersonalFixture,auditStage)); }
      catch(error) { out.push({label:'F1566 Nearby loading',fixtureError:String(error.stack || error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await vnextControlsLayout(scan,preparePersonalFixture)); }
      catch(error) { out.push({label:'vNext controls',fixtureError:String(error.stack || error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await todayLoadingLayout(scan,preparePersonalFixture,auditStage)); }
      catch(error) { out.push({label:'F1562 Today loading',fixtureError:String(error.stack || error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await retainedWriterLayout(scan,preparePersonalFixture,auditStage)); }
      catch(error) { out.push({label:'F1567 retained writer',fixtureError:String(error.stack || error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await candidateAlertsLayout(scan,preparePersonalFixture)); }
      catch(error) { out.push({label:'F1569-F1575 candidate alerts',fixtureError:String(error.stack || error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await submenuBrandLayout(scan)); }
      catch(error) { out.push({label:'F1583 submenu bird',fixtureError:String(error.stack || error)}); }
    }
    if (!out.some(function (result) { return result.fixtureError; })) {
      try { out.push(...await birdGenRenderLayout(scan, ${withFixtureClock.toString()})); }
      catch(error) { out.push({label:'F1578-F1582 Bird Gen region/rendering',fixtureError:String(error.stack || error)}); }
    }
    }
    try {
      var x = new XMLHttpRequest();
      x.open('POST', '/__audit', true);
      x.setRequestHeader('Content-Type', 'text/plain');
      x.send(JSON.stringify(out));
    } catch (e) {}
  }
  var failed = false;
  function auditStage(stage) {
    var request = new XMLHttpRequest();
    request.open('POST', '/__audit-stage', true);
    request.send(stage);
  }
  function scriptFailure(message) {
    if (failed) return;
    failed = true;
    finish([{label:'(audit script failure)',fixtureError:String(message)}]);
  }
  window.addEventListener('error', function (event) {
    scriptFailure(event.error && event.error.stack || event.message + ' at ' + event.lineno + ':' + event.colno);
  });
  window.addEventListener('unhandledrejection', function (event) {
    scriptFailure(event.reason && (event.reason.stack || event.reason.message) || event.reason);
  });
  document.addEventListener('DOMContentLoaded', function () { auditStage('DOMContentLoaded'); });
  window.addEventListener('load', function () {
    auditStage('window loaded');
    setTimeout(run, 700);
  });
})();
</script>`;

let onReport = null;
let auditStage = '';
const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/__audit-diagnostics') {
    let body = '';
    req.on('data', (data) => { body += data; });
    req.on('end', () => {
      console.error('audit diagnostics: ' + body);
      res.writeHead(204); res.end();
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/__audit-stage') {
    let body = '';
    req.on('data', (data) => { body += data; });
    req.on('end', () => {
      auditStage = body;
      res.writeHead(204); res.end();
      if (process.env.AUDIT_DIAGNOSTICS) console.error('audit stage: ' + body);
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/__audit') {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      res.writeHead(204); res.end();
      if (onReport) onReport(JSON.parse(body));
    });
    return;
  }
  // The app is measured inside an iframe of an EXACT css width. Relying on
  // --window-size gave a 485px viewport on this machine, because Windows
  // display scaling sits between the flag and the layout viewport - so the
  // "390px" sweep was never actually 390px.
  if (req.url === '/' || req.url.indexOf('/__harness') === 0) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#333}'
      + 'iframe{width:' + WIDTH + 'px;height:' + HEIGHT + 'px;border:0;display:block}</style>'
      + '<iframe src="/index.html"></iframe>');
    return;
  }
  let rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '') || 'index.html';
  const file = path.join(WWW, rel);
  if (!file.startsWith(WWW) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); res.end('nope'); return;
  }
  const ext = path.extname(file).toLowerCase();
  if (ext === '.html') {
    let html = fs.readFileSync(file, 'utf8');
    html = html.replace(/<head(\s[^>]*)?>/i,
      (m) => m + BOOTSTRAP.replace('__PROFILE__', PROFILE));
    html = html.replace(/<\/body>/i, AUDIT + '</body>');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  const buildArgs = (profile) => [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--user-data-dir=' + profile,
    '--window-size=' + (WIDTH + 420) + ',' + (HEIGHT + 120),
    '--force-device-scale-factor=1',
    'http://127.0.0.1:' + port + '/__harness',
  ];
  let profile = null;
  let ch = null;
  let timer = null;
  let attempt = 0;
  const cleanupFailures = [];
  // Temporary owner-approved exception: keep enabled until F1242 has a verified fix.
  const F1242_WARN_VERIFIED_TRANSIENT_WINDOWS_CLEANUP = true;

  const windowsOwnedInventory = () => {
    const escaped = profile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = '(?:^|\\s)"?--user-data-dir="?' + escaped + '"?(?=\\s|$)';
    return "$ErrorActionPreference='Stop'; $pattern='" + pattern.replace(/'/g, "''") + "'; "
      + "function Test-LivePid([int]$ownedPid) { "
      + "try { return -not (Get-Process -Id $ownedPid -ErrorAction Stop).HasExited } "
      + "catch { if ($_.FullyQualifiedErrorId -like 'NoProcessFoundForGivenId,*') { return $false }; throw } }; "
      + "$owned = @(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" "
      + "-ErrorAction Stop | Where-Object { $_.CommandLine -match $pattern } | "
      + "Where-Object { Test-LivePid $_.ProcessId }); ";
  };

  // ---- KILL THE TREE, NOT THE PARENT ------------------------------------
  //
  // MEASURED 2026-08-26: `ch.kill()` kills the parent Chrome and nothing else.
  // Chrome forks a renderer, a GPU process and helpers — **8 live processes
  // per run** on this box — and they outlive the parent while holding open
  // file handles inside `--user-data-dir`. So the rmSync below failed, every
  // time, silently into an empty catch. By the time anyone looked there were
  // **99 orphaned Chromes and 492 stale `bc-audit-*` profiles** in $TMP.
  //
  // THAT is the flake the timeout comment further down has been chasing. The
  // orphans load the machine, so a LATER width in the six-run chain boots
  // slowly and trips the budget — which is exactly why the failure point
  // MOVES (the 5th width on one run, the 3rd on the next) and why the same
  // width always passes standalone. Raising 120s → 240s treated the symptom.
  // No clock is large enough to outrun an unbounded leak.
  // ⚠️ `taskkill /pid … /T` IS NOT ENOUGH, measured: it killed the parent and
  // left **14 Chromes alive**. Chrome's launcher process exits as soon as it
  // has spawned the real browser, so by the time we kill, `ch.pid` is already
  // dead and its children have been re-parented — there is no tree left to
  // walk. The only durable handle on them is the one thing unique to this run:
  // its own `--user-data-dir`. Matching on that is precise by construction —
  // it can never touch the user's own browser, which is why this does not
  // kill by process NAME.
  const killTree = () => {
    let verified = true;
    try {
      if (process.platform === 'win32') {
        const result = spawnSync('taskkill', ['/pid', String(ch.pid), '/T', '/F'],
                  { stdio: 'pipe', timeout: TIMEOUT_MS });
        if (result.error || result.status === null) {
          verified = false;
          cleanupFailures.push({helper:'PID tree',status:result.status,
            error:result.error && result.error.message,stderr:String(result.stderr || '').slice(0,2000)});
        }
      } else {
        process.kill(-ch.pid, 'SIGKILL');
      }
    } catch (e) { /* already gone */ }
    try { ch.kill('SIGKILL'); } catch (e) { /* already gone */ }
    // ...then anything still carrying THIS run's profile.
    try {
      if (process.platform === 'win32') {
        const result = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
          "$cleanupWatch=[Diagnostics.Stopwatch]::StartNew(); " + windowsOwnedInventory()
          // A newly observed owner must be drained without restarting the helper budget.
          + "while ($owned.Count -and $cleanupWatch.ElapsedMilliseconds -lt " + TIMEOUT_MS + ") { "
          + "$owned | ForEach-Object { $ownedPid=$_.ProcessId; $ownedProcess=$null; "
          + "try { $ownedProcess=Get-Process -Id $ownedPid -ErrorAction Stop; "
          + "$null=$ownedProcess.Handle; Stop-Process -Id $ownedPid -Force -ErrorAction Stop } "
          + "catch { if (Test-LivePid $ownedPid) { throw }; $ownedProcess=$null }; "
          + "if ($null -ne $ownedProcess) { $remaining=" + TIMEOUT_MS + "-$cleanupWatch.ElapsedMilliseconds; "
          + "if ($remaining -le 0 -or -not $ownedProcess.WaitForExit([int]$remaining)) { "
          + "throw ('Owned process exit exceeded cleanup budget: '+$ownedPid) } } }; "
          + windowsOwnedInventory() + "}; if ($owned.Count) { "
          + "$owned | ForEach-Object { Write-Output ('SURVIVING_OWNED_PID=' + $_.ProcessId) }; exit 1 }"],
          { stdio: 'pipe', timeout: TIMEOUT_MS });
        if (result.error || result.status !== 0) {
          verified = false;
          cleanupFailures.push({helper:'owned profile',status:result.status,
            error:result.error && result.error.message,
            stdout:String(result.stdout || '').slice(0,2000),stderr:String(result.stderr || '').slice(0,2000)});
        }
      } else {
        const result = spawnSync('pkill', ['-9', '-f', path.basename(profile)],
                  { stdio: 'pipe', timeout: TIMEOUT_MS });
        if (result.error || ![0, 1].includes(result.status)) {
          verified = false;
          cleanupFailures.push({helper:'owned profile',status:result.status,
            error:result.error && result.error.message,stderr:String(result.stderr || '').slice(0,2000)});
        }
      }
    } catch (e) { verified = false; cleanupFailures.push({helper:'owned profile',error:e.message}); }
    return verified;
  };

  // Windows releases the handles a moment AFTER the tree dies, so one attempt
  // is a coin flip. Returns whether the directory is actually gone, because a
  // cleanup that reports nothing is how 492 of them accumulated unnoticed.
  const removeProfile = () => {
    let failure;
    const wait = (ms) => {
      const until = Date.now() + ms;
      while (Date.now() < until) { /* deliberate: no async left at exit */ }
    };
    for (let i = 0; i < 50; i++) {
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { failure = e; }
      if (!fs.existsSync(profile)) return true;
      wait(200);
    }
    if (!fs.existsSync(profile)) return true;
    cleanupFailures.push({helper:'profile removal',error:failure && failure.message});
    return false;
  };

  const warnVerifiedTransientWindowsCleanup = () => {
    if (!F1242_WARN_VERIFIED_TRANSIENT_WINDOWS_CLEANUP || process.platform !== 'win32'
        || cleanupFailures.length !== 1) return false;
    const failure = cleanupFailures[0];
    if (failure.helper !== 'owned profile' || failure.status !== 1 || failure.error
        || String(failure.stderr || '').trim()
        || !String(failure.stdout || '').trim().split(/\r?\n/)
          .every(line => /^SURVIVING_OWNED_PID=[1-9]\d*$/.test(line))) return false;
    try {
      // Re-observe the same ownership scope without issuing another termination.
      const result = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
        windowsOwnedInventory() + "if ($owned.Count) { "
        + "$owned | ForEach-Object { Write-Output ('SURVIVING_OWNED_PID=' + $_.ProcessId) }; exit 1 }; "
        + "Write-Output 'OWNED_PROFILE_CLEAR'"],
        { stdio: 'pipe', timeout: TIMEOUT_MS });
      const profilePresent = fs.existsSync(profile);
      if (result.error || result.status !== 0 || profilePresent
          || String(result.stderr || '').trim()
          || String(result.stdout || '').trim() !== 'OWNED_PROFILE_CLEAR') {
        cleanupFailures.push({helper:'final owned profile inventory',status:result.status,
          error:result.error && result.error.message,profilePresent,
          stdout:String(result.stdout || '').slice(0,2000),stderr:String(result.stderr || '').slice(0,2000)});
        return false;
      }
    } catch (e) {
      cleanupFailures.push({helper:'final owned profile inventory',error:e.message});
      return false;
    }
    console.warn('AUDIT CLEANUP WARNING [F1242]: initial Windows survivor report; '
      + 'final owned-process inventory is clear and profile is absent. '
      + JSON.stringify({profile,initial:failure}));
    cleanupFailures.length = 0;
    return true;
  };

  const teardown = () => {
    if (!ch) return true;
    let verified = killTree();
    const gone = removeProfile();
    if (!verified && gone) verified = warnVerifiedTransientWindowsCleanup();
    if (!gone) {
      console.error('LEAK: ' + profile + ' survived; browser cleanup was not verified.');
    }
    ch = null;
    return verified && gone;
  };

  const cleanupOrFail = () => {
    if (!teardown()) {
      console.error('AUDIT INFRASTRUCTURE FAILURE: browser cleanup could not be verified. '
        + JSON.stringify({profile:profile,failures:cleanupFailures}));
      server.close();
      process.exit(3);
    }
  };

  // ---- A HUNG LAUNCH IS RETRIED, NOT SCORED AS A LAYOUT FAILURE ----------
  //
  // MEASURED 2026-08-26, after the leak above was fixed and verified at zero
  // orphans: the chain STILL failed once in six, and the width that failed
  // moved between runs. Timed back to back, 402 then 430 each finish in
  // **23 s** — against a 240 s budget. A 10× blow-up is not slowness, it is an
  // occasional hung Chrome start, roughly 1 launch in 30.
  //
  // The previous response to this was to raise the clock, 120 s → 240 s. That
  // is the wrong lever twice over: it cannot fix a hang (no clock is long
  // enough), and it makes a real failure take four minutes to report. What a
  // hang needs is another attempt.
  //
  // So the budget comes DOWN to 120 s — still 5× the measured 23 s — and a
  // timeout relaunches instead of failing. Only after three hung starts is it
  // called a failure, which it then genuinely is.
  const TIMEOUT_MS = +(process.env.AUDIT_TIMEOUT_MS || 120000);
  const MAX_ATTEMPTS = +(process.env.AUDIT_ATTEMPTS || 3);
  if (!Number.isSafeInteger(TIMEOUT_MS) || TIMEOUT_MS <= 0 || TIMEOUT_MS > 2147483647) {
    console.error('Invalid AUDIT_TIMEOUT_MS: expected positive timer-range milliseconds.');
    server.close();
    process.exit(2);
  }

  const launch = () => {
    attempt++;
    auditStage = '';
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-audit-'));
    ch = spawn(CHROME, buildArgs(profile), {
      stdio: 'ignore',
      // POSIX needs its own process GROUP so the whole tree can be signalled.
      // On Windows the tree is killed by pid, then by profile, below.
      detached: process.platform !== 'win32',
    });
    timer = setTimeout(onTimeout, TIMEOUT_MS);
  };

  const onTimeout = (finishing = false) => {
    if (auditStage) {
      // Six full profiles took 137-138s each on run 53102581489; 150s
      // expired after F1567 on 53149916490. Allow one more fixed window.
      if (!finishing && !process.env.AUDIT_TIMEOUT_MS && !process.env.AUDIT_FOCUS) {
        timer = setTimeout(onTimeout, TIMEOUT_MS, true);
        return;
      }
      done([{label:'(audit timeout)',fixtureError:'Audit stalled after ' + auditStage}]);
      return;
    }
    cleanupOrFail();
    if (attempt < MAX_ATTEMPTS) {
      console.error('audit did not report in ' + Math.round(TIMEOUT_MS / 1000)
        + 's — browser progress unavailable; relaunching (attempt ' + (attempt + 1)
        + ' of ' + MAX_ATTEMPTS + ')');
      launch();
      return;
    }
    console.error('audit never reported after ' + MAX_ATTEMPTS
      + ' attempts (page did not run)');
    server.close();
    process.exit(3);
  };

  const done = (report) => {
    clearTimeout(timer);
    cleanupOrFail();
    server.close();
    if (!report) { console.error('audit never reported (page did not run)'); process.exit(3); }
    let bad = 0;
    if (!process.env.AUDIT_FOCUS && (!report.some(r=>r.spuhReportEntries===2)
        || !report.some(r=>r.spuhScanWidth>0)
        || !report.some(r=>r.vnextControls&&r.vnextControls.pins===12)
        || !report.some(r=>r.statewideNearby) || !report.some(r=>r.recentUnseenPages))) {
      console.log('   vNext FIXTURE missing actual spuh report or indexed richness controls');
      bad++;
    }
    if (process.env.AUDIT_FOCUS === 'pro-history') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===3 && report.every(r=>r.proHistory && !r.fixtureError
        && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'debug-capture') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===1 && report.every(r=>r.debugCapture && !r.fixtureError
        && !r.debugErrors.length && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'recent-checklists') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===1 && report.every(r=>r.recentChecklistLocations
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'setup-acquisition') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===8 && report.every(r=>r.setupAcquisition
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'nearby-loading') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===8 && report.every(r=>r.nearbyLoading
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'vnext-controls') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===9 && report.some(r=>r.spuhScanWidth>0)
        && report.some(r=>r.spuhDirectChildren) && report.some(r=>r.recentUnseenPages)
        && report.some(r=>r.statewideNearby) && report.some(r=>r.spuhReportEntries===2)
        && report.some(r=>r.vnextControls&&r.vnextControls.pins===12)
        && report.every(r=>!r.fixtureError&&r.over<=.5&&r.docScrollW<=WIDTH+.5
          && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length))?0:1);
    }
    if (process.env.AUDIT_FOCUS === 'checklist-observers') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===6 && report.every(r=>r.checklistObservers
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'retained-writer') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===1 && report.every(r=>r.retainedWriter
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'today-loading') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===1 && report.every(r=>r.todayLoadingGeometry
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'patches-forward') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===5 && report.some(r=>r.forwardPatchGeometry?.continuousRow)
        && report.some(r=>r.birdImageLifecycle?.fullDecoded && r.birdImageLifecycle?.recentDecoded)
        && report.some(r=>r.personalAction?.wrapped && r.personalAction?.afterWatch)
        && report.every(r=>(r.forwardPatchGeometry || r.birdImageLifecycle || r.personalAction)
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'current-release') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===19 && report.some(r=>r.todayInfoGeometry) && report.some(r=>r.yearReadability)
        && ['patchBtn','iconicBtn'].every(consumer=>report.some(r=>r.localPatchGeometry?.consumer===consumer))
        && ['recentBtn','cklBtn','convoyBtn'].every(consumer=>report.some(r=>r.localChecklistGeometry?.consumer===consumer))
        && ['coldBtn','hotBtn'].every(consumer=>report.some(r=>r.localHistoryGeometry?.consumer===consumer))
        && ['loading','complete'].every(state=>report.some(r=>r.localCountyGeometry?.state===state))
        && report.some(r=>r.regionScorecard) && report.some(r=>r.scorecardFamilyGeometry)
        && ['year','alltime','rolling','recent','alltime-unavailable'].every(period=>
          report.some(r=>r.scorecardPeriodGeometry?.period===period))
        && report.some(r=>r.scopedParticipantTotals) && report.every(r=>!r.fixtureError
          && r.over<=.5 && r.docScrollW<=WIDTH+.5
          && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'cold-patches') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===2 && report.some(r=>r.coldPatchGeometry)
        && report.some(r=>r.coldOriginGeometry) && report.every(r=>
        !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'rank-birds') {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.length === 2 && report.every(r => r.rankBirdHistory
        && !r.fixtureError && r.over <= .5 && r.docScrollW <= WIDTH + .5
        && !['clipped','midword','small','crushed'].some(k => (r[k] || []).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'candidate-alerts') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===12 && report.some(r=>r.candidateAlerts?.feature==='F1184')
        && report.some(r=>r.candidateAlerts?.manualCopy===true)
        && report.some(r=>r.label==='F1641 Recent species-type highlights') && report.every(r=>r.candidateAlerts
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['clipped','midword','small','crushed'].some(k=>(r[k]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'submenu-brand') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===3 && report.every(r=>r.submenuBrand
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['clipped','midword','small','crushed'].some(k=>(r[k]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'bird-gen-render') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===16 && report.filter(r=>r.birdGenRender && r.birdGenRender.megaPatch).length===2
        && report.every(r=>(r.birdGenRender || r.birdGenRegion || r.birdGenLoading || r.birdGenCascade)
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['clipped','midword','small','crushed'].some(k=>(r[k]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'top100-sync') {
      console.log('F1493_REQUIRED_FIXTURES=' + report.filter(r=>r.rankCountSync).length + '/4');
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===4 && report.every(r=>r.rankCountSync
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['clipped','midword','small','crushed'].some(k=>(r[k]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'bird-reports') {
      console.log(JSON.stringify(report.map(r=>({label:r.label,fixtureError:r.fixtureError,
        over:r.over,docScrollW:r.docScrollW,reading:r.birdReportReading,commonTable:r.commonTableGeometry,
        items:r.items,clipped:r.clipped,midword:r.midword,small:r.small,crushed:r.crushed})),null,2));
      process.exit(report.length===(process.env.AUDIT_COMPOSE_APPROVED==='1'?9:5)
        && (process.env.AUDIT_COMPOSE_APPROVED!=='1'||report.some(r=>r.approvedRelease))
        && report.some(r=>r.birdReportReading)
        && report.every(r=>!r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
          && !['clipped','midword','small','crushed'].some(k=>(r[k]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'release-review') {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.length===5 && report.every(r=>r.releaseReviewGeometry
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !(r.items||[]).length && !(r.small||[]).length) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'alert-locations') {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.length===2 && report.every(r=>r.alertLocationGeometry
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'patch-boundaries') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===10 && report.every(r=>r.patchBoundaryGeometry
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'home-here') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===1 && report.every(r=>r.homeHereGeometry
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'settings-locations') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===4 && report.every(r=>r.settingsLocationsGeometry
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'saved-locations') {
      console.log(JSON.stringify(report,null,2));
      process.exit(report.length===12 && report.every(r=>r.savedLocationGeometry
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
        && !['items','small','clipped','midword','crushed'].some(key=>(r[key]||[]).length)) ? 0 : 1);
    }
    if (['next-release','scope-headers'].includes(process.env.AUDIT_FOCUS)) {
      console.log(JSON.stringify(report.map(r=>({label:r.label,nextReleaseGeometry:r.nextReleaseGeometry,
        fixtureError:r.fixtureError,over:r.over,docScrollW:r.docScrollW,items:r.items})),null,2));
      process.exit(report.length===(process.env.AUDIT_FOCUS==='scope-headers'?1:6) && report.every(r=>r.nextReleaseGeometry
        && !r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'hotfix') {
      console.log(JSON.stringify(report.map(r=>({label:r.label,hotfixGeometry:r.hotfixGeometry,
        fixtureError:r.fixtureError,over:r.over,docScrollW:r.docScrollW})), null, 2));
      process.exit(report.length===10
        && report.some(r=>r.label.startsWith('F1555 ') && r.hotfixGeometry
          && r.hotfixGeometry.measurements.length===6
          && r.hotfixGeometry.submenus.length===24 && r.hotfixGeometry.dialogs.length===6
          && r.hotfixGeometry.resizeObserverDeliveryErrors===0)
        && report.some(r=>r.hotfixGeometry && r.hotfixGeometry.focusPreserved
          && r.hotfixGeometry.feedback)
        && report.some(r=>r.hotfixGeometry && r.hotfixGeometry.cards===40
          && r.hotfixGeometry.zoomResponded)
        && report.every(r=>r.hotfixGeometry && !r.fixtureError
        && r.over<=.5 && r.docScrollW<=WIDTH+.5) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'rank-climb') {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.length === 8 && report.filter(r=>r.rankClimbGeometry).length===6
        && report.filter(r=>r.cachedRankGeometry).length===2
        && report.every(r => (r.rankClimbGeometry || r.cachedRankGeometry)
        && !r.fixtureError && r.over <= .5 && r.docScrollW <= WIDTH + .5) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'maps') {
      console.log(JSON.stringify(report.map(r=>({label:r.label,mapGeometry:r.mapGeometry,
        findConfirmationGeometry:r.findConfirmationGeometry,viewportProof:r.viewportProof,
        fixtureError:r.fixtureError,over:r.over,docScrollW:r.docScrollW,items:r.items})),null,2));
      process.exit(report.length===3 && report.some(r=>r.mapGeometry)
        && report.some(r=>r.findConfirmationGeometry) && report.some(r=>r.viewportProof)
        && report.every(r=>!r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
          && !['items','small','clipped','midword','crushed'].some(k=>(r[k]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'forward') {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.length === 3 && report.every(r => r.forwardGeometry
        && !r.fixtureError && r.over <= .5 && r.docScrollW <= WIDTH + .5) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'ticks') {
      console.log(JSON.stringify(report,null,2));
      const compact=report.find(r=>r.tickPhoto!=null), expanded=report.find(r=>r.tickContributors);
      const count=report.find(r=>r.tickRankOrder!=null);
      process.exit(report.length===3 && compact && compact.tickPhoto>0
        && Math.abs(compact.tickPhoto-compact.tickSharedPhoto)<=.5
        && expanded && expanded.tickContributors.open && expanded.tickContributors.visibleRows
        && expanded.tickContributors.ranks==='120,2' && expanded.tickContributors.total==='2'
        && count && count.tickRankOrder==='2,120' && count.tickRosterOpen
        && count.tickMetric==='count' && count.tickSettingsReceipt
        && report.every(r=>!r.fixtureError && r.over<=.5 && r.docScrollW<=WIDTH+.5
          && !['items','small','clipped','midword','crushed'].some(k=>(r[k]||[]).length)) ? 0 : 1);
    }
    if (process.env.AUDIT_FOCUS === 'logout') {
      console.log(JSON.stringify(report));
      const valid=report.length===1 && report[0].logoutReload===true && !report[0].fixtureError;
      process.exit(valid?0:1);
    }
    if (process.env.AUDIT_FOCUS === 'batch') {
      const failures = report.filter(r => r.fixtureError || r.over > .5 || r.docScrollW > WIDTH + .5);
      console.log(JSON.stringify(report.map(r => ({label:r.label,over:r.over,
        geometry:r.batchGeometry,category:r.batchCategory,fixtureError:r.fixtureError,
        items:r.items,clipped:r.clipped,midword:r.midword})), null, 2));
      if (!report.some(r => r.batchGeometry) || report.filter(r => r.batchCategory).length !== 4
          || failures.length) process.exit(1);
      process.exit(0);
    }
    for (const surface of ['setup','main']) {
      for (const state of ['pending','fallback','saved']) {
        if (!report.some(r => r.setupAcquisition
            && r.setupAcquisition.surface === surface && r.setupAcquisition.state === state)) {
          bad++;
          console.log('   F1067/F1068 FIXTURE missing ' + surface + ' ' + state);
        }
      }
      for (const state of ['Home choices','Home candidate','Home region confirmation',
        'Home manual choices','Settings Home candidate']) {
        if (!report.some(r => r.homeApprovalGeometry && r.homeApprovalGeometry.state === state)) {
          bad++;
          console.log('   F1079/F1080 FIXTURE missing ' + state);
        }
      }
    }
    if (!report.some(r => r.mapGeometry)) {
      bad++;
      console.log('   F1392-F1395 FIXTURE missing actual maps, attribution and chooser hit-testing');
    }
    if (!report.some((r) => r.approvedRelease)) {
      bad++;
      console.log('   F1040-F1055 FIXTURE missing populated approved-release geometry');
    }
    const refreshHits = report.find((r) => r.refreshHitTargets);
    if (!refreshHits) {
      bad++;
      console.log('   F1140 FIXTURE missing all-menu refresh hit testing');
    } else {
      console.log('   F1140 HIT TARGETS ' + JSON.stringify(refreshHits.refreshHitTargets));
    }
    if (!report.some((r) => r.menuLayout)) {
      bad++;
      console.log('   F985 FIXTURE missing Contents grid geometry');
    }
    if (!report.some((r) => r.compactShortcuts) || !report.some((r) => r.emptyShortcuts)) {
      bad++;
      console.log('   F1036/F1039 FIXTURE missing compact or empty shortcut geometry');
    }
    const twitch = report.find((r) => r.twitchReading);
    if (!twitch) {
      bad++;
      console.log('   F908 FIXTURE missing production Twitches reading coverage');
    } else {
      console.log('   F908 measurements ' + JSON.stringify(twitch.measurements));
    }
    if (!report.some((r) => r.stakeoutReading) || !report.some((r) => r.stakeoutHanging)
        || !report.some((r) => r.nearbyPatch) || report.filter((r) => r.watchTag).length < 3
        || !report.some((r) => r.stakeoutWatchAction)) {
      bad++;
      console.log('   F891/F892/F1421 FIXTURE missing production scroll, Twitch tags or Stakeout watch action');
    }
    if (!report.some((r) => r.birdGenFrame && r.birdGenFrame.visibleShell
        && r.birdGenFrame.noEarlyRequests)) {
      bad++;
      console.log('   F801 FIXTURE missing the visible pre-acquisition Bird Gen frame');
    }
    if (!report.some((r) => /Estimated time remaining for this stage/.test(r.etaFixture || ''))) {
      bad++;
      console.log('   F749 FIXTURE missing a real estimated loader');
    }
    if (!report.some((r) => /Nom francais/.test(r.localeFixture || '')
        && /English fallback/.test(r.localeFixture))) {
      bad++;
      console.log('   F736 FIXTURE missing translated names and labelled fallback');
    }
    if (!report.some((r) => r.label === 'sec-favResults' && r.favoriteMap)) {
      bad++;
      console.log('   F765 FIXTURE missing the rendered Favorite map');
    }
    if (!report.some((r) => r.label === 'sec-nvResults' && r.watchRows > 0)) {
      bad++;
      console.log('   F765 FIXTURE missing rendered Watch list cards');
    }
    console.log('viewport ' + WIDTH + 'px  Display ' + PROFILE
      + ' (' + SCALE + 'x)\n');
    if (report.filter((r) => r.personalHeader).length !== 6) {
      bad++;
      console.log('   F805/F812 FIXTURE missing Current year / All time header geometry');
    }
    if (report.filter((r) => r.ppte).length !== 1 || report.filter((r) => r.alertKey).length !== 1) {
      bad++;
      console.log('   F931/F933 FIXTURE missing PPTE or alert-type key coverage');
    }
    if (report.filter(r => r.personalBackup).length !== 1) {
      bad++;
      console.log('   F1266 FIXTURE missing expanded backup controls');
    }
    if (report.filter(r => r.rankCountSync).length !== 4) {
      bad++;
      console.log('   F1493 FIXTURE missing actual refresh, pull, mismatch or failure geometry');
    }
    if (report.filter(r => r.favoriteSearch && r.favoriteSearch.matches === 1).length !== 1) {
      bad++;
      console.log('   F1286 FIXTURE missing actual successful Favorite search action geometry');
    }
    if (report.filter(r => r.setupKeyboard).length !== 3) {
      bad++;
      console.log('   F1278 FIXTURE missing Home or API-key contracted editing geometry');
    }
    if (report.filter(r => r.setupFavorites && r.setupFavorites.choices >= 2).length !== 1) {
      bad++;
      console.log('   F1280 actual Favorite multiselection geometry fixture is missing');
    }
    if (report.filter(r => r.checklistCodes && r.checklistCodes.count === 2
        && r.checklistCodes.alignmentMutationKilled === true).length !== 1) {
      bad++;
      console.log('   F1281 actual canonical checklist-link geometry fixture is missing');
    }
    if (report.filter(r => r.reportPresentation && r.reportPresentation.menus > 0).length !== 1) {
      bad++;
      console.log('   F1336 F1342-F1349 FIXTURE missing actual shared presentation and submenu geometry');
    }
    if (WIDTH === 402 && Number(SCALE) === 1.2
        && !report.some(r => r.releaseLayout && r.releaseLayout.cardReadabilityMutation === true)) {
      bad++;
      console.log('   F1335 FIXTURE missing the live constrained-title mutation at 402px/120%');
    }
    for (const surface of ['distance', 'rank', 'plan-numeric', 'plan-unknown']) {
      if (report.filter(r => r.queuePresentation === surface).length !== 1) {
        bad++;
        console.log('   F1350-F1352 FIXTURE missing actual ' + surface + ' geometry');
      }
    }
    if (WIDTH === 393 && Number(SCALE) === 1 && !report.some(r => r.queueTouchMutation === true)) {
      bad++;
      console.log('   F1351 FIXTURE missing standard-phone distance-choice mutation');
    }
    if (report.filter(r => r.settingsHelp && r.settingsHelp.complete).length !== 1) {
      bad++;
      console.log('   F1284 organized Settings Info geometry fixture is missing');
    }
    if (report.filter(r => r.mixedSetup).length !== 2
        || !report.some(r => r.mixedSetup && r.mixedSetup.baseline)
        || report.filter(r => r.sourceIcons).length !== 1) {
      bad++;
      console.log('   F1269/F1270/F1271 FIXTURE missing mixed setup or expanded source icons');
    }
    if (report.filter(r => r.batchGeometry).length !== 1
        || ['account','app','backup','advanced'].some(category =>
          report.filter(r => r.batchCategory === category).length !== 1)) {
      bad++;
      console.log('   F1274/F1368 required category and baseline controls are missing');
    }
    report.forEach((r) => {
      if (r.fixtureError) {
        bad++;
        console.log('   REQUIRED FIXTURE FAILED: ' + r.fixtureError);
        return;
      }
      console.log('== ' + r.label + ' == vw ' + r.vw + '  els ' + r.n
        + '  text ' + r.text + '  maxRight ' + r.maxRight
        + '  docScrollW ' + r.docScrollW + '  (' + (+r.over).toFixed(1) + 'px over)');
      if (r.mixedSetup) console.log('   F1331 SETUP GEOMETRY ' + JSON.stringify(r.mixedSetup));
      if (r.previewHeight) console.log('   F1086 PREVIEW HEIGHT ' + JSON.stringify(r.previewHeight));
      if (r.mixedSetup && (r.mixedSetup.count !== r.mixedSetup.finished + ' of '
            + r.mixedSetup.total + ' done.'
          || !/^Est:/.test(r.mixedSetup.estimate)
          || !/Loading|Recovering/.test(r.mixedSetup.activity)
          || r.mixedSetup.width < 44 || r.mixedSetup.height < 44 || r.mixedSetup.right > r.vw + .5)) {
        bad++;
        console.log('   F1269/F1270 mixed progress and continuation geometry failed: ' + JSON.stringify(r.mixedSetup));
      }
      if (r.personalBackup && (r.personalBackup.length < 9 || r.personalBackup.some(control =>
          control.width < 44 || control.height < 44 || control.left < -.5 || control.right > r.vw + .5))) {
        bad++;
        console.log('   F1266 backup controls must retain readable in-viewport touch targets: '
          + JSON.stringify(r.personalBackup));
      }
      if (r.scopeHeader && (r.scopeHeader.region !== r.scopeHeader.expected
          || !r.scopeHeader.homeBeforeScope || !r.scopeHeader.touch || !r.scopeHeader.within)) {
        bad++;
        console.log('   F853 scoped shortcut geometry failed: ' + JSON.stringify(r.scopeHeader));
      }
      if (r.personalHeader) {
        const header = r.personalHeader;
        console.log('   F852/F853 HEADER GEOMETRY ' + JSON.stringify(header));
        if (!header.identityBelowControls || header.nameWidth <= 0 || !header.regionFirst
            || !header.justified || header.nameClipped || !header.fullWidth || !header.compact || !header.fullCounts
            || header.topBorder !== 0
            || header.basis !== (header.mode === 'all' ? 'All' : String(new Date(capturedSeasonAt).getUTCFullYear()))
            || header.region !== header.basis+' US-WA' || !header.homeBeforeScope || Math.abs(header.rowGap) > 1
            || Math.abs(header.spacingSaved - (8+4*(header.gridRows-1))) > 1
            || header.controls.length !== (header.mode === 'unavailable' ? 2 : 3)
            || header.controls.some((control) => control.width < 44 || control.height < 44
              || control.right > r.vw + 0.5 || control.underlined || !control.bold || !control.label)
            || !header.controls.find(control => control.id === 'hdrSpeciesJump').text.endsWith('sp.')
            || !header.controls.find(control => control.id === 'hdrChecklistJump').text.endsWith('cl.')) {
          bad++;
          console.log('   F805/F812 HEADER controls, basis or two-row geometry failed: '
            + JSON.stringify(header));
        }
      }
      if (r.alertKey && (r.alertKey.clipped
            || JSON.stringify(r.alertKey.actual) !== JSON.stringify(r.alertKey.expected))) {
        bad++;
        console.log('   F933 Bird Gen key is missing categories or clips: ' + JSON.stringify(r.alertKey));
      }
      if (r.ppte && (r.ppte.cards !== 1 || r.ppte.species !== 2 || !r.ppte.fullNames
          || r.ppte.rareTags !== 0 || !r.ppte.date || r.ppte.reports !== 'swaspa:2,verfly:3'
          || !r.ppte.distance || r.ppte.composite !== 2 || r.ppte.actions.length !== 3
          || r.ppte.actions.some(action => action.width <= 0 || action.height <= 0
            || action.tabIndex !== 0 || action.underlined || action.wordBroken || action.clipped))) {
        bad++;
        console.log('   F939/F944 PPTE headline, metadata or link geometry failed: ' + JSON.stringify(r.ppte));
      }
      if(r.patchNames){
        console.log('   F865 PATCH NAME FIT '+JSON.stringify(r.patchNames));
        if(r.patchNames.length!==3 || r.patchNames.some(p=>p.required<=p.available && p.lines!==1)){
          bad++;console.log('   F865 patch names wrap before using available width');
        }
      }
        if(r.watchActions){
          console.log('   F1275 WATCH GEOMETRY '+JSON.stringify(r.watchActions));
          if(!r.watchActions.some(action=>action.label==='Add Watch')
              || !r.watchActions.some(action=>action.label==='Remove Watch')
              || r.watchActions.some(action=>action.words.length!==2
                || action.words.some(word=>word.lines!==1 || !word.inside))){
            bad++;console.log('   F1304 Add Watch and Remove Watch must keep whole words inside usable button padding');
          }
          if(JSON.stringify(r.watchThemes)!=='["light","dark"]'
            ||r.watchActions.length!==3 || r.watchActions.some(action=>
            action.primary || !action.belowName || !action.besideMeta || !action.sameFont
            || !action.rightAligned || !action.imageSpans || !action.nameSpans || !action.identifiersBelow || !action.science
            || action.width<44 || action.height<44 || action.right>r.vw+.5
            || action.clipped || action.title.titleClipped
            || action.textAlign!=='center'
            || action.color!=='rgb(0, 0, 0)'
            || action.background!==(action.pressed==='true'?'rgb(213, 94, 0)':'rgb(0, 158, 115)'))){
            bad++;console.log('   F1275 WATCH must sit beside metadata below the full-width name, with the image spanning rows');
          }
        }
        if(r.tickContributors && (!r.tickContributors.open || r.tickContributors.ranks!=='120,2'
            || r.tickContributors.recent!==1 || r.tickContributors.total!=='2'
            || r.tickContributors.tapHeight<44 || !r.tickContributors.visibleRows)){
          bad++;console.log('   F970/F974 expanded contributors lost native disclosure, date order, scoped counts or readable rows');
        }
        if(r.tickRankOrder!=null && (r.tickRankOrder!=='2,120' || !r.tickRosterOpen || r.tickMetric!=='count')){
          bad++;console.log('   F974 Count must show rank-sorted contributors and preserve its opened roster');
        }
        if(r.tickPhoto!=null && (!(r.tickSharedPhoto>0) || Math.abs(r.tickPhoto-r.tickSharedPhoto)>.5)){
          bad++;console.log('   F977 tick photo differs from shared Twitches medium sizing: '
            +r.tickPhoto+' vs '+r.tickSharedPhoto);
        }
        if(r.tickPhoto!=null) console.log('   F868 PHOTO '+r.tickPhoto);
        if(r.tickPrimaryOffset!=null && Math.abs(r.tickPrimaryOffset)>.5){
          bad++;console.log('   F880 recent-birder count must align at the card header top: '+r.tickPrimaryOffset);
        }
        if(r.birdPhoto!=null){
          var expectedPhoto=PROFILE==='high-visibility' ? r.vw-32 : 64*Number(SCALE);
          console.log('   F873 PHOTO '+r.birdPhoto+' RIGHT ICON '+r.rightIcon);
          if((PROFILE!=='high-visibility' && Math.abs(r.birdPhoto-expectedPhoto)>.5)
              || Math.abs(r.rightIcon-56*Number(SCALE))>.5){
            bad++;console.log('   F873 must enlarge the left photo without changing the right icon');
          }
        }
        if(r.brandSize!=null && Math.abs(r.brandSize-24*Number(SCALE))>.5){
          bad++;console.log('   F875 brand title size failed: '+r.brandSize);
        }
        if(r.brandSize!=null) console.log('   F875 BRAND SIZE '+r.brandSize);
      if (r.label === '(contents menu)') {
        var menuWarnings = r.menuWarnings || [];
        if (menuWarnings.length !== 1 || menuWarnings.some(function (warning) {
          return warning.subtitle !== (warning.at === 'surgeBtn' ? 'Talk and news' : 'Hotspot excursions')
            || warning.title !== (warning.at === 'surgeBtn' ? 'Bird Gen' : 'Day trip patches')
            || warning.warning || !warning.withinTile
            || !warning.withinViewportWidth;
        })) {
          bad++;
          console.log('   LOADING WARNING LAYOUT  ' + JSON.stringify(menuWarnings));
        }
      }
      if (r.label === 'sec-favResults') {
        console.log('   FAVORITE MAP  ' + JSON.stringify(r.favoriteMap));
        if (!r.favoriteMap || !(r.favoriteMap.width > 0)
            || !(r.favoriteMap.height >= r.favoriteMap.width / 2) || r.favoriteMap.pins < 2
            || r.favoriteMap.controls.length !== 2 || r.favoriteMap.controls.some((control) =>
              !control.inHeader || !control.betweenNameAndDistance || !control.distanceRight
                || !control.distanceAligned || !control.nameReadable || !control.exactPatch
                || !control.touchTarget || !control.compactVisible || !control.noVerticalPadding
                || !control.photoMatchesSharedSmall || !control.noSpeciesRemoval)) {
          bad++;
          console.log('   F795 FAVORITE LAYOUT CONTRACT FAILED  ' + JSON.stringify(r.favoriteMap));
        }
        console.log('   FAVORITE HEADER HEIGHTS  ' + JSON.stringify(r.favoriteHeaders));
        if (!r.favoriteHeaders.length || r.favoriteHeaders.some((header) =>
          !header.distanceInHeader || !header.removalInHeader
            || !header.namesFit || r.populatedFixture && !header.birdRows)) {
          bad++;
          console.log('   FAVORITE HEADER CONTENT FAILED  ' + JSON.stringify(r.favoriteHeaders));
        }
        if (r.favoriteHeaders.some((header) => !header.removalOnly)) {
          bad++;
          console.log('   FAVORITE REMOVAL FOOTER INCORRECT  ' + JSON.stringify(r.favoriteHeaders));
        }
        if (r.populatedFixture && r.favoriteHeaders.some((header) =>
          !header.spacing || ['headerToFacts', 'factsToBird', 'birdToEnd'].some((gap) =>
            header.spacing.favorite[gap] > header.spacing.shared[gap] + 0.5)
            || header.spacing.favorite.rowPadding !== header.spacing.shared.rowPadding)) {
          bad++;
          console.log('   FAVORITE EXTRA SPACING  ' + JSON.stringify(r.favoriteHeaders));
        }
      }
      if (r.label === 'sec-nvResults') {
        console.log('   WATCH NAME WIDTHS  ' + JSON.stringify(r.watchNames));
        if (!r.watchNames.length || r.watchNames.some((name) => name.width + 0.5 < name.required)) {
          bad++;
          console.log('   WATCH NAME CLIPPED  ' + JSON.stringify(r.watchNames));
        }
        console.log('   WATCH PHOTO SIZES  ' + JSON.stringify(r.watchPhotos));
        if (!r.watchPhotos.length || r.watchPhotos.some((photo) =>
          Math.abs(photo.width - photo.maximum) > 0.5 || Math.abs(photo.height - photo.maximum) > 0.5
            || !photo.topAligned || !photo.usableRemove)) {
          bad++;
          console.log('   WATCH PHOTO OVERSIZED  ' + JSON.stringify(r.watchPhotos));
        }
      }
      if (r.label === 'sec-favResults' || r.label === 'sec-nvResults') {
        if (r.savedSearch.length !== 2 || r.savedSearch.some((search) =>
          (search.favorite ? !search.inputOwnRow || !search.closeHidden
              && (!search.actionsSameRow || search.closeWidth < 44 || search.closeHeight < 44 || search.closeRight > r.vw)
            : !search.sameLine || !search.afterInput) || search.inputWidth <= 0
            || search.right > r.vw || search.width < 44 || search.height < 44)) {
          bad++;
          console.log('   SAVED SEARCH WRAPPED  ' + JSON.stringify(r.savedSearch));
        }
      }
      if (r.label === 'sec-surgeBtn' || r.label === 'sec-bcBody') {
        console.log('   MIGRATION WORD FIT  ' + JSON.stringify(r.migrationWords));
        if (!r.migrationWords.length || r.migrationWords.some((word) =>
          word.lines !== 1 || word.required > word.width + 0.5)
            || r.label === 'sec-surgeBtn' && !r.migrationWords.some((word) => word.text === 'HIGH')) {
          bad++;
          console.log('   MIGRATION WORD CLIPPED  ' + JSON.stringify(r.migrationWords));
        }
        if (r.expectedMigrationWord
            && !r.migrationWords.some((word) => word.text === r.expectedMigrationWord)) {
          bad++;
          console.log('   MIGRATION WORD FIXTURE MISSING  ' + r.expectedMigrationWord);
        }
      }
      // F251. The number in the command and the viewport measured inside the
      // app must be the SAME number. Desktop Chrome's classic scrollbar used
      // to consume 15px, so a run labelled 393px was actually auditing 378px
      // while iOS and the mockup generator use non-consuming overlay/hidden
      // scrollbars. That false width manufactured five mid-word breaks.
      if (r.vw !== WIDTH) {
        bad++;
        console.log('   VIEWPORT MISMATCH  requested ' + WIDTH + 'px but app measured '
          + r.vw + 'px — the harness is not testing the named device width');
      }
      if (r.menuLayout) {
        var menu = r.menuLayout;
        console.log('   F987/F992 MENU GEOMETRY  ' + JSON.stringify(menu));
        if (!menu.fullWidth || !menu.regularTiles || !menu.jargonBetween || !menu.shortcuts || !menu.birdGenNormal || !menu.frosted
            || JSON.stringify(menu.groups) !== JSON.stringify(['Patches - Go birding', 'Bird alerts'])
            || JSON.stringify(menu.order) !== JSON.stringify([
              'destBtn', 'excBtn', 'quickBtn', 'coldBtn', 'hotBtn', 'favResults', 'surgeBtn', 'refreshBtn'
            ])) {
          bad++;
          console.log('   F987/F992 MENU LAYOUT FAILED');
        }
      }
      if (r.recentBirdGen && Object.values(r.recentBirdGen).some(value => !value)) {
        bad++;
        console.log('   F987 RECENT FEED FAILED ' + JSON.stringify(r.recentBirdGen));
      }
      if (r.compactShortcuts) {
        console.log('   F1036 COMPACT SHORTCUTS  ' + JSON.stringify(r.compactShortcuts));
        if (Object.values(r.compactShortcuts.checks).some(value => !value)
          || r.compactShortcuts.tiles.some(tile => Object.values(tile).some(value => !value))) {
          bad++;
          console.log('   F1036 COMPACT SHORTCUTS FAILED');
        }
      }
      if (r.emptyShortcuts) {
        console.log('   F1039 EMPTY SHORTCUTS  ' + JSON.stringify(r.emptyShortcuts));
        if (Object.values(r.emptyShortcuts).some(value => !value)) {
          bad++;
          console.log('   F1039 EMPTY SHORTCUTS FAILED');
        }
      }
      var nameless = r.unnamed || [];
      if (nameless.length) {
        bad++;
        nameless.forEach(function (it) {
          console.log('   NO ACCESSIBLE NAME  saw "' + it.saw + '"  ' + it.sel);
        });
      }
      var squashed = r.crushed || [];
      if (squashed.length) {
        bad++;
        squashed.forEach(function (it) {
          console.log('   CRUSHED LABEL  ' + it.lines + ' lines for ' + it.words
            + ' words  w=' + it.w + '  "' + it.saw + '"  ' + it.sel);
        });
      }
      var cut = r.clipped || [];
      if (cut.length) {
        bad++;
        cut.forEach(function (it) {
          console.log('   LEFT-CLIPPED TEXT  ' + it.cut + 'px lost  text-indent '
            + it.ti + '  padding-left ' + it.pad + '  clipped by ' + it.by
            + '  "' + it.saw + '"  ' + it.sel);
        });
      }
      // F245. A label split in the middle of a word. Reported ALWAYS, but only
      // FATAL for a label that is not on the accepted list — see MIDWORD_KNOWN.
      (r.midword || []).forEach(function (it) {
        var known = MIDWORD_KNOWN.indexOf(it.text) >= 0;
        if (!known) bad++;
        // ⚠️ THE SELECTOR IS PART OF THE REPORT, not an optional extra.
        //
        // Without it this line says a label broke and at what width, and NOT
        // WHERE — so when a 393px render of the main menu showed the same five
        // labels wrapping cleanly at ~155px, there was no way to tell whether
        // the audit was wrong or was measuring a label in a different, narrower
        // place. Two measurements of "the same" label disagreed and neither
        // could be checked against the other. A finding you cannot locate is a
        // finding you cannot act on.
        console.log('   ' + (known ? 'mid-word (known)  ' : 'MID-WORD BREAK    ')
          + '"' + it.text + '"  broke as: ' + it.broke + '  col=' + it.w + 'px'
          + '\n        label ' + it.w + 'px  parent ' + it.pw + 'px  li ' + it.liw
          + 'px  font ' + it.fs + 'px  lines ' + it.lines + '  ' + it.ww
          + '\n        whole words: ' + it.wordRects
          + '\n        inside: ' + it.sibs
          + '\n        at ' + it.sel);
      });
      var tiny = r.small || [];
      if (tiny.length) {
        bad++;
        tiny.forEach(function (it) {
          console.log('   TAP TARGET ' + it.w + 'x' + it.h + ' < 44px  ' + it.sel);
        });
      }
      var controlRows = r.controlRows || [];
      if (controlRows.length) {
        bad++;
        controlRows.forEach(function (it) {
          if (it.kind === 'too-small') {
            console.log('   CODE CONTROL TARGET ' + it.w + 'x' + it.h
              + ' < 44px  #spCodesBtn');
          } else if (it.kind === 'separate-authored-row') {
            console.log('   BIRD SEARCH ROW #spLookup and #spLookupBtn must share '
              + 'the authored field-plus-Go row');
          } else {
            console.log('   BIRD SEARCH ROW center=' + it.center
              + ' differs from field center=' + it.actionCenter
              + '  #spLookup and #spLookupBtn must stay on one line');
          }
        });
      }
      var sharedControls = r.sharedControls || [];
      if (sharedControls.length) {
        bad++;
        sharedControls.forEach(function (it) {
          console.log('   SHARED CONTROL ' + it.issue + '  '
            + it.w + 'x' + it.h + '  ' + it.sel);
        });
      }
      var layout = r.releaseLayout;
      if (r.patchHeader && Object.values(r.patchHeader).some(value => !value)) {
        bad++;
        console.log('   F850 patch header must lead into the toolbar: ' + JSON.stringify(r.patchHeader));
      }
      if (r.label === '(F851 compact Top100)') {
        console.log('   F851 RANK GEOMETRY ' + JSON.stringify(layout && layout.rankColumns));
        if (!layout || !layout.rankColumns || layout.rankColumns.length !== 2
            || layout.rankColumns.some(row => row.reservedWidth > row.contentWidth + 0.5
              || row.decoration !== 'none')) {
          bad++;
          console.log('   F851 rank columns reserve excess space or bird names are underlined');
        }
      }
      if (r.categoryFilter && Object.values(r.categoryFilter).some(value => !value)) {
        bad++;
        console.log('   F849 selected Mass Flock must visibly select and hide other categories: '
          + JSON.stringify(r.categoryFilter));
      }
      if (r.alertEvidence && r.alertEvidence.some(evidence => Object.values(evidence).some(value => !value))) {
        bad++;
        console.log('   F954/F967 facts must match extra evidence; headlines use selective bird/place emphasis and labeled checklists: '
          + JSON.stringify(r.alertEvidence));
      }
      if ((r.label.indexOf('(F1237') === 0 && (r.busyScores || []).length !== 3)
          || (r.busyScores || []).some(score => !score.fits || score.font < score.referenceFont)) {
        bad++;
        console.log('   F1237 BUSY MULTIPLIER CLIPPED OR SMALL ' + JSON.stringify(r.busyScores));
      } else if (r.label.indexOf('(F1237') === 0) {
        console.log('   F1237 BUSY MULTIPLIER GEOMETRY ' + JSON.stringify(r.busyScores));
      }
      if (r.label === 'sec-massBtn') {
        if (!r.flockHeading || !r.flockHeading.fits) {
          bad++;
          console.log('   F1227 HEADER FLOCK GRAPHIC CLIPPED OR SMALL ' + JSON.stringify(r.flockHeading));
        } else console.log('   F1227 HEADER FLOCK GEOMETRY ' + JSON.stringify(r.flockHeading));
      }
      if (r.progress && (!r.progress.visible || r.progress.mode !== 'indeterminate'
          || !r.progress.noPercentage || !r.progress.motion
          || !r.progress.cycleContained || !r.progress.cycleMoves
          || r.progress.fillWidth <= 0 || r.progress.fillWidth >= r.progress.trackWidth)) {
        bad++;
        console.log('   F1230 FALSE COMPLETION GEOMETRY ' + JSON.stringify(r.progress));
      } else if (r.progress) console.log('   F1230 SWEEP CONTAINMENT ' + JSON.stringify(r.progress));
      if (r.hotspotQr) {
        console.log('   F845 HOTSPOT QR GEOMETRY ' + JSON.stringify(r.hotspotQr));
        if (Object.values(r.hotspotQr).some(value => !value)) {
          bad++;
          console.log('   F845 hotspot QR must be right-aligned beside the title');
        }
        if (r.hotspotReadability && r.hotspotReadability.some(card => card.wordBroken || card.titleClipped)) {
          bad++;
          console.log('   HOTSPOT TITLE CRUSHED ' + JSON.stringify(r.hotspotReadability));
        }
      }
      if (r.hotspotFavorite) {
        var hf = r.hotspotFavorite;
        console.log('   F828 FAVORITE GEOMETRY ' + JSON.stringify(hf));
        if (hf.pressed !== String(hf.saved) || !hf.ownRow || !hf.noNavigation
            || hf.favoriteHeight < 44 || hf.favoriteWidth < 44
            || hf.favoriteTop < hf.titleBottom || hf.identityTop < hf.favoriteBottom
            || hf.actionsTop < hf.identityBottom || hf.summaryTop < hf.actionsBottom) {
          bad++;
          console.log('   F828 favorite is not separated below title and above metadata');
        }
      }
      if (r.regionOpening) {
        console.log('   F793 REGION OPENING ' + JSON.stringify(r.regionOpening));
        if (r.regionOpening.scrollTop !== 0
            || r.regionOpening.focus !== 'regionChooserClose'
            || r.regionOpening.headerTop < 16
            || r.regionOpening.currentTop < r.regionOpening.headerTop
            || r.regionOpening.recentTop >= r.regionOpening.viewportHeight) {
          bad++;
          console.log('   F793 current/recent choices are not discoverable at sheet opening');
        }
      }
      if (r.megaControlGeometry) {
        var megaControlGeometry = r.megaControlGeometry;
        console.log('   F791 CONTROL GEOMETRY ' + JSON.stringify(megaControlGeometry));
        if (!megaControlGeometry.insideRarityControls || !megaControlGeometry.beforeSummary
            || !megaControlGeometry.summaryBeforeFilters
            || Math.abs(megaControlGeometry.barHeight - megaControlGeometry.twitchBarHeight) > 0.5
            || Math.abs(megaControlGeometry.summaryGap - megaControlGeometry.twitchSummaryGap) > 0.5
            || megaControlGeometry.marginTop !== megaControlGeometry.twitchMarginTop
            || megaControlGeometry.flexGap !== megaControlGeometry.twitchFlexGap
            || !megaControlGeometry.listSelected) {
          bad++;
          console.log('   F791 Mega List/Group outer spacing differs from Twitches');
        }
      }
      if (r.megaListGeometry) {
        var megaListGeometry = r.megaListGeometry;
        console.log('   F794 MEGA LIST GEOMETRY ' + JSON.stringify(megaListGeometry));
        if (megaListGeometry.length !== 3 || megaListGeometry.some(function (profile) {
          return profile.large !== profile.largeExpected
            || profile.heroCount !== (profile.largeExpected ? profile.reportCount : 0)
            || profile.reportCount !== profile.expectedReportCount
            || !profile.listSelected || !profile.separateReports
            || !profile.identityAndEvidence || !profile.profileSwitchPreserved;
        })) {
          bad++;
          console.log('   F794 Mega List profile/card/state contract failed');
        }
      }
      if (r.twitchListGeometry) {
        var twitchListGeometry = r.twitchListGeometry;
        console.log('   F794 TWITCHES LIST GEOMETRY ' + JSON.stringify(twitchListGeometry));
        if (twitchListGeometry.length !== 3 || twitchListGeometry.some(function (profile) {
          return profile.large !== profile.largeExpected
            || profile.heroCount !== (profile.largeExpected ? profile.reportCount : 0)
            || profile.reportCount !== profile.expectedReportCount
            || !profile.listSelected || !profile.separateReports
            || !profile.identityAndEvidence || !profile.profileSwitchPreserved;
        })) {
          bad++;
          console.log('   F794 Twitches List profile/card/state contract failed');
        }
      }
      if (r.megaGeometry) {
        var megaGeometry = r.megaGeometry;
        console.log('   F790 GEOMETRY ' + JSON.stringify(megaGeometry));
        if (!megaGeometry.large || !megaGeometry.hero || !megaGeometry.fullWidth
            || !megaGeometry.topBar || !megaGeometry.independentMode
            || megaGeometry.groupCount !== 1 || megaGeometry.checklists !== 2) {
          bad++;
          console.log('   F790 shared Mega Group/card/top-bar contract failed');
        }
      }
      if (r.foyGeometry) {
        console.log('   F861 ADAPTIVE CARDS ' + JSON.stringify(r.foyGeometry));
      }
      if (r.twitchGeometry) {
        var geometry = r.twitchGeometry;
        console.log('   F785 F786 GEOMETRY ' + JSON.stringify(geometry));
        if (!geometry.large || !geometry.fullWidth || !geometry.topBar
            || !geometry.cards.length || geometry.cards.some((card) =>
              !(card.birdFont > card.hotspotFont) || !card.metricAligned
              || !card.lowerStatus || card.emptySub || card.gap == null
              || card.gap > 9)) {
          bad++;
          console.log('   F785 F786 grouped hierarchy, metric, spacing or top-bar contract failed');
        }
      }
      if (r.sectionId === 'sec-excBtn') {
        var meta = r.hydratedMetadata;
        if (!meta) {
          bad++;
          console.log('   F740 HYDRATION missing real checklist target metadata');
        } else {
          console.log('   F740 METADATA target=' + meta.targetRight.toFixed(1)
            + ' meta=' + meta.metadataRight.toFixed(1)
            + ' card=' + meta.cardRight.toFixed(1) + ' viewport=' + meta.viewportRight
            + ' white-space=' + meta.whiteSpace);
          if (meta.targetRight > meta.cardRight + 0.5
              || meta.metadataRight > meta.viewportRight + 0.5
              || meta.whiteSpace !== 'normal') {
            bad++;
            console.log('   F740 HYDRATED species/count facts exceed their card or cannot wrap');
          }
        }
      }
      if (layout) {
        var layoutProblems = [];
        if (r.sectionId === 'sec-myYearBody' && (!layout.cardReadability || layout.cardReadability.length !== 3
            || layout.cardReadability.some(card => card.wordBroken || card.titleClipped
              || card.actions.some(action => action.clipped)))) {
          layoutProblems.push('F839 internal card readability: '
            + JSON.stringify(layout.cardReadability));
        }
        if (r.nearbyRows != null && r.nearbyRows !== 11) {
          layoutProblems.push('F857 compact neighborhood lost its eleven source rows');
        }
        if (layout.latestBirdIcons === false) {
          layoutProblems.push('Top 100 bird photos must be square and larger than the compact-list reference');
        }
        if (!layout.reloadInline) layoutProblems.push('reload icon wrapped below heading');
        if (layout.emptyMinHeight > 0.5) {
          layoutProblems.push('empty checklist reserves ' + layout.emptyMinHeight + 'px min-height');
        }
        if (layout.ageLines !== 1
            || layout.ageHeight > layout.ageLineHeight * 1.5) {
          layoutProblems.push('12h ago wrapped');
        }
        if (!layout.metadataWrapped && layout.metadataGap < 2) {
          layoutProblems.push('checklist metadata gap is ' + layout.metadataGap.toFixed(1) + 'px');
        }
        if (layoutProblems.length) {
          bad++;
          console.log('   RELEASE LAYOUT ' + layoutProblems.join(', '));
        }
      }
      if (r.over <= 0.5 && !r.items.length) return;
      bad++;
      r.items.forEach((it) => {
        console.log('   ' + (it.side === 'LEFT' ? '<-' : '+') + it.over + 'px'
          + (it.side === 'LEFT' ? ' PAST LEFT EDGE' : '')
          + '  w=' + it.width + ' left=' + it.left + '  ' + it.sel);
      });
      console.log('');
    });
    if (bad) console.log('\nLayout failures: ' + bad);
    if (!bad) console.log('\nnothing overflows at ' + WIDTH + 'px'
      + (PROFILE === 'standard' ? '' : ', and every tap target clears 44px'));
    process.exit(bad ? 1 : 0);
  };

  onReport = done;
  // The history of this line is worth keeping, because it is a worked example
  // of treating a symptom twice. It began at 120s; it was raised to 240s when
  // F28's section pushed the page from ~4,600 elements to 6,013 and the 430px
  // run — the LAST of six, so the most contended — reported "audit never
  // reported". Measured standalone immediately afterwards: 22.4s. The right
  // conclusion was drawn at the time — *"the budget was never the sweep's
  // duration, it was the contended browser boot"* — and then the wrong lever
  // was pulled anyway, because a bigger clock was the only lever on offer.
  //
  // There were two real causes, and neither was time. A leaked browser tree
  // (see killTree) and an occasional hung Chrome start (see onTimeout). With
  // both addressed the budget could come DOWN to 120s and the check finally
  // means what it says: a failure here is the page, not the machine.
  launch();
});
