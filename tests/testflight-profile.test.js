'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('F1877 unsigned and signed builds select Xcode 27.3 before verifying the toolchain', () => {
  for (const [workflow, job] of [['ios-build', 'build'], ['testflight', 'testflight']]) {
    const text = readFileSync(path.join(__dirname, '..', '.github', 'workflows', workflow + '.yml'), 'utf8');
    const native = text.split(`\n  ${job}:`)[1].split(/\n  [\w-]+:/)[0];
    assert.match(native.split(/\n    steps:/)[0],
      /^      DEVELOPER_DIR: \/Applications\/Xcode_27\.3\.app\/Contents\/Developer\s*$/m, workflow);
    assert.match(native, /run: python3 assets\/testflight-profile\.py toolchain\b/, workflow);
  }
});

test('F1059 profile and exported app guards reject wrong identity, expiry, distribution and debug entitlement', () => {
  const script = `
import copy, importlib.util, json, plistlib, subprocess, sys, tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
spec = importlib.util.spec_from_file_location("profile_guard", sys.argv[1])
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)
uuid = "12345678-1234-1234-1234-123456789ABC"
entitlements = {
    "application-identifier": "TESTTEAM.com.example.bird",
    "com.apple.developer.team-identifier": "TESTTEAM",
    "get-task-allow": False, "beta-reports-active": True,
}
profile = {
    "TeamIdentifier": ["TESTTEAM"], "ApplicationIdentifierPrefix": ["TESTTEAM"],
    "Entitlements": entitlements, "UUID": uuid,
    "ExpirationDate": datetime.now(timezone.utc) + timedelta(days=1),
    "DeveloperCertificates": [b"synthetic-public-certificate"],
}
info = {"CFBundleIdentifier": "com.example.bird", "CFBundleShortVersionString": "1.168.0", "CFBundleVersion": "538.1"}
assert guard.profile_info(profile, "com.example.bird")["team"] == "TESTTEAM"
guard.verify_app(info, profile, entitlements, "com.example.bird", "1.168.0", "538.1", uuid)
def rejects(function):
    try:
        function()
    except ValueError:
        return
    raise AssertionError("invalid profile or app was accepted")
for field, value in [
    ("ExpirationDate", datetime.now(timezone.utc) - timedelta(days=1)),
    ("ProvisionedDevices", ["device"]), ("ProvisionsAllDevices", True),
    ("DeveloperCertificates", []), ("UUID", "../invalid"),
    ("TeamIdentifier", ["WRONGTEAM"]), ("ApplicationIdentifierPrefix", ["OTHER"]),
]:
    changed = copy.deepcopy(profile)
    changed[field] = value
    rejects(lambda: guard.profile_info(changed, "com.example.bird"))
for key, value in [("get-task-allow", True), ("beta-reports-active", False), ("application-identifier", "TESTTEAM.com.other")]:
    changed = copy.deepcopy(profile)
    changed["Entitlements"][key] = value
    rejects(lambda: guard.profile_info(changed, "com.example.bird"))
for key, value in [("CFBundleIdentifier", "com.other"), ("CFBundleShortVersionString", "1.167.0"), ("CFBundleVersion", "1")]:
    changed = {**info, key: value}
    rejects(lambda: guard.verify_app(changed, profile, entitlements, "com.example.bird", "1.168.0", "538.1", uuid))
for key, value in [("application-identifier", "WRONG"), ("com.apple.developer.team-identifier", "WRONG"), ("beta-reports-active", False), ("get-task-allow", True)]:
    changed = {**entitlements, key: value}
    rejects(lambda: guard.verify_app(info, profile, changed, "com.example.bird", "1.168.0", "538.1", uuid))
rejects(lambda: guard.verify_app(info, profile, entitlements, "com.example.bird", "1.168.0", "538.1", "another-uuid"))
markers = [b"FullReportPlugin", b"sharePersonalLists", b"BirdGenNotificationsPlugin", b"BirdGenNotificationService",
           b"BC_HIDDEN_WINDOW", b"BC_BIRDGEN_TRACE_V1", b"native-wall-and-system-uptime", b"SceneDelegate"]
assert set(guard.NATIVE_MARKERS) == set(markers)
usage_keys = ["NSLocationWhenInUseUsageDescription", "NSLocationAlwaysAndWhenInUseUsageDescription"]
assert set(guard.LOCATION_USAGE_KEYS) == set(usage_keys)
with tempfile.TemporaryDirectory(prefix="bird-native-contract-") as temporary:
    app = Path(temporary) / "App.app"
    (app / "public").mkdir(parents=True)
    bridge = app / "public" / "birdgen-notifications.js"
    bridge.write_text("synthetic bridge")
    binary = b"\\0".join(markers)
    executable = app / "App"
    executable.write_bytes(binary)
    native_info = {**info, "CFBundleExecutable": "App", "UIBackgroundModes": ["fetch"],
                   "DTSDKName": "iphoneos27.2", "DTPlatformName": "iphoneos", "DTXcode": "2720",
                   "MinimumOSVersion": "15.0",
                   "UIApplicationSceneManifest": {"UIApplicationSupportsMultipleScenes": False,
                     "UISceneConfigurations": {"UIWindowSceneSessionRoleApplication": [{
                       "UISceneConfigurationName": "Default Configuration",
                       "UISceneDelegateClassName": "App.SceneDelegate", "UISceneStoryboardFile": "Main"}]}},
                   "ITSAppUsesNonExemptEncryption": False,
                   **dict.fromkeys(usage_keys, "Find birding hotspots near you for a quick outing.")}
    def write_info(value):
        (app / "Info.plist").write_bytes(plistlib.dumps(value, fmt=plistlib.FMT_BINARY))
    write_info(native_info)
    profile["ExpirationDate"] = profile["ExpirationDate"].replace(tzinfo=None)
    for filename, value in [("profile.plist", profile), ("entitlements.plist", entitlements)]:
        (Path(temporary) / filename).write_bytes(plistlib.dumps(value))
    commands = [
        ["native", str(app)],
        ["verify", str(app / "Info.plist"), str(Path(temporary) / "profile.plist"),
         str(Path(temporary) / "entitlements.plist"), "com.example.bird", "1.168.0", "538.1", uuid],
    ]
    def check_commands(valid, message=""):
        for arguments in commands:
            result = subprocess.run([sys.executable, "-B", sys.argv[1], *arguments],
                                    capture_output=True, text=True, check=False)
            assert (result.returncode == 0) == valid, result.stdout + result.stderr
            if not valid:
                assert message in result.stderr, result.stderr
    assert guard.verify_native(app) == {
        "nativeMarkers": len(markers), "backgroundFetch": True, "locationPurposeStrings": 2,
        "iosSdk": "iphoneos27.2", "xcode": "2720", "minimumOs": "15.0", "sceneLifecycle": True}
    check_commands(True)
    launch_info = {**native_info, "CFBundleShortVersionString": "2.17.3"}
    write_info(launch_info)
    rejects(lambda: guard.verify_native(app))
    launch_path = app / "capacitor.config.json"
    launch_config = {"packageClassList": ["SplashScreenPlugin"],
                     "plugins": json.loads(Path(sys.argv[2]).read_text())["plugins"]}
    launch_path.write_text(json.dumps(launch_config))
    rejects(lambda: guard.verify_native(app))
    executable.write_bytes(binary + b"\\0SplashScreenPlugin")
    assert guard.verify_native(app)["nativeLaunch"]["automaticHide"] is True
    commands[1][5] = "2.17.3"
    check_commands(True)
    for field, value in [("launchAutoHide", False), ("launchAutoHide", "true"),
                         ("launchShowDuration", 0), ("launchShowDuration", 30001),
                         ("launchShowDuration", True), ("launchShowDuration", "30000")]:
        changed = copy.deepcopy(launch_config)
        changed["plugins"]["SplashScreen"][field] = value
        launch_path.write_text(json.dumps(changed))
        check_commands(False, "bounded native launch")
    for changed in [{}, {"plugins": launch_config["plugins"]},
                    {**launch_config, "packageClassList": []}]:
        launch_path.write_text(json.dumps(changed))
        check_commands(False, "native launch")
    launch_path.write_text(json.dumps(launch_config))
    executable.write_bytes(binary)
    check_commands(False, "SplashScreenPlugin")
    write_info(native_info)
    commands[1][5] = "1.168.0"
    for key, value, message in [
        ("DTSDKName", "iphoneos26.5", "SDK 27"), ("DTSDKName", "iphonesimulator27.2", "SDK 27"),
        ("DTSDKName", None, "SDK 27"), ("DTPlatformName", "iphonesimulator", "SDK 27"),
        ("DTXcode", "2650", "Xcode 27"), ("DTXcode", 2720, "Xcode 27"),
        ("MinimumOSVersion", "16.0", "deployment target"),
        ("UIApplicationSceneManifest", {}, "scene lifecycle"),
        ("UIApplicationSceneManifest", [], "scene lifecycle"),
    ]:
        changed = {**native_info, key: value}
        if value is None:
            del changed[key]
        write_info(changed)
        check_commands(False, message)
    for key, value in [("UISceneDelegateClassName", "$(PRODUCT_MODULE_NAME).SceneDelegate"),
                       ("UISceneDelegateClassName", "App.AppDelegate"), ("UISceneStoryboardFile", "Missing")]:
        changed = copy.deepcopy(native_info)
        changed["UIApplicationSceneManifest"]["UISceneConfigurations"]["UIWindowSceneSessionRoleApplication"][0][key] = value
        write_info(changed)
        check_commands(False, "scene lifecycle")
    write_info(native_info)
    current = "Xcode 27.3\\nBuild version 27C47\\n"
    assert guard.verify_toolchain(current, "27.3\\n") == {
        "xcode": "Xcode 27.3", "build": "27C47", "iosSdk": "27.3"}
    for xcode, sdk in [("Xcode 27.2\\nBuild version 27B52", "27.3"),
                        (current, "27.2"), ("unexpected", "27.3"), (current, "unexpected")]:
        rejects(lambda: guard.verify_toolchain(xcode, sdk))
    for value in [None, True, "false", 0]:
        changed = {k: v for k, v in native_info.items() if k != "ITSAppUsesNonExemptEncryption"}
        if value is not None:
            changed["ITSAppUsesNonExemptEncryption"] = value
        write_info(changed)
        check_commands(False, "ITSAppUsesNonExemptEncryption")
    for _ in range(2):
        subprocess.run([sys.executable, "-B", sys.argv[1], "configure-export",
                        str(app / "Info.plist")], check=True, capture_output=True)
        assert guard.read(app / "Info.plist")["ITSAppUsesNonExemptEncryption"] is False
        check_commands(True)
    write_info(native_info)
    for marker in markers:
        executable.write_bytes(binary.replace(marker, b""))
        rejects(lambda: guard.verify_native(app))
        check_commands(False, marker.decode("ascii"))
    executable.write_bytes(binary)
    for key in usage_keys:
        changed = {k: v for k, v in native_info.items() if k != key}
        write_info(changed)
        rejects(lambda: guard.verify_native(app))
        check_commands(False, key)
        for value in ["", "  ", 7]:
            write_info({**native_info, key: value})
            rejects(lambda: guard.verify_native(app))
    for value in ["", "  ", 7]:
        write_info({**native_info, **dict.fromkeys(usage_keys, value)})
        rejects(lambda: guard.verify_native(app))
        check_commands(False, "nonempty")
    for key, value in [
        ("UIBackgroundModes", []), ("UIBackgroundModes", ["fetch", "location"]),
        ("UIBackgroundModes", "fetch"), ("CFBundleExecutable", "../App"),
        ("CFBundleExecutable", ""), ("CFBundleExecutable", ".."),
        (usage_keys[1], "Different purpose"),
    ]:
        write_info({**native_info, key: value})
        rejects(lambda: guard.verify_native(app))
    write_info(native_info)
    bridge.unlink()
    rejects(lambda: guard.verify_native(app))
    check_commands(False, "JavaScript bridge")
print("profile and exported-app negative controls passed")
`;
  const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3', [
    '-B', '-c', script,
    process.env.BIRDCHASER_PROFILE_GUARD || path.join(__dirname, '..', 'assets', 'testflight-profile.py'),
    path.join(__dirname, '..', 'capacitor.config.json'),
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  assert.match(result.stdout, /negative controls passed/);
});
