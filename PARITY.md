# Report ↔ App feature parity

Tracks every section of the Python birding report (`WyattHoutz/birding`,
`report.py`) against its status in this iPhone app. Keep this in sync as
features land so the two stay at parity.

**Status: ✅ every report section is accounted for.** Each one is either
implemented in the app or carries a ➖ row below saying why it isn't. That
second half used to be a blind spot: a heading could be added to
`tests/fixtures/report-contract.json`'s `reportSectionsAppOmits` and disappear
from the app forever with every test still green and this document still
claiming full parity. Since v1.0.16 an omission must record a **reason** and
have a **row in the matrix below**, enforced from both repos
(`birding/tests/parity/test_report_toc.py`).

## Current candidate — F805/F812 personal ownership and F811 dual boards

F1699 adds an app-only interactive Region Scorecard using direct eBird annual
membership and device-owned personal Year Lists. Its published-total leaderboard
ratio is distinct from verified personal set intersection. F1700 displays exact
current-year regional participant counts and explicitly unavailable all-time
counts. These device browse policies do not change shared Python/JavaScript
algorithms or regenerate the archived report.

F1197 implements the approved Busy Patches activity cards and live
county/candidate-history acquisition. `busyPatchActivity` and `busyPatchList`
mirror `report.busy_patch_activity` and `report.busy_patch_list`; their
values, coverage handling, independent windows and range/order are compared
in `tests/parity/test_surge.py`. Party grouping now also has the shared
`report._checklist_parties` counterpart. F1195 preserves shared-signature
fields through the actual device alert adapter. The archived report output
remains frozen at its legacy richness calculation; algorithm parity does
not imply that frozen output now renders the new device browse surface.
F1198's reported-day delta is weak description context only.

F1193 previously renamed the app's Hot patches surface to Busy Patches and reused the
Bird Gen people-grid logo. Device acquisition follows the existing shared
distance-to-county resolver without the old additional 45-mile Busy cutoff;
Cold keeps its prior cutoff. The archived report retains its historical
heading and radius policy, explicitly aliased by `reportLabel` in the TOC
contract. That narrow release preserved richness/intensity/distance ranking;
F1197 supersedes the app browse ranking under the later explicit approval,
without changing Bird Gen's existing alert gates. F1194 moves Favorite patches last in the app's
Patches group without changing report order, saved data or destinations.

F1145/F1146 rename and re-icon the app's Common birds opportunity surface as
Birds I Need; the archived prevalence report and stable destination remain
unchanged. F1655 removes the retired Nemesis, Trip planner and separate
weekly Twitches screens and their feature-specific implementation from the
app package. Their archived report output and notes remain historical
reference; `retiredAppAts` declares this documentation projection explicitly.

F1645/F1646/F1651-F1653 replace the app's historical Pro browse projection
with cached complete-date acquisition, source-linked bounded reconciliation
and selectable displayed species-board cohorts (250 by default). Personal
patches require repeated checklist evidence; shared destinations use 30 complete
dates, at least two attributable contributors and the sum of square roots of
their checklist counts. Both lists initially show ten qualifying rows.
Coverage remains explicitly incomplete, not equivalent to provider personal
history or native leaderboard output. The archived report retains its
top-100/LIFT snapshot and heading (`reportSub`); these device-owned acquisition,
cohort and browse policies do not change a shared Python/JavaScript algorithm.

F1137 keeps Nearby's existing 32-km/30-day device acquisition and distance
ordering, but removes its additional five-mile display cutoff. Its All/Unseen
control filters already loaded shared hotspot cards using confirmed personal
or WATCH evidence; unknown taxonomy is not a target. Expansion is ten at a
time by deliberate click, with the map following visible cards. The archived
report retains its static five-mile/closest-ten snapshot; no shared distance,
crossing/access rule, global chase setting or report pipeline is changed.

| Report section | App treatment | Reason |
|---|---|---|
| ## 🦅 Nemesis birds — Closest unseen birds reported now | ➖ Retired | F1655 removes the app implementation; the archived report is unchanged. |
| ## 🧭 Trip planner | ➖ Retired | F1655 removes the app implementation; the archived report is unchanged. |

F1104 replaces the app's Common birds prevalence presentation with an app-only
seven-day public-hotspot opportunity feed. Each personally eligible bird/place
pair remains separate and uses production Twitch cards. Geographic discovery,
bounded additional-place checks, scoped saved evidence and global source-time
or distance sorting are device policies, not changes to shared algorithms.
The archived report retains historical prevalence; the app no longer claims
its county-frequency thresholds or encounter probabilities.

F987/F990/F991/F992 add a cached six-row Recent Bird Gen preview, compact
evidence sheets, uppercase category labels and Patches / Birder Jargon /
Bird alerts ordering. TWITCH is device-owned arrival tracking, not a change
to shared rarity or Celebrity thresholds: complete live feeds establish a
silent baseline; subsequent new-today, explicitly unseen, in-radius, non-WATCH
rarities require a verified persistent journal before exposure. Continuing
episodes never rearm at midnight. Its fixed 24-hour priority age is first
detection; observation evidence remains in details. These UI/journal policies
have pure-policy, production-DOM and real-browser controls; no archived-report
or native background-category parity is claimed.

F979 adds app-only, opt-in on-device notifications. Foreground candidates
come from the existing admitted/merged Bird Gen cards, not the broader
event-browsing menus. The native best-effort background pass reuses
`BirdLogic.planFeeds`, `planSpeciesFeeds`, `mergeSnapshot`, `needNearby` and
`surgeEvents` through bundled JavaScriptCore modules; it currently covers
Celebrity/Crowd only. It never runs the suspended web view or contacts a
notification server. Incomplete/capped/malformed acquisition withholds Crowd,
not positive independent Celebrity evidence. Native scheduling/delivery
remains an explicit device check; no report-side notification parity is
claimed and no shared algorithm or report threshold changes.

The historical matrix below records earlier releases, not an alternative
personal-membership source. The current candidate resolves **Current year**
(the per-profile default) and **All time** from the exact signed-in eBird
personal list for the selected geography. Imports, county checklist unions,
bundled samples and parent regions cannot establish complete membership.
Complete/explicit-zero evidence proves absence; incomplete positives are
known, while unknown history is neutral. Watch remains an explicit Needs proof
exception for targeting, without reducing official recorded totals.

`BirdLogic.resolvePersonalList` and Python's `resolve_personal_list` share
owner, coverage, taxonomy and strict-negative semantics, exercised by
`tests/parity/test_personal_list.py`. Category-qualified snapshots supply both
`countableCodes` and `escapeeCodes`, whose union covers the seen `codes`.
Declared totals qualify normalized countable roots, not the combined seen set:
`count` stays countable for standing/header, while `seenCount` includes
species-level Escapees. Escapee-only history is nonempty even with count zero.
Hybrid/additional-taxa sections are excluded during acquisition; identifiable
forms retain report-as normalization. Legacy snapshots retain their previous
count-agreement contract rather than gaining invented category evidence.
The device binds session reads to an explicitly captured stable profile ID
and verifies it before and after the exact list read; names are presentation,
not stable ownership proof. The device owns authenticated acquisition
and per-profile period selection; the archived report does not acquire a
signed-in user's live list. Independent news stays visible under both periods
and unavailable personal history. Ticks, Pro patches, effort and annual-first
events remain annual, not life-list statistics.

Species and Checklists boards are acquired and validated independently for the
same region and period. Their merge is parity-tested in
`tests/parity/test_rank_boards.py`: only stable profile identity joins rows;
display names and ranks never do. Unmatched other-board ranks are **n/a**.
One failed board retains a usable board with partial disclosure; two failures
are not verified emptiness. Standing/history belong to metric, period, region
and profile revision. Header species count comes from personal membership;
checklist count and species rank come from the matching official board.

Returned authenticated list shapes are synthetic-fixture tested, not native
Washington/King County Year/Life proof. These are candidate contracts, not a
claim that a new release has shipped.

## The direction of the delta changed on 2026-08-12

Parity used to mean *the app carries everything the report does*, and the
traffic was one-way: the report was the source of truth and the app mirrored it.
That is no longer the whole story. Owner decision, in their words:

> *"Yes, app can have things report doesnt. im migrating to app, just keep
> parity as much as possible and document delta. better to have in app only
> than in markdown only."*

So the rule is now asymmetric, and deliberately so:

| direction | allowed? | what it needs |
|---|---|---|
| report section missing from the app | only with a reason | `reportSectionsAppOmits` entry **and** a ➖ row here |
| app section missing from the report | **yes** | `"report": null` in the contract, a `why`, and a row here |

The asymmetry is the point. A section that exists only in the Markdown is a
section the owner will not see, because the phone is where the birding actually
gets planned. A section that exists only in the app is simply ahead.

**Report headings represented inside a combined app surface**

| report section | app treatment |
|---|---|
| ➖ Twitches this week — Rarities this week | F452 represents this content through **Grouped** mode in **Twitches — Rare Bird Alerts (RBAs)**. F1655 removes the inactive duplicate weekly screen and loader, preserving the active shared surface. |

**App-only sections today**

F743 also adds an app-only numbered **Favorite patches map** (`favMap`) inside
the shared Favorite section. `report-contract.json` declares it as `appMap`
with a reason; the report's `map` contract remains unchanged. It uses only
device-owned saved coordinates and order, not a broad scan or report fetch.
F1507 adds the temporary Settings **candidate Home map** (`homeCandidateMap`),
declared as an app-only map with its approval purpose in the same contract.
It previews supplied or device-derived coordinates before explicit Save Home;
Cancel leaves saved Home unchanged. It is not a report result or automatic save.
F1515 extends that same app-only Settings editor contract with the saved Home
map (`homeSavedMap`) and saved/candidate Temp Home maps (`tempHomeSavedMap`,
`tempHomeCandidateMap`). Saved and unsaved locations are labelled separately;
only explicit Save adopts a candidate. The one permanent Home and optional Temp
Home are profile-owned across regions. The polygon-only switching decision is
shared with `region_membership.saved_base_decision`; editor persistence and
explicit legacy-Home migration remain device-only behavior.
F735/F736's checked taxonomy editions and optional common-name presentation are
likewise device-side additions: canonical codes, scientific identity and source
evidence stay unchanged, and no locale taxonomy is redistributed in the bundle.

| section | why it cannot be a report section |
|---|---|
| 📊 Region Scorecard (`scorecardBtn`) | F1699/F1700. Interactive current-year regional membership, device-owned official personal intersection, All/Unseen and Last reported/sampled-commonness sorts. Direct eBird sources, exact-scope participant counts and published-total leaderboard ratios do not fetch or regenerate the archived report. |
| Mass Flocks (`massBtn`) | F980. Device-owned event browsing reuses Bird Gen's existing source acquisition, retained evidence, privacy and core Mass qualification, omitting only its additional proximity/new-arrival news gate. The archived report has no live high-count webpage acquisition or interactive event browser. No report output is fetched and no shared threshold changes. |
| Patagonia effect (`ppteBtn`) | F987 renames the menu label; its full Patagonia Picnic Table Effect destination heading is preserved. F980's separate device event browser reuses the existing PPTE source, retention and corroboration rules independently of Bird Gen's category selection/ranking. The existing `ppteEvents` row below describes the underlying engine, not this dedicated menu. Broader browsing does not broaden notification eligibility. |
| Spuh & Slash Field Notes (`spuhReportBtn`) | F1830/F1855/F1857. A bounded, device-owned public-hotspot checklist sample joins official observation comments/media to verified uncertain taxonomy. Comments mode offers only branches with matching observation comments, newest first by group and within each group, with observation context above each note. Filters and possible-bird browsing reuse checked evidence; candidates and text mentions are not observations or alerts. The archived report does not own interactive detail paging; no report output, private-history substitution or shared algorithm threshold changes are introduced. |
| Bird Gen iPhone notifications (`BirdGenNotifications`) | F979. Permission, device background scheduling, local delivery requests and profile-owned episode state require the installed iPhone app. The archived report cannot own those actions. Current background-category and coverage limits are described in the candidate notes above; no report-side notification parity is claimed. |
| Retained BUSY PATCH eligibility (`isHotspotConvergence`) | F960. Device-cached rows must still clear the shared five-party and unrounded 4x gates when restored or rendered. The archived report computes fresh `hotspot_convergence` results rather than restoring device storage; `tests/parity/test_surge.py` proves the shared fresh-row policy, while app logic and DOM tests guard retained-row requalification. |
| Patagonia picnic table effect (`ppteEvents`) | F931. App-only Bird Gen event built directly from the selected county RBA, or state plus already-configured county RBAs. The archived report does not acquire these live webpage rows or own the event-focused Twitches/Stakeout routing. Two species each require two checklists and two reporting names on the same actual site/day; duplicate observations, public-directory identity, freshness and partial-source retention are production-DOM guarded. This is not a change to shared surge/cascade thresholds or a report-output fetch. |
| 🐣 FOY Ticks | F815/F861. The initial baseline, cumulative known codes and read acknowledgements belong to one device profile, exact region and calendar year; the archived report cannot know that reader's discovery history. Annual-first interpretation is shared as `foyEvidence` / `first_year.py:foy_evidence` and guarded by `tests/parity/test_first_year.py`. HTML acquisition, durable ownership, unseen filtering, progressive cards and Bird Gen overlap are app-specific. |
| 🦉 Stakeout Birds *(includes Spuh finder)* | F358. A Markdown report cannot take a bird/spuh query, candidate selection or comparison set, and printing every bird's places and hierarchy paths for a region is a phone book, not a section. The app builds the candidate-set DAG on the device from the reader's direct eBird taxonomy call and caches the compact model in IndexedDB; no taxonomy bundle is redistributed in the public repository. |
| 🏜️ Stakeout Patches | a Markdown report cannot take a query either, and this is the INVERSE of every place-finding section — those answer "which place should I go to", this starts from "I have chosen this place, tell me everything". It leads with the **pattern** (how often the place is birded, what a visit is typically worth, who the regulars are) rather than with today's rows, because eBird embargoes checklists for an hour and people submit hours later — measured 2026-08-22 at 10:10, three target species returned **zero** reports from that day statewide |
| ⭐ Iconic Patches (`iconicBtn`) | F156. Ranks how much a place STANDS OUT for a bird rather than how rare the bird is, so it surfaces birds no rarity feed ever flags — a Western Kingbird never trips the notable flag, yet there is one road in Sultan where it is the bird of the place. Cannot be a report section for two reasons: it is measured against YOUR home and YOUR chase radius, which a report generated hours earlier cannot ask for, and the scan is a live pass of keyless GBIF facets over the 12 nearest hotspots whose answer moves as the reader moves. Validated against eBird's own Iconic Birds panel: at Mann Rd, Sultan our ordering is eBird's exactly. |
| 📆 Due back soon | the arrival sweep is hundreds of GBIF calls, resumable and cached on the device; the report is built once from a fixed snapshot, and "what arrives in the next three weeks" is a question whose answer moves every day |
| 🏆 Ranking history (`rankDeltas`, `rankSeasonBest`) | your movement over the last day/week/month plus the best rank and earliest date it was reached, all built from snapshots this device recorded. The report cannot have either answer: eBird publishes no historical board, so the only history that exists is the one the app has been keeping since you first opened it. |
| 🎯 Celebrity Birds category (`needNearby`) | the CELEBRITY category in the unified Bird Gen feed. It answers "has an unseen notable bird drawn four independent sightings at one walkable locality within chase distance in the last 24 h", which depends on a year list the report cannot know at build time. Costs nothing: it regroups the merged wave. |
| Need/flock place grouping (`needClusters`) | F730 exports the existing Celebrity locality helper unchanged for Mass Flock reuse: same location or within 1 km of the group's anchor, not transitive distant-site chaining. The archived report has neither live personal Celebrity eligibility nor the new bounded Mass Flock feed. Favorite Patch alerts likewise depend on device-owned favorites/current seen evidence. These app-only alert additions do not alter a shared Python/JS algorithm. |
| NEW-tag fresh observation (`isFresh`) | whether an app row is recent enough to carry its NEW badge. The report's rarity window has its own registered shared rule (`notableRecent` / `section_today`); this generic row-level badge helper is app-only because the archived report renders a fixed snapshot rather than a live UI badge. |
| Region reachability (`regionReachability`) | F669/F717. Before loading a county-scoped section, the app can evaluate Home against the selected region. Versioned Census polygons now prove **reachable** or **unreachable** for Washington, Hawaii and 44 matching counties while preserving a 0.1-mile simplification uncertainty band. `US-HI-010`, pelagic/special regions and unsupported countries retain the older conservative contract: a bounding rectangle farther than the radius proves unreachable, while overlap remains unknown rather than claiming reachable. It is app-only because the archived report is generated for one fixed region and Home; it has no live region switch or navigation gate to answer. |
| 🧭 Look up a place (`scoutGroups`) | a TEMPORARY anchor. The report is built for one region from a fixed home and committed; "what is being reported around Yakima right now" is asked on the way out of the door, and the answer would be stale before a document reached you. The report's equivalent is to add the region properly, which is a different and more permanent act |
| ⚖️ Independence (`INDEPENDENCE`) | F124. ONE identity function, TWO readings of it: **ATTENTION** counts names (surge — "a convoy of four is four people who cared") and **DECISION** counts parties (the busy lane — "a carload is one decision"). App-only for the same reason as `buildParties`: the report has no busy-hotspot lane to take the second reading. The asymmetry to watch is that `report.py`'s surge already takes the ATTENTION reading by counting observers directly, so the two agree TODAY by coincidence rather than by construction — if the report outlives the sunset it should import the same declaration |
| ✳️ Taxon kind (`taxonKind`) | F176. Which of eBird's four buckets a year-list row belongs in: the numbered **species** total, or **escapee** / **hybrid** / **additional taxa** below it. App-only because the report's year list is built from the eBird export, which had already removed these rows before the pipeline saw them — measured: 0 of 209 seed rows are spuh/slash/hybrid. The shape is decided from the NAME before the exotic flag, because a hybrid that is also an escapee is filed under hybrids on eBird's own list; and `exoticCategory` is read from the OBSERVATION, never per species, since one Chukar is naturalized in the arid east and another is an escapee on the west side |
| ✓ Review status (`reviewState`) | whether a reviewer has ACCEPTED a rarity, shown on both twitch lists. Measured 2026-08-23 over 1,053 live WA notable rows: 77% reviewed+valid, 23% unreviewed, and **zero** reviewed-and-rejected, because eBird withholds those from public feeds — so `obsValid=false` means "nobody has looked yet", not "thrown out". App-only for now because the report is sunsetting and this is a display fact rather than a chase computation; the fields ride free on every feed including `detail=simple`, so the report could adopt it at zero API cost if it outlives the sunset |
| 🚫 Countable taxon (`countableTaxon`) | whether a row is a species you can tick at all. eBird's taxonomy has three categories that are an identification nobody finished — **spuh** (`gull/tern sp.`), **slash** (`Western/Glaucous-winged Gull`) and **hybrid** — and none can ever be a year tick or a chase target. App-only because the report's year list is built from the export rather than harvested live, so it never carried these rows; if the report outlives the sunset it must adopt the same rule or the two will disagree about what "214 species" means. Measured against all 17,891 taxa 2026-08-24: 100% recall on all three categories, **zero** plain species lost |
| ⚙️ Settings | API key, home location, report picker — there is nothing to print |
| 🧪 Research findings | F662. Three completed research decisions are bundled as an offline explanation screen so their measured results are available where the app is used. The report already preserves the full F418/F644/F646 records in the private feature backlog; copying shortened cards into every generated report would duplicate historical decisions rather than add live report content. |
| 📘 How each section works | the report explains each section inline, where a scrolling reader already is; on a phone the sections are separate screens, so the explanations need one reachable place |
| 🏅 Break a record | the model needs GBIF and decades of history, so it is computed OFFLINE and shipped as a bundled 222 KB asset for six regions. The report COULD carry the same table, but it would be stale the moment a record fell, and the value is entirely in "is this bird due HERE, this month" — a question the phone answers against where you actually are. |

## v1.0.44 — the chase snapshot survives closing the app

*"I often close the app and then open it again."* Every cold start re-fired the
whole **~47-call wave**, because the cache lived only in memory — visible in the
device log as full waves on separate days, and the single largest remaining
source of 429s.

**A snapshot from earlier today is now served without touching the network at
all.** Every feed behind it is day-scoped, so a half-hour-old answer is the same
answer.

**It stores the RAW FEED ROWS and recomputes the views, never the views
themselves.** That is the load-bearing choice: the computation folds in your seen
list, your display name and your home location, so a stored *result* would keep
calling a bird unseen after you had logged it. Recomputing is pure local work
and costs nothing. Guarded, so nobody "optimises" it later by storing the
finished object.

**Compressed, because it was plaintext and it is ~90% repeated field names.**
gzip via `CompressionStream` — native on iOS 16.4+, no dependency. Measured on a
real Washington snapshot:

| | size |
|---|---:|
| plaintext JSON | 424 KB |
| gzip | 36 KB |
| gzip + base64 *(what localStorage holds)* | **49 KB** |

**89% smaller.** Base64 costs a third back on top of the compressed bytes —
unavoidable, since localStorage holds strings — and is still an enormous net
win.

Every payload carries its own format tag (`z:` or `j:`), so a value written by a
build with compression stays readable by one without it and vice versa. Without
the tag a rollback would leave unreadable bytes that look like corruption rather
than a format change. Compression is an optimisation and never a requirement: if
the API is missing or anything throws, it falls back to readable JSON.

**A 429 wave now shows the last good answer instead of nothing.** If every feed
fails, the views are computed from an empty set and produce a confident, wrong
*"nothing is being reported"*. It now falls back to the same-day snapshot and
marks the result stale.

Yesterday's snapshots are pruned — every feed in them is day-scoped, and keeping
them is how a cache quietly becomes the reason the next write fails. Refresh
clears the durable copy too, or the button would do nothing.

**Testing gap closed on the way:** jsdom has no `CompressionStream`, so the
first version of these tests only ever exercised the *fallback* — the gzip path,
the one that actually runs on the phone, was never executed. The test now lends
the window Node's implementation and asserts **both** paths.

## v1.0.43 — the 429 fix, now sized from a real device log

v1.0.42 fixed the two obvious faults. A v1.0.39 log from the phone then showed
the ceiling is not what either version assumed, so the pacing is re-derived from
measurement instead of guesswork.

**What the log actually says.** Six-wide batches put **24 calls through in
570 ms, all 200** — and the 25th onward was refused, after which eBird kept
refusing for the rest of the wave, each rejection arriving in ~90 ms. Elsewhere
in the same log, **8 sequential calls at 4.5 req/s drew no 429 at all.**

So it is a **burst allowance of roughly 25 requests**, not a tidy per-minute
quota. v1.0.42's token bucket was wrong in *both* directions: its burst of 8 was
still a spike, and its 1.4 req/s refill was **slower than the rate the same log
proves is safe**.

**Now: at most 2 in flight, at least 220 ms apart** (~4.5 req/s). Two knobs
because they stop different failures — concurrency prevents a batch arriving as
a spike, the gap holds the sustained rate. A 41-call wave takes about 8 seconds,
against ~25 for the bucket it replaces. The species batch size dropped from 6 to
2, since 6-wide is exactly the shape the log shows tripping the limit.

**One 429 now holds every foreground call, not just the one that failed.** This
is the log's worst property: once the budget was gone, all thirty-odd remaining
calls were refused in ~90 ms each. Backing off only the failed request leaves
the rest firing into a limiter that has already said no — which is how one 429
became forty.

**The chase cache went from 10 minutes to 30.** The wave is ~47 calls, and the
log shows it firing four times in one session — twice inside 16 minutes, purely
because the cache had lapsed. The feeds behind it are day-scoped, so a
half-hour-old answer is the same answer.

### The report now yields to the phone

The phone is the primary consumer, so the balance that made sense when the
Markdown report was the only thing spending the key is now backwards.
`ebird.py` moved from **1.2 s to 4.0 s** between calls (~50 → ~15 req/min),
overridable with `EBIRD_MIN_INTERVAL_S` for a one-off local run.

**The cadence had to move with it.** Five real runs measured 31–38 minutes at
1.2 s (~1660 calls); at 4.0 s that becomes ~111 minutes. The workflow's
`cancel-in-progress` rule would then have killed every run before it finished
and the report would simply have stopped updating. The schedule is now **every
three hours**, which leaves the run comfortable headroom inside its own window
and leaves the key clear for the app the rest of the time.

## v1.0.42 — HTTP 429: a rate-limited call was fatal, and nothing bounded the burst

Reported from the device on v1.0.39: *"hitting 429 frequently"*, then *"even the
first time loading reports like the rarities is not loading."*

**Two separate faults, both in the foreground lane.**

**1. A 429 was fatal.** The background lane has retried 429/5xx with backoff
since it was written. The foreground lane — every user-tapped load — was a bare
`fetch` that threw on any non-OK status, so **one** rate-limited response
rendered an empty section instead of costing a second. It now retries with
exponential backoff and **obeys `Retry-After`** when eBird sends one, because a
guessed backoff shorter than the server asked for earns the next 429. After the
last retry the message says what happened and what to do, rather than
`eBird returned HTTP 429`.

**2. Nothing bounded the burst, and the premise had expired.** The code carried
a comment justifying the unthrottled lane: *"foreground loads stay direct —
they're a handful of calls the user is waiting on."* That stopped being true.
The chase pipeline's phase 2 is **one call per unseen species — measured at 41**
on a normal Washington day — fired in back-to-back batches of six, plus one call
per hotspot card after paint. A token bucket now allows a burst of 8 for fast
first paint and then holds the sustained rate under the per-key ceiling.

**A torn-down page stops spending the key**, which matters more now that calls
are deferred: a section you have navigated away from no longer fires queued
requests into the budget the visible screen is competing for.

### If it still happens: check whether your phone shares a key with the hourly job

`publish.py` runs **every hour** in this repo's Actions and holds 1.2 s between
calls — 50/min, sustained, for the length of a full run. If the key in Settings
is the same one in `EBIRD_API_KEY`, the phone and the scheduled job draw on one
budget and collide once an hour. **eBird issues more than one key: use a
separate one on the device.** That is the structural fix; this release is what
makes a collision cost a second instead of a section.

## v1.0.41 — F11: the "hard to find, not rare" engine was built and never rendered

*"I'm trying to find a western kingbird, and it says 380× more likely here."*

**A bird that is hard to find is not the same as a bird that is rare**, and every
existing section ranks on rarity. A Western Kingbird never trips the notable
flag, so Today's rarities, Last 7-Days and the surge detectors are all blind to
it — yet there is one hotspot where it is an order of magnitude more likely than
the region at large.

**`reportsForState` is app-only for the same kind of reason.** It answers
"is there a configured region covering this place", which is a question about
**the app's own region registry** — a thing the report does not have and cannot
have: the report is generated for one region at a time and knows nothing about
the others. The Python side has no equivalent to keep in step, so a twin would
be a rule with no caller.

It exists because *"prompt the user to switch regions"* could not be implemented
honestly without it: the app has six states and **Oregon is not one of them**, so
the offer has to check before it is made.

**`isPublicPlace` is app-only, deliberately.** It decides whether a locality is
somewhere a stranger can actually go — rejecting street addresses, raw
coordinates and *"Our residence"* — so that a recommendation never sends a birder
to a private garden. The report has no equivalent and needs none: it never
recommends a place from a free-text GBIF locality, because its place list comes
from eBird hotspots that are public by definition. Building a Python twin would
be a rule with no caller, which is the exact failure recorded below.

It is also **not the authority**. Name-shape rules alone still left *"Cailley's
Retreat"*, *"Belle Center Rd."* and *"Area Z, Sudden Valley"* at the top of a
list, all three private; eBird's own hotspot directory settles them. The
directory decides, and this is the cheap first pass for when it is not cached.

**The engine for this already existed.** `BirdLogic.iconicMultiplier`,
`iconicLabel`, `arrivalDay`, `gbifBoxWkt`, plus the GBIF callers `gbifIconic`,
`gbifArrival`, `gbifBoxTotal` and `gbifRegionTotal` — all built and **wired to
nothing**. That is the same failure as a button bound to no handler, and harder
to notice because the code looks finished. The species lookup now renders it.

> **Correction, 2026-08-14.** This paragraph used to say those functions were
> "all parity-tested". They are not, and the distinction matters: `arrivalDay`
> is genuinely covered by `tests/parity/test_arrivals.py`, but
> `iconicMultiplier` has **no Python counterpart at all** and no cross-repo
> guard — only a single reference in the app's own `dom.test.js`. It is
> app-only, which is allowed, but it has to be *declared* app-only rather than
> described as tested. `docs/ALGORITHMS.md` in the report repo now registers it
> as such, and `tests/test_algorithms.py` fails if an app-only algorithm is not
> written down here.

> **Extended, 2026-08-19.** `iconicYearsObserved` — the *"seen in 7 of 8 years"*
> count taken from eBird's own Iconic Birds panel — is **app-only on the same
> terms**: no Python counterpart, no cross-repo guard, covered only by
> `tests/dom.test.js`. It belongs to the app because it is fed by GBIF year
> facets that the Markdown report never fetches.
>
> The same day, the multiplier's **baseline changed from the state to the
> county**, calibrated against four figures the owner supplied from eBird's own
> panel for Snoqualmie Falls and Fobes Road. Against the county our order is
> eBird's exactly; against the state, Black Swift overtakes Eastern Kingbird.
> That is a divergence from nothing — the report has never computed this — but
> it is recorded here because the app now prints a number whose *region* differs
> from every other regional figure in the app, and the section says so.

**What you see:** for the places the *live* feed just found, how good each one is
historically — `10×`, `5.5×`, `0.0×` — and, for a migrant, roughly when it comes
back.

**The caveat is load-bearing, not boilerplate.** eBird publishes a number that
looks like this one and is computed differently: eBird divides **checklist
frequencies**, this divides **record shares**, so a heavily-birded park dilutes
its own denominator and these run about an order of magnitude lower. The block
says so in as many words, because an unqualified "10×" would read as a quote of
eBird's figure. What survives, and what you actually chase on, is the **ranking**.

**Historical and live are never summed.** GBIF's copy of the eBird archive lags
about a year (2025 held 0 records when this was measured, 2024 held 4,976). For
this use that is a feature — "iconic" is a long-term property — but it means the
two answer different questions over different windows and adding them would
produce a number that means nothing.

**GBIF is a keyless third party, so it can never take the section down with it.**
The historical block hydrates *after* the live answer is already on screen, and
a GBIF failure leaves the block absent rather than the section broken. Guarded
both ways, including a mutation test that reproduces the exact unwired state this
shipped in.

## v1.0.40 — one "where do I go?" report, and one "what am I missing?" report

Four sections were asking one question in four places, and two more were asking
another. They now share selectors while keeping their **own algorithms** — the
switch changes the question, not the presentation.

**🥇 Where to go** — one selector across five modes:

| mode | algorithm, unchanged |
|---|---|
| Top destinations *(default)* | clusters within `daily_drive_mi`, rarities ×3, distance a **filter** |
| Top excursions | the same scoring beyond that radius, plus a soft distance penalty |
| Trip planner | set cover (`unseen_codes - used_codes`), hops from the previous stop |
| Near home · Current location · **🔎 Find a place** | one `ref/hotspot/geo` scan around a chosen anchor |

**📋 What I'm missing** — All unseen ↔ Easy misses. Easy misses had hand-rolled
its own row markup and drifted into a different card, a different place list and
a `#N` rank badge; it now renders through the same `speciesPlacesCard`.

**🦜 Checklists** — Birdiest *(default)* ↔ Newest. See below.

**The sections stay separate, and that is not a compromise.** Each mirrors its
own report heading. Folding a group into one panel would mean one app section
claiming several headings, which `report-contract.json` cannot express — so one
would have to be declared *omitted from the app*. That list is the one mechanism
that catches a section silently disappearing, and a merge that reads better on
screen is not worth a false entry in it. The reader gets one report; the contract
still sees five.

**The trap this had to avoid.** The shared hotspot card's distance column means
*distance from home* in every mode that RANKS places, and *the leg from the
previous stop* in the planner, which SEQUENCES them. Unlabelled, one column would
have silently meant two things — the same class of bug as the sub-header that
repeated a distance it already had a column for. The column now names its own
unit (`2.1 mi leg`), and the planner stopped repeating "leg" as a fact.

**🔎 Find a place** promotes the old geolocation-failure fallback into a
first-class anchor. A typed place is deliberately **not** stored as "here":
keeping the two apart means the label says what you actually searched for, and a
later tap on *Current location* still means the device's position rather than the
last thing you typed.

### Recent checklists is now a mode of Birdiest, not a section

It was a top-level section for exactly one day. It shares **one cached
`product/lists` promise** with Birdiest, so it never cost a fetch — what it
actually is, is a second *collapse* of a dataset another section already owns:
Birdiest keeps the best checklist per hotspot (*"where was the best birding this
week?"*), Newest keeps them all in order (*"what is happening right now?"*, where
three lists filed at one park this morning means people are **still there**).

Both questions are worth asking; neither needed its own menu entry, status line
and report heading. `section_recent_checklists` is removed from `report.py` with
its parity test, and the capability is unchanged.

**A view of another section's data is a mode of that section, not a peer to it.**

### New: 🔭 scope sites

Hotspots where a spotting scope changes what you can identify — open water, a
long tide flat, a distant sandspit. Seeded with Jetty Island and Edmonds Fishing
Pier in a `scope-sites.json` shared **byte-identical** between the repos and
guarded by a new parity check, so a site flagged in one is flagged in both.

Keyed by **locId**, because a hotspot *name* is not stable — eBird renames and
merges them, and the same name exists in several counties. The badge rides on the
place **name** via `_loc_link` / `locLink`, so it reaches every section that
renders a place rather than only the ones that thought to ask. A missing or
unreadable file costs the badge and never the section, and an empty reload never
overwrites an already-loaded list.

This is the manual tier of backlog F19 on purpose: perfectly precise about the
places you already know, no API calls, and it cannot mis-flag anything. The
taxon-fraction detector is tier 2.

## v1.0.39 — All unseen reports: four bugs from one screenshot

**"1Merlin".** The rank badge rendered hard against the species name with no
separator, so every card read as a number glued to a bird. Removed rather than
spaced: the list is already ordered nearest-first and says so, and a list that
has to number itself to prove it is ordered is not ordered visibly enough.

**Distance is a column now, not a phrase.** It read
*"66 places · nearest 4.2 mi · 67 reports"* — the one number that decides
whether you can go, set at the same weight as two that don't. The medium
species card gained a third column matching the hotspot medium card: photo ·
name · how far, with the distance spanning both rows and the unit as a caption
rather than a second token to parse. A caller that passes no `distMi` collapses
the column to zero width instead of reserving an empty gutter.

**One hotspot was arriving as several places.** eBird issues a **separate
location id for every personal location**, so "Penny Creek Natural Area" came
through three times, each row holding one checklist. Places now merge by
**hotspot name** — what the reader actually reads — normalised for case and
whitespace, falling back to locId and then to a coordinate box when unnamed.

**And every checklist is kept.** A place that said *"3 reports"* while linking
one of them was quoting a number you could not open. All three now list beneath
their hotspot, newest first, deduplicated by submission id — which matters
precisely *because* of the name merge above, since the same submission can
arrive under two location ids.

**The chase radius applies here too, in both repos.** The section was listing a
bird 111 mi away beside one 8 mi from the house, in a report whose entire job is
*"where can I go and see this."* Now filtered to the same `CHASE_MAX_MI` the
rarity section uses, with far places collapsed into an expander rather than
dropped — same treatment and the same wording, because a bird you still need is
worth a longer drive on the right day. `report.py` gets the identical near/far
split, so the two repos still present the same content.

**Since v1.0.68 the app lets you CHOOSE that radius** (Settings → *How far will
you drive for a bird?*), and the Markdown report does not: it keeps
`report.CHASE_MAX_MI`. This is a deliberate, single-value divergence. The radius
only ever **filters what has already been fetched** — it never changes the fetch
plan, which is a static golden both repos are proven equal against — so the two
repos still see identical data and only disagree about which of it is "close".
The setting's own hint says so. It also states the mechanism past 31 mi: eBird
caps `dist` on its around-me feeds at 50 km, so a larger radius is served by the
whole-**county** feeds and reaches as far as those counties do, not evenly in
every direction.

The section documentation claimed *"collapsed but not filtered"* and *"no
chaseability gate — this is the full dump"*. Both were true when written and
neither is now, so both were rewritten in both repos.

## v1.0.38 — the drag: it was never a width, it was a missing `touch-action`

**Confirmed fixed on device.** Reported four times (v1.0.33 → v1.0.37) and "fixed" three
times before this. Each earlier fix was correct about something real and wrong about this.

**The answer.** Nothing was ever too wide. The app declared **no `touch-action` at all**,
so the root scroller permitted horizontal panning by default and iOS was panning the
**visual viewport** — which carries `position: sticky` chrome with it, which is exactly why
the screenshot showed the *navbar itself* moving. `scrollWidth === clientWidth` throughout.

```css
body { touch-action: pan-y; }               /* scrolls down, not sideways */
.leaflet-container { touch-action: none; }  /* maps still pan both ways */
```

**Why this worked when three width fixes did not.** `touch-action` is enforced by the
**compositor, not by layout**. Both previous guards (`html { overflow-x: clip }` and
`.panel { overflow-x: clip }`) can only contain content that *overflows* — and nothing did.
A property that doesn't care whether anything overflows was the only kind that could have
worked, and that was knowable from the sweep result *before* trying it.

`.leaflet-container` restates `touch-action: none` because an ancestor's value is
**intersected** with the element's, so `pan-y` on `body` would otherwise have taken
horizontal drag away from every map in the app. `none` is the mode Leaflet asks for anyway,
since it drives its own gestures from JS. Guarded, including the ordering of the two rules.

**The lesson, which cost four releases.** By v1.0.37 the sweep had checked every element in
the document, **both edges**, 320px–430px × text scale 1 → 1.75, and found nothing. *That
finding was the answer* — it ruled out the entire category of width bugs and pointed at
compositor behaviour — but three times running it was read as "look harder for a width
bug". A clean measurement is a result, not a failed search.

**Also shipped: 🐞 → 📐 Drag.** The debug panel gained a probe that reports
`visualViewport` scale / width / `offsetLeft` / `pageLeft`, layout width, `scrollWidth` and
`scrollLeft` at rest and at the peak of a gesture, names the extreme element on **both**
sides, and states in words which of overflow / zoom / visual-viewport panning occurred.
Every copied debug log now carries the same figures on a `geometry:` line. The three
previous fixes each cost a release largely because a device report could not carry a
number; that is now fixed regardless of what breaks next.

## v1.0.37 — the side-scroll: five real overflows, fixed, but not the drag

**Reported three times across three releases and "fixed" twice blind.** The
third report came with a screenshot, and the screenshot is what cracked it: the
whole page — navbar included — panned sideways, which is *chrome*, outside
every `.panel`. Both previous fixes and all three headless sweeps had only ever
looked **inside** panels.

⚠️ **This did not stop the drag.** Everything below is real and worth keeping —
these elements genuinely overflowed and genuinely needed fixing — but the drag
itself was a missing `touch-action`, found in v1.0.38. See above.

**The bug — `index.html`, `.cklrows`.** `white-space: nowrap` on `.when` was
written for the 3-column checklist row, where `.when` is an `auto` track
holding a short stamp like *Jul 31 5:06 pm*. The **labelled** variant
(`li.lblrow`, the WHERE / OBSERVER / LATEST rows) reuses that class in a
**2-column** grid where `.when` lands in the flexible track and carries the
value **plus a checklist link**. A flexible track defaults to `min-width:
auto`, so it cannot shrink below its content's min-content width — and `nowrap`
makes that width *the entire unbroken line*. The track blew out and took the
grid, the card, the panel and the page with it. `.where`, on the very next
line, already carried the `min-width: 0` guard that `.when` lacked.

**Measured:** Today's rarity reports, 375px viewport, text scale 1.75 —
`span.when` right edge at **458px against a 375px viewport, +83px**.

**Why it hid for so long, which is the part worth keeping.** `html` and
`.panel` both set `overflow-x: clip`, and one side effect is that
`documentElement.scrollWidth` is **clamped to `clientWidth`**. In the sweep
that finally caught this, `docScrollW` read exactly 375 in **all 28 sections**
while an element stuck out 83px. Any check keyed on `scrollWidth`,
`body.scrollWidth` or "can the document scroll?" is *structurally incapable* of
seeing this class of bug. Only a per-element `getBoundingClientRect()` sweep
can, because a rect is unaffected by ancestor clipping. The clip rules stay —
they are containment, not the fix.

Four more elements were found by the same sweep and fixed with it: button rows
now wrap (320px: `📍 Here` +22.8px, the birdlist copy button +15px), Contents
tiles and their labels may shrink, the needs-verification thumbnail yields
width before the ▲▼✕ touch targets do, and a hostname in a settings hint
breaks instead of widening the panel.

**The reporter was part of the problem, so it changed too.** The in-app 🐞
overflow reporter swept `.panel *` — the same blind spot — and skipped Leaflet
by testing `className`, which on an SVG element is an `SVGAnimatedString` and
therefore silently never matches. It now sweeps `body *` and skips Leaflet by
both the class *attribute* and ancestry.

**New: `npm run test:layout`, wired into CI.** jsdom has no layout engine, so
the 195-test suite is blind to geometry *by construction* — that is why this
survived three releases. `assets/audit-overflow.js` serves `www/` over HTTP,
drives real headless Chrome, walks every section and fails if any element's
right edge passes the viewport. Proven against the bug itself: reverting the
one-line fix makes it report `+98px  span.when`; restoring it reports clean.
Verified across 20 width × text-scale combinations from 320px to 430px and
Normal through Huge.

## v1.0.36 — the checklist pulse was sorted by a string that isn't a date

**The bug:** eBird's `product/lists` returns **two** date fields, and the
obvious one is the wrong one. `obsDt` is a *human* date — `"31 Jul 2026"` —
so sorting it lexicographically ranks **31 Jul above 01 Aug**, because `'3'`
sorts after `'0'`. A section whose entire premise is *newest first* silently
buried the newest checklists on the first of every month. `isoObsDate`
(`"2026-07-31 17:06"`) is the sortable one, and it is also the only field
carrying the **clock time**. Both repos now sort and render from it, so the
`When` column reads `Jul 31 5:06 pm` instead of a bare `31 Jul 2026` — for a
"what is happening right now" section, an 06:00 list and a 21:00 list are
different answers.

**Why the guard didn't catch it:** the fixture invented
`obsDt: '2026-07-31 06:00'`, an ISO shape eBird never returns for that field.
A fixture that doesn't match the real payload tests a world in which the bug
cannot occur — worse than no fixture, because it is green. Both repos now pin
the real field shapes and a **cross-month** pair.

**Timezone divergence, now removed.** `renderTides` read `Date.now()`
internally, so the whole section could only be tested at certain times of day.
CI ran at 01:31 UTC — before the fixture's first tide window opened — and
failed on a banner that is correct at 09:00 and absent at 01:31. It now takes
`nowMs` as a parameter, exactly as `tideNow` already did. Reproduced locally
under `TZ=Atlantic/Cape_Verde` (which put the wall clock in the same gap), and
the suite now passes at UTC, UTC−1 and UTC+14. **A render that reaches for the
global clock is untestable by construction.**

Also: standing *outside* the fetched windows no longer prints an empty state
line. The banner's job is "when is next prime birding", and that question has
an answer even when the predictions start later today.

## v1.0.35 — a hotspot's species list, the checklist pulse, and the tide now

**🕒 Recent checklists (new section, both repos).** Birdiest answers *where was
the best birding this week* by collapsing to one checklist per hotspot. That
collapse destroys the other signal: three lists filed at one park this morning
means people are **still there**. The new section keeps them, newest first, and
shares Birdiest's single cached `product/lists` fetch, so the second question
costs no extra network in either repo.

**🔥 Hot / 🥶 Cold / 🥇 destinations — the species lists now describe the
hotspot.** Reported from the device: a well-birded park read *"5 unseen · 7 more
species already seen"*. Nothing was wrong with the split; the **input** was.
Every card built its lists out of the region-wide `recent` feed, and that feed
returns **exactly one observation per species for the whole region**, so a
hotspot only ever received the species whose single region-wide representative
row happened to land there. Cards now hydrate from `data/obs/{locId}/recent`
after paint — still one row per species, but scoped to the LOCATION, so "one per
species" is now exactly the list wanted, complete, in **one call per card**
(cached per locId per day, pooled 3-wide, only for rendered cards). This is
backlog **F9's blocker surfacing as a UI bug**, solved for hotspot cards.

**🌊 Tides — a DIVERGENCE, deliberately.** The ask was *"it was difficult at a
glance to see current conditions and when next prime birding is."* Both repos
now mark **🦆 prime = an incoming tide in daylight** (a bird on every rising row
would say nothing the existing highlight does not; the marker earns its place
only by separating windows you can actually see birds in from ones at 2am), and
👀 for a rising tide after dark. Only the **app** additionally prints the live
state line — *rising now* / *falling now · next rising tide in 3h 20m* — marks
the row you are standing in, and drops windows that have already finished. Same
reasoning as the Quick-outing anchor divergence: **a Markdown report is
generated hours before it is read and does not know when "now" is**, so a
countdown printed in it would be a number that quietly goes wrong. The report
keeps the whole day's windows; the app keeps only the ones you can still chase.



The app ships all 10 reports. A **region picker sits in the Contents header and
in the section navbar** (v1.0.12), so you can switch without opening Settings;
Settings → "Default report" is the same setting and stays in sync. The choice
is persisted, so the app reopens on the last region you used.

Switching region rebuilds the report rather than just relabelling it: the
cached chase data and rendered lists are cleared, and **the Contents list is
regenerated from the sections that region's report builder actually emits**.
A rarity tracker has no counties and runs `report.py::build_rarity_report`, so
its county-only sections (birdiest checklists, hot/cold hotspots, convoys,
migration outlook, BirdCast, time-of-day) and its geo sections (trip planner,
destinations, closest spots, quick outing, excursions, conditions, new
arrivals) are absent from the menu instead of listed as dead ends.

**Home is per region** (v1.0.12). `ebird_home_{lat,lng,place}` and the tide
station are keyed by report slug, falling back to that report's `regions.py`
home coord — a home saved for Washington no longer decides chase distances on
the Big Island. Values saved before this migrate once into the region that was
active at the time.

Each report carries its own counties, home base, geo radius, and bundled
year-list seen set (`seed-birdlist.js` → `seenByReport[slug]`, generated to
equal `analyze.py`'s exact seen formula). The two rarity-tracker reports
(Lower 48, ABA Area) have no county feeds, so their chase tabs redirect to the
ABA rare-bird alert + rankings — matching the Markdown report, which builds
those two from the same SN10489 scrape.

## Automated parity guarantee (same APIs · same inputs · same outputs)

The chase engine is not re-implemented in the app. Both the app and the report
run the **same orchestration** — `computeChaseViews()` in
[`www/logic.js`](www/logic.js) (`BirdLogic`) — which the report pipeline is
proven equivalent to by a cross-language test suite in the sibling repo:
[`birding/tests/parity/`](https://github.com/WyattHoutz/birding). Run it with
`python tests/parity/run_all.py`.

For every shared fixture it asserts, on **both** the live Python report code
and the app's JS `BirdLogic`, that they agree on 11 projections:

- **Same APIs** — `feed-plan.json`: identical eBird endpoint paths, query
  params, feed **merge order**, and per-county convoy (`product/lists`) feeds.
  The golden is captured from the report's real fetcher
  (`fetch_ebird._build_jobs`) via a monkeypatched HTTP layer, then the app's
  `planFeeds` / `requestUrl` / `mergePlan` / `planConvoyFeeds` must reproduce
  it byte-for-byte.
- **Same inputs** — both sides read the same fixture eBird rows.
- **Same outputs** — `merged`, `unseen`, `near`, `destinations`, `excursions`,
  `notable-today`, `tod-hours-built`, `tod-specialists`, `convoys`.

An app-side glue test, [`assets/smoke-wiring.js`](assets/smoke-wiring.js),
additionally proves `index.html`'s wired data layer (`getChase()`) reproduces
the golden destinations / excursions, and that `planFeeds` file names match the
`mergePlan` map keys for all 10 reports.

### A second deliberate asymmetry: regions you add yourself are app-only

`regions.py` is a Python module compiled into the report generator, so **a region
invented on the phone can never appear in the Markdown report.** Like "near me"
above, this is a real feature difference and not a presentation one.

The report ships ten committed regions. The app shows those *plus* any the
reader adds — a trip to Victoria BC, a week in Hawaii — each with its own home,
its own chase radius, and its own cached feeds.

F362 adds an offline catalog of all 65 ABA jurisdictions to every app picker,
including onboarding. Selecting a new jurisdiction uses the existing runtime
profile path, never sets Home, and does not add it to Python's fixed reports.
An optional authenticated refresh updates public US/Canadian names. County
choices use a cached reference list without eagerly loading bounds; PM's empty
subdivision list is valid. Bounds remain lazy enrichment for calculations.
Reference-point time zones and US-only history retain their stated limits.
This does not make county selection an app-wide evidence filter (F669).

Three rules keep this from becoming drift:

1. **`logic.js` never learns about them.** That module is proven equal to
   `regions.py` by the parity suite, so a user row in its `REPORTS` map would
   make the two disagree *by design*. User regions are merged one layer up, in
   `index.html`, on top of `BirdLogic`.
2. **Their slugs are namespaced** (`u-…`) and validated on read, so a stored
   region can never shadow a built-in — an edited export naming itself `wa`
   is refused rather than silently replacing Washington.
3. **They are geo-only** (`counties: []`), which is not a special case: the
   rarity trackers already ship no county feeds, so `planFeeds` needs no new
   branch. When F1 step 4 derives counties from the chase radius, user regions
   gain county feeds with no change here.

A user region deliberately starts with an **empty seen list**, because it has no
`birdlist-*.md` behind it. On a trip that is very nearly the truth, and it means
a new region is useful the moment it is created rather than after an import.

### A deliberate asymmetry: "near me" is app-only
The report ranks everything from **home, and only home**. The app ranks from home
*or* your current location *or* a place you search for.

This is a **real feature difference, not a presentation one**, so it is recorded
here rather than discovered in a diff. Both repos used to carry a second FIXED
anchor — a stored workplace (`work_lat` / `work_lon` in `regions.py`,
`ebird_work_*` in the app). It measurably helped: of 138 live WA locations, 59
(43%) were closer to the office than to home. It was retired in **F1 step 1**
anyway, because it was a *guess* about where you would be, hand-kept in sync
with a geocode, and it could not serve a friend's house, a new lunch spot, or
being away on a trip.

The replacement is not symmetric and cannot be. **A generated Markdown file has
no "current location"** — it was written hours ago. So:

| | report | app |
|---|---|---|
| fixed anchor | home | home |
| transient anchor | — | current location · searched place |
| map pins | `🟢 h = home` | home + the anchor in use |

The retired 🏢 pin and its `🔵 w = …` legend entry are simply gone from the
report. Everything else about anchors stays shared: `anchorsFor()` in
`logic.js` is still the single definition of *which anchors exist and in what
order*, still ported 1:1 from `report.py`, and anchors still **rank only** —
they never reach `planFeeds()`, so they cannot change which birds either side
knows about.

### Files authored once and shipped twice

Three data files live in **both** repos and are compared **byte-for-byte**, not
"equivalent JSON" — a vendored copy that may drift is not a shared file, and
comparing parsed objects would let formatting rot silently until someone diffed
them by hand.

| file | what it carries | guarded by |
|---|---|---|
| `www/section-docs.json` | the "how is this calculated" note per section | `test_section_docs.py` |
| `www/scope-sites.json` | hotspots where a scope changes what you can ID (🔭) | `test_scope_sites.py` |
| `www/travel-zones.json` | what a ferry or bridge costs, as travel zones | `test_travel_zones.py` |

Because the comparison is byte-level, **line endings are content**. All three
are pinned `text eol=lf` in the `.gitattributes` of *both* repos: these are
separate checkouts with independent `core.autocrlf`, so pinning one side only
narrows the window rather than closing it. Adding a fourth shared file means
editing two `.gitattributes`.

`travel-zones.json` additionally has its **logic** shared: `travel.py` and the
`travel*` functions in `www/logic.js` are ports of each other, and
`test_travel_zones.py` runs both over the same 28 anchor/place pairs. The rule
that keeps it safe is that the water penalty **ranks and labels but never
filters** — every entry point takes the straight-line distance as an argument
rather than computing one, so nothing can substitute a penalised distance into
an inclusion test. That is not a stylistic preference: a real chase showed a
ferry-gated hotspot 17 mi away scores 52 effective miles, so a penalised 35 mi
radius would have dropped it — and since rarities arrive through the geo feed,
dropped it invisibly rather than merely ranking it lower.

F254 adds a second shared layer without bundling county data. The app fetches
eBird county names and bounding boxes directly, while `county_scope.py` is the
Python reference for the same geometry. `test_county_scope.py` independently
enumerates the expected Washington sets, then proves both sides use the nearest
bounding-box edge, recompute from Home, derive the Half-day/Full-day ceilings
from `travel-zones.json`, and classify the actual hotspot rather than its
county. County bounds decide what is worth fetching; they never promise how
long the destination itself takes.

## County-scoped auxiliary panels

Beyond the chase engine, the auxiliary panels — BirdCast, time-of-day
specialists, hot/cold hotspots, migration outlook, weather-tides, birder
convoys, and birdiest checklists — are scoped to **each report's counties**
(and its NOAA tide station), exactly like the matching `report.py` sections
(`section_birdcast`, `section_time_of_day`, `section_cold/hot_hotspots`,
`section_migration_outlook`, `section_weather`, `section_birder_convoys`,
`section_birdiest_checklists`). The two rarity trackers (Lower 48, ABA Area)
have no counties, so every one of these panels shows a graceful "not
applicable" notice — matching the report, which returns `[]` and skips them.

These panels remain **live on-device approximations**: they call eBird
directly and pool samples across taps, so they use a different data source
than the report's committed offline caches (e.g. `migration-cache.json`,
accumulated daily time-of-day snapshots) and won't be byte-parity with a
given day's Markdown. What is guaranteed is that their **geographic scope,
thresholds, and — where shared — their math** match the report: convoys and
time-of-day specialists run the parity-tested `BirdLogic.convoyDetect` /
`todSpecialists`; BirdCast links and the tide station equal the report's; and
hotspots / migration / birdiest use the report's per-county feeds and
selection rules. Cache keys use the report **slug**, so a custom region that
shares an eBird scope with a built-in region cannot collide with it.

**Legend** — ✅ Done · 🟡 Partial · 🔜 Planned (feasible on eBird API) ·
🧪 Planned (needs historical/stats data) · 🌦️ Planned (needs non-eBird source) ·
⛔ Not feasible (eBird has no public API — website-scraped in the report) ·
➖ N/A on mobile

## Rarities & targets

| Report section | App feature | Status | Notes |
|---|---|---|---|
| 🔴 Happening now — birds a crowd is chasing | **Happening now** | ✅ | New in v1.0.16. Answers the one question no other section could: *what are people dropping everything for right now?* Motivating miss — ~20 birders saw a Tufted Puffin at the Edmonds waterfront and two of them year-ticked it, and neither repo said a word until the next day; the Terek Sandpiper at Stanwood and the ABA Ruff / White Wagtail / Red-necked Stint went the same way. `section_surge` ↔ `BirdLogic.surgeEvents` / `tickCascades` / `hotspotConvergence`, held to byte-identical results by `tests/parity/test_surge.py`, which runs one fixture through **both** languages. **Three independent lanes** so one failing source can't blind the section: (1) *observation surges* — distinct observers per species per 300 m cluster in the last 36 h vs that species' own trailing norm; (2) *leaderboard cascades* — 3+ of the top 100 adding the same bird within 3 days (sees the whole region, lags ≤1 day); (3) *hotspot convergence* — species-blind, a spot outdrawing **its own** norm, which is the only lane that fires when the bird was never flagged notable (the puffin is locally regular). Every lane reuses a feed another section already pays for. **Observers, not checklists** — one birder filing three lists at a stakeout is how a quiet spot fakes a crowd. **Not filtered to unseen**: a mob on a bird you have is still news, so the row says ✅/🔍 and lets you decide. **v1.0.29 fixes the cascade lane's name-to-code lookup, in both repos.** The lane resolved species names ONLY from the observation feeds this section had already fetched -- free, but those feeds are notable/hotspot-recent and therefore rarity-biased. A cascade is a bird several top-100 birders just added to a YEAR list, which skews the opposite way, to regular migrants. **Pectoral Sandpiper is the exact shape of the bug:** code `pecsan`, present in the WA species list, absent from every notable feed -- so the app printed *"could not resolve this name to an eBird species code"* about an entirely ordinary bird, and lost its link, its photo and its where-to-go feed with it. The message blamed the NAME when the dictionary was simply the wrong one. Resolution is now two-tier: the already-fetched feeds first (still free, still the common case), then the **region species index** -- which the old comment rejected as too costly but which already exists for the watchlist add field and is cached in localStorage for a day. Only a bird genuinely absent from the region list now goes unlinked, and the message says that instead. The Markdown report had the same gap in a quieter form -- it printed the species as **plain text**, linking nothing -- and now links it through `ebird.name_to_code()`, a full-taxonomy map already cached for other sections. | **v1.26.15 closes an UNDECLARED divergence (F162).** The app has excluded rarity codes from the surge lane since **v1.14.0** — *"i dont want to repeat rarities list … this should be a list of birds that are getting particular attention but didnt make the aba list like the wandering tattler"* — and `report.py::surge_events` had **no exclusion at all**, while this row went on claiming byte-identical results. Found by auditing the backlog against the repo, not by any test, because `test_surge.py` exercised the pure rule and neither side's CALLER. The report now mirrors it: `surge_events(..., exclude_codes=...)`, derived at the call site from `kind == "Rarity"` exactly as `index.html` derives it, and the parity fixture now runs the exclusion through **both** languages. Mirrored rather than documented as a permanent difference, because the app's behaviour is the one that was asked for and a report that repeats its own rarities section is answering a question it already answered further up the page. **The lesson is the general one:** a difference is survivable, a difference this file denies is not — parity is only worth stating if it is checked.
| 🌅 Today's rarity reports | **Today's rarity reports** | ✅ | Renders `BirdLogic.computeChaseViews().notableToday` — the parity-tested port of `section_today` (today's `obsDt` only, one row per checklist, newest first). Before v1.0.14 it read a raw `recent/notable` feed, which is eBird's **14-day** window, so the app showed birds the report never listed. v1.0.22 gave it the full-profile treatment then used by the ABA section. **v1.0.28 reverses that decision, in both repos.** This section is a list of **every rare-bird checklist filed today** — one row per report, sometimes a dozen — and a full-bleed photo card per row turned a scannable list into a scroll. The rarity-evidence columns went with it: they are a claim about a **species**, so repeating "42 reports · 7 days" on each of five checklists restates one fact five times. The report drops the *How rare* column and the app renders the shared list card; depth about how rare a bird actually is lives in a species-level surface instead. **v1.0.30 takes it one size smaller still, to the small card**, at the user's request. Nothing was dropped: the icon, linked name, 🔍/×N/📍/⚠️ tags and distance stay on the row, while **Where**, **Observer** and **Latest** sit beneath it. F304 later removed Mega's parallel profile entirely; `rarityStats` now feeds the one Stakeout medium card only when that bird was opened from Mega. |
| 🚨 Last 7-Days rarity reports | **Last 7-Days rarity reports** | ✅ | Own section (v1.0.7). Notable feed grouped by species with reports / observers / latest, scoped by `regions.py` rarity exclusions. Ports `section_rarities`. **v1.0.28 makes this the section that answers "how rare, really".** Each species is a medium card — name in the header, day count · report/observer/location counts · distance in the sub-header — with the closest hotspot and the latest checklist below it, and the full checklist list behind an expander rather than inline. That is the same shape the Markdown report uses (a `<details>` per species), and it is where the rarity evidence moved to when Today's rarities gave it up: here the row IS a species, so the numbers are stated once for the thing they describe. |
| 📋 All unseen reports | **📋 All unseen reports** | ✅ | Every unseen report, collapsed to one row per species-per-place (250 m clusters, mirrors `_group_unseen`), nearest first. |
| 🥚 Easy misses — common birds you haven't logged | **Easy misses** | ✅ | New in v1.0.16 — the highest hit-rate list in the report, and the last genuinely missing section. Ports `section_common_missing`: species **not** on your year list, ranked by **location-days** then frequency (a bird reported from eight places is one you can go and get; eight reports from one feeder is one lucky yard), each row offering the nearest 3 spots. **v1.0.22 makes the frequency bar adaptive in both repos.** A fixed ≥40%-of-days bar is correct but useless by mid-year: the genuinely common birds are already on the year list, so the section had thinned to two rows. The bar now steps 40% → 25% → 15% → 8% until 10 species qualify, exactly as Quick outing widens its radius — **and both repos print which bar was actually used**, because ">= 15% of days" is a materially different claim from ">= 40%" and a silently relaxed threshold is a lie by omission. **The sampling window is the one deliberate delta:** the report derives prevalence from every daily snapshot it has committed (75 days today) via `_build_local_prevalence`; the app has no such archive, so it samples the **last 30 days** live from each county's `historic/{y}/{m}/{d}?detail=full&cat=species` feed on the background lane. `cat=species` drops sp./slash/hybrid/domestic server-side — exactly what `report._non_countable_codes()` strips. A past day's checklists never change, so each fetched day is cached permanently: the first run pays ~60 background calls, later runs fetch only the days that have appeared since. |
| 🗺️ &lt;region&gt; unseen — closest first | — | ➖ | Overlaps three sections the app already carries (**Targets near you**, **Closest spots**, **Easy misses**). Merging the four "what haven't I seen?" views is a product decision about which axis you actually chase by — see the backlog before porting one of them in isolation. |
| 🔬 iNaturalist unseen | — | ➖ | Beta section reading a **non-eBird** source (iNaturalist). The app has no iNaturalist client, and adding one buys a second taxonomy to reconcile for a section that is still experimental in the report. |
| 📅 Year-to-date ABA rarities | — | ➖ | Rarity-tracker-only archive of every ABA rarity so far this year, accumulated from committed daily snapshots the app doesn't have. The app shows the **live** ABA alert instead, which is what you'd chase. |
| 🔍 Watchlist (verification chases) | **❓ Needs verification** | ✅ | New in v1.0.23. The list is the one input that changes what "seen" MEANS: `seen = (year list ∪ imported codes) − watchlist`, so a tentative ID keeps surfacing as a target in Closest spots, Easy misses and everywhere else until you confirm it. The app ports that subtraction exactly (`getReportSeen`) and renders the same chase view the report does — nearest recent report per tracked species, closest first, silent species still listed so the inventory is complete. **It also MANAGES the list, which the report cannot:** search the region's species, ▲ ▼ reorder, ✕ remove — same controls and same layout as Favorite hotspots. **One deliberate divergence, and it is a hard constraint rather than a shortcut:** `birdlist-needsverification.md` lives in the PRIVATE pipeline repo and the app has **no runtime GitHub dependency**, so app edits are device-local. A 📋 button emits the exact `N. Common Name` shape `analyze.py` parses back, and the UI says so instead of pretending the edit round-trips. Un-tracking a species restores it to the seen set **only where that report actually held it back** (`watchHeld`, computed in `build-seed.js` before the subtraction) — otherwise dropping a bird you never recorded would invent a year tick. |
| 🦤 ABA Code 3+ rarities | **ABA Code 3+ rarities** | ✅ | Direct (keyless) read of the public ABA Rarities alert page; for county reports it filters to the active state and groups by species exactly like `section_state_aba_rarities`. In-app login is only a fallback. Ports `aba_rba.py` incl. `_resolve_subnational1`. Both repos print Reports · Observers · Places · Days. **One deliberate divergence:** the app also shows ABA-wide locations and states/provinces from the uncapped US+Canada species feeds; the report is state-scoped. **v1.0.25/26 — the ABA-wide stat, twice wrong.** Alert row counts measured a slice of the page's fixed 500-row budget, while the species-country endpoint returns one observation per location. The app therefore says **locations ABA-wide**, not reports. **v1.0.27 detects and states the raw 500-row cap before state filtering**, including that taxonomic ordering can remove whole species from the tail. **F304 consolidates detail into Stakeout bird without deleting evidence.** Mega remains a medium-card species index; photo, name, chevron and unclaimed row space route by exact eBird code. A transient context keyed by report slug, region, alert SID, ABA scope and load generation carries merged alert/archive rows and, only after selection, that bird's state/wide promises. The one Stakeout medium card immediately shows held ABA context, exact latest report and device history, then lazily adds finder evidence, state and ABA-wide spread, GBIF history and Wikipedia above its ordinary current-place rows. Duplicate reports merge field by field, including corrected newer report tuples, so alert observer/review values survive beside detail-feed `locId`, `sciName`, evidence and comments. Failures remain failures rather than false empty results; lazy callbacks publish only for the active generation/view/code, and Back returns to the source Mega list only while that exact view remains current. |

## Destinations & routing

| Report section | App feature | Status | Notes |
|---|---|---|---|
| 🥇 Top destinations | **Top destinations** | ✅ | Ports `score = Σ (3 if rarity else 1)` per unseen species, clustered by locId; inline SVG map + Maps links. |
| 📍 Closest spots with unseen birds | **Top destinations** (distance) | ✅ | Same ranking, **sorted closest-first with the distance in miles on every row** (v1.0.15), as the report prints it. Needs Home set. |
| 🚗 Top excursions | **Top excursions** | ✅ | Far-from-home clusters with soft distance penalty `score/(1+extra/30)`; needs Home set. |
| 🧭 Trip planner — half-day route | **Trip planner** | ✅ | Nearest-neighbour route through the top ≤6 nearby target hotspots; SVG map with route path + per-leg / round-trip miles. |
| 🚶 Quick outing — best hotspots close by | **Quick outing** | ✅ | `ref/hotspot/geo` hotspots within **5 mi** — an impulse detour of about five minutes (v1.0.15, both repos; was 15 mi). Quality (all-time diversity + recent activity) still decides *which* spots make the cut, but the table is **read closest-first**. The radius widens to 10 then 15 mi rather than print an empty section in a sparse region, and says so. **v1.0.22 makes the anchor a choice — the one deliberate divergence in this section.** The app offers 🏠 Home · 🏢 Work · 📍 Current location (unset anchors relabel to "Set home"/"Set work"; current location falls back to a typed place if location services are refused) and scans **one** circle around whichever you pick. A Markdown report is generated hours before you read it and cannot ask, so it keeps ranking from the fixed configured anchors. Same scoring, same widening ladder, same closest-first order — only the centre differs. **v1.0.31 makes 📍 Current location actually work on device.** It called `navigator.geolocation`, which is the wrong API inside a Capacitor app: WebKit only honours the web Geolocation API on origins it considers secure, and Capacitor serves the app from `capacitor://localhost`, so on iOS the object *exists* (every `if (!navigator.geolocation)` guard passes) and then calls **neither** callback — no prompt, no error, no result, just "Asking for your location…" forever. It now goes through the native `@capacitor/geolocation` bridge to CoreLocation, which is not scheme-bound, with the web API kept only as the browser-preview fallback. Two further fixes ride along: iOS refuses the request outright unless `NSLocationWhenInUseUsageDescription` is in `Info.plist`, and since `ios/` is regenerated by CI on every build that key is injected by the workflow rather than committed; and the wait is now bounded by **our own watchdog**, because a `PositionOptions` timeout is enforced by the implementation and therefore cannot fire when the implementation is the thing that went quiet. Every failure — refused, silent, absent — still lands on the same typed-place fallback, and a refusal names the iOS switch to flip instead of quoting the browser's words. |
| 📍 Favorite hotspots | **🔖 Favorite hotspots** | ✅ | Pin any hotspot from the lists (⭐); per-hotspot recent sightings via `data/obs/{locId}/recent`. **v1.0.22 makes the list editable in place**: a lookup field adds a hotspot by name (`ref/hotspot/{region}` scoped to the report's counties) without having to find it in another section first, and every row carries ▲ ▼ reorder and ✕ delete controls. Order is the user's, so it is stored, not derived — the report reads the same saved order. **v1.0.24 brings the CONTENT to parity, which is the part that was actually missing.** The app showed a name, a Maps link and a tap-to-load dump of every species at the spot — including the ones already on your year list, which answers "what lives here" rather than "should I drive there today". It now ports `section_favorites`' filter exactly: rarities (⭐) → watchlist verifications (🔍) → species not on your year list, newest first within tier, capped at 12, with the same header (distance from home · species in 7d · **reports in last 24h**) and the same empty-state sentence rather than a blank row. Your own checklists are dropped in both repos — favorites surface what OTHERS are finding at your regular spots. **One deliberate divergence, in the rarity input:** the report holds `rarity_codes` from the day's snapshot, while the app reuses the merged feed the chase sections already fetched (`kind === 'Rarity'`), so the section costs one hotspot feed per pin and **no** extra notable call. Detail is cached per `locId`, so ▲ ▼ ✕ repaint from memory instead of refetching. **v1.0.30 fixes the layout, which was still the app's own.** The bird rows are now built by the shared small species card rather than hand-rolled markup, so this section inherits every fix the other lists get (and four raw `target="_blank"` links became Capacitor-safe `data-href` in the process). The hotspot name went 19px → **24px**, because at 19px it did not outrank the 17px species names beneath it and the row read as birds with a caption instead of a place with birds under it. The distance and the map link moved **out of the title and below the card**, where the other hotspot sections put them — crammed into the heading they made the name a caption with facts stuck to it, and the inline 🗺 duplicated the Open in Maps link sitting immediately below. |

## Hotspot intelligence

| Report section | App feature | Status | Notes |
|---|---|---|---|
| 🦜 Birdiest recent checklists | **Birdiest checklists** | ✅ | Per-county `product/lists` merged, then mirrors `section_birdiest_checklists`: dedup by checklist, last 7 days, public hotspots only (skips restricted), best checklist per hotspot by `numSpecies`, within 40 mi of Home, top 25 — with observer + checklist link. |
| 🔥 Hot hotspots — recent surges | **Busy Patches** | ✅ | F1197's device browse uses live party activity, matched reference history, compact reasons and range/sort controls. `busyPatchActivity` and `busyPatchList` are shared with Python and parity-tested. The archived report retains its legacy species-richness output and `section_hot_hotspots`; shared observation acquisition remains available for unchanged Cold behavior. This declared rendering/acquisition delta does not change the five-party/four-times Bird Gen alert policy. |
| 🥶 Cold hotspots — overlooked gems | **Cold hotspots** | ✅ | High all-time diversity (`≥100`), currently quiet hotspots within 35 mi of Home, ranked by the report's pre-refinement `upper_score = all-time × √(1 + min(silent days, 30)) ÷ (dist + 5)`; `latestObsDt` overridden by the recent feed. Shares the per-county hotspot fetch with Hot hotspots. (Report additionally refines the top ~30 with per-hotspot historic sampling; the app uses the metadata pre-rank to stay at 2 calls.) |
| 👥 Birder convoys | **Birder convoys** | ✅ | Detects birding groups from the report's **per-county** `product/lists` feeds (merged, last 7 days): dedupes checklists by `subId`, skips your own, groups by shared `locId`+exact submitted time (eBird's shared-checklist signature). A convoy = ≥2 birders sharing ≥2 stops in one day; sorted by **date, newest first** (top 10). Detection runs the parity-tested `BirdLogic.convoyDetect` — same as `section_birder_convoys` (`CONVOY_LOOKBACK_DAYS=7`, `CONVOY_MIN_STOPS=2`). Since v1.0.14 each convoy renders as its own block — *Mon D Convoy of N* (v1.0.15), a map of its hotspots, an **unseen** species list, a **seen** species list, then the numbered stops with one checklist link per member labelled by `subId`. Nothing is collapsed and no member names are printed. Species are pooled from each stop's `product/checklist/view/{sub}` obs and hydrated automatically. Layout is guarded by `birding/tests/parity/test_convoys.py`. v1.0.15 fixed a false-unseen bug: `isSpeciesSeen` compared only the raw code and an exact name, so *Dark-eyed Junco (Oregon)* read as unseen for anyone with a Dark-eyed Junco on their year list. It now follows the taxonomy `reportAs` chain (a port of `analyze.py::_resolve_species`) and falls back to the name with its parenthetical form stripped. Bird lists are flex rows, so a floated thumbnail no longer stacks them diagonally. **v1.0.68 renders each stop as a small hotspot card** — the first real caller of `HotspotCards.small`, which `docs/CARDS.md` had listed as unused, so its markup had never been exercised against a real stack. Hand-rolled markup here is why this one list never picked up the map-pin badge, the distance or the tap targets every other list of places in the app has. Each stop's badge is the SAME numbered bubble the map draws above it, in the same colour, and each convoy gets its own colour so two routes on one screen are two routes. **The number carries the correspondence; the colour is secondary** — the palette is chosen to stay apart under red-green colour blindness and contains no purple, and it is delivered as one CSS variable so the card and the pin cannot drift to different colour lists. |
| ⏰ Time-of-day specialists | **Time-of-day specialists** | ✅ | Accumulates **per-county** checklist observation hours (`historic/{y}/{m}/{d}` daily snapshots + each county's Notable feed); the dawn (≥50% before 7am) / dusk-night (≥30% after 7pm) split delegates to the parity-tested `BirdLogic.todSpecialists` (report `time_of_day.py` thresholds, `MIN_OBS=5`). Sample grows richer each run. |

## Personal stats

| Report section | App feature | Status | Notes |
|---|---|---|---|
| 🐦 header — year list count | **My Ticks** count | ✅ | Current-year species count from the imported CSV's Date column, or from explicitly loaded sample data. Top-100 rank in **My eBird rankings**. |
| 🐦 {year} Year List | **My Ticks** list | ⚠️ deliberate live delta | The bundled baseline is the same per-report year list the report prints — oldest numbered 1, newest first, species → `/species/{code}/{state}`, date → `/checklist/{subId}`, location link, "all obs" lifelist link, plus a thumbnail per entry. Built by `assets/build-seed.js`, whose parser mirrors `report.py::_parse_lower48_year_list` exactly (section-aware, native-only) and is cross-checked in CI. The installed app can then lead that archived snapshot: ordinary reports harvest the reader's recent public county checklists, while the countyless ABA and Lower 48 trackers read the signed-in eBird year list directly. Those live additions remain report-owned and never flow back into the static Markdown report. |

## Environmental (non-eBird sources)

| Report section | App feature | Status | Notes |
|---|---|---|---|
| 🌤 Conditions — weather + tides | **Conditions for chasing** | ✅ | NOAA `api.weather.gov` 4-period forecast (🐦 southerly-wind flag) + NOAA CO-OPS tides (defaults to the report's tide station; inland reports have none) + locally-computed sunrise/sunset, first/last light, daylight length, and moon phase. Called straight from the device — no GitHub. The tide table is **one row per window** (v1.0.15, both repos) rather than one per turning point, with the rising (incoming) windows marked 👀 and bolded — that is the one row in the section that should make you leave the house. The last turning point of the day emits a trailing "→ overnight" window so an overnight incoming tide isn't dropped. |
| 🛬 On passage — What’s arriving and leaving | **On passage** | ⚠️ deliberate delta | The shared base is still ~2 years of weekly (`historic/{y}/{m}/{d}`) checklists **per county**, merged into one sample per week, with the same two-week arrival/departure window and `migration.py` rules. The archived Markdown report remains county-history-only. F268 enriches this existing app section — **not a second menu tile** — with a daily current-year eBird regional first-report page and bundled state-wide GBIF timing only for species absent from county history. County history wins per species. A first report is attached as an observed fact rather than overwriting the forecast; Washington's 2026 Western Tanager on January 2 and Rufous Hummingbird on January 5 show why an early record is not automatically a passage wave. F269 adds an app-only, zero-call countdown from exact published Global Big Day, October Big Day and GBBC dates; it uses the report-local calendar day and stops after the final announced date instead of inferring another one. Sensitive rows remain presence-only. Equal-time rows use species code rather than locale-sensitive common-name ordering. Shared interpretation and precedence are guarded by `birding/tests/parity/test_first_year.py`; HTML parsing, redaction and the bundled event calendar stay app-specific. |
| 🌙 Nightly migration — BirdCast | **Nightly migration** | ✅ | Season-aware **per-county** deep links to BirdCast's live radar dashboards (`dashboard.birdcast.org/region/<county>` for each report county); knows the live-forecast windows (Mar 1–Jun 15, Aug 1–Nov 15) and shows the next active date between seasons — same season logic as the report's `section_birdcast`. No API (BirdCast has none). |

## Leaderboards (website-scraped in report; read directly on device)

| Report section | App feature | Status | Notes |
|---|---|---|---|
| 🏆 eBird Rankings — <region> | **eBird Rankings & Top 100** (standing) | ✅ | Direct keyless read of `ebird.org/top100`, cached once per day like `rankings.py`. Scoped to the selected region’s own board via `rankings.py::primary_region_for()`, mirrored by the app’s `rankPrimaryRegion()`. v1.0.13 makes the app **verify the region eBird declares on the page it served** (canonical link / hidden input) and refuse a mismatch, retrying alternate URL forms first — on device the request crosses Capacitor’s native HTTP stack and a shared eBird session, either of which could hand back a different board that parsed perfectly under the wrong heading. v1.0.15 prints the rank **out of the number of eBirders**, as the report does; `product/region/{rc}/ebirders/count` rejects a normal API key, so the app lifts eBird's own web token exactly as `rankings.py` does (resolved by parameter *name* so eBird can reorder its minified args) and omits the field size rather than fail if it can't. |
| ↳ Top 100 eBirders (same section) | **eBird Rankings & Top 100** (board) | ✅ | v1.0.12 folded the report’s separate `## 🥇 Top 25` headings into the rankings section in BOTH repos — one region, one standing, one board. Highlights your row. v1.0.16 widens both sides from 25 to the full 100 eBird publishes (`rankings.TOP_BOARD_N` / the app's `TOP_BOARD_N`) and drops the *Checklists* column: rank, birder and species answer "who is ahead of me and by how much"; checklists is effort, not standing, and cost a quarter of the width on a phone. In the **report** the 100 rows sit inside a collapsed `<details>` — each committed day is a dated snapshot of the board and eBird publishes no historical endpoint, so it has to stay in the file without pushing the rest of the report off the screen. |
| ↳ rank history / trend | **eBird Rankings** (trend) | ⚠️ | App-only, and *cannot* be brought to parity. `ebird.org/top100?year=` is year-to-date only, so a past standing can never be re-fetched. The report gets history for free (every committed `reports/<region>/<date>.md` is a dated board); the app has no GitHub access by design, so it records `{d, rank, species}` to `localStorage['ebird_rankhist:<region>']` on each successful read — one entry per region per day, capped at 180 — and renders a sparkline. **Forward-only: it starts the day you install and can never be backfilled.** |
| 🔭 Leader Board Ticks | **Leader Board Ticks** | ✅ | v1.0.13 scoped this to the report’s **own** board in BOTH repos. Both sides pooled every board they fetched (WA also fetches Lower 48 for `section_year_list`), so a Washington chase board listed Palila, California Gnatcatcher and Yellow-headed Amazon — 20 of 33 rows unchaseable — each flagged 🔍 as a WA target. Guards: `tests/parity/test_last_new.py` + a `dom.test.js` fetch-count check. v1.0.15: large icon + title, the bird links to its region-scoped species page (`/species/{code}/{state}`), and `LAST_NEW_FRESH_DAYS = 3` means every checklist from the last three days is shown — the 5-row cap is now a floor, not a ceiling, because a 3-day-old list is still chaseable. **v1.0.30 fixes the type ranking, which had it backwards.** The roster of who added the bird was set at the same size as everything else, so a list of eight names visually outweighed the species it was about. Sizes are now assigned by what a list *is* rather than by which section shows it: the bird name **29px** (it is the subject) > the checklist rows **17px** (they are the thing you act on) > the roster **14px** (it is corroboration, read at a glance). A guard parses the actual px values so the ranking cannot silently invert again. **v1.0.68 splits the board into 🔍 Still needed and ✅ Already on your year list**, in BOTH repos — it is the longest table in the report and the magnifier was carrying the whole distinction alone. A tick you already have says what is moving; it is not a reason to go anywhere, and interleaved it sat at the same weight as a bird you could add. The app resolves every species code from its ONE region-wide feed *before* the board paints, so a row cannot start under one heading and jump to the other as its own checklist feed lands. |
| 🏅 Your state rankings | — | ➖ | Rarity-tracker-only cross-region table (`section_state_leaderboards`). The app scopes to one region by design — switch regions in the nav to see another. |

### Go birding: one anchor, four algorithms — and it is app-only

Quick outing could always be ranked from **Here**, **Home** or a place you
**Find**. Since v1.0.74 so can **Top destinations**, **Top excursions** and
**Closest spots with unseen birds**: the same three options, in the same order,
on all four.

They are one template with four algorithms, not four menus. `getAnchors()` was
already the single point every section's ranking flowed through, so honouring
the chosen origin there gave all four the behaviour at once — each keeps its own
question (best all-time hotspots, multi-stop routes, an impulse detour, the
nearest bird you still need) and they now all answer it from the same place.

Quick outing's chips NAVIGATE (it is the destination you are switching between);
the other three RE-RANK in place. Different verb, identical options.

**This is app-only and cannot be brought to parity.** The Markdown report ranks
from a fixed anchor because it is generated hours before it is read — it cannot
ask where you are standing. Home remains the default precisely so that an
untouched section still matches the report exactly; the divergence only exists
once the reader chooses otherwise, which is a thing only a phone can offer.

Same asymmetry, same reasoning as F1 decision 2, which retired the stored work
anchor in favour of near-my-current-location.

### Today's rarities: the card head opens the CHECKLIST

Everywhere else a species card is ABOUT A BIRD, so its icon and name go to the
eBird species page. Today's rarities is not: it is one row per **report**, and
what you want when a rarity turns up is the checklist that reported it — the
photos, the notes, exactly where the observer was standing. So in the app the
icon and the name both open the checklist. A row with no submission id falls
back to the species page rather than rendering a dead name.

The Markdown report keeps the species link, and that is not drift: a table has
room for both, and it already prints the checklist in its own cell. The app's
card head is a tap target on a phone, where the choice is exclusive.

The species page is one section away either way — Last 7-Days is these same
birds seen as species rather than as reports, and Species lookup answers for any
bird by name.

### "…and N more" — a real expander in the app, a link in the report

Every capped list said *"…and 188 more checklists"* and gave the reader no way
to reach them: dead text stating the one thing they already knew.

**In the app it now opens**, and it builds the hidden rows only when it is
actually opened. That laziness is the design, not an optimisation: the caps
exist because the enumeration is genuinely expensive — one Latest-ticks row
measured 18 KB and the section 205 KB, 38% of the whole report, which is what
`LAST_NEW_MAX_CHECKLISTS` was introduced to stop. Rendering the remainder up
front would hand all of it back for a disclosure most readers never open.

**In the report it cannot open**, and this is a deliberate asymmetry rather
than an oversight. A committed Markdown file has no lazy tier: a nested
`<details>` there would enumerate every row into the file and undo the measured
size decision above. So the report keeps the cap — but the remainder stops
being dead. It links to eBird's own species page, which already lists every
recent report, so one line reaches what two hundred rows would have cost.

Both sides still state the same count from the same data. They differ only in
what the reader can do with it, which is the difference between a phone and a
file.

## App structure

| Report piece | App equivalent | Status | Notes |
|---|---|---|---|
| Contents (TOC) | Panel layout | ➖ | Single-screen app; panels replace a TOC. |
| ⓘ How this is calculated | **ⓘ button on every section** | ✅ | New in v1.0.22, and the only feature in this file that is **authored once and shipped twice**. `section-docs.json` documents each section's *summary · data it reads · how it is computed · limits*; the app bundles it (so the button works with no network) and `birding/section-docs.json` is a byte-identical vendored copy that `report.py::_inject_section_anchors` renders under each H2 as a collapsed `<details>`. Byte-identity, full coverage and absence of orphans are enforced by `tests/parity/test_section_docs.py` — the same enforced-mirror pattern as `logic.js` ↔ `report.py`. It exists because several sections answer a question the reader cannot reverse-engineer from the output: why Closest spots looks sparse, or what "easy" means in Easy misses. |
| Reports | — | ➖ | The report's index of published Markdown files. Meaningless on device: the app builds the report locally and never reads GitHub. |
| Run this on another computer | — | ➖ | Setup instructions for the pipeline repo, not a birding section. |
| Footer | Footer badge | ✅ | Version / phase badge. |

## App-only

**Species lookup (v1.0.37) — the one section that answers a question you bring
to it.** Every other "where is this bird" view in the app starts from a list the
app chose: your unseen targets, today's rarities, the closest spots. This one
starts from a bird *you* name. Type any species, and it lists every place it has
been reported in the last 30 days, with the checklist, count, date and distance
behind each one — sortable by date ("is it still around?") or by distance ("how
far must I drive?"), which are two different questions served by **one** fetch.

Built on `data/obs/{region}/recent/{speciesCode}` — the same per-species
endpoint F9 introduced, which is why it cost one fetch and one sort rather than
a new pipeline. It reuses `searchSpecies` to resolve a name to a code and the
shared medium species card to render the answer.

**It deliberately answers for birds you have already seen**, marked ✅ *already
on your year list*. That is the whole point of a lookup as opposed to the target
lists: "I saw a Western Grebe in March, where are they now?" is a real question,
and every other section in the app refuses it by construction.

**No report equivalent, and there should not be one.** A Markdown report is a
daily snapshot with no input box — a lookup is interactive by definition. It is
recorded in `report-contract.json` with `report: null` and a stated reason,
following the `settingsPanel` precedent, so the parity checker knows the
omission is intentional rather than a section that silently went missing.

Not a report section, but an app-native touch: the **Notable** panel shows an
in-app "N new since last check" indicator, using a region-scoped baseline of
rarity species codes in localStorage. True background / push rarity alerts are
deliberately out of scope — the app runs with no server (by design) and
free-Apple-ID sideloads cannot use push notifications.

**Text scale for low vision (v1.0.22).** Settings → *Text size* scales the whole
UI from Normal to Huge. Implemented as a single CSS custom property (`--s`) that
every `font-size` and every fixed icon box multiplies through `calc()`, applied
before first paint. CSS `zoom` was rejected outright: it silently breaks
Leaflet's container measurement and hit-testing, so the maps would have gone
subtly wrong at every size but 1.0. Changing the scale re-runs
`refreshVisibleMaps()` so Leaflet re-measures. There is no report equivalent —
Markdown inherits the reader's own browser or GitHub text size.

**Three card templates, and every list uses one of them (v1.0.28).** The report
is Markdown, so every section is a table and consistency is free. The app had
drifted into a dozen bespoke row layouts, and the reports that arrived were all
the same complaint about different sections: the title is too small, the title
is too big, it wraps oddly, the icons are grey squares. There are now exactly
three: **`.card-sm`** (a compact species row inside another card),
**`.card-md` / `.obs.xl`** (the workhorse — icon, header, sub-header) and
**`.card-lg` / `.cards`** (the full-bleed profile card, used only where the
section is *about* one bird). **The odd wrapping had one root cause, and it was
not the font size.** `.card-md` floated the thumbnail left, so the sub-header's
position depended on how many lines the title took: a short species name let the
sub-header ride up beside the photo, a long one pushed it below, and no two rows
in a list ever aligned. It is now a real **2×2 grid** — icon spanning both rows
in column 1, header and sub-header stacked in column 2, everything else full
width beneath — which is what was asked for and what makes a list of rows look
like a list. This requires `display: contents` on the wrapper the markup nests
the photo inside; every rule is `>`-scoped because a medium card now *contains*
a `.card-sm` species list, and a descendant selector would hand those nested
rows the outer card's typography. **Five sections that all answer "which
hotspots, and which birds are there" now render through one function**
(`hotspotCard`): Top destinations, Closest spots with unseen birds, Quick
outing, Top excursions and the Trip planner. They differ only in what goes in
the icon (a rank, a stop number) and which facts the sub-header carries, so a
fix to any of them is now a fix to all of them.

**The templates move into their own files, and there are now two families
(v1.0.30).** The ask was explicit: *"I want two versions of the templates, one
for displaying hotspots and one for showing species. I'd like this templated
source in separate files so that I can tweak them by looking at the sources."*
A card describing a **place** and a card describing a **bird** are not one
template with a different photo — a place needs a map link, a save control and
a list of what is there; a bird needs a photo, a name that links to its species
page and the facts that decide whether to chase it. Squeezing both into one
`.card-md` is why the hotspot sections kept needing per-section patches.
`www/cards-species.js` and `www/cards-hotspot.js` each ship small / medium /
large plus the placeholders (name, icon, distance, score) and inject their own
CSS. **They are the single source of truth, which meant MOVING the rules out of
`index.html`, not copying them** — the first pass duplicated them, which is
exactly the drift the split was meant to end, so a guard now fails the build if
any card rule is redeclared in `index.html`. The modules are **pure layout**:
they receive already-escaped, already-linked HTML and assemble markup, because
they load as separate `<script src>` and cannot see the escaping and
link-building helpers inside the app's single hoisted IIFE. That split is also
the point — layout is the part being tweaked.

**The medium hotspot card fixes what "collapse the species" was hiding.** Hot
hotspots put every species — seen and unseen together — behind one `<details>`,
so the one fact that decides whether to drive was a tap away on every row. A
hotspot card answers one question: *is this worth the drive?* Only the unseen
birds answer it, so they render **open**, as small species cards. The seen
birds still earn a place — they say the spot is alive rather than empty — but
they are context, so they **collapse**, with the count on the `<summary>`
because that is the only thing readable while it is shut. Open in Maps and Save
sit below both, as they already did in Quick outing. That whole shape is now
the medium hotspot card rather than one section's markup, and a guard pins the
open/collapsed split so no section can invert it. The number is drawn as a
clone of the Leaflet map pin — pin 3 on the map and row 3 in the list are the
same place — at the small-icon size, not the photo size, because a one- or
two-digit number does not need 92px and the difference goes to the name, which
is the part that wraps.

**v1.0.32 — the seen list belongs to the CARD, and there is now one definition
of "seen".** Two bugs, one shipped fix. First, only Hot & Cold actually passed
a seen list: they are the one pair that runs its own hotspot scan, while the
other five sections read the CHASE feeds, which carry every recent observation
and are then *filtered* to unseen for ranking — so the seen birds were fetched,
merged, distance-annotated and then discarded one step before the card. They
are now recovered from the same cached `cv.merged` the rows were ranked from
(`locSpeciesIndex` / `locSpeciesSplit`), so the collapsed list costs **zero
extra network** and cannot describe a different moment than the sub-header
above it. A caller either brings its own scored unseen list and we fill in only
the seen half, or it brings neither and both halves come from the index —
never one without the other, because a card showing the seen list while hiding
the unseen one answers *"is this worth the drive?"* with a confident **no**
about a spot with a target sitting on it.

Second, and worse: the app had **two disagreeing definitions of "seen"**.
`getReportSeen()` is the active report's year list, mirroring the Markdown
report; `isSpeciesSeen()` reads `localStorage` `ebird_seen`, which `applySeed()`
fills with the **combined cross-region** code list. Measured against the shipped
seed those sets differ by **28 codes on the Washington report (331 vs 303)**,
and on the Waikoloa trip report — whose entire premise is that every Big Island
bird is a lifer target — the combined set claims **all 331**. Hot & Cold ranked
with `isSpeciesSeen` alone, so a bird ticked in Missouri was reported as already
seen in Washington and buried in the collapsed context list: the section that
exists to say *"there are birds here you still need"* hiding 28 of them. Both
paths now resolve through one report-scoped `seenResolver()`, which also
respects `watchHeld` so a tentative ID deliberately held off the year list
still resurfaces as a target. Guarded by *a bird ticked in another region is
still a target in this report*, which derives its fixtures from the shipped
seed and fails if the seed ever stops diverging.

**v1.0.34 — four device reports, ONE root cause: an action-link rule was
styling card titles.** `index.html`'s
`.maplink, .extlink, .favlink, .mylink { margin-top: 8px; font-size: calc(13px
* var(--s)) }` was written for **action** links — "Open in Maps", "eBird". But
nearly every card **title** is rendered as `<a class="extlink">` (via `extA` /
`speciesLink` / `locLink`) *inside* `.ntext`, and a direct rule on the anchor
beats the size inherited from its container. **Every card name in the app
rendered at 13px with an 8px top margin regardless of what the card asked
for** — which is why raising `.hscard-md .ntext` from 23px to 46px in v1.0.32
changed nothing on screen, and why *"the font size still has not increased"*
was reported three times across two releases. The same fact explains three more
symptoms: the 8px margin inside a tall line box **is** the reported blank line
above the name; the 15px `.meta` was **larger** than the 13px name, so the
card's sub-header outranked its own title; and because `.hsnum` spans both grid
rows at 46px while a 13px + 15px text block is only ~33px, the grid **stretched
the rows** to fit the badge — the reported dead space under the number. A grid
distributes a spanning item's height across the rows it spans, so
`align-content` cannot fix that; only a taller text block can. The fix is
scoping rather than deletion — a link in a name slot now inherits the title's
typography and keeps only its own colour — and the sizes are then set by what
the text *is*: hotspot name **26px** > meta **17px**, species medium name
**29px**. 46px was deliberately abandoned once it began to render at all: a
real name like *Marymoor Park--Audubon BirdLoop/Interpretive-Boardwalk* wraps
to about five lines on a 430px phone, which defeats the request that started
this ("make this more condensed"). `26×1.15 + 2 + 17×1.35 = 54.9 > 46` is what
holds the rows apart, and all three terms scale with `--s`.

**This one could not be found in jsdom, and that is the durable lesson.** jsdom
has no layout engine: it reported the `.ntext` rule as winning, because it
never resolves which of two matching declarations actually reaches the box. A
headless-Edge CDP probe measured the anchor itself — 13px before, 26px after.
For anything where the *cascade* is the bug, the test has to run in a real
layout engine.

**And the first guard written for it was VACUOUS, which is the sharper
lesson.** It booted the app and asserted `getComputedStyle(link).fontSize` was
not the action-link size — which looks like the strongest possible check and
proves nothing, because jsdom never applies index.html's action-link rule to
that link in the first place. The assertion passed identically with the fix
deleted; it was only caught by mutating the rule away and watching the test
stay green. jsdom *does* resolve specificity correctly on a stylesheet it
parses, so the guard now re-stages the card in a **clean document containing
the two real competing rules** — the action-link rule lifted from
`index.html` and the card CSS lifted from the modules' own injected `<style>`
elements, in shipped order — and asks which one wins, with a precondition
assertion that the staged sheet is live so it cannot quietly go vacuous again.
Both mutations (breaking either card family's reset) now fail it. Same rule
this project has hit twice before: **assert what a value means, and prove the
guard can fail.**

**All unseen reports now groups by species** (both repos still collapse
identically by (species, day) → 250 m cluster first — that is unchanged). One
medium species card per bird, listing every place it was seen with its
checklist link, count, date and distance, **newest place first**, while the
species themselves stay **nearest first** to match `section_all_unseen`. The
species count moved out of the header into the sub-header, where the other
counts live. **The report still prints one row per species per place**, because
a Markdown table cannot nest; the app groups because it can, and the same facts
are present on both sides.

**Two app-only fixes with no report equivalent:** the UI could be side-scrolled
off screen, now held by a root-only `html { overflow-x: clip }` guard —
root-only on purpose, because root overflow propagates to the viewport so
`#navbar`'s `position: sticky` survives, whereas putting it on `body` would
break it — plus `grid-template-columns: auto minmax(0, 1fr)` so a long unbroken
name cannot push a card wider than its container. And the kingfisher brand mark
was being cut mid-neck by its circular CSS mask: the crop is now **solved**
against the minimum enclosing circle of all four landmarks (centre (0.301,
0.295), R = 0.186 ⇒ s ≥ 0.372; shipped at 0.440 for margin) and `generate.js`
asserts the full **profile**, not just the face, so the nape can never be
clipped again. The mark grew 58 → 76px and the page header was condensed around
it. A square preview cannot reveal a circle-mask failure — this is the same
trap as the v1.0.21 clipped beak, so it was checked under the real mask.

**v1.0.33 — two app-only pieces of chrome, both with no report equivalent, and
one of them is the app's front door.** The section navbar had four things
competing for one flex row: a full `‹ Contents` **text** button, the 26px
brandmark, the section title, and a native `<select>` **sized by its longest
option label** ("Waikoloa / Big Island"). Only the title had no intrinsic
width, so the title was the one that got squeezed — the two separate device
reports ("the dropdown obscures the report name", "the back arrow is too
large") were the same bug seen from two sides. Measured: the fixed chrome ate
~354px of a 393px navbar, leaving **~39px** for the name of the section you are
reading; it now takes ~170px, leaving **~223px**. The region control stays a
real `<select>` — laid transparently (`opacity: 0`, which still receives taps,
unlike `visibility: hidden`) over a 🌎 glyph — because on iOS that opens the
native wheel picker showing the full labels, and because `syncRegionNav()` and
the existing region tests drive it as a `<select>`. The brandmark **stays**: it
costs 38px of the 223 reclaimed, and removing it would have meant weakening the
branding guard that requires the mark in both the header and the navbar. None
of this exists in the Markdown report, which has no chrome at all — the reader's
browser supplies the back button and the report is one region by construction.

**Guided eBird key acquisition (v1.0.33) — app-only, and the reason is
structural.** The report runs in CI with a key in the environment; the app runs
on a phone where a missing key means **nothing can load at all**, and the old
Settings copy was an untappable URL in a `<code>` block. Settings now carries
**Get a key** (opens `https://ebird.org/api/keygen` in the in-app web view, so
the eBird sign-in the form requires happens next to the field being filled in),
**Paste** (`navigator.clipboard.readText()` — no Capacitor Clipboard plugin is
installed, and the web API is gated behind a user gesture, so it only ever runs
from the tap; a refusal tells the user to long-press the field rather than
failing silently), and **Test** (one `ref/region/info/US-WA` call, which
distinguishes *eBird rejected this key* from *eBird is having a moment*). A
malformed key is now **named and refused instead of stored**: saved silently, it
turns into every section rendering empty, which reads as a broken app rather
than a typo. The Contents menu leads with a banner while no key is stored,
because that is the one screen a first-run user definitely sees.


OpenStreetMap, and every outbound map link in the app — every pin, every
"Directions", and the Trip planner route — is built from that choice. The
report hard-codes Google (`_route_maps_url`), which is correct for a Markdown
file: it is read on whatever device happens to open it, so it cannot know what
is installed. **The one honest wrinkle is waypoint support, which is not
uniform:** Google takes `&waypoints=a|b`, Apple chains `daddr=a+to:b`, Bing
takes `rtp=pos.a~pos.b~pos.c`, and **OpenStreetMap's directions URL accepts
exactly two points**. Rather than silently drop the middle of a six-stop route,
each provider declares whether it carries stops and the route link says
"(first → last stop only — OpenStreetMap cannot carry waypoints)" when it
cannot. A route link that quietly loses four of its six stops is worse than one
that admits it.

**Historic state records via GBIF (v1.0.24).** App-only, on the ABA rarity cards.
The ABA code is a *continental* rating, so the alert cannot tell you whether a
bird is a first state record or merely uncommon here — and that is the whole
difference between "drive now" and "note it". GBIF publishes eBird's own data as
the **EOD – eBird Observation Dataset** (`4fa7b334-…`), keyless and with no
account, so the card reads it directly from the device and spends **no eBird
quota**. Three cached calls per card (taxon match → state year facet → national
state facet), 30 days in `ebird_gbif_v1`. Two findings drive how it renders, both
measured rather than assumed:
- **A "record" is one row per observer per checklist**, so one staked-out bird
  twitched by 200 people reads as 200 records. Ruff in Washington is 1,085
  records but only 109 places across **36 years**. Years-with-records is the
  number that matches how rare a bird feels, and it orders the test species the
  way a birder would: Terek Sandpiper 0 < Red-necked Stint 8 < White Wagtail 12
  < Ruff 36.
- **A bare national count misleads.** 69% of the Terek Sandpiper's 898 US records
  are Alaska, where it is near-annual, across just 6 states. So the line names
  the top state and its share.
The snapshot stops short of today — as measured, at 2024 — so the card states the
window it searched instead of letting "1972–2023" imply the bird vanished.
`gbifSnapshotYear()` derives that edge from an Aves year facet (one call per
region per week) rather than hard-coding a year that would rot. The report has no
equivalent: it would need the same lookup per rarity per run, and its rarity
sections are already state-scoped by construction.

**Finder attribution (v1.0.24, moved by F304).** App-only. On a
Mega-launched Stakeout card the earliest report in the feed is credited as the
finder — but **only when coverage opened before it**. If the oldest record we
hold sits at the edge of the window, the true finder is someone earlier that we
simply cannot see, so the card says "earliest report we hold" rather than
inventing a discovery. The active bird alone lazily hydrates a missing observer
name and evidence from that checklist, with generation/view/code guards before
publication.


year lists (`www/seed-birdlist.js`, ~330 species codes) and loads it on first
launch so Targets / Destinations / My year / etc. have real data before any
CSV is imported. It matches by eBird `speciesCode` (exact and locale-proof).
Fully replaceable: importing a *Download My Data* CSV overrides it, *Clear*
removes it, and *Load sample data* brings it back. Regenerate from the private
report pipeline's `birdlist-*.md` exports with `node assets/build-seed.js`.

**In-app eBird login (P11) — now only a fallback.** The leaderboard and ABA
alert pages the report scrapes turn out to be **public**: `rankings.py` and
`aba_rba.py` both read them with a bare cookiejar and no credentials. Because
`CapacitorHttp` patches `fetch` natively (no CORS), the app reads the same HTML
directly and runs 1:1 ports of those regexes — so both sections show the
report's content with no sign-in. The in-app-browser login flow
(`@capgo/capacitor-inappbrowser`) is retained only as a fallback for when the
direct read fails: it opens the page, lets you log in once (the cookie persists
on device — no GitHub, no proxy), injects the same parser, and posts a small
JSON payload back over the bridge. *Sign out of eBird* in Settings clears the
browsing data.

**Bird photos.** Every species row carries a thumbnail. eBird/Macaulay has no
free photo API, so the app looks each common name up in the keyless,
CORS-enabled Wikipedia REST summary endpoint and caches hits *and* misses in
localStorage; a serial queue hydrates slots so a long list never fans out.
Misses simply hide the slot.

**External links.** The Markdown report links species, checklists, and hotspots
throughout; the app now emits the same three link shapes everywhere
(`/species/{code}/{state}`, `/checklist/{subId}`, `/hotspot/{locId}`, plus
`?/maps` for personal locations) and routes them to the system browser / Maps.

**Background history.** `migration.py`'s ~2-year weekly checklist bootstrap now
also runs unattended: a rate-limited background lane mirroring `ebird.py`
(1.2 s minimum interval ≈ 50 calls/min, `2**attempt` backoff on
429/500/502/503/504, max 4 retries) fills the cache 12 weeks at a time,
persists after every date so it resumes across launches, and yields to any
foreground request so the two never compete for the key.
