import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData } from "./_load";

const D = await loadData();
const { ScreenData, ScreenPaneData, ScreenPaneDatas, PaneData, PaneDatas, BaseDividerData, VerticalDividerData, HorizontalDividerData, WidgetData, WidgetDatasForNoTabs, TabsData } = D;
const T = PaneData.PANE_TYPES;
const DIR = BaseDividerData.DIVIDER_DIRECTIONS;

function freshPanes() {
    const screen = new ScreenData();
    const panes = screen.getScreenPaneDatas();
    return { screen, panes, root: panes.getOrAddRootPaneData() };
}
const paneNumbers = (panes) => Object.keys(panes._PaneDatas).map(Number).sort((a, b) => a - b);
const toObj = (pane) => { const o = {}; pane.setPaneDataToObject(o); return o; };

test("PANE_TYPES and ROOT_PANE_NUMBER", () => {
    assert.deepEqual({ ...T }, { rootPane: 0, leftPane: 1, rightPane: 2, upperPane: 3, bottomPane: 4 });
    assert.ok(Object.isFrozen(T));
    assert.equal(PaneData.ROOT_PANE_NUMBER, 0);
});

test("PaneDatas._newPaneData is abstract", () => {
    const p = new PaneDatas();
    assert.throws(() => p.addPaneData(T.rootPane), /Not implemented/);
});

test("ScreenPaneDatas starts empty; getRootPaneData is undefined", () => {
    const panes = new ScreenPaneDatas(null);
    assert.equal(panes.getRootPaneData(), undefined);
    assert.equal(panes._latestPaneNumber, -1);
});

test("getOrAddRootPaneData creates root 0 once", () => {
    const { panes, root } = freshPanes();
    assert.ok(root instanceof ScreenPaneData);
    assert.equal(root.getPaneNumber(), 0);
    assert.equal(root.getPaneType(), T.rootPane);
    assert.equal(root.getParentPaneNumber(), -1);
    assert.equal(panes.getOrAddRootPaneData(), root);
    assert.deepEqual(paneNumbers(panes), [0]);
});

test("new pane defaults: no tabs, no divider, one default tab, no widgets", () => {
    const { root } = freshPanes();
    assert.equal(root.getEnableTabs(), false);
    assert.equal(root.getDividerData(), null);
    assert.equal(root.hasDividerData(), false);
    assert.ok(root.getWidgetDatasForNoTabs() instanceof WidgetDatasForNoTabs);
    assert.equal(root.getWidgetDatasForNoTabs().getWidgetDataCount(), 0);
    assert.ok(root.getTabsData() instanceof TabsData);
    assert.equal(root.getTabsData().getTabDataCount(), 1);
    assert.equal(root.getPaneWidth(), undefined);
    assert.equal(root.getPaneHeight(), undefined);
});

test("pane parents: ScreenPaneData knows its PaneDatas; ScreenPaneDatas knows its ScreenData", () => {
    const { screen, panes, root } = freshPanes();
    assert.equal(root.getPaneDatasAsParent(), panes);
    assert.equal(root.getScreenDatasAsParent(), panes);
    assert.equal(panes.getScreenDataAsParent(), screen);
});

test("addPaneData: rootPane with a parent is rejected", () => {
    const { panes, root } = freshPanes();
    assert.throws(() => panes.addPaneData(T.rootPane, root), /Invalid operation/);
});

test("setDivider vertical: left/right children numbered 1,2", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.vertical);
    assert.ok(root.getDividerData() instanceof VerticalDividerData);
    assert.equal(root.getDividerData()._PanelDataAsParent, root);
    const l = panes.getPaneDataByPaneNumber(root.getChildPaneNumberByPaneType(T.leftPane));
    const r = panes.getPaneDataByPaneNumber(root.getChildPaneNumberByPaneType(T.rightPane));
    assert.equal(l.getPaneNumber(), 1);
    assert.equal(r.getPaneNumber(), 2);
    assert.equal(l.getPaneType(), T.leftPane);
    assert.equal(r.getPaneType(), T.rightPane);
    assert.equal(l.getParentPaneNumber(), 0);
    assert.equal(r.getParentPaneNumber(), 0);
    assert.equal(root.getChildPaneNumberByPaneType(T.upperPane), undefined);
});

test("setDivider horizontal: upper/bottom children", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.horizontal);
    assert.ok(root.getDividerData() instanceof HorizontalDividerData);
    assert.equal(panes.getPaneDataByPaneNumber(root.getChildPaneNumberByPaneType(T.upperPane)).getPaneType(), T.upperPane);
    assert.equal(panes.getPaneDataByPaneNumber(root.getChildPaneNumberByPaneType(T.bottomPane)).getPaneType(), T.bottomPane);
    assert.equal(root.getChildPaneNumberByPaneType(T.leftPane), undefined);
});

test("setDivider twice / unknown direction is rejected", () => {
    const { root } = freshPanes();
    assert.throws(() => root.setDivider(5), /Invalid operation/);
    assert.equal(root.hasDividerData(), false);
    root.setDivider(DIR.vertical);
    assert.throws(() => root.setDivider(DIR.horizontal), /Invalid operation/);
});

test("_setChildPaneTypeAndPaneNumber rejects a type that does not match the divider", () => {
    const { root } = freshPanes();
    root.setDivider(DIR.vertical);
    assert.throws(() => root._setChildPaneTypeAndPaneNumber(T.upperPane, 9), /Invalid operation/);
    const h = freshPanes().root;
    h.setDivider(DIR.horizontal);
    assert.throws(() => h._setChildPaneTypeAndPaneNumber(T.leftPane, 9), /Invalid operation/);
    const n = freshPanes().root;
    assert.throws(() => n._setChildPaneTypeAndPaneNumber(T.rootPane, 9), /Invalid operation/);
});

test("nested dividers number panes monotonically", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.vertical);
    const right = panes.getPaneDataByPaneNumber(2);
    right.setDivider(DIR.horizontal);
    assert.deepEqual(paneNumbers(panes), [0, 1, 2, 3, 4]);
    assert.equal(panes.getPaneDataByPaneNumber(3).getParentPaneNumber(), 2);
    assert.equal(panes.getPaneDataByPaneNumber(4).getPaneType(), T.bottomPane);
});

test("removeDividerData removes children recursively; numbers are not reused", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.vertical);
    panes.getPaneDataByPaneNumber(2).setDivider(DIR.horizontal);
    root.removeDividerData();
    assert.deepEqual(paneNumbers(panes), [0]);
    assert.equal(root.hasDividerData(), false);
    assert.equal(root.getChildPaneNumberByPaneType(T.leftPane), undefined);
    root.setDivider(DIR.horizontal);
    assert.deepEqual(paneNumbers(panes), [0, 5, 6]);
});

test("removeDividerData without a divider is rejected", () => {
    const { root } = freshPanes();
    assert.throws(() => root.removeDividerData(), /Invalid operation/);
});

test("removePaneDataByPaneNumberForce", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.vertical);
    assert.equal(panes.removePaneDataByPaneNumberForce(1), true);
    assert.equal(panes.getPaneDataByPaneNumber(1), undefined);
    assert.equal(panes.removePaneDataByPaneNumberForce(99), true, "delete of a missing key is true");
});

test("pane style setters/getters", () => {
    const { root } = freshPanes();
    root.setPaneWidth(40);
    root.setPaneHeight(60);
    root.setPaneForegroundColor("#f");
    root.setPaneBackgroundColor("#b");
    root.setPaneBackgroundImageBase64DataUrl("img");
    root.setEnableTabs(true);
    assert.equal(root.getPaneWidth(), 40);
    assert.equal(root.getPaneHeight(), 60);
    assert.equal(root.getPaneForegroundColor(), "#f");
    assert.equal(root.getPaneBackgroundColor(), "#b");
    assert.equal(root.getPaneBackgroundImageBase64DataUrl(), "img");
    assert.equal(root.getEnableTabs(), true);
    root.deletePaneBackgroundImageBase64DataUrl();
    assert.equal(root.getPaneBackgroundImageBase64DataUrl(), null);
});

test("new pane takes paneWidth and paneHeight from options",
    { todo: "BUG: src/data/PaneData.js:64 assigns options.paneHeight to _paneWidth (copy-paste); _paneHeight never set" }, () => {
    const panes = new ScreenPaneDatas(null);
    const p = new ScreenPaneData({ paneDatasAsParent: panes, paneNumber: 0, paneType: T.rootPane, paneWidth: 30, paneHeight: 70 });
    assert.equal(p.getPaneWidth(), 30);
    assert.equal(p.getPaneHeight(), 70);
});

test("setPaneDataToObject: minimal pane omits unset style fields", () => {
    const { root } = freshPanes();
    const o = toObj(root);
    assert.equal(o.paneType, T.rootPane);
    assert.equal(o.paneNumber, 0);
    assert.equal(o.parentPaneNumber, -1);
    assert.deepEqual(o.childPaneNumbers, {});
    assert.equal(o.enableTabs, false);
    assert.equal(o.dividerData, null);
    for (const k of ["paneWidth", "paneHeight", "paneForegroundColor", "paneBackgroundColor", "paneBackgroundImageBase64DataUrl"]) {
        assert.equal(k in o, false, k);
    }
    assert.deepEqual(o.widgetDatasForNoTab, { widgetDataArray: [] });
    assert.equal(o.tabsData.tabDataArray.length, 1);
});

test("setPaneDataToObject: width 0 is not saved (falsy)", () => {
    const { root } = freshPanes();
    root.setPaneWidth(0);
    assert.equal("paneWidth" in toObj(root), false);
});

test("setPaneDataToObject: divided pane with styles", () => {
    const { root } = freshPanes();
    root.setDivider(DIR.vertical);
    root.setPaneWidth(50);
    root.setPaneHeight(25);
    root.setPaneForegroundColor("#f");
    root.setPaneBackgroundColor("#b");
    root.setPaneBackgroundImageBase64DataUrl("img");
    const o = toObj(root);
    assert.deepEqual(o.childPaneNumbers, { 1: 1, 2: 2 });
    assert.deepEqual(o.dividerData, { dividerDirection: DIR.vertical });
    assert.equal(o.paneWidth, 50);
    assert.equal(o.paneHeight, 25);
    assert.equal(o.paneForegroundColor, "#f");
    assert.equal(o.paneBackgroundColor, "#b");
    assert.equal(o.paneBackgroundImageBase64DataUrl, "img");
});

test("ScreenPaneData from object restores every field", () => {
    const { root } = freshPanes();
    root.setDivider(DIR.horizontal);
    root.setPaneWidth(10);
    root.setPaneHeight(20);
    root.setEnableTabs(true);
    root.getWidgetDatasForNoTabs().addWidgetData(WidgetData.WIDGET_TYPE_IDS.text, 1, 2, 3, 4);
    const o = JSON.parse(JSON.stringify(toObj(root)));
    const panes = new ScreenPaneDatas(null);
    const p = new ScreenPaneData({ paneDatasAsParent: panes, paneDataObject: o });
    assert.equal(p.getPaneNumber(), 0);
    assert.equal(p.getPaneType(), T.rootPane);
    assert.equal(p.getParentPaneNumber(), -1);
    assert.equal(p.getPaneWidth(), 10);
    assert.equal(p.getPaneHeight(), 20);
    assert.equal(p.getEnableTabs(), true);
    assert.ok(p.getDividerData() instanceof HorizontalDividerData);
    assert.equal(p.getChildPaneNumberByPaneType(T.upperPane), 1);
    assert.equal(p.getChildPaneNumberByPaneType(T.bottomPane), 2);
    assert.equal(p.getWidgetDatasForNoTabs().getWidgetDataCount(), 1);
    assert.deepEqual(JSON.parse(JSON.stringify(toObj(p))), o);
});

test("ScreenPaneDatas from object: numbers, latest number, round trip", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.vertical);
    panes.getPaneDataByPaneNumber(1).setDivider(DIR.horizontal);
    root.removeDividerData();
    root.setDivider(DIR.vertical); // 5, 6 (gaps 1-4)
    const o = {};
    panes.setScreenPaneDatasToObject(o);
    const json = JSON.parse(JSON.stringify(o));
    const p2 = ScreenPaneDatas.createScreenPaneDatasFromObject(null, json);
    assert.deepEqual(paneNumbers(p2), [0, 5, 6]);
    assert.equal(p2._latestPaneNumber, 6);
    assert.equal(p2.getRootPaneData().getChildPaneNumberByPaneType(T.rightPane), 6);
    const n = p2.addPaneData(T.leftPane, p2.getPaneDataByPaneNumber(5));
    assert.equal(n.getPaneNumber(), 7, "new panes continue after the highest loaded number");
    const o2 = {};
    ScreenPaneDatas.createScreenPaneDatasFromObject(null, json).setScreenPaneDatasToObject(o2);
    assert.deepEqual(JSON.parse(JSON.stringify(o2)), json);
});

test("ScreenPaneDatas from object with an empty array", () => {
    const p = ScreenPaneDatas.createScreenPaneDatasFromObject(null, { paneDataArray: [] });
    assert.equal(p.getRootPaneData(), undefined);
    assert.equal(p.getOrAddRootPaneData().getPaneNumber(), 0);
});

test("ScreenPaneDatas from object: pane order in the array does not matter", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.vertical);
    const o = {};
    panes.setScreenPaneDatasToObject(o);
    o.paneDataArray.reverse();
    const p2 = ScreenPaneDatas.createScreenPaneDatasFromObject(null, o);
    assert.deepEqual(paneNumbers(p2), [0, 1, 2]);
    assert.equal(p2._latestPaneNumber, 2);
});

test("ScreenPaneDatas clone: same structure, independent objects", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.vertical);
    const left = panes.getPaneDataByPaneNumber(1);
    left.setEnableTabs(true);
    left.setPaneBackgroundColor("#b");
    left.getTabsData().getTabDataAt(0).getWidgetDatas().addWidgetData(WidgetData.WIDGET_TYPE_IDS.note, 0, 0, 1, 1);
    left.getWidgetDatasForNoTabs().addWidgetData(WidgetData.WIDGET_TYPE_IDS.text, 0, 0, 1, 1);
    const c = new ScreenPaneDatas(null, panes);
    const a = {}, b = {};
    panes.setScreenPaneDatasToObject(a);
    c.setScreenPaneDatasToObject(b);
    assert.deepEqual(b, a);
    assert.equal(c._latestPaneNumber, 2);
    const cl = c.getPaneDataByPaneNumber(1);
    assert.notEqual(cl, left);
    assert.equal(cl.getPaneDatasAsParent(), c);
    assert.ok(c.getRootPaneData().getDividerData() instanceof VerticalDividerData);
    assert.notEqual(c.getRootPaneData().getDividerData(), root.getDividerData());
    assert.equal(c.getRootPaneData().getChildPaneNumberByPaneType(T.leftPane), 1);
    cl.setPaneBackgroundColor("#z");
    cl.getWidgetDatasForNoTabs().getWidgetDataAt(0).setText("changed");
    cl.getTabsData().addTab("new");
    c.getRootPaneData().removeDividerData();
    assert.equal(left.getPaneBackgroundColor(), "#b");
    assert.notEqual(left.getWidgetDatasForNoTabs().getWidgetDataAt(0).getText(), "changed");
    assert.equal(left.getTabsData().getTabDataCount(), 1);
    assert.deepEqual(paneNumbers(panes), [0, 1, 2]);
});

test("ScreenPaneDatas clone of a horizontally divided pane keeps the direction", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.horizontal);
    const c = new ScreenPaneDatas(null, panes);
    assert.ok(c.getRootPaneData().getDividerData() instanceof HorizontalDividerData);
    assert.equal(c.getRootPaneData().getChildPaneNumberByPaneType(T.bottomPane), 2);
});

test("clone after load keeps child numbers even with gaps", () => {
    const { panes, root } = freshPanes();
    root.setDivider(DIR.vertical);
    root.removeDividerData();
    root.setDivider(DIR.horizontal); // 3, 4
    const o = {};
    panes.setScreenPaneDatasToObject(o);
    const loaded = ScreenPaneDatas.createScreenPaneDatasFromObject(null, o);
    const c = new ScreenPaneDatas(null, loaded);
    assert.deepEqual(paneNumbers(c), [0, 3, 4]);
    assert.equal(c.getRootPaneData().getChildPaneNumberByPaneType(T.upperPane), 3);
    assert.equal(c.getPaneDataByPaneNumber(4).getParentPaneNumber(), 0);
});
