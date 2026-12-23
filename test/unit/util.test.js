import { test } from "node:test";
import assert from "node:assert/strict";
import Util from "../../src/Util";
import i18n from "../../src/i18n";

test("smoke: i18n loaded", () => {
    assert.equal(i18n.t("Cancel_transfer"), "Cancel transfer");
});

test("Util.isNumber", () => {
    assert.equal(Util.isNumber("12"), true);
    assert.equal(Util.isNumber(12), true);
    assert.equal(Util.isNumber("-1"), false);
    assert.equal(Util.isNumber("1.5"), false);
    assert.equal(Util.isNumber(""), false);
});
