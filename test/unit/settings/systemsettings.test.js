// SystemSettingsData imports SystemSettingsForm / QuickBusy_ver2 / CallHistory2 -> AutoDialView_ver2 (React views
// that do not bundle in node), so it is loaded through _isolated.js with those views stubbed.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Notification from "antd/lib/notification";
import { loadIsolated, VIEW_STUBS } from "./_isolated.js";

let SystemSettingsData;
before(async () => {
    const m = await loadIsolated("SystemSettingsData", VIEW_STUBS);
    SystemSettingsData = m.default;
});
beforeEach(() => Notification.reset());

function makeParent({ succeed = true } = {}) {
    const p = {
        begins: [],
        onBeginSetSystemSettingsData(appData, ssd, ok, fail) {
            p.begins.push(appData);
            if (succeed === true) ok(); else fail(succeed);
            return "started";
        },
    };
    return p;
}

function apply(appData, parent = makeParent()) {
    const d = new SystemSettingsData(parent);
    let ok = 0, failed = null;
    const r = d.setSystemSettingsDataData(appData, () => ok++, (e) => { failed = e; });
    return { d, ok, failed, r, parent };
}

// ---- constructor defaults ----

test("defaults: counts, campon, quick busy", () => {
    const d = new SystemSettingsData(null);
    assert.equal(d.getAutoDialMaxSaveCount(), 3000);
    assert.equal(d.getData().autoDialMaxDisplayCount, 500);
    assert.equal(d.getCamponTimeoutMillis(), 3600000);
    assert.equal(d.getData().camponTimeoutSeconds, 3600);
    assert.equal(d.getQuickBusyClickToCall(), true);
});

test("defaults: strings / flags", () => {
    const d = new SystemSettingsData(null);
    assert.equal(d.getShortDials(), null);
    assert.equal(d.getRingtoneInfos(), null);
    assert.equal(d.getRingtoneInfos2(), null);
    assert.equal(d.getUcUrl(), "");
    assert.equal(d.getUcChatAgentComponentEnabled(), false);
    assert.equal(d.getExtensionScript(), "");
    assert.equal(d.getPhoneTerminal(), "phoneTerminal_webphone");
    assert.equal(d.getAutoDialRecentDisplayOrder(), "1");
    assert.equal(d.getAutoDialPhonebookName(), "");
    assert.equal(d.getAutoDialOneTouchCall(), true);
    assert.equal(d.getData().autoDial, true);
    assert.equal(d.getDesktopNotificationInterval(), 3000);
    assert.equal(d.getDtmfSendMode(), 0);
});

test("defaults: auto dial sizes undefined", () => {
    const d = new SystemSettingsData(null);
    for (const g of ["getAutoDialTableHeaderFontSize", "getAutoDialTableBodyFontSize", "getAutoDialSwitchSize", "getAutoDialLampSize",
        "getAutoDialIconSize", "getAutoDialButtonSize", "getAutoDialInputFieldHeight", "getAutoDialInputFieldFontSize",
        "getAutoDialTabFontSize", "getAutoDialOtherFontSize"]) {
        assert.equal(d[g](), undefined, g);
    }
});

test("getAutoDialMaxDisplayCount and getAutoDialMaxSaveCount are independent", () => {
    const d = new SystemSettingsData(null);
    assert.deepEqual([d.getAutoDialMaxDisplayCount(), d.getAutoDialMaxSaveCount()], [500, 3000]);
    const changed = apply({ autoDialMaxDisplayCount: 7, autoDialMaxSaveCount: 8 }).d;
    assert.deepEqual([changed.getAutoDialMaxDisplayCount(), changed.getAutoDialMaxSaveCount()], [7, 8]);
});

test("size setters / getters", () => {
    const d = new SystemSettingsData(null);
    const pairs = [["AutoDialSwitchSize", 1], ["AutoDialLampSize", 2], ["AutoDialTableHeaderFontSize", 3], ["AutoDialTableBodyFontSize", 4],
        ["AutoDialIconSize", 5], ["AutoDialButtonSize", 6], ["AutoDialInputFieldHeight", 7], ["AutoDialInputFieldFontSize", 8],
        ["AutoDialTabFontSize", 9], ["AutoDialOtherFontSize", 10]];
    for (const [n, v] of pairs) d["set" + n](v);
    for (const [n, v] of pairs) assert.equal(d["get" + n](), v, n);
});

// ---- clone ----

test("clone: deep copy of the source data", () => {
    const src = new SystemSettingsData(null);
    src.getData().shortDials = [{ no: "1" }];
    src.getData().ringtoneInfos2 = [{ a: 1 }];
    const c = new SystemSettingsData(null, src);
    assert.deepEqual(c.getData(), src.getData());
    assert.notEqual(c.getData(), src.getData());
    c.getShortDials()[0].no = "2";
    c.getRingtoneInfos2()[0].a = 2;
    assert.equal(src.getShortDials()[0].no, "1");
    assert.equal(src.getRingtoneInfos2()[0].a, 1);
});

test("clone keeps the parent", () => {
    const parent = {};
    const c = new SystemSettingsData(parent, new SystemSettingsData(null));
    assert.equal(c._OperatorConsoleAsParent, parent);
});

// ---- _formatSystemSettingsAppData (parsing saved note) ----

test("format: null / undefined -> full default object", () => {
    for (const v of [null, undefined]) {
        const a = new SystemSettingsData(null)._formatSystemSettingsAppData(v);
        assert.equal(a.autoDialMaxDisplayCount, 500);
        assert.equal(a.autoDialMaxSaveCount, 3000);
        assert.equal(a.camponTimeoutSeconds, 3600);
        assert.equal(a.shortDials, null);
        assert.equal(a.ringtoneInfos, null);
        assert.equal(a.ringtoneInfos2, null);
        assert.equal(a.quickBusyClickToCall, true);
        assert.equal(a.ucUrl, "");
        assert.equal(a.ucChatAgentComponentEnabled, false);
        assert.equal(a.extensionScript, "");
        assert.equal(a.phoneTerminal, "phoneTerminal_webphone");
        assert.equal(a.autoDialPhonebookName, "");
        assert.equal(a.autoDialOneTouchCall, true);
        assert.equal(a.desktopNotificationInterval, 3000);
        assert.equal(a.dtmfSendMode, 0);
    }
});

test("format: missing recent display order -> '0' (count desc)", () => {
    // CAREFUL(unknown): constructor default is "1" (datetime desc) but a saved note without the field parses to "0".
    assert.equal(new SystemSettingsData(null)._formatSystemSettingsAppData({}).autoDialRecentDisplayOrder, "0");
});

test("format: given values are kept", () => {
    const a = new SystemSettingsData(null)._formatSystemSettingsAppData({
        autoDialMaxDisplayCount: 10, autoDialMaxSaveCount: 20, camponTimeoutSeconds: 30, shortDials: [1], ringtoneInfos: [2],
        ringtoneInfos2: [3], quickBusyClickToCall: false, ucUrl: "https://uc/", ucChatAgentComponentEnabled: true,
        extensionScript: "x()", phoneTerminal: "phoneTerminal_phone", autoDialRecentDisplayOrder: "1", autoDialPhonebookName: "pb",
        autoDialOneTouchCall: false, desktopNotificationInterval: 500, dtmfSendMode: 2,
    });
    assert.deepEqual(a, {
        autoDialMaxDisplayCount: 10, autoDialMaxSaveCount: 20, camponTimeoutSeconds: 30, shortDials: [1], ringtoneInfos: [2],
        ringtoneInfos2: [3], quickBusyClickToCall: false, ucUrl: "https://uc/", ucChatAgentComponentEnabled: true,
        extensionScript: "x()", phoneTerminal: "phoneTerminal_phone", autoDialRecentDisplayOrder: "1", autoDialPhonebookName: "pb",
        autoDialOneTouchCall: false, desktopNotificationInterval: 500, dtmfSendMode: 2,
    });
});

test("format: 0 counts / 0 interval fall back to defaults (falsy)", () => {
    const a = new SystemSettingsData(null)._formatSystemSettingsAppData({ autoDialMaxDisplayCount: 0, autoDialMaxSaveCount: 0, camponTimeoutSeconds: 0, desktopNotificationInterval: 0 });
    assert.equal(a.autoDialMaxDisplayCount, 500);
    assert.equal(a.autoDialMaxSaveCount, 3000);
    assert.equal(a.camponTimeoutSeconds, 3600);
    assert.equal(a.desktopNotificationInterval, 3000);
});

test("format: empty arrays for shortDials/ringtones are kept (truthy)", () => {
    const a = new SystemSettingsData(null)._formatSystemSettingsAppData({ shortDials: [], ringtoneInfos: [], ringtoneInfos2: [] });
    assert.deepEqual(a.shortDials, []);
    assert.deepEqual(a.ringtoneInfos, []);
    assert.deepEqual(a.ringtoneInfos2, []);
});

test("format: booleans must be real booleans; strings fall back to defaults", () => {
    const a = new SystemSettingsData(null)._formatSystemSettingsAppData({ quickBusyClickToCall: "false", autoDialOneTouchCall: "false", ucChatAgentComponentEnabled: "true" });
    assert.equal(a.quickBusyClickToCall, true);
    assert.equal(a.autoDialOneTouchCall, true);
    assert.equal(a.ucChatAgentComponentEnabled, false);
});

test("format: dtmfSendMode string -> int, empty -> 0", () => {
    const f = (v) => new SystemSettingsData(null)._formatSystemSettingsAppData({ dtmfSendMode: v }).dtmfSendMode;
    assert.equal(f("1"), 1);
    assert.equal(f("2"), 2);
    assert.equal(f(""), 0);
    assert.equal(f(null), 0);
    assert.equal(f(0), 0);
    assert.equal(f(3), 3);
});

test("format: recent display order '0' / '1' kept", () => {
    const f = (v) => new SystemSettingsData(null)._formatSystemSettingsAppData({ autoDialRecentDisplayOrder: v }).autoDialRecentDisplayOrder;
    assert.equal(f("0"), "0");
    assert.equal(f("1"), "1");
});

test("format: recent display order out of range / non-string -> '0'", () => {
    const f = (v) => new SystemSettingsData(null)._formatSystemSettingsAppData({ autoDialRecentDisplayOrder: v }).autoDialRecentDisplayOrder;
    assert.equal(f("2"), "0");
    assert.equal(f("-1"), "0");
    assert.equal(f(1), "0");
    assert.equal(f(null), "0");
});

test("format: recent display order non-numeric string -> '0'",
    { todo: "BUG: CallHistory2.parseAutoDialRecentDisplayOrderForce: parseInt('abc') is NaN, NaN passes both range checks and 'abc' is returned; sortIfNeed then throws 'Unknown sort order'" }, () => {
    const f = (v) => new SystemSettingsData(null)._formatSystemSettingsAppData({ autoDialRecentDisplayOrder: v }).autoDialRecentDisplayOrder;
    assert.equal(f("abc"), "0");
    assert.equal(f(""), "0");
});

test("format: recent display order '01' / ' 1' are normalised to a known value",
    { todo: "BUG: same function returns the raw string ('01'), which is not a RECENT_DISPLAY_ORDERS value; sortIfNeed throws" }, () => {
    const f = (v) => new SystemSettingsData(null)._formatSystemSettingsAppData({ autoDialRecentDisplayOrder: v }).autoDialRecentDisplayOrder;
    assert.ok(["0", "1"].includes(f("01")));
    assert.ok(["0", "1"].includes(f(" 1")));
});

test("format: unknown extra fields are kept untouched", () => {
    const a = new SystemSettingsData(null)._formatSystemSettingsAppData({ futureField: 1 });
    assert.equal(a.futureField, 1);
});

// ---- setSystemSettingsDataData ----

test("set: passes the formatted data to the parent and returns its result", () => {
    const { r, parent } = apply({ ucUrl: "u" });
    assert.equal(r, "started");
    assert.equal(parent.begins.length, 1);
    assert.equal(parent.begins[0].ucUrl, "u");
    assert.equal(parent.begins[0].autoDialMaxSaveCount, 3000);
});

test("set: success copies the fields and calls success once", () => {
    const { d, ok } = apply({
        autoDialMaxDisplayCount: 7, autoDialMaxSaveCount: 8, shortDials: [{ a: 1 }], quickBusyClickToCall: false, ucUrl: "uc",
        ucChatAgentComponentEnabled: true, phoneTerminal: "phoneTerminal_phone", extensionScript: "s", autoDialRecentDisplayOrder: "1",
        autoDialPhonebookName: "pb", autoDialOneTouchCall: false, autoDialTableHeaderFontSize: 11, autoDialTableBodyFontSize: 12,
        autoDialSwitchSize: 13, autoDialLampSize: 14, autoDialIconSize: 15, autoDialButtonSize: 16, autoDialInputFieldHeight: 17,
        autoDialInputFieldFontSize: 18, autoDialTabFontSize: 19, autoDialOtherFontSize: 20, desktopNotificationInterval: 1000, dtmfSendMode: "1",
    });
    assert.equal(ok, 1);
    assert.equal(d.getAutoDialMaxSaveCount(), 8);
    assert.equal(d.getData().autoDialMaxDisplayCount, 7);
    assert.deepEqual(d.getShortDials(), [{ a: 1 }]);
    assert.equal(d.getQuickBusyClickToCall(), false);
    assert.equal(d.getUcUrl(), "uc");
    assert.equal(d.getUcChatAgentComponentEnabled(), true);
    assert.equal(d.getPhoneTerminal(), "phoneTerminal_phone");
    assert.equal(d.getExtensionScript(), "s");
    assert.equal(d.getAutoDialRecentDisplayOrder(), "1");
    assert.equal(d.getAutoDialPhonebookName(), "pb");
    assert.equal(d.getAutoDialOneTouchCall(), false);
    assert.equal(d.getAutoDialTableHeaderFontSize(), 11);
    assert.equal(d.getAutoDialTableBodyFontSize(), 12);
    assert.equal(d.getAutoDialSwitchSize(), 13);
    assert.equal(d.getAutoDialLampSize(), 14);
    assert.equal(d.getAutoDialIconSize(), 15);
    assert.equal(d.getAutoDialButtonSize(), 16);
    assert.equal(d.getAutoDialInputFieldHeight(), 17);
    assert.equal(d.getAutoDialInputFieldFontSize(), 18);
    assert.equal(d.getAutoDialTabFontSize(), 19);
    assert.equal(d.getAutoDialOtherFontSize(), 20);
    assert.equal(d.getDesktopNotificationInterval(), 1000);
    assert.equal(d.getDtmfSendMode(), 1);
});

test("set: campon seconds update the millis used by LineTable", () => {
    const { d } = apply({ camponTimeoutSeconds: 30 });
    assert.equal(d.getData().camponTimeoutSeconds, 30);
    assert.equal(d.getCamponTimeoutMillis(), 30000);
});

test("set: campon seconds beyond the setTimeout limit fall back to 1 hour", () => {
    for (const [sec, want] of [[2147483, 2147483000], [2147484, 3600000], [3600000, 3600000], ["30", 30000]]) {
        const { d } = apply({ camponTimeoutSeconds: sec });
        assert.equal(d.getCamponTimeoutMillis(), want, String(sec));
    }
});

test("set: missing campon seconds -> 1 hour in millis", () => {
    const { d } = apply({});
    assert.equal(d.getCamponTimeoutMillis(), 3600000);
});

test("set: failure calls fail with the error and leaves defaults", () => {
    const err = new Error("uccac");
    const { d, ok, failed } = apply({ ucUrl: "x" }, makeParent({ succeed: err }));
    assert.equal(ok, 0);
    assert.equal(failed, err);
    assert.equal(d.getUcUrl(), "");
});

test("set: empty ringtone arrays are not fetched (cache returns 0)", () => {
    const { ok } = apply({ ringtoneInfos: [], ringtoneInfos2: [] });
    assert.equal(ok, 1);
});

test("save shape round trip: getData() -> JSON -> set gives the same data", () => {
    const first = apply({ autoDialMaxSaveCount: 50, ucUrl: "uc", shortDials: [{ no: "9" }], autoDialRecentDisplayOrder: "1", autoDialLampSize: 4, dtmfSendMode: 1, camponTimeoutSeconds: 12 }).d;
    const note = JSON.parse(JSON.stringify(first.getData()));
    const second = apply(note).d;
    assert.deepEqual(second.getData(), first.getData());
});

test("save shape round trip from defaults", () => {
    const def = new SystemSettingsData(null).getData();
    const re = apply(JSON.parse(JSON.stringify(def))).d.getData();
    // undefined size fields are dropped by JSON and come back undefined
    for (const k of Object.keys(def)) assert.deepEqual(re[k], def[k], k);
});

// ---- ringtone cache ----

test("cacheRingtones: not an array -> -1, empty -> 0", () => {
    assert.equal(SystemSettingsData.cacheRingtones(null), -1);
    assert.equal(SystemSettingsData.cacheRingtones({}), -1);
    assert.equal(SystemSettingsData.cacheRingtones([]), 0);
});

test("cacheRingtones2: not an array -> -1, otherwise 0 (unfinished)", () => {
    assert.equal(SystemSettingsData.cacheRingtones2(undefined), -1);
    assert.equal(SystemSettingsData.cacheRingtones2([]), 0);
    assert.equal(SystemSettingsData.cacheRingtones2([{ x: 1 }]), 0);
});

test("cacheRingtones: HEAD 200 -> cached, other status -> error notification", () => {
    const status = { "http://h/a.wav": 200, "http://h/b.wav": 404 };
    const audios = [];
    const origX = globalThis.XMLHttpRequest, origA = globalThis.Audio, origErr = console.error;
    globalThis.XMLHttpRequest = class { open(m, u) { this.u = u; } send() { this.status = status[this.u] ?? 0; } };
    globalThis.Audio = class { constructor(u) { audios.push(u); } };
    console.error = () => {};
    try {
        const n = SystemSettingsData.cacheRingtones([
            { ringtoneFilepathOrFileurl: "http://h/a.wav" },
            { ringtoneFilepathOrFileurl: "http://h/b.wav" },
        ]);
        assert.equal(n, 1);
        assert.deepEqual(audios, ["http://h/a.wav"]);
        assert.equal(Notification.calls.length, 1);
        assert.equal(Notification.calls[0].type, "error");
        assert.ok(Notification.calls[0].message.includes("httpStatusCode=404"));
    } finally {
        globalThis.XMLHttpRequest = origX; globalThis.Audio = origA; console.error = origErr;
    }
});

test("cacheRingtones: request exception -> error notification, continues", () => {
    const origX = globalThis.XMLHttpRequest, origA = globalThis.Audio, origErr = console.error;
    let n2 = 0;
    globalThis.XMLHttpRequest = class { open(m, u) { this.u = u; } send() { if (this.u.endsWith("bad.wav")) throw new Error("net"); this.status = 200; } };
    globalThis.Audio = class { constructor() { n2++; } };
    console.error = () => {};
    try {
        const n = SystemSettingsData.cacheRingtones([{ ringtoneFilepathOrFileurl: "http://h/bad.wav" }, { ringtoneFilepathOrFileurl: "http://h/ok.wav" }]);
        assert.equal(n, 1);
        assert.equal(n2, 1);
        assert.equal(Notification.calls.length, 1);
    } finally {
        globalThis.XMLHttpRequest = origX; globalThis.Audio = origA; console.error = origErr;
    }
});

test("cacheRingtones: relative path is resolved against the page root", () => {
    const urls = [];
    const origX = globalThis.XMLHttpRequest, origA = globalThis.Audio;
    globalThis.XMLHttpRequest = class { open(m, u) { urls.push(u); } send() { this.status = 200; } };
    globalThis.Audio = class {};
    try {
        SystemSettingsData.cacheRingtones([{ ringtoneFilepathOrFileurl: "ring/a.wav" }]);
        assert.equal(urls.length, 1);
        assert.ok(urls[0].startsWith("http://localhost/"));
        assert.ok(urls[0].endsWith("/ring/a.wav"));
        assert.ok(!urls[0].includes("//ring"));
    } finally {
        globalThis.XMLHttpRequest = origX; globalThis.Audio = origA;
    }
});
