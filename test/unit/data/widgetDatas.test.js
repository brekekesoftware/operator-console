import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData } from "./_load";
import { serialize } from "./_helpers";

const D = await loadData();
const { WidgetDatas, WidgetDatasForNoTabs, WidgetDatasForTabs, WidgetData, TextWidgetData, NoteWidgetData } = D;
const IDS = WidgetData.WIDGET_TYPE_IDS;

function quiet(fn) {
    const orig = console.error;
    const calls = [];
    console.error = (...a) => calls.push(a.join(" "));
    try { return [fn(), calls]; } finally { console.error = orig; }
}
const uuids = (w) => w.getWidgetDataArray().map((x) => x.getWidgetUuid());
const toObj = (w) => { const o = {}; w._setWidgetDatasToObject(o); return o; };

test("empty WidgetDatas", () => {
    const w = new WidgetDatasForNoTabs(null);
    assert.equal(w.getWidgetDataCount(), 0);
    assert.deepEqual(w.getWidgetDataArray(), []);
    assert.equal(w.getWidgetDataAt(0), undefined);
    assert.deepEqual(toObj(w), { widgetDataArray: [] });
});

test("addWidgetData sets type, position, size, a fresh uuid and the parent", () => {
    const w = new WidgetDatasForNoTabs(null);
    const a = w.addWidgetData(IDS.note, 10, 20, 30, 40);
    const b = w.addWidgetData(IDS.note, 0, 0, 1, 1);
    assert.ok(a instanceof NoteWidgetData);
    assert.equal(a.getWidgetTypeId(), IDS.note);
    assert.equal(a.getWidgetRelativePositionX(), 10);
    assert.equal(a.getWidgetRelativePositionY(), 20);
    assert.equal(a.getWidgetWidth(), 30);
    assert.equal(a.getWidgetHeight(), 40);
    assert.equal(a.getWidgetDatasAsParent(), w);
    assert.match(a.getWidgetUuid(), /^[0-9a-f-]{36}$/);
    assert.notEqual(a.getWidgetUuid(), b.getWidgetUuid());
    assert.equal(w.getWidgetDataCount(), 2);
});

test("addWidgetData for text sets the default text", () => {
    const w = new WidgetDatasForNoTabs(null);
    const t = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    assert.ok(t instanceof TextWidgetData);
    assert.equal(t.getText(), "Text");
    assert.equal(w.addWidgetData(IDS.note, 0, 0, 1, 1).getNoteName(), undefined, "no default for other types");
});

test("addWidgetData for every widget type id", () => {
    const w = new WidgetDatasForTabs(null);
    for (const id of Object.values(IDS)) {
        const d = w.addWidgetData(id, 0, 0, 1, 1);
        assert.ok(d, "type " + id);
        assert.equal(d.getWidgetTypeId(), id);
    }
    assert.equal(w.getWidgetDataCount(), Object.keys(IDS).length);
});

test("addWidgetData with an unknown type returns null and adds nothing", () => {
    const w = new WidgetDatasForNoTabs(null);
    const [d, errs] = quiet(() => w.addWidgetData(99, 0, 0, 1, 1));
    assert.equal(d, null);
    assert.equal(w.getWidgetDataCount(), 0);
    assert.equal(errs.length, 1);
    assert.match(errs[0], /widgetTypeId=99/);
});

test("getWidgetIndex / removeWidgetDataByWidgetData", () => {
    const w = new WidgetDatasForNoTabs(null);
    const a = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    const b = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    const c = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    assert.equal(w.getWidgetIndex(b), 1);
    assert.equal(w.removeWidgetDataByWidgetData(b), true);
    assert.deepEqual(w.getWidgetDataArray(), [a, c]);
    assert.equal(w.getWidgetIndex(b), -1);
    assert.equal(w.removeWidgetDataByWidgetData(b), false);
    assert.equal(w.removeWidgetDataByWidgetData(null), false);
    assert.equal(w.getWidgetDataCount(), 2);
});

test("removeWidgetDataAt", () => {
    const w = new WidgetDatasForNoTabs(null);
    const a = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    const b = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    w.removeWidgetDataAt(0);
    assert.deepEqual(w.getWidgetDataArray(), [b]);
    w.removeWidgetDataAt(5);
    assert.deepEqual(w.getWidgetDataArray(), [b], "out of range is a no-op");
    void a;
});

test("setIndexToLastByWidgetData moves to the end (render order)", () => {
    const w = new WidgetDatasForNoTabs(null);
    const a = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    const b = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    const c = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    w.setIndexToLastByWidgetData(a);
    assert.deepEqual(w.getWidgetDataArray(), [b, c, a]);
    w.setIndexToLastByWidgetData(a);
    assert.deepEqual(w.getWidgetDataArray(), [b, c, a], "already last");
});

test("setIndexToLastByWidgetData with a foreign widget keeps the list unchanged",
    { todo: "BUG: src/data/WidgetDatas.js:123 findIndex -1 goes to splice(-1,1): drops the last widget and appends the foreign one" }, () => {
    const w = new WidgetDatasForNoTabs(null);
    const a = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    const b = w.addWidgetData(IDS.text, 0, 0, 1, 1);
    const foreign = new WidgetDatasForNoTabs(null).addWidgetData(IDS.text, 0, 0, 1, 1);
    w.setIndexToLastByWidgetData(foreign);
    assert.deepEqual(w.getWidgetDataArray(), [a, b]);
});

test("serialize keeps order and every widget", () => {
    const w = new WidgetDatasForNoTabs(null);
    w.addWidgetData(IDS.text, 1, 1, 1, 1);
    w.addWidgetData(IDS.note, 2, 2, 2, 2);
    const o = {};
    w.setWidgetDatasForNoTabDataToObject(o);
    assert.deepEqual(o.widgetDataArray.map((x) => x.widgetTypeId), [IDS.text, IDS.note]);
    assert.deepEqual(o.widgetDataArray.map((x) => x.widgetUuid), uuids(w));
    const t = new WidgetDatasForTabs(null);
    t.addWidgetData(IDS.text, 1, 1, 1, 1);
    const o2 = {};
    t.setWidgetDatasForTabsToObject(o2);
    assert.equal(o2.widgetDataArray.length, 1);
});

test("load from object: every widget type, order and uuid kept; JSON round trip", () => {
    const w = new WidgetDatasForNoTabs(null);
    for (const id of Object.values(IDS)) w.addWidgetData(id, id, id, 10 + id, 20 + id);
    const saved = JSON.stringify(toObj(w));
    const w2 = new WidgetDatasForNoTabs(null, null, JSON.parse(saved));
    assert.deepEqual(uuids(w2), uuids(w));
    for (const d of w2.getWidgetDataArray()) assert.equal(d.getWidgetDatasAsParent(), w2);
    assert.deepEqual(JSON.parse(JSON.stringify(toObj(w2))), JSON.parse(saved));
});

test("load from object skips unknown widget types", () => {
    const [w, errs] = quiet(() => new WidgetDatasForNoTabs(null, null, { widgetDataArray: [
        { widgetTypeId: IDS.text, widgetUuid: "a", text: "x" },
        { widgetTypeId: 42, widgetUuid: "b" },
        { widgetUuid: "c" },
        { widgetTypeId: IDS.note, widgetUuid: "d" },
    ] }));
    assert.deepEqual(uuids(w), ["a", "d"]);
    assert.equal(errs.length, 2);
});

test("load from object skips a button whose subtype is unknown", () => {
    D.Notification.reset();
    const [w] = quiet(() => new WidgetDatasForNoTabs(null, null, { widgetDataArray: [
        { widgetTypeId: IDS.legacyButton, widgetUuid: "bad", legacyButtonWidgetSubDataOptions: { legacyButtonWidgetSubTypeId: 999 } },
        { widgetTypeId: IDS.legacyButton, widgetUuid: "ok", legacyButtonWidgetSubDataOptions: { legacyButtonWidgetSubTypeId: 1 } },
    ] }));
    assert.deepEqual(uuids(w), ["ok"]);
    assert.equal(D.Notification.calls.length, 1);
});

test("load from object with an empty array", () => {
    assert.equal(new WidgetDatasForTabs(null, null, { widgetDataArray: [] }).getWidgetDataCount(), 0);
});

test("clone: same content, new instances, new parent", () => {
    const w = new WidgetDatasForNoTabs(null);
    w.addWidgetData(IDS.text, 1, 2, 3, 4).setText("a");
    w.addWidgetData(IDS.legacyButton, 1, 2, 3, 4);
    const lt = w.addWidgetData(IDS.lineTable, 0, 0, 1, 1);
    lt.setLineDataArrayCount(1);
    lt.getLineDataArray()[0].setLineLabel("L");
    const c = new WidgetDatasForNoTabs(null, w);
    assert.deepEqual(toObj(c), toObj(w));
    for (let i = 0; i < w.getWidgetDataCount(); i++) {
        assert.notEqual(c.getWidgetDataAt(i), w.getWidgetDataAt(i));
        assert.equal(c.getWidgetDataAt(i).getWidgetDatasAsParent(), c);
    }
    c.getWidgetDataAt(0).setText("b");
    c.getWidgetDataAt(1).getSubData().setLabel("changed");
    c.getWidgetDataAt(2).getLineDataArray()[0].setLineLabel("changed");
    c.removeWidgetDataAt(0);
    assert.equal(w.getWidgetDataAt(0).getText(), "a");
    assert.equal(w.getWidgetDataAt(1).getSubData().getLabel(), undefined);
    assert.equal(w.getWidgetDataAt(2).getLineDataArray()[0].getLineLabel(), "L");
    assert.equal(w.getWidgetDataCount(), 3);
});

test("ForNoTabs / ForTabs keep their parents", () => {
    const p = {};
    assert.equal(new WidgetDatasForNoTabs(p)._PaneDataAsParent, p);
    assert.equal(new WidgetDatasForTabs(p)._TabDataAsParent, p);
    assert.ok(new WidgetDatasForTabs(p) instanceof WidgetDatas);
});
