(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ProHistory = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var CAP = 2000;
  function dateKey(value) {
    var match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value || ''));
    return match && Number.isFinite(Date.parse(match[1])) ? match[1] : '';
  }
  function dates(now, count) {
    var end = new Date(now), out = [];
    end.setHours(12, 0, 0, 0);
    for (var i = 0; i < count; i++) {
      end.setDate(end.getDate() - 1);
      out.push(end.getFullYear() + '-' + String(end.getMonth() + 1).padStart(2, '0')
        + '-' + String(end.getDate()).padStart(2, '0'));
    }
    return out;
  }
  function currentYearDates(now, count) {
    var today = new Date(now);
    var available = (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
      - Date.UTC(today.getFullYear(), 0, 1)) / 86400000;
    return dates(now, Math.min(count, available));
  }
  function compact(rows, date) {
    if (!Array.isArray(rows)) throw new Error('Unreadable dated checklist response');
    var seen = new Set();
    return rows.map(function (row) {
      var id = String(row.subId || row.subID || ''), stamp = String(row.isoObsDate || row.obsDt || '');
      var loc = row.loc || {};
      if (!/^S\d+$/.test(id) || dateKey(stamp) !== date) throw new Error('Checklist date/identity does not match request');
      if (seen.has(id)) return null;
      seen.add(id);
      if (row.locationPrivate || row.location_private || row.private) return null;
      return {subId:id,locId:String(row.locId || loc.locId || ''),
        isoObsDate:stamp,userDisplayName:String(row.userDisplayName || ''),
        profileId:String(row.profileId || ''),source:'dated-feed'};
    }).filter(Boolean);
  }
  function merge(parts) {
    var rows = new Map();
    parts.forEach(function (part) {
      (part || []).forEach(function (row) { rows.set(row.subId, row); });
    });
    return Array.from(rows.values());
  }
  function validDay(day, region, date) {
    return day && day.v === 1 && day.region === region && day.date === date
      && typeof day.resolved === 'boolean' && Number.isFinite(day.readAt)
      && Array.isArray(day.rows) && day.rows.every(function (row) {
        return /^S\d+$/.test(row.subId) && dateKey(row.isoObsDate) === date;
      });
  }
  async function scan(options) {
    var wanted = dates(options.now, options.days), days = [], calls = 0;
    function current() {
      if (!options.current()) throw new Error('Pro history superseded');
    }
    async function read(region, date) {
      current();
      await options.pace();
      current();
      var raw = await options.fetchDay(region, date);
      calls++;
      var rows = compact(raw, date);
      current();
      return {v:1,region:region,date:date,rows:rows,resolved:raw.length < CAP,readAt:options.now};
    }
    async function retain(key, value) {
      current();
      if (!await options.put(key, value)) throw new Error('Pro history could not be saved');
      var saved = await options.get(key);
      if (!saved || JSON.stringify(saved) !== JSON.stringify(value)) throw new Error('Pro history readback failed');
      current();
    }
    for (var i = 0; i < wanted.length; i++) {
      current();
      var date = wanted[i], key = options.region + ':' + date;
      var day = await options.get(key);
      if (!validDay(day, options.region, date)) day = null;
      // Refresh three trailing dates daily and every older date weekly for late edits.
      var age = day ? options.now - day.readAt : Infinity;
      var stale = age >= (i < 3 ? 86400000 : 7 * 86400000);
      var refreshed = !day || stale || !day.resolved;
      if (refreshed) {
        var fresh = day && !stale ? day : await read(options.region, date);
        if (!fresh.resolved) {
          // Retain the capped parent before cancellable child acquisition.
          var partial=Object.assign({},fresh,{rows:day ? merge([day.rows,fresh.rows]) : fresh.rows});
          await retain(key, partial);
          await options.progress({days:days.concat([partial]),requested:wanted.length,calls:calls});
          current();
          var children = await options.children(options.region);
          if (!Array.isArray(children)) throw new Error('Administrative child catalog unavailable');
          var childDays = [];
          for (var child of children) {
            current();
            var childKey = child.code + ':' + date;
            var cached = await options.get(childKey);
            if (!validDay(cached, child.code, date) || options.now - cached.readAt >= 7 * 86400000) {
              cached = await read(child.code, date);
              await retain(childKey, cached);
            }
            childDays.push(cached);
          }
          fresh.resolved = childDays.length > 0 && childDays.every(function (part) { return part.resolved; });
          fresh.rows = merge([fresh.rows].concat(childDays.map(function (part) { return part.rows; })));
          fresh.children = childDays.length;
        }
        // A partial refresh cannot certify deletions from earlier known evidence.
        if (day && !fresh.resolved) fresh.rows = merge([day.rows, fresh.rows]);
        await retain(key, fresh);
        day = fresh;
      }
      days.push(day);
      if (refreshed) await options.progress({days:days.slice(),requested:wanted.length,calls:calls});
    }
    return {days:days,requested:wanted.length,calls:calls};
  }
  function nameKey(value) { return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function destinations(birders, places) {
    var groups = new Map();
    birders.forEach(function (birder) {
      (birder.p || []).forEach(function (visit) {
        if (!places[visit[0]] || !(visit[1] > 0)) return;
        var group = groups.get(visit[0]);
        if (!group) {
          group = {locId:visit[0],score:0,lists:0,members:[]};
          groups.set(visit[0], group);
        }
        group.score += Math.sqrt(visit[1]);
        group.lists += visit[1];
        group.members.push({id:birder.id,n:birder.n,r:birder.r,lists:visit[1]});
      });
    });
    return Array.from(groups.values()).filter(function (group) { return group.members.length >= 2; })
      .sort(function (a, b) {
        return b.score-a.score || b.members.length-a.members.length || b.lists-a.lists
          || places[a.locId][0].localeCompare(places[b.locId][0]) || a.locId.localeCompare(b.locId);
      });
  }
  function reconcile(discovery, details, context) {
    var candidates = new Map();
    (discovery || []).forEach(function (row) {
      if (/^S\d+$/.test(row.subId || '')) candidates.set(row.subId, row);
    });
    return (details || []).map(function (row) {
      var source = candidates.get(row.subId), loc = row.loc || {};
      var id = String(row.locId || loc.locId || '');
      var stamp = String(row.isoObsDate || row.obsDt || '');
      if (!source || row.locationPrivate || row.location_private || row.private
          || !context.places.has(id) || id !== source.locId
          || dateKey(stamp) !== dateKey(source.obsDt || source.isoObsDate)
          || !context.dates.has(dateKey(stamp))
          || nameKey(row.userDisplayName) !== nameKey(source.userDisplayName)
          || !context.names.has(nameKey(row.userDisplayName))) return null;
      return {subId:row.subId,locId:id,isoObsDate:stamp,
        userDisplayName:row.userDisplayName,profileId:String(row.profileId || ''),
        source:'observation-linked; exact checklist validated'};
    }).filter(Boolean);
  }
  return {dates:dates,currentYearDates:currentYearDates,compact:compact,merge:merge,scan:scan,validDay:validDay,
    destinations:destinations,reconcile:reconcile,nameKey:nameKey};
}));
