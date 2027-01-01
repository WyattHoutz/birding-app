(function (global) {
  'use strict';
  var definitions = [
    ['Waterfowl', ['Waterfowl']],
    ['Gamebirds', ['Grouse, Quail, and Allies']],
    ['Albatrosses / Petrels / Alcids', ['Albatrosses', 'Petrels, Shearwaters, and Diving-Petrels', 'Storm-Petrels', 'Alcids']],
    ['Gulls / Terns / Jaegers', ['Gulls, Terns, and Skimmers', 'Skuas and Jaegers']],
    ['Shorebirds', ['Shorebirds']],
    ['Wading / Marsh birds', ['Herons, Ibis, and Allies', 'Cranes', 'Rails, Gallinules, and Allies']],
    ['Loons / Grebes', ['Loons', 'Grebes']],
    ['Pelicans / Cormorants / Allies', ['Pelicans', 'Cormorants and Anhingas', 'Frigatebirds, Boobies, and Gannets']],
    ['Hawks / Vultures / Falcons', ['Vultures, Hawks, and Allies', 'Falcons and Caracaras']],
    ['Owls', ['Owls']],
    ['Pigeons / Doves', ['Pigeons and Doves']],
    ['Nightjars / Swifts', ['Nightjars', 'Swifts']],
    ['Hummingbirds', ['Hummingbirds']],
    ['Woodpeckers / Kingfishers', ['Woodpeckers', 'Kingfishers']],
    ['Flycatchers', ['Tyrant Flycatchers: Pewees, Kingbirds, and Allies']],
    ['Corvids / Shrikes / Vireos', ['Jays, Magpies, Crows, and Ravens', 'Shrikes', 'Vireos']],
    ['Chickadees / Wrens / Allies', ['Tits, Chickadees, and Titmice', 'Long-tailed Tits and Bushtit', 'Nuthatches', 'Treecreepers', 'Wrens', 'Gnatcatchers', 'Kinglets']],
    ['Swallows / Larks', ['Martins and Swallows', 'Larks']],
    ['Thrushes / Starlings / Allies', ['Thrushes', 'Catbirds, Mockingbirds, and Thrashers', 'Starlings and Mynas', 'Dippers', 'Waxwings']],
    ['Sparrows / Finches / Pipits / Longspurs', ['New World Sparrows', 'Old World Sparrows', 'Finches, Euphonias, and Allies', 'Longspurs and Snow Buntings', 'Wagtails and Pipits']],
    ['Warblers / Chat', ['Wood-Warblers', 'Yellow-breasted Chat']],
    ['Blackbirds / Cardinals / Allies', ['Blackbirds', 'Cardinals, Grosbeaks, and Allies']]
  ];
  var labels = Object.create(null);
  definitions.forEach(function (definition) {
    definition[1].forEach(function (name) { labels[name] = definition[0]; });
  });

  function dayValid(day) {
    var date = new Date(String(day) + 'T12:00:00Z');
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && isFinite(date.getTime())
      && date.toISOString().slice(0, 10) === day;
  }
  function windowRows(rows, asOf, days) {
    if (!dayValid(asOf) || !Number.isInteger(days) || days < 1) throw new Error('Invalid regional date window.');
    var start = new Date(asOf + 'T12:00:00Z');
    start.setUTCDate(start.getUTCDate() - days + 1);
    start = start.toISOString().slice(0, 10);
    return {
      start: start, end: asOf,
      unknown: rows.filter(function (row) { return row.sensitive || !dayValid(row.date); }).length,
      rows: rows.filter(function (row) {
        return !row.sensitive && dayValid(row.date) && row.date >= start && row.date <= asOf;
      })
    };
  }

  // Self-contained because the owned native reader embeds this function.
  function parseAllYears(html, includeUncounted) {
    var out = { valid: false, evidenceComplete: false, declared: 0, rows: [],
      countingBasis: 'native-naturalized-provisional', source: {} };
    var doc;
    try { doc = new DOMParser().parseFromString(String(html || ''), 'text/html'); }
    catch (error) { return out; }
    function clean(node) { return String(node && node.textContent || '').replace(/\s+/g, ' ').trim(); }
    if (!/Bird List/i.test(doc.title) || !doc.querySelector('.BirdList')
        || doc.querySelector('input[type="password"], script#anubis_challenge')
        || /making sure|sign in/i.test(doc.title)) return out;
    var periods = [], orders = [];
    Array.from(doc.querySelectorAll('.BirdList-controls a[aria-current="true"][href]')).forEach(function (anchor) {
      var url;
      try { url = new URL(anchor.getAttribute('href'), 'https://ebird.org'); } catch (error) { return; }
      var path = /^\/region\/([^/]+)\/bird-list\/?$/.exec(url.pathname);
      if (url.origin !== 'https://ebird.org' || !path
          || Array.from(url.searchParams.keys()).some(function (key) { return key !== 'rank'; })
          || url.searchParams.getAll('rank').length > 1
          || url.searchParams.has('rank') && url.searchParams.get('rank') !== 'mrec') return;
      var region;
      try { region = decodeURIComponent(path[1]).toUpperCase(); } catch (error) { return; }
      var text = Array.from(anchor.childNodes).map(clean).filter(Boolean).join(' ');
      var count = /^([\d,]+)\s+All Years$/i.exec(text);
      if (count) periods.push({ region: region, count: Number(count[1].replace(/,/g, '')) });
      if (text === 'Last Observed') orders.push({ region: region, url: url.href });
    });
    if (periods.length !== 1 || orders.length !== 1 || periods[0].region !== orders[0].region) return out;
    var updated = doc.querySelector('.u-lastUpdated[title]');
    var stamp = Date.parse(updated && updated.getAttribute('title'));
    out.source = { region: periods[0].region, kind: 'all-years-last', url: orders[0].url,
      updatedAt: isFinite(stamp) ? new Date(stamp).toISOString() : '' };
    var sections = Array.from(doc.querySelectorAll('section')).filter(function (section) {
      return /^(?:Native and Naturalized|Exotic: Provisional)\s*\([\d,]+\)$/i
        .test(clean(section.querySelector('h2,h3,h4')));
    });
    if (sections.filter(function (section) {
      return /^Native and Naturalized\b/i.test(clean(section.querySelector('h2,h3,h4')));
    }).length !== 1 || sections.length > 2) return out;
    var seen = Object.create(null), valid = true;
    sections.forEach(function (section) {
      var declared = Number(/\(([\d,]+)\)$/.exec(clean(section.querySelector('h2,h3,h4')))[1].replace(/,/g, ''));
      var rows = Array.from(section.querySelectorAll('li.BirdList-list-list-item.countable'));
      out.declared += declared;
      if (rows.length !== declared) valid = false;
      rows.forEach(function (row) {
        var link = row.querySelector('.Obs-species a[href*="/species/"]');
        var match = /\/species\/([a-z0-9]+)(?:[/?#]|$)/i.exec(link && link.getAttribute('href') || '');
        var code = String(row.id || match && match[1] || '').toLowerCase();
        var name = clean(row.querySelector('.Species-common'));
        var sensitive = !!row.querySelector('.Sensitive-badge');
        var time = row.querySelector('.Obs-date time[datetime]');
        var raw = sensitive ? '' : String(time && time.getAttribute('datetime') || '');
        var date = raw.slice(0, 10), parsed = new Date(date + 'T12:00:00Z');
        if (!/^[a-z0-9]+$/.test(code) || !name || seen[code]
            || match && match[1].toLowerCase() !== code
            || raw && (!/^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(raw)
              || !isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date)) valid = false;
        seen[code] = true;
        out.rows.push({ code: code, name: name, date: date, sensitive: sensitive });
      });
    });
    out.valid = out.evidenceComplete = valid && out.rows.length === out.declared
      && out.declared === periods[0].count;
    if (includeUncounted && out.valid) {
      out.uncounted = [];
      out.unreadable = 0;
      function linkId(row, selector, pattern) {
        var anchor = row.querySelector(selector);
        if (!anchor) return '';
        try {
          var url = new URL(anchor.getAttribute('href'), 'https://ebird.org');
          var match = url.origin === 'https://ebird.org' && pattern.exec(url.pathname);
          return match ? match[1] : '';
        } catch (error) { return ''; }
      }
      doc.querySelectorAll('.BirdList li.BirdList-list-list-item:not(.countable)').forEach(function (row) {
        if (row.querySelector('.Sensitive-badge')) return;
        var linked = linkId(row,'.Obs-species a[href*="/species/"]',/^\/species\/([a-z0-9]+)(?:\/|$)/);
        var code = String(row.id || linked).toLowerCase();
        var time = row.querySelector('.Obs-date time[datetime]');
        var stamp = String(time && time.getAttribute('datetime') || '').trim().replace('T',' ');
        if (!/^[a-z0-9]+$/.test(code) || linked && linked !== code
            || !/^\d{4}-\d\d-\d\d(?:$| (?:[01]\d|2[0-3]):[0-5]\d\b)/.test(stamp)) {
          out.unreadable++; return;
        }
        var locId = linkId(row,'.Obs-location-name a[href*="/region/"],.Obs-location-name a[href*="/hotspot/"]',
          /^\/(?:region|hotspot)\/(L\d+)\/?$/);
        out.uncounted.push({code:code,stamp:stamp.slice(0,16),locId:locId,
          subId:locId ? linkId(row,'.Obs-date a[href*="/checklist/"]',/^\/checklist\/(S\d+)\/?$/) : ''});
      });
    }
    return out;
  }
  function allYearsValid(page, region, asOf) {
    return !!(dayValid(asOf) && page && page.valid === true && page.evidenceComplete === true
      && page.countingBasis === 'native-naturalized-provisional'
      && page.source && page.source.kind === 'all-years-last' && page.source.region === region
      && Number.isInteger(page.declared) && page.declared >= 0 && Array.isArray(page.rows)
      && page.rows.length === page.declared && new Set(page.rows.map(function (row) { return row && row.code; })).size === page.declared
      && page.rows.every(function (row) {
        return row && /^[a-z0-9]+$/.test(row.code) && typeof row.name === 'string' && row.name.trim()
          && (!row.date || !row.sensitive && dayValid(row.date) && row.date <= asOf);
      }));
  }
  function createGroups(taxa, groups, edition) {
    if (!Array.isArray(taxa) || !taxa.length || !Array.isArray(groups) || !groups.length
        || !/^\d{4}\.\d+$/.test(edition)) throw new Error('Group reference is unavailable.');
    var names = new Set(), byCode = Object.create(null);
    groups.forEach(function (group) {
      if (!group || typeof group.groupName !== 'string' || !group.groupName.trim()
          || names.has(group.groupName) || !Array.isArray(group.taxonOrderBounds)
          || !group.taxonOrderBounds.length || group.taxonOrderBounds.some(function (range) {
            return !Array.isArray(range) || range.length !== 2 || !Number.isFinite(range[0])
              || !Number.isFinite(range[1]) || range[0] > range[1];
          })) throw new Error('Invalid official group definitions.');
      names.add(group.groupName);
    });
    taxa.forEach(function (taxon) {
      if (taxon.category !== 'species') return;
      var matched = groups.filter(function (group) {
        return group.taxonOrderBounds.some(function (range) {
          return Number.isFinite(taxon.taxonOrder) && taxon.taxonOrder >= range[0] && taxon.taxonOrder <= range[1];
        });
      });
      if (!/^[a-z0-9]+$/.test(taxon.speciesCode) || typeof taxon.sciName !== 'string'
          || !taxon.sciName.trim() || byCode[taxon.speciesCode] || matched.length !== 1) {
        throw new Error('Taxonomy and official groups do not match uniquely.');
      }
      var name = matched[0].groupName;
      byCode[taxon.speciesCode] = { sci: taxon.sciName, official: name, label: labels[name] || name };
    });
    if (!Object.keys(byCode).length) throw new Error('No classified species.');
    return { edition: edition, byCode: byCode };
  }
  function catalog(rows, reference, canonical) {
    var groups = Object.create(null);
    rows.forEach(function (row) {
      var identity = canonical && canonical[row.code], match = reference && reference.byCode[row.code];
      var qualified = identity && identity.category === 'species' && match && identity.sci === match.sci;
      var label = qualified ? match.label : 'Unclassified', key = qualified ? label : 'unclassified';
      row.group = key;
      row.officialGroup = qualified ? match.official : '';
      var group = groups[key] || (groups[key] = { key: key, label: label, rows: [] });
      group.rows.push(row);
    });
    return Object.keys(groups).map(function (key) { return groups[key]; }).sort(function (a, b) {
      if (a.key === 'unclassified' || b.key === 'unclassified') return Number(a.key === 'unclassified') - Number(b.key === 'unclassified');
      var knownA = a.rows.every(function (row) { return row.seen != null; });
      var knownB = b.rows.every(function (row) { return row.seen != null; });
      var seenA = a.rows.filter(function (row) { return row.seen === true; }).length;
      var seenB = b.rows.filter(function (row) { return row.seen === true; }).length;
      return Number(knownA && seenA === a.rows.length) - Number(knownB && seenB === b.rows.length)
        || Number(!knownA) - Number(!knownB)
        || (knownA && knownB ? seenB * a.rows.length - seenA * b.rows.length : 0)
        || a.label.localeCompare(b.label);
    });
  }
  function validHistory(data, region, year) {
    function complete(rows, month) {
      var keys = new Set(), sum = 0;
      return Array.isArray(rows) && rows.length > 0 && rows.length <= 1000
        && (!month || rows.length === 12) && rows.every(function (row) {
          if (!row || typeof row.name !== 'string' || !row.name.trim()
              || month && !/^(?:[1-9]|1[012])$/.test(row.name)
              || !Number.isSafeInteger(row.count) || row.count <= 0) return false;
          keys.add(row.name.trim().toLowerCase());
          sum += row.count;
          return true;
        }) && keys.size === rows.length && sum === data.count;
    }
    return !!data && data.region === region && data.year === year && Number.isSafeInteger(data.count)
      && complete(data.months, true) && complete(data.names, false);
  }
  function prevalence(names, taxa, observed) {
    var index = new Map(), totals = new Map();
    Object.keys(taxa).forEach(function (code) {
      var t = taxa[code];
      if (t.category !== 'species' || !t.sci) return;
      var name = t.sci.toLowerCase();
      index.set(name, index.has(name) ? null : code);
    });
    names.forEach(function (entry) {
      var name = entry.name.trim().toLowerCase(), code = index.get(name);
      if (name === 'troglodytes pacificus' && taxa.pacwre1) code = 'pacwre1';
      if (name === 'troglodytes hiemalis' && taxa.winwre3) code = 'winwre3';
      // The historical Marsh Wren aggregate predates the split.
      if (name === 'cistothorus palustris') code = null;
      var key = code || ':' + name;
      totals.set(key, (totals.get(key) || 0) + entry.count);
    });
    var rank, previous;
    var ranked = Array.from(totals).sort(function (a, b) {
      return b[1] - a[1] || a[0].localeCompare(b[0]);
    }).map(function (pair, i) {
      if (previous !== pair[1]) rank = i + 1;
      previous = pair[1];
      var code = pair[0], taxon = taxa[code];
      return { rank: rank, code: code, name: taxon && taxon.name,
        seen: taxon && rank <= 200 ? observed(code, taxon.name) : null };
    });
    return [50, 100, 150, 200].map(function (top) {
      var pool = ranked.filter(function (row) { return row.rank <= top; });
      var rows = pool.filter(function (row) { return row.seen != null; });
      return { top: top, rows: rows, unknown: pool.length - rows.length,
        seen: rows.filter(function (row) { return row.seen; }).length };
    });
  }
  var api = { validHistory: validHistory, prevalence: prevalence,
    dayValid: dayValid, windowRows: windowRows, parseAllYears: parseAllYears,
    allYearsValid: allYearsValid, createGroups: createGroups, catalog: catalog };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.BirdScorecard = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
