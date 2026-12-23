import { test } from "node:test";
import assert from "node:assert/strict";
import OCDebug from "../../../src/OCDebug";

// Default globals: location.search "" and no "brOcDebug" -> enabled.
test("OCDebug enabled by default", () => {
    assert.equal(OCDebug.isEnabled(), true);
});

test("OCDebug.log prefixes [OC] and passes args through", (t) => {
    const m = t.mock.method(console, "log", () => {});
    const o = { a: 1 };
    OCDebug.log("x", 2, o);
    assert.equal(m.mock.callCount(), 1);
    assert.deepEqual(m.mock.calls[0].arguments, ["[OC]", "x", 2, o]);
});

test("OCDebug.log with no args logs only the prefix", (t) => {
    const m = t.mock.method(console, "log", () => {});
    OCDebug.log();
    assert.deepEqual(m.mock.calls[0].arguments, ["[OC]"]);
});
