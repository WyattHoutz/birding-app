(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PersonalListBackup = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  var FORMAT = 'birdchaser-personal-lists';
  var KINDS = ['watch', 'favorites', 'top100'];
  var FAVORITE_REGION_FIELDS = [
    'co', 'county', 'state', 'country', 'subnational2Code', 'subnational1Code', 'countryCode'
  ];
  function object(value, allowed, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || Object.keys(value).some(function (key) { return allowed.indexOf(key) < 0; })) {
      throw new Error(label + ' contains unsupported fields or is not an object.');
    }
  }
  function parse(text) {
    var value;
    try { value = JSON.parse(text); }
    catch (error) { throw new Error('The file is not valid JSON. Nothing was saved.'); }
    object(value, ['format', 'version'].concat(KINDS), 'Backup');
    if (value.format !== FORMAT || !(value.version === 1 && !Object.hasOwn(value, 'top100')
        || value.version === 2 && Object.hasOwn(value, 'top100'))) {
      throw new Error('Unsupported personal-list backup format or version.');
    }
    if (!KINDS.some(function (kind) { return Object.hasOwn(value, kind); })) {
      throw new Error('The file contains no supported personal lists.');
    }
    KINDS.forEach(function (kind) {
      if (Object.hasOwn(value, kind) && !Array.isArray(value[kind])) {
        throw new Error(kind + ' must be an array, including an intentional empty list.');
      }
    });
    return value;
  }
  function top100Context(row, label) {
    object(row, ['owner', 'history'], label);
    var scope = typeof row.owner === 'string' ? row.owner.split('|') : [];
    if (scope.length < 6 || !/^[a-z0-9-]+$/i.test(scope[0])
        || !/^(?:\d{4}|AAAA)$/.test(scope[1]) || !/^(?:spp|cl)$/.test(scope[2])
        || !/^\d+$/.test(scope[4]) || /[\u0000-\u001f]/.test(row.owner)) {
      throw new Error(label + ' has an invalid captured-bird owner or scope.');
    }
    var history = row.history;
    object(history, ['schema', 'lastReadAt', 'people'], label + ' history');
    object(history.people, Object.keys(history.people || {}), label + ' people');
    function timestamp(value) {
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
        && Number.isFinite(Date.parse(value))
        && new Date(value).toISOString() === value;
    }
    var people = Object.create(null), count = 0;
    if (history.schema !== 1 || !(history.lastReadAt === '' || timestamp(history.lastReadAt))
        || Date.parse(history.lastReadAt) > Date.now()) {
      throw new Error(label + ' has an invalid history schema or read time.');
    }
    Object.keys(history.people).forEach(function (person) {
      if (!/^[A-Za-z0-9_-]+$/.test(person) || ['__proto__', 'constructor', 'prototype'].indexOf(person) >= 0
          || !Array.isArray(history.people[person])) throw new Error(label + ' has an invalid birder ID or bird list.');
      people[person] = history.people[person].map(function (bird) {
        object(bird, ['species', 'code', 'date', 'firstObservedAt', 'lastObservedAt'], label + ' bird');
        if (typeof bird.species !== 'string' || !bird.species.trim()
            || Object.hasOwn(bird, 'code') && (typeof bird.code !== 'string' || !/^[a-z0-9]*$/i.test(bird.code))
            || typeof bird.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(bird.date)
            || !Number.isFinite(Date.parse(bird.date))
            || new Date(bird.date).toISOString().slice(0, 10) !== bird.date
            || scope[1] !== 'AAAA' && bird.date.slice(0, 4) !== scope[1]
            || !timestamp(bird.firstObservedAt) || !timestamp(bird.lastObservedAt)
            || bird.firstObservedAt > bird.lastObservedAt || !history.lastReadAt
            || bird.lastObservedAt > history.lastReadAt) {
          throw new Error(label + ' has invalid bird identity, dates or observation times.');
        }
        count++;
        var saved = { species: bird.species, date: bird.date,
          firstObservedAt: bird.firstObservedAt, lastObservedAt: bird.lastObservedAt };
        if (Object.hasOwn(bird, 'code')) saved.code = bird.code.toLowerCase();
        return saved;
      });
    });
    if (count && !history.lastReadAt) throw new Error(label + ' lacks a read time.');
    return { owner: row.owner, history: { schema: 1, lastReadAt: history.lastReadAt, people: people } };
  }
  function birdCount(contexts) {
    return contexts.reduce(function (total, context) {
      return total + Object.keys(context.history.people).reduce(function (n, person) {
        return n + context.history.people[person].length;
      }, 0);
    }, 0);
  }
  function sameBird(a, b) {
    return a.code && b.code ? a.code === b.code
      : a.species.trim().toLowerCase() === b.species.trim().toLowerCase();
  }
  function mergeTop100(before, imported, mode) {
    var contexts = new Map(), duplicates = 0, conflicts = 0, added = 0;
    function add(context, incoming) {
      var target = contexts.get(context.owner);
      if (!target) {
        target = { owner: context.owner, history: { schema: 1, lastReadAt: '', people: Object.create(null) } };
        contexts.set(context.owner, target);
      }
      var history = target.history;
      history.lastReadAt = history.lastReadAt > context.history.lastReadAt ? history.lastReadAt : context.history.lastReadAt;
      Object.keys(context.history.people).forEach(function (person) {
        var birds = history.people[person] || (history.people[person] = []);
        context.history.people[person].forEach(function (bird) {
          var existing = birds.find(function (saved) { return sameBird(saved, bird); });
          if (!existing) { birds.push(Object.assign({}, bird)); if (incoming) added++; return; }
          if (incoming) {
            if (JSON.stringify(existing) === JSON.stringify(bird)) duplicates++;
            else conflicts++;
          }
          var first = existing.firstObservedAt < bird.firstObservedAt ? existing.firstObservedAt : bird.firstObservedAt;
          var last = existing.lastObservedAt > bird.lastObservedAt ? existing.lastObservedAt : bird.lastObservedAt;
          var code = existing.code || bird.code;
          if (bird.lastObservedAt > existing.lastObservedAt) Object.assign(existing, bird);
          existing.firstObservedAt = first; existing.lastObservedAt = last;
          if (code) existing.code = code;
        });
      });
    }
    before.forEach(function (context) { add(context, false); });
    imported.forEach(function (context) { add(context, true); });
    var merged = Array.from(contexts.values()), next = merged;
    if (mode === 'replace') {
      contexts.clear();
      imported.forEach(function (context) { add(context, false); });
      next = Array.from(contexts.values());
    }
    return { next: next, stats: { before: birdCount(before), incoming: birdCount(imported), after: birdCount(next),
      added: added, removed: mode === 'replace' ? birdCount(merged) - birdCount(next) : 0,
      duplicates: duplicates, conflicts: conflicts } };
  }
  function normalize(kind, rows, resolve) {
    if (KINDS.indexOf(kind) < 0) throw new Error('Unsupported backup category.');
    if (!Array.isArray(rows)) throw new Error(kind + ' is not a readable list.');
    return rows.map(function (row, index) {
      var label = kind + ' entry ' + (index + 1);
      if (kind === 'top100') return top100Context(row, label);
      if (kind === 'watch') {
        object(row, ['code', 'name'], label);
        if (typeof row.code !== 'string' || typeof row.name !== 'string'
            || row.code && !/^[a-z0-9]+$/i.test(row.code)
            || !row.code && !row.name.trim()) throw new Error(label + ' lacks a usable bird identity.');
        var bird = { code: row.code.toLowerCase(), name: row.name };
        return resolve ? resolve(bird) : bird;
      }
      object(row, ['id', 'locId', 'locName', 'lat', 'lng', 'region'].concat(FAVORITE_REGION_FIELDS), label);
      function coordinate(value, max) {
        if (!(typeof value === 'number' || typeof value === 'string'
              && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))
            || !Number.isFinite(Number(value)) || Math.abs(Number(value)) > max) {
          throw new Error(label + ' has invalid coordinates.');
        }
        return value;
      }
      var lat = coordinate(row.lat, 90), lng = coordinate(row.lng, 180);
      if (row.locId != null && typeof row.locId !== 'string'
          || row.id != null && typeof row.id !== 'string') {
        throw new Error(label + ' has an invalid location identity.');
      }
      var locId = String(row.locId || '').toUpperCase();
      if (locId && !/^L\d+$/.test(locId)) throw new Error(label + ' has an invalid hotspot ID.');
      if (typeof row.locName !== 'string' || row.region != null && typeof row.region !== 'string') {
        throw new Error(label + ' has invalid saved place metadata.');
      }
      var id = String(row.id || (locId || lat + ',' + lng));
      if (locId) {
        if (id.toUpperCase() !== locId) throw new Error(label + ' has conflicting location identities.');
        id = locId;
      } else {
        var pair = id.split(',');
        if (pair.length !== 2 || !pair.every(function (value) { return value.trim(); })
            || Number(pair[0]) !== Number(lat) || Number(pair[1]) !== Number(lng)) {
          throw new Error(label + ' has conflicting coordinate-only identity.');
        }
      }
      var favorite = { id: id, locId: locId, locName: row.locName,
        lat: lat, lng: lng, region: row.region || '' };
      FAVORITE_REGION_FIELDS.forEach(function (key) {
        if (!Object.hasOwn(row, key)) return;
        if (typeof row[key] !== 'string') throw new Error(label + ' has invalid saved place metadata.');
        favorite[key] = row[key];
      });
      return favorite;
    });
  }
  function encode(current, selected) {
    var out = { format: FORMAT, version: selected.top100 ? 2 : 1 };
    KINDS.forEach(function (kind) {
      if (selected[kind]) out[kind] = normalize(kind, current[kind]);
    });
    if (Object.keys(out).length === 2) throw new Error('Choose at least one personal list.');
    return JSON.stringify(out, null, 2);
  }
  function plan(current, incoming, selected, mode, resolve) {
    var next = {}, stats = {};
    if (mode !== 'merge' && mode !== 'replace') throw new Error('Choose Merge or Replace.');
    KINDS.forEach(function (kind) {
      if (!selected[kind] || !Object.hasOwn(incoming, kind)) return;
      var before = normalize(kind, current[kind]);
      var imported = normalize(kind, incoming[kind], kind === 'watch' ? resolve : null);
      if (kind === 'top100') {
        var captured = mergeTop100(before, imported, mode);
        next[kind] = captured.next; stats[kind] = captured.stats;
        return;
      }
      var identity = function (row) { return kind === 'watch' ? row.code || row.name : row.id; };
      var existing = new Map(before.map(function (row) { return [identity(row), row]; }));
      var unique = new Map(), duplicates = 0, conflicts = 0, added = 0;
      imported.forEach(function (row) {
        var key = identity(row);
        if (unique.has(key)) { duplicates++; return; }
        unique.set(key, row);
        if (!existing.has(key)) added++;
        else if (JSON.stringify(existing.get(key)) !== JSON.stringify(row)) conflicts++;
      });
      next[kind] = mode === 'replace' ? Array.from(unique.values())
        : before.concat(Array.from(unique.values()).filter(function (row) {
          return !existing.has(identity(row));
        }));
      stats[kind] = { before: before.length, incoming: imported.length, after: next[kind].length,
        added: added, removed: mode === 'replace' ? before.filter(function (row) {
          return !unique.has(identity(row));
        }).length : 0, duplicates: duplicates, conflicts: conflicts };
    });
    if (!Object.keys(next).length) throw new Error('Select a list contained in this file.');
    return { mode: mode, next: next, stats: stats };
  }
  return { parse: parse, normalize: normalize, encode: encode, plan: plan, kinds: KINDS };
});
