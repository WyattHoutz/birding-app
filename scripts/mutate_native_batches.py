"""Prove bounded native-forward repairs through the actual DOM consumers."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time


APP = Path(__file__).resolve().parents[1]
CLOCK = str(int(time.time() * 1000))
PATTERN = ("F1551 cold|F1553 actual|F1553 held|F1553 retired|F1554"
           "|every section the report maps|F533 diagnostics")
MUTATIONS = [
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
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    source = (APP / "www" / "index.html").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="bc-native-batch-proof-") as temporary:
        www = Path(temporary) / "www"
        shutil.copytree(APP / "www", www)
        candidate = www / "index.html"
        control_output = Path(temporary) / "control.json"
        control = run(www, PATTERN, control_output)
        if control.returncode:
            print(control.stdout + control.stderr)
            raise RuntimeError("Unmodified actual consumers must pass")
        print("CONTROL: all native batch consumers passed", flush=True)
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
            if source.count(old) != 1:
                raise RuntimeError("Mutation requires one exact anchor: " + label)
            candidate.write_text(source.replace(old, new, 1), encoding="utf-8")
            result = run(www, pattern)
            output = result.stdout + result.stderr
            if result.returncode != 1 or "SyntaxError" in output or "AssertionError" not in output:
                print(output)
                raise RuntimeError("Mutation must fail through an actual assertion: " + label)
            print("CAUGHT: " + label, flush=True)


if __name__ == "__main__":
    main()
