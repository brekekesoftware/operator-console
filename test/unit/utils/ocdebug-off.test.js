import "./ocdebug-off-storage.setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import OCDebug from "../../../src/OCDebug";

test("OCDebug disabled by localStorage brOcDebug=0", () => {
    assert.equal(OCDebug.isEnabled(), false);
});

test("OCDebug.log prints nothing when disabled", (t) => {
    const m = t.mock.method(console, "log", () => {});
    OCDebug.log("x");
    assert.equal(m.mock.callCount(), 0);
});
