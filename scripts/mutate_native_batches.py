"""Prove bounded native-forward repairs through the actual DOM consumers."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time


APP = Path(__file__).resolve().parents[1]
CLOCK = str(int(time.time() * 1000))
PATTERN = ("F1551|F1553 actual|F1553 held|F1553 retired|F1554|F1555"
           "|every section the report maps|F533 diagnostics|F965 leaving Today")
STARTUP_PATTERN = "F1551"
RETAINED_PATTERN = "F1553 actual retained writes|F247 retained"
NAMES_PATTERN = "F1553 actual card name|F1553 actual Today|F247 regional species"
DIRECTORY_PATTERN = "F1553 actual scoped hydration qualifies|F1553 actual Today|F1460 actual Today"
EXPANSION_PATTERN = "F1553 actual scope|F1553 actual warm retained|F1553 actual Today checkpoints|F1555|F247 retained"
PROFILE_MUTATIONS = [
    ("native launch accepts disabled automatic hide",
     'splash.get("launchAutoHide") is not True', 'False'),
    ("native launch accepts an unbounded configured delay",
     'not 0 < duration <= 30000', 'False'),
    ("native launch ignores plugin registration",
     'not isinstance(classes, list) or classes.count("SplashScreenPlugin") != 1', 'False'),
    ("native launch ignores the compiled plugin marker",
     'if b"SplashScreenPlugin" not in binary:', 'if False:'),
]
PERSISTENCE_MUTATIONS = [
    ("version metadata omits the actual admission receipt",
     "if (controls.onRead) controls.onRead(payload);\n      return function () {",
     "void 0;\n      return function () {"),
    ("version metadata borrows a mutable profile context",
     "controls.context && Object.assign({}, controls.context)", "controls.context"),
    ("version predicates ignore their captured profile",
     "try { return adapter(text, 'read')(key, context) === payload; }",
     "try { return adapter(text, 'read')(key) === payload; }"),
]
MUTATIONS = [
    ("scope preparation is absent",
     "var batch = _personalEvidenceBatch;\n        if (batch) {",
     "var batch = null;\n        if (batch) {", "F1553 actual scope"),
    ("scope preparation leaves a failed context active",
     "try {\n          preparePersonalScope(_personalEvidenceBatch);\n          return run();",
     "preparePersonalScope(_personalEvidenceBatch);\n        try {\n          return run();",
     "F1553 held personal"),
    ("scope admission certifies a preceding profile with new metadata",
     "batch.scopeInputs = scopeBatchInputs(batch.scope);\n          batch.scope = activeScope();",
     "batch.scopeInputs = scopeBatchInputs(batch.scope);",
     "F1553 actual scope admission"),
    ("scope preparation ignores its captured profile",
     "if (details && Object.prototype.hasOwnProperty.call(details, 'profile')) {",
     "if (false && details && Object.prototype.hasOwnProperty.call(details, 'profile')) {",
     "F1553 actual scope"),
    ("scope metadata failure discards current cards",
     "} catch (error) {}\n          return value;\n        }\n        var report = BL.REPORTS",
     "} catch (error) { throw error; }\n          return value;\n        }\n        var report = BL.REPORTS",
     "F1553 held personal"),
    ("scope preparation ignores changed bytes",
     "return value === batch.scopeInputs[index];",
     "return true;", "F1553 actual scope"),
    ("scope preparation ignores changed model references",
     "BL.REPORTS, report,\n          report && report.label, report && report.stateCode,",
     "null, null,\n          null, null,", "F1553 actual scope"),
    ("scope preparation ignores changed personal choices",
     "read(WATCH_KEY), read(PERSONAL_CHOICES_KEY),",
     "null, null,", "F1553 actual scope"),
    ("retained warm writes repeat baseline decoding",
     "&& memory.stored === true) {", "&& false) {", "F1553 actual warm retained"),
    ("retained warm writes promote memory-only allocations",
     "&& memory.stored === true) {", "&& true) {", "F1553 actual warm retained"),
    ("checkpoint repaint reuse is absent",
     "if (signature !== null && renderedDirect && renderedDirect.signature === signature",
     "if (false && renderedDirect && renderedDirect.signature === signature", "F1553 actual Today checkpoints"),
    ("checkpoint repaint ignores changed view references",
     "&& references.every(function (value, index) { return value === renderedDirect.references[index]; })",
     "&& true", "F1553 actual Today checkpoints"),
    ("checkpoint repaint ignores changed naming bytes",
     "&& renderedDirect.namesCurrent()) return cv;",
     "&& true) return cv;", "F1553 actual Today checkpoints"),
    ("checkpoint repaint ignores changed personal-choice bytes",
     "&& renderedDirect.choicesCurrent.every(function (current) { return current(); })",
     "&& true", "F1553 actual Today checkpoints"),
    ("checkpoint reuse drops required deferred hydration",
     "&& renderedDirect.deferred === deferHydration",
     "&& true", "F1553 actual Today checkpoints"),
    ("checkpoint batches never yield a task opportunity",
     "return new Promise(function (resolve) { setTimeout(resolve, 0); });",
     "return Promise.resolve();", "F1553 actual Today checkpoints"),
    ("checkpoint metadata failure suppresses positive cards",
     "} catch (error) { signature = null; }\n                paint(projected, deferHydration);",
     "} catch (error) { throw error; }\n                paint(projected, deferHydration);",
     "F1553 actual Today checkpoints"),
    ("checkpoint autoload settles an active owned scan",
     "if (status && !pendingPatch) status.setAttribute('aria-busy', 'false');",
     "if (status) status.setAttribute('aria-busy', 'false');",
     "F965 leaving Today"),
    ("header shortcut loses its shared chip surface",
     "#navRegion .tag, #hdrScope .tag, #hdrHome {",
     "#navRegion .tag, #hdrScope .tag {", "F1555"),
    ("chase omits prepared evidence", "computeChaseRows=personalEvidenceBatched(computeChaseRows);",
     "void 0;", "F1553 actual chase"),
    ("cards omit prepared evidence", "personalEvidenceBatched(renderDestinations),",
     "renderDestinations,", "F1553 actual chase"),
    ("resolver repeats owner predicates", "if (_personalEvidenceBatch) {\n          var evidence = personalListEvidence();",
     "if (false) {\n          var evidence = personalListEvidence();", "F1553 actual chase"),
    ("personal evidence leaks across asynchronous batches", "finally { _personalEvidenceBatch = null; }",
     "finally { void 0; }", "F1553 held"),
    ("scoped hydration rebuilds the entire qualified index per card",
     "locSpeciesIndex(patchScope, batchIndex)[lid]", "locSpeciesIndex(patchScope)[lid]",
     "F1553 actual owned scoped"),
    ("index identity ignores replaced source and view references",
     "var memo = batchIndex || (!patchScope ? _locIdx : null);",
     "identity = [slug,c.t]; var memo = batchIndex || (!patchScope ? _locIdx : null);",
     "F1553 actual owned scoped"),
    ("qualified index includes foreign reports",
     "(patchScope ? patchEvidenceRows(c.cv.merged || [], patchScope) : c.cv.merged || [])",
     "(c.cv.merged || [])", "F1553 actual owned scoped"),
    ("older notable evidence loses sticky rarity", "if (rare) prev.rare = 1;",
     "void 0;", "F1553 actual owned scoped|rare means the same thing on a hotspot card"),
    ("history rollover forgets prior overlap", "(gap.nativeRanges || []).concat(intervals)",
     "[].concat(intervals)", "F1554 actual diagnostic"),
    ("bounded history drops its archived overlap", "gap.nativeKnownMs = (gap.nativeArchivedMs || 0) +",
     "gap.nativeKnownMs = 0 +", "F1554 actual diagnostic"),
    ("conflicting sequence clocks rewrite history", "if (known && (known.phase",
     "if (false && known && (known.phase", "F1554 actual diagnostic"),
    ("coverage falsely certifies an unavailable zero", "lifecycle_coverage:covered ? 'complete' : 'incomplete'",
     "lifecycle_coverage:'complete'", "F1554 diagnostics distinguish"),
    ("late open interval is retained as established history", "nativeBackgroundIntervals(false), events",
     "nativeBackgroundIntervals(), events", "F1554 diagnostics distinguish"),
    ("startup duplicates its loading status", '<div id="runtime"></div>',
     '<div id="runtime">Loading...</div>', "F1551 cold"),
    ("Today map boundary is absent", "phaseTimed('patch.map',renderMap)(mapEl, list, anchorPoint(), false);",
     "renderMap(mapEl, list, anchorPoint(), false);", "F1553 actual Today"),
    ("timed map helper no longer delegates to the map renderer",
     "phaseTimed('patch.map',renderMap)(mapEl, list, anchorPoint(), false);",
     "void 0;", "every section the report maps"),
    ("photo-slot diagnostic falsely claims physical visibility",
     "photo slots under the open section (including offscreen/collapsed): ",
     "visible photo slots on screen: ", "F533 diagnostics"),
    ("startup exposes the legacy footer",
     '    main[aria-busy="true"] ~ footer { display: none; }',
     '', "F1551 cold"),
    ("startup never requests native handoff", "      finishNativeLaunch();",
     "      void 0;", "F1551 native bootstrap"),
    ("startup hides native launch before the logical frame",
     "var frame = window.requestAnimationFrame || function (callback) { setTimeout(callback, 0); };",
     "var frame = function (callback) { callback(); };", "F1551 native bootstrap"),
    ("startup repeats native handoff", "if (_nativeLaunchRequested) return false;",
     "void 0;", "F1551 native bootstrap"),
    ("startup releases a retired native bridge",
     "if (_appUnloading || window.Capacitor !== cap || cap.Plugins !== plugins\n"
     "                  || plugins.SplashScreen !== plugin || plugin.hide !== hide || !cap.isNativePlatform()) return;",
     "if (_appUnloading) return;", "F1551 native launch handoff"),
    ("retained version checks decode discarded snapshots",
     "var unchanged = _persistence.versionJson(storageKey);",
     "var unchanged; _persistence.peekJson(storageKey, { onVersion: function (predicate) { unchanged = predicate; } });",
     RETAINED_PATTERN),
    ("regional names decode the whole directory per label",
     "if (!_personalEvidenceBatch) return cachedSpeciesIndex(region);",
     "if (true) return cachedSpeciesIndex(region);", NAMES_PATTERN),
    ("regional names ignore a same-time byte replacement",
     "&& memo.unchanged && memo.unchanged()) return memo.value;",
     "&& memo.unchanged) return memo.value;", NAMES_PATTERN),
    ("regional name evidence has no bounded timing",
     "phaseTimed('patch.name-evidence', function () {",
     "phaseTimed('cache.name-evidence', function () {", NAMES_PATTERN),
    ("directory hydration classifies unrequested places",
     "return place && requested[place.locId];", "return place;", DIRECTORY_PATTERN),
    ("directory hydration drops geographic qualification",
     "phaseTimed('patch.directory', patchEvidenceRows, function (args) {",
     "phaseTimed('patch.directory', function (rows) { return rows; }, function (args) {", DIRECTORY_PATTERN),
    ("directory qualification has no bounded timing",
     "phaseTimed('patch.directory', patchEvidenceRows, function (args) {",
     "phaseTimed('cache.directory', patchEvidenceRows, function (args) {", DIRECTORY_PATTERN),
]


def run(www, pattern, artifact=None):
    return subprocess.run(
        ["node", "--test", "--test-name-pattern=" + pattern, "tests/dom.test.js"],
        cwd=APP, env={**os.environ, "PYTHONUTF8": "1", "BIRDCHASER_WWW": str(www),
                      "BIRDCHASER_BATCH_CLOCK": CLOCK,
                      **({"BIRDCHASER_BATCH_OUTPUT": str(artifact)} if artifact else {})},
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=240,
        check=False,
    )


def measure(output):
    prefix = "F1553 actual synchronous batches "
    return json.loads(next(line.split(prefix, 1)[1] for line in output.splitlines() if prefix in line))


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument("--startup", action="store_true")
    parser.add_argument("--retained", action="store_true")
    parser.add_argument("--names", action="store_true")
    parser.add_argument("--directory", action="store_true")
    parser.add_argument("--expansion", action="store_true")
    args = parser.parse_args()
    source = (APP / "www" / "index.html").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="bc-native-batch-proof-") as temporary:
        www = Path(temporary) / "www"
        shutil.copytree(APP / "www", www)
        candidate = www / "index.html"
        control_output = Path(temporary) / "control.json"
        pattern = EXPANSION_PATTERN if args.expansion else STARTUP_PATTERN if args.startup else RETAINED_PATTERN if args.retained else NAMES_PATTERN if args.names else DIRECTORY_PATTERN if args.directory else PATTERN
        control = run(www, pattern, control_output)
        if control.returncode:
            print(control.stdout + control.stderr)
            raise RuntimeError("Unmodified actual consumers must pass")
        label = "startup" if args.startup else "retained persistence" if args.retained else "regional names" if args.names else "hydration directory" if args.directory else "native batch"
        print(f"CONTROL: all {label} consumers passed", flush=True)
        if args.baseline:
            candidate.write_bytes(subprocess.run(
                ["git", "show", "96dba8ca7a02cb122f772f9b3ce4355b6768f495:www/index.html"],
                cwd=APP, capture_output=True, check=True,
            ).stdout)
            baseline_output = Path(temporary) / "baseline.json"
            baseline = run(www, "F1553 actual chase|F1553 actual owned scoped|F1554 actual diagnostic|F1551 cold",
                           baseline_output)
            if baseline.returncode != 1 or "SyntaxError" in baseline.stdout + baseline.stderr:
                raise RuntimeError("Published behavior must fail the forward guards")
            before, after = measure(baseline.stdout), measure(control.stdout)
            for field in ("chaseDigest", "cardDigest"):
                if before[field] != after[field]:
                    def differences(a, b, at=""):
                        if type(a) is not type(b):
                            return [(at, a, b)]
                        if isinstance(a, dict):
                            return sum((differences(a.get(key), b.get(key), at + "." + key)
                                        for key in a.keys() | b.keys()), [])
                        if isinstance(a, list):
                            return sum((differences(x, y, at + "." + str(i))
                                        for i, (x, y) in enumerate(zip(a, b))), []) + (
                                            [(at + ".length", len(a), len(b))] if len(a) != len(b) else [])
                        return [(at, a, b)] if a != b else []
                    print(json.dumps(differences(json.loads(baseline_output.read_text()),
                                                json.loads(control_output.read_text()))[:20]), flush=True)
                    raise RuntimeError("Published/candidate full output differs: " + field)
            print("BASELINE: same full chase JSON/card text; guards reject published behavior", flush=True)
            print(json.dumps({"before": before, "after": after}), flush=True)
            return
        for label, old, new, pattern in MUTATIONS:
            if args.expansion and not label.startswith(("scope ", "retained warm ", "checkpoint ", "header ")):
                continue
            if args.startup and not label.startswith("startup "):
                continue
            if args.retained and not label.startswith("retained "):
                continue
            if args.names and not label.startswith("regional "):
                continue
            if args.directory and not label.startswith("directory "):
                continue
            if source.count(old) != 1:
                raise RuntimeError("Mutation requires one exact anchor: " + label)
            candidate.write_text(source.replace(old, new, 1), encoding="utf-8")
            result = run(www, pattern)
            output = result.stdout + result.stderr
            if result.returncode != 1 or "SyntaxError" in output or "AssertionError" not in output:
                print(output)
                raise RuntimeError("Mutation must fail through an actual assertion: " + label)
            print("CAUGHT: " + label, flush=True)
        if not (args.startup or args.retained or args.names or args.directory):
            persistence_source = (APP / "www" / "persistence.js").read_text(encoding="utf-8")
            persistence_candidate = www / "persistence.js"
            for label, old, new in [("version metadata control", None, None), *PERSISTENCE_MUTATIONS]:
                if old and persistence_source.count(old) != 1:
                    raise RuntimeError("Version metadata requires one exact anchor: " + label)
                persistence_candidate.write_text(
                    persistence_source.replace(old, new, 1) if old else persistence_source,
                    encoding="utf-8")
                result = subprocess.run(
                    ["node", "--test", "--test-name-pattern=persistence version metadata",
                     "tests/persistence.test.js"], cwd=APP,
                    env={**os.environ, "BIRDCHASER_PERSISTENCE": str(persistence_candidate)},
                    capture_output=True, text=True, encoding="utf-8", errors="replace",
                    timeout=240, check=False)
                output = result.stdout + result.stderr
                if (not old and result.returncode != 0) or (old and (
                        result.returncode != 1 or "SyntaxError" in output or "AssertionError" not in output)):
                    print(output)
                    raise RuntimeError("Version metadata control/mutation failed: " + label)
                print(("CAUGHT: " if old else "CONTROL: ") + label, flush=True)
        if args.startup:
            source_guard = (APP / "assets" / "testflight-profile.py").read_text(encoding="utf-8")
            candidate_guard = Path(temporary) / "testflight-profile.py"
            for label, old, new in [("native launch contract control", None, None), *PROFILE_MUTATIONS]:
                if old and source_guard.count(old) != 1:
                    raise RuntimeError("Native mutation requires one exact anchor: " + label)
                candidate_guard.write_text(source_guard.replace(old, new, 1) if old else source_guard,
                                           encoding="utf-8")
                result = subprocess.run(
                    ["node", "--test", "tests/testflight-profile.test.js"], cwd=APP,
                    env={**os.environ, "BIRDCHASER_PROFILE_GUARD": str(candidate_guard)},
                    capture_output=True, text=True, encoding="utf-8", errors="replace",
                    timeout=240, check=False)
                output = result.stdout + result.stderr
                if (not old and result.returncode != 0) or (old and (
                        result.returncode != 1 or "SyntaxError" in output or "AssertionError" not in output)):
                    print(output)
                    raise RuntimeError("Native artifact guard control/mutation failed: " + label)
                print(("CAUGHT: " if old else "CONTROL: ") + label, flush=True)


if __name__ == "__main__":
    main()
