// CallHistory2 imports AutoDialView_ver2 (React view), loaded through _isolated.js with views stubbed.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Notification from "antd/lib/notification";
import { loadIsolated, VIEW_STUBS } from "./_isolated.js";

let CallHistory2;
before(async () => {
    // The saved header ends with a tab, so every load warns about an empty column name. Drop only that warning.
    const warn = console.warn;
    console.warn = (...a) => { if (!String(a[0]).startsWith("Unknown header value('')")) warn(...a); };
    CallHistory2 = (await loadIsolated("CallHistory2", VIEW_STUBS)).CallHistory2;
});
beforeEach(() => {
    Notification.reset();
    globalThis.__ocAutoDialView = null;
});

const HEADER = "uuid\tpartyNumber\taddCallMillisTime\tendCallMillisTime\tisIncoming\tansweredAt\tisTransfer\trecId\tresponder\t";
const DATA_ID = "OperatorConsole-CallHistory2-callHistories-test2";

function makeOc(maxSave = 3000) {
    const s = { maxSave, getAutoDialMaxSaveCount() { return this.maxSave; } };
    return { settings: s, getSystemSettingsData: () => s };
}
function makeApi(loadResponse) {
    const api = {
        calls: [],
        initialized: true,
        isPalRestApiInitialized: () => api.initialized,
        callPalRestApiMethod(opts) {
            api.calls.push(opts);
            if (opts.methodName === "getAppData") {
                if (loadResponse instanceof Error) opts.onFailFunction(loadResponse);
                else opts.onSuccessFunction(loadResponse);
            }
        },
        saves() { return api.calls.filter((c) => c.methodName === "setAppData"); },
        lastLines() { const s = api.saves(); return s.length ? s.at(-1).methodParams.data.lines.split("\n") : null; },
    };
    return api;
}
function call(uuid, party, { incoming = true, responder = "op" } = {}) {
    return { getCallInfoUuid: () => uuid, getPartyNumber: () => party, getIsIncoming: () => incoming, getResponder: () => responder, getAnsweredAt: () => 42 };
}
function linesJson(rows) {
    return JSON.stringify({ lines: [HEADER, ...rows].join("\n") });
}
function row(uuid, party, add, end = "", incoming = "true", transfer = "false") {
    return [uuid, party, add, end, incoming, "", transfer, "", ""].join("\t");
}
function loaded(ch, rows = [], api = makeApi(linesJson(rows))) {
    let ok = 0;
    ch.loadCallHistory2(api, () => ok++, () => assert.fail("load failed"));
    assert.equal(ok, 1);
    return api;
}
const parties = (ch) => ch.getCallHistory2CallInfoArray().map((c) => c.getPartyNumber());

// ---- constants / parse ----

test("RECENT_DISPLAY_ORDERS are frozen string codes", () => {
    assert.deepEqual({ ...CallHistory2.RECENT_DISPLAY_ORDERS }, { CALL_OR_INCOMING_COUNT_DESC: "0", ADD_DATETIME_DESC: "1" });
    assert.ok(Object.isFrozen(CallHistory2.RECENT_DISPLAY_ORDERS));
});

test("parseAutoDialRecentDisplayOrderForce: valid strings kept, others -> '0'", () => {
    const f = CallHistory2.parseAutoDialRecentDisplayOrderForce;
    assert.equal(f("0"), "0");
    assert.equal(f("1"), "1");
    assert.equal(f("2"), "0");
    assert.equal(f("-1"), "0");
    assert.equal(f(undefined), "0");
    assert.equal(f(0), "0");
    assert.equal(f({}), "0");
});

test("parseAutoDialRecentDisplayOrderForce: non-numeric string -> '0'",
    { todo: "BUG: CallHistory2.js parseAutoDialRecentDisplayOrderForce: parseInt never throws; NaN passes `n < 0 || n > max`, so 'abc' is returned" }, () => {
    assert.equal(CallHistory2.parseAutoDialRecentDisplayOrderForce("abc"), "0");
});

// ---- load ----

test("load: requests getAppData with the data id", () => {
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch);
    assert.equal(api.calls[0].methodName, "getAppData");
    assert.deepEqual(api.calls[0].methodParams, { data_id: DATA_ID });
});

for (const [name, resp] of [["null", null], ["empty string", ""], ["no lines field", "{}"], ["empty lines", JSON.stringify({ lines: "" })],
    ["empty header", JSON.stringify({ lines: "\nabc" })], ["header without uuid", JSON.stringify({ lines: "partyNumber\taddCallMillisTime\n100\t1" })]]) {
    test(`load: ${name} -> success, empty, marked loaded`, () => {
        const ch = new CallHistory2(makeOc());
        const origWarn = console.warn, origLog = console.log; console.warn = () => {}; console.log = () => {};
        try { loaded(ch, [], makeApi(resp)); } finally { console.warn = origWarn; console.log = origLog; }
        assert.equal(ch._isLoadedEvenOnce, true);
        ch.sortIfNeed("1");
        assert.deepEqual(parties(ch), []);
        assert.ok(ch.getLatestCallHistoryCallInfoArrayRefreshMilliTime() > 0);
    });
}

test("load: broken JSON -> error notification, still success and loaded", () => {
    const ch = new CallHistory2(makeOc());
    const origErr = console.error; console.error = () => {};
    try { loaded(ch, [], makeApi("{broken")); } finally { console.error = origErr; }
    assert.equal(Notification.calls.length, 1);
    assert.equal(Notification.calls[0].type, "error");
    assert.equal(ch._isLoadedEvenOnce, true);
});

test("load: failure calls fail, not loaded (so later saves cannot overwrite PBX data)", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const ch = new CallHistory2(makeOc());
    const api = makeApi(new Error("x"));
    let err = null;
    ch.loadCallHistory2(api, () => assert.fail("ok"), (e) => { err = e; });
    assert.equal(err.message, "x");
    assert.notEqual(ch._isLoadedEvenOnce, true);
    ch.onAddCallInfoForCallHistory2(null, call("u1", "100"), api);
    t.mock.timers.tick(6000);
    assert.equal(api.saves().length, 0);
});

test("load: rows parsed; blank lines and CRLF tolerated", () => {
    const ch = new CallHistory2(makeOc());
    const json = JSON.stringify({ lines: HEADER + "\r\n" + row("a", "100", "10") + "\r\n\r\n" + row("b", "200", "20") + "\r\n" });
    loaded(ch, [], makeApi(json));
    ch.sortIfNeed("1");
    assert.deepEqual(parties(ch), ["200", "100"]);
});

test("load: unknown header columns are skipped", () => {
    const ch = new CallHistory2(makeOc());
    const origWarn = console.warn; console.warn = () => {};
    try { loaded(ch, [], makeApi(JSON.stringify({ lines: "foo\t" + HEADER + "\nX\t" + row("a", "100", "5") }))); } finally { console.warn = origWarn; }
    ch.sortIfNeed("1");
    assert.deepEqual(parties(ch), ["100"]);
});

test("load: duplicate uuid -> the later row wins", () => {
    const ch = new CallHistory2(makeOc());
    const origWarn = console.warn; console.warn = () => {};
    try { loaded(ch, [row("a", "100", "10"), row("a", "999", "20")]); } finally { console.warn = origWarn; }
    ch.sortIfNeed("1");
    assert.deepEqual(parties(ch), ["999"]);
});

test("load: replaces whatever was in memory", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch, [row("a", "100", "10")]);
    ch.onAddCallInfoForCallHistory2(null, call("new", "555"), api);
    loaded(ch, [row("b", "200", "10")]);
    ch.sortIfNeed("1");
    assert.deepEqual(parties(ch), ["200"]);
});

test("load: more rows than the save count keeps the newest", () => {
    const ch = new CallHistory2(makeOc(2));
    loaded(ch, [row("a", "1", "10"), row("b", "2", "30"), row("c", "3", "20")]);
    ch.sortIfNeed("1");
    assert.deepEqual(parties(ch), ["2", "3"]);
});

// ---- sort ----

test("sort by add time desc; ties by end time desc, then party asc, then non-transfer first", () => {
    const ch = new CallHistory2(makeOc());
    loaded(ch, [
        row("a", "300", "10", "50"),
        row("b", "100", "20"),
        row("c", "200", "10", "60"),
        row("d", "400", "10", "50"),
        row("e", "300", "10", "50", "false", "true"),
    ]);
    ch.sortIfNeed("1");
    const arr = ch.getCallHistory2CallInfoArray();
    assert.deepEqual(arr.map((c) => c.getCallInfoUuid()), ["b", "c", "a", "e", "d"]);
});

test("sort by count desc: one entry per party, most frequent first, latest call represents it", () => {
    const ch = new CallHistory2(makeOc());
    loaded(ch, [
        row("a1", "100", "10", "11"), row("a2", "100", "20", "21"), row("a3", "100", "30", "31"),
        row("b1", "200", "40", "41"),
        row("c1", "300", "15", "16"), row("c2", "300", "25", "26"),
    ]);
    ch.sortIfNeed("0");
    const arr = ch.getCallHistory2CallInfoArray();
    assert.deepEqual(arr.map((c) => c.getPartyNumber()), ["100", "300", "200"]);
    assert.equal(arr[0].getCallInfoUuid(), "a3");
    assert.equal(arr[1].getCallInfoUuid(), "c2");
});

test("sort by count desc: same count -> newer add time first", () => {
    const ch = new CallHistory2(makeOc());
    loaded(ch, [row("a", "100", "10", "11"), row("b", "200", "20", "21")]);
    ch.sortIfNeed("0");
    assert.deepEqual(parties(ch), ["200", "100"]);
});

test("sort by count desc: entries without party number are skipped", () => {
    const ch = new CallHistory2(makeOc());
    const origLog = console.log; console.log = () => {};
    try {
        loaded(ch, [row("a", "", "10", "11"), row("b", "200", "20", "21")]);
        ch.sortIfNeed("0");
    } finally { console.log = origLog; }
    assert.deepEqual(parties(ch), ["200"]);
});

test("sortIfNeed: same order twice -> second is a no-op (false)", () => {
    const ch = new CallHistory2(makeOc());
    loaded(ch, [row("a", "1", "1")]);
    assert.equal(ch.sortIfNeed("1"), true);
    assert.equal(ch.sortIfNeed("1"), false);
    assert.equal(ch.sortIfNeed("0"), true);
});

test("sortIfNeed: unknown order throws", () => {
    const ch = new CallHistory2(makeOc());
    assert.throws(() => ch.sortIfNeed("9"), /Unknown sort order/);
});

test("refresh time: 0 before any load", () => {
    assert.equal(new CallHistory2(makeOc()).getLatestCallHistoryCallInfoArrayRefreshMilliTime(), 0);
});

// ---- add / update / remove / debounced save ----

test("add: transfer entries are outgoing; normal entries take isIncoming from the call", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch);
    ch.onAddCallInfoForCallHistory2(null, call("u1", "100", { incoming: true }), api);
    ch.onStartTransferForCallHistory2(null, call("u2", "200", { incoming: true }), api);
    ch.sortIfNeed("1");
    const byUuid = Object.fromEntries(ch.getCallHistory2CallInfoArray().map((c) => [c.getCallInfoUuid(), c]));
    assert.equal(byUuid.u1.getIsIncoming(), true);
    assert.equal(byUuid.u1.getIsTransfer(), false);
    assert.equal(byUuid.u2.getIsIncoming(), false);
    assert.equal(byUuid.u2.getIsTransfer(), true);
});

test("add marks the sort dirty", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch);
    ch.sortIfNeed("1");
    ch.onAddCallInfoForCallHistory2(null, call("u1", "100"), api);
    assert.equal(ch.sortIfNeed("1"), true);
    assert.deepEqual(parties(ch), ["100"]);
});

test("save is debounced 5 s and batches several changes into one setAppData", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch);
    ch.onAddCallInfoForCallHistory2(null, call("u1", "100"), api);
    t.mock.timers.tick(3000);
    ch.onAddCallInfoForCallHistory2(null, call("u2", "200"), api);
    t.mock.timers.tick(4999);
    assert.equal(api.saves().length, 0);
    t.mock.timers.tick(1);
    assert.equal(api.saves().length, 1);
    const s = api.saves()[0];
    assert.equal(s.methodParams.data_id, DATA_ID);
    const lines = api.lastLines();
    assert.equal(lines[0], HEADER);
    assert.equal(lines.filter((l) => l).length, 3);
});

test("update/remove of an unknown call: ignored, nothing saved", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch);
    ch.onUpdateCallInfoForCallHistory2(null, call("zz", "1"), api);
    ch.onRemoveCallInfoForCallHistory2(null, call("zz", "1"), api, { rec: "r" });
    t.mock.timers.tick(6000);
    assert.equal(api.saves().length, 0);
});

test("remove: end time and rec id written to the saved line", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch);
    ch.onAddCallInfoForCallHistory2(null, call("u1", "100"), api);
    t.mock.timers.tick(500);
    ch.onRemoveCallInfoForCallHistory2(null, call("u1", "100", { responder: "op2" }), api, { rec: "R7" });
    t.mock.timers.tick(5000);
    const cols = api.lastLines()[1].split("\t");
    assert.equal(cols[0], "u1");
    assert.equal(cols[1], "100");
    assert.equal(cols[2], "1000");
    assert.equal(cols[3], "1500");
    assert.equal(cols[7], "R7");
    assert.equal(cols[8], "op2");
});

test("save -> load round trip keeps entries", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch);
    ch.onAddCallInfoForCallHistory2(null, call("u1", "100"), api);
    t.mock.timers.tick(10);
    ch.onStartTransferForCallHistory2(null, call("u2", "200"), api);
    t.mock.timers.tick(5000);
    const saved = api.saves().at(-1).methodParams.data;
    const ch2 = new CallHistory2(makeOc());
    const origWarn = console.warn; console.warn = () => {};
    try { loaded(ch2, [], makeApi(JSON.stringify(saved))); } finally { console.warn = origWarn; }
    ch2.sortIfNeed("1");
    const arr = ch2.getCallHistory2CallInfoArray();
    assert.deepEqual(arr.map((c) => c.getCallInfoUuid()), ["u2", "u1"]);
    assert.equal(arr[0].getIsTransfer(), true);
    assert.equal(arr[1].getIsTransfer(), false);
    assert.equal(arr[1].getAddCallMillisTime(), 1000);
});

test("save trims to the save count (newest kept) and rerenders the auto dial view", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
    let rerender = 0;
    globalThis.__ocAutoDialView = { setState: () => rerender++ };
    const ch = new CallHistory2(makeOc(2));
    const api = loaded(ch);
    for (const [u, p] of [["u1", "1"], ["u2", "2"], ["u3", "3"]]) {
        ch.onAddCallInfoForCallHistory2(null, call(u, p), api);
        t.mock.timers.tick(10);
    }
    t.mock.timers.tick(5000);
    const rows = api.lastLines().slice(1).filter((l) => l);
    assert.deepEqual(rows.map((l) => l.split("\t")[0]).sort(), ["u2", "u3"]);
    assert.ok(rerender >= 1);
});

test("lowering the save count while sorted by date trims the visible list too",
    { todo: "BUG: CallHistory2.js _syncSaveCount: when _prevSort was already ADD_DATETIME_DESC, sortIfNeed is a no-op and _prevSort is not reset, so the array keeps the deleted entries" }, (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
    const oc = makeOc(10);
    const ch = new CallHistory2(oc);
    loaded(ch, [row("a", "1", "10"), row("b", "2", "20"), row("c", "3", "30")]);
    ch.sortIfNeed("1");
    oc.settings.maxSave = 1;
    ch.onSavingSystemSettingsForCallHistory2(null);
    ch.sortIfNeed("1");
    assert.deepEqual(parties(ch), ["3"]);
});

test("lowering the save count while sorted by count trims the visible list", () => {
    const oc = makeOc(10);
    const ch = new CallHistory2(oc);
    loaded(ch, [row("a", "1", "10"), row("b", "2", "20"), row("c", "3", "30")]);
    ch.sortIfNeed("0");
    oc.settings.maxSave = 1;
    ch.onSavingSystemSettingsForCallHistory2(null);
    ch.sortIfNeed("0");
    assert.deepEqual(parties(ch), ["3"]);
});

// ---- clear / logout / unload ----

test("clear: empties and saves only the header", () => {
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch, [row("a", "1", "10")]);
    let ok = 0;
    ch.clearCallHistory2(() => ok++, () => {}, api);
    assert.equal(api.saves().length, 1);
    assert.equal(api.saves()[0].onSuccessFunction !== undefined, true);
    assert.deepEqual(api.lastLines(), [HEADER, ""]);
    ch.sortIfNeed("1");
    assert.deepEqual(parties(ch), []);
});

test("logout: saves once immediately when loaded, cancels the pending debounce", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const ch = new CallHistory2(makeOc());
    const api = loaded(ch);
    ch.onAddCallInfoForCallHistory2(null, call("u1", "100"), api);
    const logoutApi = makeApi(null);
    ch.onBeginLogoutForCallHistory2(null, logoutApi);
    assert.equal(logoutApi.saves().length, 1);
    assert.equal(ch._isLoadedEvenOnce, false);
    t.mock.timers.tick(6000);
    assert.equal(api.saves().length, 0);
});

test("logout before load: no save", () => {
    const ch = new CallHistory2(makeOc());
    const logoutApi = makeApi(null);
    ch.onBeginLogoutForCallHistory2(null, logoutApi);
    assert.equal(logoutApi.saves().length, 0);
});

test("unload: saves when loaded and API initialized", () => {
    const ch = new CallHistory2(makeOc());
    loaded(ch);
    const u = makeApi(null);
    ch.onBeginUnloadForCallHistory2(null, {}, u);
    assert.equal(u.saves().length, 1);
});

test("unload: no API / uninitialized API / not loaded -> no save", () => {
    const origLog = console.log; console.log = () => {};
    try {
        const ch = new CallHistory2(makeOc());
        loaded(ch);
        ch.onBeginUnloadForCallHistory2(null, {}, null);
        const u = makeApi(null); u.initialized = false;
        ch.onBeginUnloadForCallHistory2(null, {}, u);
        assert.equal(u.saves().length, 0);
        const ch2 = new CallHistory2(makeOc());
        const u2 = makeApi(null);
        ch2.onBeginUnloadForCallHistory2(null, {}, u2);
        assert.equal(u2.saves().length, 0);
    } finally { console.log = origLog; }
});
