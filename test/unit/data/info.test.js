import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData } from "./_load";

const D = await loadData();
const { WidgetInfo, GeneralWidgetInfo, TabWidgetInfo, TabWidgetInfoTabInfo, ScreenInfo, SystemSettingsInfo, OCNoteInfo } = D;

test("WidgetInfo keeps the object by reference", () => {
    const o = { a: 1 };
    const w = new WidgetInfo({ object: o });
    assert.equal(w.getWidgetObject(), o);
});

test("GeneralWidgetInfo / TabWidgetInfo extend WidgetInfo", () => {
    const o = { t: 1 };
    const g = new GeneralWidgetInfo({ object: o });
    const t = new TabWidgetInfo({ object: o });
    assert.ok(g instanceof WidgetInfo);
    assert.ok(t instanceof WidgetInfo);
    assert.equal(g.getWidgetObject(), o);
    assert.equal(t.getWidgetObject(), o);
});

test("WidgetInfo without object returns undefined", () => {
    assert.equal(new WidgetInfo({}).getWidgetObject(), undefined);
});

test("TabWidgetInfoTabInfo title reads/writes the backing object", () => {
    const o = { tabWidgetInfoTabInfo_title: "A" };
    const parent = {};
    const t = new TabWidgetInfoTabInfo({ tabWidgetInfoAsParent: parent, object: o });
    assert.equal(t.getTitle(), "A");
    t.setTitle("B");
    assert.equal(o.tabWidgetInfoTabInfo_title, "B");
    assert.equal(t.getTitle(), "B");
    assert.equal(t._TabWidgetInfoAsParent, parent);
});

test("TabWidgetInfoTabInfo with missing title is undefined", () => {
    assert.equal(new TabWidgetInfoTabInfo({ object: {} }).getTitle(), undefined);
});

test("ScreenInfo starts empty; out-of-range index is undefined", () => {
    const s = new ScreenInfo();
    assert.equal(s.getWidgetInfoCount(), 0);
    assert.equal(s.getWidgetInfoAt(0), undefined);
    assert.equal(s.getWidgetInfoAt(-1), undefined);
});

test("ScreenInfo counts its widget infos", () => {
    const s = new ScreenInfo();
    const w = new GeneralWidgetInfo({ object: {} });
    s._WidgetInfos.push(w);
    assert.equal(s.getWidgetInfoCount(), 1);
    assert.equal(s.getWidgetInfoAt(0), w);
});

test("SystemSettingsInfo keeps the object", () => {
    const o = { x: 1 };
    assert.equal(new SystemSettingsInfo({ object: o }).getObject(), o);
});

test("OCNoteInfo builds an empty SystemSettingsInfo", () => {
    const n = new OCNoteInfo({});
    assert.ok(n._SystemSettingsInfo instanceof SystemSettingsInfo);
    assert.equal(n._SystemSettingsInfo.getObject(), undefined);
});
