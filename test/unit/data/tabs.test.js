import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData } from "./_load";

const D = await loadData();
const { TabData, TabsData, WidgetData, WidgetDatasForTabs } = D;

function tabsWith(labels) {
    const t = new TabsData(null);
    t.getTabDataAt(0).setTabLabel(labels[0]);
    for (const l of labels.slice(1)) t.addTab(l);
    return t;
}
const keys = (t) => t.getTabDataArray().map((x) => x.getTabKeyAsInt());
const labels = (t) => t.getTabDataArray().map((x) => x.getTabLabel());
const toObj = (t) => { const o = {}; t.setTabsDataToObject(o); return o; };

// ---- TabData ----

test("TabData new: label, int and string key, empty widget datas", () => {
    const t = new TabData(null, 3, "Main");
    assert.equal(t.getTabLabel(), "Main");
    assert.equal(t.getTabKeyAsInt(), 3);
    assert.equal(t.getTabKeyAsString(), "3");
    assert.ok(t.getWidgetDatas() instanceof WidgetDatasForTabs);
    assert.equal(t.getWidgetDatas().getWidgetDataCount(), 0);
    assert.equal(t.getTabForegroundColor(), undefined);
    assert.equal(t.getTabBackgroundColor(), undefined);
    assert.equal(t.getTabBackgroundImageBase64DataUrl(), undefined);
});

test("TabData key 0 is kept (not treated as missing)", () => {
    const t = new TabData(null, 0, "A");
    assert.equal(t.getTabKeyAsInt(), 0);
    assert.equal(t.getTabKeyAsString(), "0");
});

test("TabData setters/getters", () => {
    const t = new TabData(null, 0, "A");
    t.setTabLabel("B");
    t.setTabForegroundColor("#111");
    t.setTabBackgroundColor("#222");
    t.setTabBackgroundImageBase64DataUrl("data:x");
    assert.equal(t.getTabLabel(), "B");
    assert.equal(t.getTabForegroundColor(), "#111");
    assert.equal(t.getTabBackgroundColor(), "#222");
    assert.equal(t.getTabBackgroundImageBase64DataUrl(), "data:x");
    t.deleteTabBackgroundImageBase64DataUrl();
    assert.equal(t.getTabBackgroundImageBase64DataUrl(), null);
});

test("TabData serialize writes every field", () => {
    const t = new TabData(null, 2, "L");
    t.setTabForegroundColor("#1");
    t.setTabBackgroundColor("#2");
    t.setTabBackgroundImageBase64DataUrl("img");
    t.getWidgetDatas().addWidgetData(WidgetData.WIDGET_TYPE_IDS.text, 1, 2, 3, 4);
    const o = {};
    t.setTabDataToObject(o);
    assert.equal(o.tabLabel, "L");
    assert.equal(o.tabKeyAsInt, 2);
    assert.equal(o.tabForegroundColor, "#1");
    assert.equal(o.tabBackgroundColor, "#2");
    assert.equal(o.tabBackgroundImageBase64DataUrl, "img");
    assert.equal(o.widgetDatas.widgetDataArray.length, 1);
    assert.equal(o.widgetDatas.widgetDataArray[0].widgetTypeId, WidgetData.WIDGET_TYPE_IDS.text);
});

test("TabData object round trip (through JSON)", () => {
    const t = new TabData(null, 5, "X");
    t.setTabBackgroundColor("#abc");
    t.getWidgetDatas().addWidgetData(WidgetData.WIDGET_TYPE_IDS.note, 10, 20, 30, 40);
    const o = {};
    t.setTabDataToObject(o);
    const json = JSON.parse(JSON.stringify(o));
    const t2 = new TabData(null, null, null, null, json);
    assert.equal(t2.getTabKeyAsInt(), 5);
    assert.equal(t2.getTabKeyAsString(), "5");
    const o2 = {};
    t2.setTabDataToObject(o2);
    assert.deepEqual(JSON.parse(JSON.stringify(o2)), json);
});

test("TabData clone copies fields and widgets independently", () => {
    const t = new TabData(null, 1, "A");
    t.setTabForegroundColor("#f");
    const w = t.getWidgetDatas().addWidgetData(WidgetData.WIDGET_TYPE_IDS.text, 0, 0, 10, 10);
    const c = new TabData(null, null, null, t);
    assert.equal(c.getTabLabel(), "A");
    assert.equal(c.getTabKeyAsInt(), 1);
    assert.equal(c.getTabKeyAsString(), "1");
    assert.equal(c.getTabForegroundColor(), "#f");
    assert.notEqual(c.getWidgetDatas(), t.getWidgetDatas());
    const cw = c.getWidgetDatas().getWidgetDataAt(0);
    assert.notEqual(cw, w);
    assert.equal(cw.getWidgetUuid(), w.getWidgetUuid());
    cw.setText("changed");
    c.setTabLabel("B");
    assert.notEqual(w.getText(), "changed");
    assert.equal(t.getTabLabel(), "A");
});

test("TabData from old object without colors leaves them undefined", () => {
    const t = new TabData(null, null, null, null, { tabLabel: "old", tabKeyAsInt: 0, widgetDatas: { widgetDataArray: [] } });
    assert.equal(t.getTabForegroundColor(), undefined);
    assert.equal(t.getTabBackgroundColor(), undefined);
    assert.equal(t.getTabBackgroundImageBase64DataUrl(), undefined);
});

// ---- TabsData ----

test("TabsData default: one 'Untitled tab' with key 0, selected", () => {
    const t = new TabsData(null);
    assert.equal(t.getTabDataCount(), 1);
    assert.equal(t.getTabDataAt(0).getTabLabel(), "Untitled tab");
    assert.equal(t.getSelectedTabKeyAsInt(), 0);
    assert.equal(t.getSelectedTabKeyAsString(), "0");
    assert.equal(t.getSelectedTabData(), t.getTabDataAt(0));
});

test("TabsData addTab allocates the lowest free key", () => {
    const t = tabsWith(["a", "b", "c"]);
    assert.deepEqual(keys(t), [0, 1, 2]);
    t.removeTabDataByTabKeyAsInt(1);
    const n = t.addTab("d");
    assert.equal(n.getTabKeyAsInt(), 1);
    assert.deepEqual(keys(t), [0, 2, 1]);
    assert.equal(t.addTab("e").getTabKeyAsInt(), 3);
});

test("TabsData addTab appends at the end", () => {
    const t = tabsWith(["a", "b"]);
    t.addTab("c");
    assert.deepEqual(labels(t), ["a", "b", "c"]);
});

test("TabsData insertTab inserts before the selected tab", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.setSelectedTabKeyAsInt(1);
    const n = t.insertTab("x");
    assert.deepEqual(labels(t), ["a", "x", "b", "c"]);
    assert.equal(n.getTabKeyAsInt(), 3);
    assert.equal(t.getSelectedTabKeyAsInt(), 1, "selection unchanged");
});

test("TabsData insertTab at first selected tab goes to index 0", () => {
    const t = tabsWith(["a", "b"]);
    t.setSelectedTabKeyAsInt(0);
    t.insertTab("x");
    assert.deepEqual(labels(t), ["x", "a", "b"]);
});

test("TabsData insertTab with a stale selected key appends", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.setSelectedTabKeyAsInt(9);
    t.insertTab("x");
    assert.deepEqual(labels(t), ["a", "b", "c", "x"]);
});

test("TabsData removeSelectedTabData on the only tab does not throw", () => {
    const t = tabsWith(["a"]);
    t.setSelectedTabKeyAsInt(0);
    assert.equal(t.removeSelectedTabData(), true);
    assert.equal(t.getTabDataCount(), 0);
});

test("TabsData selected key setters keep int and string in sync", () => {
    const t = tabsWith(["a", "b"]);
    t.setSelectedTabKeyAsString("1");
    assert.equal(t.getSelectedTabKeyAsInt(), 1);
    assert.equal(t.getSelectedTabKeyAsString(), "1");
    assert.equal(t.getSelectedTabData().getTabLabel(), "b");
    t.setSelectedTabKeyAsInt(0);
    assert.equal(t.getSelectedTabKeyAsString(), "0");
    assert.equal(t.getSelectedTabData().getTabLabel(), "a");
});

test("TabsData getSelectedTabData is undefined for an unknown key", () => {
    const t = tabsWith(["a"]);
    t.setSelectedTabKeyAsInt(9);
    assert.equal(t.getSelectedTabData(), undefined);
});

test("TabsData lookups by key", () => {
    const t = tabsWith(["a", "b", "c"]);
    assert.equal(t.getTabDataIndexByTabKeyAsInt(2), 2);
    assert.equal(t.getTabDataIndexByTabKeyAsInt(7), -1);
    assert.equal(t.getTabDataIndexByTabKeyAsInt("1"), -1, "string key does not match int key");
    assert.equal(t.getTabDataByTabKeyAsInt(1).getTabLabel(), "b");
    assert.equal(t.getTabDataByTabKeyAsInt(7), null);
    assert.equal(t.getTabDataAt(5), undefined);
});

test("TabsData removeTabDataByTabKeyAsInt: non-selected tab keeps selection", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.setSelectedTabKeyAsInt(2);
    assert.equal(t.removeTabDataByTabKeyAsInt(0), true);
    assert.deepEqual(labels(t), ["b", "c"]);
    assert.equal(t.getSelectedTabKeyAsInt(), 2);
});

test("TabsData removeTabDataByTabKeyAsInt: selected middle tab selects the next", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.setSelectedTabKeyAsInt(1);
    t.removeTabDataByTabKeyAsInt(1);
    assert.equal(t.getSelectedTabKeyAsInt(), 2);
});

test("TabsData removeTabDataByTabKeyAsInt: selected last tab selects the new last", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.setSelectedTabKeyAsInt(2);
    t.removeTabDataByTabKeyAsInt(2);
    assert.equal(t.getSelectedTabKeyAsInt(), 1);
});

test("TabsData removeTabDataByTabKeyAsInt: unknown key returns false and changes nothing", () => {
    const t = tabsWith(["a", "b"]);
    assert.equal(t.removeTabDataByTabKeyAsInt(9), false);
    assert.deepEqual(labels(t), ["a", "b"]);
});

test("TabsData removeTabDataByTabKeyAsInt: removing the only tab leaves zero tabs", () => {
    const t = tabsWith(["a"]);
    assert.equal(t.removeTabDataByTabKeyAsInt(0), true);
    assert.equal(t.getTabDataCount(), 0);
    assert.equal(t.getSelectedTabKeyAsInt(), 0, "selection not touched when nothing remains");
});

test("TabsData removeSelectedTabData: middle -> next, last -> previous", () => {
    const t = tabsWith(["a", "b", "c", "d"]);
    t.setSelectedTabKeyAsInt(1);
    assert.equal(t.removeSelectedTabData(), true);
    assert.deepEqual(labels(t), ["a", "c", "d"]);
    assert.equal(t.getSelectedTabKeyAsInt(), 2);
    t.setSelectedTabKeyAsInt(3);
    t.removeSelectedTabData();
    assert.deepEqual(labels(t), ["a", "c"]);
    assert.equal(t.getSelectedTabKeyAsInt(), 2);
});

test("TabsData removeSelectedTabData with a stale selected key removes nothing", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.setSelectedTabKeyAsInt(9);
    t.removeSelectedTabData();
    assert.deepEqual(labels(t), ["a", "b", "c"]);
});

test("TabsData removeAllTabData leaves one fresh 'Untitled tab' selected", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.setSelectedTabKeyAsInt(2);
    t.removeAllTabData();
    assert.equal(t.getTabDataCount(), 1);
    assert.equal(t.getTabDataAt(0).getTabLabel(), "Untitled tab");
    assert.equal(t.getTabDataAt(0).getTabKeyAsInt(), 0);
    assert.equal(t.getSelectedTabKeyAsInt(), 0);
});

test("TabsData replaceTabData swaps two positions; keys follow their tabs", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.replaceTabData(0, 2);
    assert.deepEqual(labels(t), ["c", "b", "a"]);
    assert.deepEqual(keys(t), [2, 1, 0]);
    t.replaceTabData(1, 1);
    assert.deepEqual(labels(t), ["c", "b", "a"]);
});

test("TabsData style setters/getters", () => {
    const t = new TabsData(null);
    const pairs = [
        ["TabsTitleFontSize", 14], ["TabsItemColor", "#1"], ["TabsItemHoverColor", "#2"],
        ["TabsItemSelectedColor", "#3"], ["TabsInkBarColor", "#4"], ["TabsBackgroundColor", "#5"],
        ["TabsBackgroundImageBase64DataUrl", "img"],
    ];
    for (const [n, v] of pairs) {
        assert.equal(t["get" + n](), undefined, n + " default");
        t["set" + n](v);
        assert.equal(t["get" + n](), v, n);
    }
    t.deleteTabsBackgroundImageBase64DataUrl();
    assert.equal(t.getTabsBackgroundImageBase64DataUrl(), null);
});

test("TabsData serialize: every field and every tab in order", () => {
    const t = tabsWith(["a", "b"]);
    t.setSelectedTabKeyAsInt(1);
    t.setTabsTitleFontSize(12);
    t.setTabsItemColor("#i");
    t.setTabsItemHoverColor("#h");
    t.setTabsItemSelectedColor("#s");
    t.setTabsInkBarColor("#k");
    t.setTabsBackgroundColor("#b");
    t.setTabsBackgroundImageBase64DataUrl("img");
    const o = toObj(t);
    assert.equal(o.selectedTabKeyAsInt, 1);
    assert.equal(o.tabsTitleFontSize, 12);
    assert.equal(o.tabsItemColor, "#i");
    assert.equal(o.tabsItemHoverColor, "#h");
    assert.equal(o.tabsItemSelectedColor, "#s");
    assert.equal(o.tabsInkBarColor, "#k");
    assert.equal(o.tabsBackgroundColor, "#b");
    assert.equal(o.tabsBackgroundImageBase64DataUrl, "img");
    assert.deepEqual(o.tabDataArray.map((x) => x.tabLabel), ["a", "b"]);
});

test("TabsData object round trip (through JSON) is stable", () => {
    const t = tabsWith(["a", "b", "c"]);
    t.replaceTabData(0, 2);
    t.setSelectedTabKeyAsInt(1);
    t.setTabsInkBarColor("#k");
    t.getTabDataAt(1).getWidgetDatas().addWidgetData(WidgetData.WIDGET_TYPE_IDS.text, 1, 1, 1, 1);
    const json = JSON.parse(JSON.stringify(toObj(t)));
    const t2 = new TabsData(null, null, json);
    assert.deepEqual(labels(t2), ["c", "b", "a"]);
    assert.deepEqual(keys(t2), [2, 1, 0]);
    assert.equal(t2.getSelectedTabKeyAsInt(), 1);
    assert.equal(t2.getSelectedTabKeyAsString(), "1");
    assert.equal(t2.getTabsInkBarColor(), "#k");
    assert.deepEqual(JSON.parse(JSON.stringify(toObj(t2))), json);
});

test("TabsData from object with no tabs creates none (no default tab)", () => {
    const t = new TabsData(null, null, { tabDataArray: [], selectedTabKeyAsInt: 0 });
    assert.equal(t.getTabDataCount(), 0);
});

test("TabsData from old object without style fields leaves them undefined", () => {
    const t = new TabsData(null, null, { tabDataArray: [{ tabLabel: "x", tabKeyAsInt: 4, widgetDatas: { widgetDataArray: [] } }], selectedTabKeyAsInt: 4 });
    assert.equal(t.getTabsTitleFontSize(), undefined);
    assert.equal(t.getTabsBackgroundColor(), undefined);
    assert.equal(t.getSelectedTabData().getTabLabel(), "x");
    assert.equal(t.addTab("y").getTabKeyAsInt(), 0, "free keys are reused after load");
});

test("TabsData clone copies everything independently", () => {
    const t = tabsWith(["a", "b"]);
    t.setSelectedTabKeyAsInt(1);
    t.setTabsItemColor("#i");
    t.setTabsBackgroundImageBase64DataUrl("img");
    const c = new TabsData(null, t);
    assert.deepEqual(toObj(c), toObj(t));
    assert.equal(c.getSelectedTabKeyAsString(), "1");
    assert.notEqual(c.getTabDataAt(0), t.getTabDataAt(0));
    c.addTab("c");
    c.getTabDataAt(0).setTabLabel("changed");
    c.setTabsItemColor("#z");
    assert.equal(t.getTabDataCount(), 2);
    assert.equal(t.getTabDataAt(0).getTabLabel(), "a");
    assert.equal(t.getTabsItemColor(), "#i");
});

test("TabsData keeps its parent pane", () => {
    const parent = {};
    assert.equal(new TabsData(parent)._PaneDataAsParent, parent);
});
