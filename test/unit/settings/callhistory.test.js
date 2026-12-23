import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { CallHistory } from "../../../src/CallHistory";

function makeParent(opts = {}) {
    const { user = "u1", maxSave = 3000, maxDisplay = 500 } = opts;
    const tenant = "tenant" in opts ? opts.tenant : "t1";
    const settings = {
        maxSave, maxDisplay,
        getAutoDialMaxSaveCount() { return this.maxSave; },
        getAutoDialMaxDisplayCount() { return this.maxDisplay; },
    };
    return {
        settings,
        getLoggedinTenant: () => tenant,
        getLoggedinUsername: () => user,
        getSystemSettingsData: () => settings,
    };
}

beforeEach(() => localStorage.clear());

test("defaults: display 500, save 3000", () => {
    assert.equal(CallHistory.getDefaultMaxDisplayCount(), 500);
    assert.equal(CallHistory.getDefaultMaxSaveCount(), 3000);
});

test("localStorage key is prefix + tenant + '.' + user", () => {
    const ch = new CallHistory(makeParent({ tenant: "ten", user: "alice" }));
    assert.equal(ch._LocalstorageKey, "com.brekeke.operatorconsole.callhistory.ten.alice");
});

test("localStorage key: missing tenant becomes empty string", () => {
    for (const tenant of [null, undefined, ""]) {
        const ch = new CallHistory(makeParent({ tenant, user: "bob" }));
        assert.equal(ch._LocalstorageKey, "com.brekeke.operatorconsole.callhistory..bob");
    }
});

test("new history is empty", () => {
    const ch = new CallHistory(makeParent());
    assert.deepEqual(ch.getSortedCallNos(), []);
});

test("load: nothing stored -> empty", () => {
    const ch = new CallHistory(makeParent());
    ch.load();
    assert.deepEqual(ch.getSortedCallNos(), []);
});

test("load: empty string stored -> empty", () => {
    const p = makeParent();
    const ch = new CallHistory(p);
    localStorage.setItem(ch._LocalstorageKey, "");
    ch.load();
    assert.deepEqual(ch.getSortedCallNos(), []);
});

test("add: saves comma separated, newest first", () => {
    const ch = new CallHistory(makeParent());
    ch.addCallNoAndSave("100");
    ch.addCallNoAndSave("200");
    ch.addCallNoAndSave("300");
    assert.equal(localStorage.getItem(ch._LocalstorageKey), "300,200,100");
});

test("add: single entry is saved without trailing comma", () => {
    const ch = new CallHistory(makeParent());
    ch.addCallNoAndSave("100");
    assert.equal(localStorage.getItem(ch._LocalstorageKey), "100");
});

test("add: sorted list puts the most recent first when each number appears once", () => {
    const ch = new CallHistory(makeParent());
    for (const n of ["a1", "a2", "a3"]) ch.addCallNoAndSave(n);
    assert.deepEqual(ch.getSortedCallNos(), ["a3", "a2", "a1"]);
});

test("add: duplicates are collapsed in the sorted list", () => {
    const ch = new CallHistory(makeParent());
    for (const n of ["x", "y", "x", "x"]) ch.addCallNoAndSave(n);
    const sorted = ch.getSortedCallNos();
    assert.equal(sorted.length, 2);
    assert.equal(new Set(sorted).size, 2);
});

test("add: frequent number outranks a more recent single one", () => {
    const ch = new CallHistory(makeParent({ maxSave: 100 }));
    for (const n of ["freq", "freq", "freq", "once"]) ch.addCallNoAndSave(n);
    assert.deepEqual(ch.getSortedCallNos(), ["freq", "once"]);
});

test("add: duplicates are kept in the saved raw list (frequency source)", () => {
    const ch = new CallHistory(makeParent());
    for (const n of ["x", "x"]) ch.addCallNoAndSave(n);
    assert.equal(localStorage.getItem(ch._LocalstorageKey), "x,x");
});

test("add: save count limits the raw list, dropping the oldest", () => {
    const p = makeParent({ maxSave: 3 });
    const ch = new CallHistory(p);
    for (const n of ["1a", "2a", "3a", "4a", "5a"]) ch.addCallNoAndSave(n);
    assert.equal(localStorage.getItem(ch._LocalstorageKey), "5a,4a,3a");
    assert.deepEqual(ch.getSortedCallNos(), ["5a", "4a", "3a"]);
});

test("add: lowering the save count trims more than one old entry at once", () => {
    const p = makeParent({ maxSave: 10 });
    const ch = new CallHistory(p);
    for (const n of ["a", "b", "c", "d", "e"]) ch.addCallNoAndSave(n);
    p.settings.maxSave = 2;
    ch.addCallNoAndSave("f");
    assert.equal(localStorage.getItem(ch._LocalstorageKey), "f,e");
});

test("add: display count limits the sorted list only", () => {
    const ch = new CallHistory(makeParent({ maxSave: 10, maxDisplay: 2 }));
    for (const n of ["a", "b", "c", "d"]) ch.addCallNoAndSave(n);
    assert.deepEqual(ch.getSortedCallNos(), ["d", "c"]);
    assert.equal(localStorage.getItem(ch._LocalstorageKey), "d,c,b,a");
});

test("load: restores the saved list and sorts it", () => {
    const p = makeParent();
    const ch1 = new CallHistory(p);
    for (const n of ["a", "b", "a"]) ch1.addCallNoAndSave(n);
    const ch2 = new CallHistory(p);
    ch2.load();
    assert.deepEqual(ch2.getSortedCallNos(), ch1.getSortedCallNos());
    assert.deepEqual(ch2.getSortedCallNos(), ["a", "b"]);
});

test("load: applies the current display count", () => {
    const p = makeParent({ maxDisplay: 1 });
    const ch = new CallHistory(p);
    localStorage.setItem(ch._LocalstorageKey, "a,b,c");
    ch.load();
    assert.deepEqual(ch.getSortedCallNos(), ["a"]);
});

test("history is separated per tenant/user", () => {
    const a = new CallHistory(makeParent({ user: "u1" }));
    const b = new CallHistory(makeParent({ user: "u2" }));
    a.addCallNoAndSave("111");
    b.load();
    assert.deepEqual(b.getSortedCallNos(), []);
});

test("clearAndSave removes the stored value and empties the list", () => {
    const ch = new CallHistory(makeParent());
    ch.addCallNoAndSave("1");
    ch.clearAndSave();
    assert.equal(localStorage.getItem(ch._LocalstorageKey), null);
    assert.deepEqual(ch.getSortedCallNos(), []);
});

test("onSavingSystemSettings re-sorts with the new display count", () => {
    const p = makeParent({ maxSave: 10, maxDisplay: 10 });
    const ch = new CallHistory(p);
    for (const n of ["a", "b", "c"]) ch.addCallNoAndSave(n);
    p.settings.maxDisplay = 1;
    ch.onSavingSystemSettings({ getSystemSettingsData: () => p.settings });
    assert.deepEqual(ch.getSortedCallNos(), ["c"]);
});

test("_createSortedScoreCallNos: score = sum of (maxSave - index)", () => {
    const map = CallHistory._createCallNoScoreMap(["a", "b", "a"], 10);
    assert.deepEqual(map, { a: 10 + 8, b: 9 });
});

test("_createSortedScoreCallNos: empty input", () => {
    assert.deepEqual(CallHistory._createSortedScoreCallNos([], 10, 10), []);
});

test("_createSortedScoreCallNos: maxDisplay 0 gives empty list", () => {
    assert.deepEqual(CallHistory._createSortedScoreCallNos(["a"], 10, 0), []);
});

test("_createScoreDescDictAscCallNos: unused helper throws (plain object has no .entries())", () => {
    // NOFIX(unused): no caller in src. Kept so a new caller notices.
    assert.throws(() => CallHistory._createScoreDescDictAscCallNos(["a"], 10, 10), TypeError);
});

test("sorted order with numeric-looking numbers follows score, not key order", () => {
    // Object.entries lists integer-like keys ascending; the sort must still be by score.
    const ch = new CallHistory(makeParent({ maxSave: 100 }));
    for (const n of ["300", "200", "100"]) ch.addCallNoAndSave(n);
    assert.deepEqual(ch.getSortedCallNos(), ["100", "200", "300"]);
});
