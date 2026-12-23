import "./ocdebug-off-query.setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import OCDebug from "../../../src/OCDebug";

test("OCDebug disabled by ?debug=0 among other params", () => {
    assert.equal(OCDebug.isEnabled(), false);
});
