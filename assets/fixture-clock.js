'use strict';

function withFixtureClock(scope, at, run) {
  const RealDate = scope.Date;
  class FixtureDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [at])); }
    static now() { return at; }
  }
  scope.Date = FixtureDate;
  try { return run(); }
  finally { scope.Date = RealDate; }
}

function advancingFixtureDate(RealDate, at) {
  const offset = at - RealDate.now();
  return class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [RealDate.now() + offset])); }
    static now() { return RealDate.now() + offset; }
  };
}

function buildValidFixtureAt(info, preferred = Date.now()) {
  if (info && info.channel === 'production') return preferred;
  const start = Date.parse(info && info.builtAt), end = Date.parse(info && info.expiresAt);
  // Historical IPAs still need a clock inside their original validity window.
  if (Number.isFinite(start) && info.expiresAt === null) return preferred;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new Error('Calendar fixture requires genuine valid build dates');
  }
  return preferred >= start && preferred < end ? preferred : start + Math.min(3600000, (end - start) / 2);
}

// The captured annual lists, migration snapshots and rank boards belong to 2026.
const capturedSeasonAt = Date.UTC(2026, 11, 30, 20);
module.exports = { withFixtureClock, advancingFixtureDate, buildValidFixtureAt, capturedSeasonAt };
