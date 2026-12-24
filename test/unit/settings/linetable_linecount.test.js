// LineTableEditorWidgetSettings: the line count field (null while empty, decimals).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { loadIsolated } from "./_isolated.js";

let Settings;
before(async () => {
    Settings = (await loadIsolated("editor/widget/settings/LineTableEditorWidgetSettings", {
        "editor/widget/settings/EditorWidgetSettings": "export default class EditorWidgetSettings {}",
    })).default;
});

function change(count) {
    const calls = [];
    const s = Object.create(Settings.prototype);
    s._getWidgetData = () => ({ setLineDataArrayCount: (n) => calls.push(["set", n]) });
    s.getEditScreenViewAsParent = () => ({ commitEdit: () => calls.push(["commit"]) });
    s._onChangeLineCount(count);
    return calls;
}

test("line count: empty or non-integer changes nothing", () => {
    for (const v of [null, undefined, 1.5, "", "abc"]) assert.deepEqual(change(v), [], String(v));
});

test("line count: integers, including 0, are applied and committed", () => {
    for (const v of [0, 1, 300]) assert.deepEqual(change(v), [["set", v], ["commit"]]);
});
