import { test, describe, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import ObjectUrlCaches from "../../../src/ObjectUrlCaches";

let revoked;
beforeEach(() => {
    mock.timers.enable({ apis: ["setTimeout"] });
    revoked = [];
    let n = 0;
    mock.method(URL, "createObjectURL", () => `blob:test/${++n}`);
    mock.method(URL, "revokeObjectURL", (u) => { revoked.push(u); });
});
afterEach(() => {
    mock.timers.reset();
    mock.restoreAll();
});

const blob = (s = "x") => new Blob([s]);

describe("ObjectUrlCaches create/get", () => {
    test("create returns a cache with id, obj, url, timelimit", () => {
        const cs = new ObjectUrlCaches();
        const b = blob();
        const c = cs.createObjectUrlCache(b, "id1", 1000);
        assert.equal(c.getId(), "id1");
        assert.equal(c.getObj(), b);
        assert.equal(c.getObjectUrl(), "blob:test/1");
        assert.equal(c.getTimelimitMillis(), 1000);
        assert.equal(cs.getObjectUrlCache("id1"), c);
    });
    test("unknown id -> undefined", () => {
        assert.equal(new ObjectUrlCaches().getObjectUrlCache("x"), undefined);
    });
    test("array is a frozen snapshot", () => {
        const cs = new ObjectUrlCaches();
        cs.createObjectUrlCache(blob(), "a", 1000);
        cs.createObjectUrlCache(blob(), "b", 1000);
        const ar = cs.getObjectUrlCacheArray();
        assert.equal(ar.length, 2);
        assert.ok(Object.isFrozen(ar));
        cs.deleteObjectUrlCache("a");
        assert.equal(ar.length, 2);
        assert.equal(cs.getObjectUrlCacheArray().length, 1);
    });
    test("same id replaces and revokes the old URL", () => {
        const cs = new ObjectUrlCaches();
        const c1 = cs.createObjectUrlCache(blob(), "id", 1000);
        const c2 = cs.createObjectUrlCache(blob(), "id", 1000);
        assert.notEqual(c1, c2);
        assert.deepEqual(revoked, [c1.getObjectUrl()]);
        assert.equal(cs.getObjectUrlCache("id"), c2);
        assert.equal(cs.getObjectUrlCacheArray().length, 1);
    });
    test("replaced cache's old timer does not remove the new one", () => {
        const cs = new ObjectUrlCaches();
        cs.createObjectUrlCache(blob(), "id", 1000);
        mock.timers.tick(500);
        const c2 = cs.createObjectUrlCache(blob(), "id", 1000);
        mock.timers.tick(600);
        assert.equal(cs.getObjectUrlCache("id"), c2);
        mock.timers.tick(400);
        assert.equal(cs.getObjectUrlCache("id"), undefined);
    });
});

describe("ObjectUrlCaches timelimit", () => {
    test("expires: revoked and removed", () => {
        const cs = new ObjectUrlCaches();
        const c = cs.createObjectUrlCache(blob(), "id", 1000);
        mock.timers.tick(999);
        assert.equal(cs.getObjectUrlCache("id"), c);
        assert.deepEqual(revoked, []);
        mock.timers.tick(1);
        assert.equal(cs.getObjectUrlCache("id"), undefined);
        assert.deepEqual(revoked, [c.getObjectUrl()]);
    });
    test("setTimelimitMillis restarts the timer", () => {
        const cs = new ObjectUrlCaches();
        const c = cs.createObjectUrlCache(blob(), "id", 1000);
        mock.timers.tick(900);
        c.setTimelimitMillis(1000);
        mock.timers.tick(900);
        assert.equal(cs.getObjectUrlCache("id"), c);
        mock.timers.tick(100);
        assert.equal(cs.getObjectUrlCache("id"), undefined);
        assert.equal(revoked.length, 1, "revoked exactly once");
    });
    test("expired cache revoked only once even after more time", () => {
        const cs = new ObjectUrlCaches();
        cs.createObjectUrlCache(blob(), "id", 10);
        mock.timers.tick(10_000);
        assert.equal(revoked.length, 1);
    });
});

describe("ObjectUrlCaches delete/clear", () => {
    test("delete existing -> true, revoked, timer cancelled", () => {
        const cs = new ObjectUrlCaches();
        const c = cs.createObjectUrlCache(blob(), "id", 1000);
        assert.equal(cs.deleteObjectUrlCache("id"), true);
        assert.deepEqual(revoked, [c.getObjectUrl()]);
        mock.timers.tick(5000);
        assert.equal(revoked.length, 1);
    });
    test("delete missing -> false", () => {
        const cs = new ObjectUrlCaches();
        assert.equal(cs.deleteObjectUrlCache("nope"), false);
        assert.equal(cs.deleteObjectUrlCache(undefined), false);
    });
    test("clear revokes and removes all", () => {
        const cs = new ObjectUrlCaches();
        for (const id of ["a", "b", "c"]) cs.createObjectUrlCache(blob(), id, 1000);
        cs.clearObjectUrlCaches();
        assert.equal(cs.getObjectUrlCacheArray().length, 0);
        assert.equal(revoked.length, 3);
        mock.timers.tick(5000);
        assert.equal(revoked.length, 3);
    });
    test("clear on empty is a no-op", () => {
        const cs = new ObjectUrlCaches();
        cs.clearObjectUrlCaches();
        assert.equal(cs.getObjectUrlCacheArray().length, 0);
    });
    test("ids are independent", () => {
        const cs = new ObjectUrlCaches();
        cs.createObjectUrlCache(blob(), "a", 1000);
        const b = cs.createObjectUrlCache(blob(), "b", 3000);
        mock.timers.tick(1000);
        assert.equal(cs.getObjectUrlCache("a"), undefined);
        assert.equal(cs.getObjectUrlCache("b"), b);
    });
});

describe("ObjectUrlCaches with real URL API", () => {
    test("real blob URL is created and revoked", () => {
        mock.restoreAll();
        const cs = new ObjectUrlCaches();
        const c = cs.createObjectUrlCache(blob("abc"), "id", 1000);
        assert.ok(c.getObjectUrl().startsWith("blob:"));
        assert.equal(cs.deleteObjectUrlCache("id"), true);
    });
});
