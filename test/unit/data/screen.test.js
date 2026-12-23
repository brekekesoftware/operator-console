import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData } from "./_load";

const D = await loadData();
const { ScreenData, ScreenPaneDatas, PaneData, BaseDividerData, WidgetData, LegacyButtonWidgetSubData } = D;
const T = PaneData.PANE_TYPES;
const DIR = BaseDividerData.DIVIDER_DIRECTIONS;
const IDS = WidgetData.WIDGET_TYPE_IDS;
const SUB = LegacyButtonWidgetSubData.LEGACY_BUTTON_WIDGET_SUBTYPE_IDS;
const json = (x) => JSON.parse(JSON.stringify(x));

// A layout that touches every container: divided root, tabs on one side, no-tab widgets on the other.
function buildLayout() {
    const s = new ScreenData();
    s.setEditingScreenGrid(20);
    s.setScreenBackgroundColor("#101010");
    s.setScreenForegroundColor("#eeeeee");
    s.setBackgroundImageBase64DataUrl("data:image/png;base64,AAAA");
    const panes = s.getScreenPaneDatas();
    const root = panes.getOrAddRootPaneData();
    root.setDivider(DIR.vertical);
    const left = panes.getPaneDataByPaneNumber(root.getChildPaneNumberByPaneType(T.leftPane));
    const right = panes.getPaneDataByPaneNumber(root.getChildPaneNumberByPaneType(T.rightPane));
    left.setPaneWidth(30);
    left.setEnableTabs(true);
    const tabs = left.getTabsData();
    tabs.getTabDataAt(0).setTabLabel("First");
    const t2 = tabs.addTab("Second");
    tabs.setSelectedTabKeyAsInt(t2.getTabKeyAsInt());
    t2.getWidgetDatas().addWidgetData(IDS.callTable, 0, 0, 640, 128);
    tabs.getTabDataAt(0).getWidgetDatas().addWidgetData(IDS.note, 10, 10, 160, 160);
    right.setDivider(DIR.horizontal);
    const upper = panes.getPaneDataByPaneNumber(right.getChildPaneNumberByPaneType(T.upperPane));
    const wd = upper.getWidgetDatasForNoTabs();
    wd.addWidgetData(IDS.text, 1, 2, 3, 4).setText("hello");
    const btn = wd.addWidgetData(IDS.legacyButton, 5, 6, 7, 8);
    btn.setSubDataBySubtypeId(SUB.transfer).setLabel("Xfer");
    const lt = wd.addWidgetData(IDS.lineTable, 0, 0, 640, 128);
    lt.setLineDataArrayCount(2);
    lt.getLineDataArray()[0].setResourceName("line1");
    return s;
}

test("ScreenData defaults", () => {
    const s = new ScreenData();
    assert.equal(s.getEditingScreenGrid(), 10);
    assert.equal(s.getScreenBackgroundColor(), "#FFFFFF");
    assert.equal(s.getScreenForegroundColor(), "#000000");
    assert.equal(s.getScreenBackgroundImageBase64DataUrl(), undefined);
    assert.ok(s.getScreenPaneDatas() instanceof ScreenPaneDatas);
    assert.equal(s.getScreenPaneDatas().getScreenDataAsParent(), s);
    assert.equal(s.getScreenPaneDatas().getRootPaneData(), undefined);
});

test("ScreenData setters", () => {
    const s = new ScreenData();
    s.setEditingScreenGrid(5);
    s.setScreenBackgroundColor("#1");
    s.setScreenForegroundColor("#2");
    s.setBackgroundImageBase64DataUrl("img");
    assert.equal(s.getEditingScreenGrid(), 5);
    assert.equal(s.getScreenBackgroundColor(), "#1");
    assert.equal(s.getScreenForegroundColor(), "#2");
    assert.equal(s.getScreenBackgroundImageBase64DataUrl(), "img");
    s.deleteBackgroundImageBase64DataUrl();
    assert.equal(s.getScreenBackgroundImageBase64DataUrl(), null);
});

test("getDataAsObject shape", () => {
    const o = new ScreenData().getDataAsObject();
    assert.deepEqual(Object.keys(o).sort(), ["editingScreenGrid", "screenBackgroundColor", "screenBackgroundImageBase64", "screenForegroundColor", "screenPaneDatas"]);
    assert.deepEqual(o.screenPaneDatas, { paneDataArray: [] });
});

test("empty ScreenData round trip", () => {
    const o = json(new ScreenData().getDataAsObject());
    const s = ScreenData.createScreenDataFromObject(o);
    assert.equal(s.getEditingScreenGrid(), 10);
    assert.deepEqual(json(s.getDataAsObject()), o);
});

test("full layout: JSON round trip is stable", () => {
    // compare against the saved string: loading writes into the object it is given (see the todo below)
    const saved = JSON.stringify(buildLayout().getDataAsObject());
    const o2 = json(ScreenData.createScreenDataFromObject(JSON.parse(saved)).getDataAsObject());
    assert.deepEqual(o2, JSON.parse(saved));
    assert.deepEqual(json(ScreenData.createScreenDataFromObject(o2).getDataAsObject()), JSON.parse(saved));
});

test("loading does not modify the saved object",
    { todo: "BUG: src/data/widgetData/LogacyButtonWidgetData.js:37 writes legacyButtonWidgetDataAsParent (circular ref) into the caller's saved legacyButtonWidgetSubDataOptions; JSON.stringify of that object then throws" }, () => {
    const o = json(buildLayout().getDataAsObject());
    const before = JSON.stringify(o);
    ScreenData.createScreenDataFromObject(o);
    assert.equal(JSON.stringify(o), before);
});

test("full layout: loaded data has the right structure", () => {
    const s = ScreenData.createScreenDataFromObject(json(buildLayout().getDataAsObject()));
    assert.equal(s.getEditingScreenGrid(), 20);
    assert.equal(s.getScreenBackgroundColor(), "#101010");
    assert.equal(s.getScreenForegroundColor(), "#eeeeee");
    assert.equal(s.getScreenBackgroundImageBase64DataUrl(), "data:image/png;base64,AAAA");
    const panes = s.getScreenPaneDatas();
    assert.equal(panes.getScreenDataAsParent(), s);
    const root = panes.getRootPaneData();
    const left = panes.getPaneDataByPaneNumber(1);
    assert.equal(left.getEnableTabs(), true);
    assert.equal(left.getPaneWidth(), 30);
    assert.equal(left.getTabsData().getTabDataCount(), 2);
    assert.equal(left.getTabsData().getSelectedTabData().getTabLabel(), "Second");
    assert.equal(left.getTabsData().getSelectedTabData().getWidgetDatas().getWidgetDataAt(0).getWidgetTypeId(), IDS.callTable);
    const upper = panes.getPaneDataByPaneNumber(3);
    assert.equal(upper.getParentPaneNumber(), 2);
    const ws = upper.getWidgetDatasForNoTabs();
    assert.equal(ws.getWidgetDataCount(), 3);
    assert.equal(ws.getWidgetDataAt(0).getText(), "hello");
    assert.equal(ws.getWidgetDataAt(1).getSubData().getLegacyButtonWidgetSubTypeId(), SUB.transfer);
    assert.equal(ws.getWidgetDataAt(1).getSubData().getLabel(), "Xfer");
    assert.equal(ws.getWidgetDataAt(2).getLineDataArray()[0].getResourceName(), "line1");
    assert.equal(root.hasDividerData(), true);
});

test("createScreenDataFromObject without background image field", () => {
    const o = json(new ScreenData().getDataAsObject());
    delete o.screenBackgroundImageBase64;
    const s = ScreenData.createScreenDataFromObject(o);
    assert.equal(s.getScreenBackgroundImageBase64DataUrl(), undefined);
});

test("createScreenDataFromObject with missing scalar fields does not apply defaults", () => {
    // Old data without these fields: the loader copies undefined as is (defaults only apply to new ScreenData()).
    const s = ScreenData.createScreenDataFromObject({ screenPaneDatas: { paneDataArray: [] } });
    assert.equal(s.getEditingScreenGrid(), undefined);
    assert.equal(s.getScreenBackgroundColor(), undefined);
});

test("cloneScreenData: equal content, independent objects", () => {
    const s = buildLayout();
    const c = s.cloneScreenData();
    assert.notEqual(c, s);
    assert.deepEqual(json(c.getDataAsObject()), json(s.getDataAsObject()));
    assert.notEqual(c.getScreenPaneDatas(), s.getScreenPaneDatas());
    assert.equal(c.getScreenPaneDatas().getScreenDataAsParent(), c);
    c.setScreenBackgroundColor("#000");
    c.getScreenPaneDatas().getPaneDataByPaneNumber(3).getWidgetDatasForNoTabs().getWidgetDataAt(0).setText("changed");
    c.getScreenPaneDatas().getPaneDataByPaneNumber(1).getTabsData().removeAllTabData();
    c.getScreenPaneDatas().getRootPaneData().removeDividerData();
    assert.equal(s.getScreenBackgroundColor(), "#101010");
    assert.equal(s.getScreenPaneDatas().getPaneDataByPaneNumber(3).getWidgetDatasForNoTabs().getWidgetDataAt(0).getText(), "hello");
    assert.equal(s.getScreenPaneDatas().getPaneDataByPaneNumber(1).getTabsData().getTabDataCount(), 2);
    assert.equal(s.getScreenPaneDatas().getRootPaneData().hasDividerData(), true);
});

test("clone of a new ScreenData keeps defaults and an undefined background image", () => {
    const c = new ScreenData().cloneScreenData();
    assert.equal(c.getEditingScreenGrid(), 10);
    assert.equal(c.getScreenBackgroundImageBase64DataUrl(), undefined);
});

test("copyFrom keeps identity, replaces content (undo)", () => {
    const s = buildLayout();
    const snapshot = s.cloneScreenData();
    const before = json(s.getDataAsObject());
    s.setScreenBackgroundColor("#abcdef");
    s.deleteBackgroundImageBase64DataUrl();
    s.getScreenPaneDatas().getRootPaneData().removeDividerData();
    s.copyFrom(snapshot);
    assert.deepEqual(json(s.getDataAsObject()), before);
    assert.equal(s.getScreenPaneDatas().getScreenDataAsParent(), s);
    // later edits to s do not leak into the snapshot
    s.getScreenPaneDatas().getRootPaneData().removeDividerData();
    assert.equal(snapshot.getScreenPaneDatas().getRootPaneData().hasDividerData(), true);
});

test("dataVersion 2.0.0: legacy button fields at widget level are moved into the sub data", () => {
    const old = {
        editingScreenGrid: 10, screenBackgroundColor: "#fff", screenForegroundColor: "#000",
        screenPaneDatas: { paneDataArray: [{
            paneType: 0, paneNumber: 0, parentPaneNumber: -1, childPaneNumbers: {}, enableTabs: false, dividerData: null,
            widgetDatasForNoTab: { widgetDataArray: [{
                widgetUuid: "u1", widgetTypeId: IDS.legacyButton, widgetRelativePositionX: 1, widgetRelativePositionY: 2, widgetWidth: 3, widgetHeight: 4,
                icon: "ic", fgColor: "#f", bgColor: "#b", fontSize: 11,
                legacyButtonWidgetSubDataOptions: { legacyButtonWidgetSubTypeId: SUB.transfer, label: "T", transferMode: "attended" },
            }, {
                widgetUuid: "u2", widgetTypeId: IDS.text, widgetRelativePositionX: 0, widgetRelativePositionY: 0, widgetWidth: 1, widgetHeight: 1, text: "keep",
            }] },
            tabsData: { selectedTabKeyAsInt: 0, tabDataArray: [{ tabLabel: "t", tabKeyAsInt: 0, widgetDatas: { widgetDataArray: [] } }] },
        }] },
    };
    const s = ScreenData.createScreenDataFromObject_dataVersion_2_0_0(json(old));
    const ws = s.getScreenPaneDatas().getRootPaneData().getWidgetDatasForNoTabs();
    const sub = ws.getWidgetDataAt(0).getSubData();
    assert.equal(sub.getLegacyButtonWidgetSubTypeId(), SUB.transfer);
    assert.equal(sub.getLabel(), "T");
    assert.equal(sub.getIcon(), "ic");
    assert.equal(sub.getFgColor(), "#f");
    assert.equal(sub.getBgColor(), "#b");
    assert.equal(sub.getFontSize(), 11);
    assert.equal(sub.getTransferMode(), "attended");
    assert.equal(ws.getWidgetDataAt(1).getText(), "keep");
    // converted data saves in the current format and reloads the same
    const saved = JSON.stringify(s.getDataAsObject());
    const o = JSON.parse(saved);
    assert.equal(o.screenPaneDatas.paneDataArray[0].widgetDatasForNoTab.widgetDataArray[0].legacyButtonWidgetSubDataOptions.icon, "ic");
    assert.deepEqual(json(ScreenData.createScreenDataFromObject(o).getDataAsObject()), JSON.parse(saved));
});

test("dataVersion 2.0.0 tabs: widgets inside tabs are converted too", () => {
    const old = {
        screenPaneDatas: { paneDataArray: [{
            paneType: 0, paneNumber: 0, parentPaneNumber: -1, childPaneNumbers: {}, enableTabs: true, dividerData: null,
            widgetDatasForNoTab: { widgetDataArray: [] },
            tabsData: { selectedTabKeyAsInt: 0, tabDataArray: [{ tabLabel: "t", tabKeyAsInt: 0, widgetDatas: { widgetDataArray: [{
                widgetUuid: "u", widgetTypeId: IDS.legacyButton, icon: "tab-icon",
                legacyButtonWidgetSubDataOptions: { legacyButtonWidgetSubTypeId: SUB.keypad, symbol: "5" },
            }] } }] },
        }] },
    };
    const s = ScreenData.createScreenDataFromObject_dataVersion_2_0_0(old);
    const sub = s.getScreenPaneDatas().getRootPaneData().getTabsData().getTabDataAt(0).getWidgetDatas().getWidgetDataAt(0).getSubData();
    assert.equal(sub.getIcon(), "tab-icon");
    assert.equal(sub.getSymbol(), "5");
});

test("loading drops widgets with an unknown type and keeps the rest", () => {
    const o = json(buildLayout().getDataAsObject());
    const arr = o.screenPaneDatas.paneDataArray.find((p) => p.paneNumber === 3).widgetDatasForNoTab.widgetDataArray;
    arr.splice(1, 0, { widgetUuid: "x", widgetTypeId: 99 });
    const origError = console.error;
    console.error = () => {};
    try {
        const s = ScreenData.createScreenDataFromObject(o);
        assert.equal(s.getScreenPaneDatas().getPaneDataByPaneNumber(3).getWidgetDatasForNoTabs().getWidgetDataCount(), 3);
    } finally {
        console.error = origError;
    }
});
