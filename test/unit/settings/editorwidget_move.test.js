// EditorWidget: arrow keys and dragging move the selected widget and put it last in its own list (rendered on top).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { loadIsolated } from "./_isolated.js";

let EditorWidget;
before(async () => { EditorWidget = (await loadIsolated("editor/widget/editor/EditorWidget")).default; });

const GRID = 10;
const KEYS = { left: 37, up: 38, right: 39, down: 40 };

function makeView() {
    return { commits: 0, selected: null, getEditingScreenGrid: () => GRID, commitEdit() { this.commits++; },
        setSelectingEditorWidgetDataToState(w) { this.selected = w; } };
}
/** One pane without tabs, holding `names.length` widgets at (50,50). */
function makePane(view, names) {
    const list = { items: [], setIndexToLastByWidgetData(w) {
        const i = this.items.indexOf(w);
        if (i !== -1) this.items.push(...this.items.splice(i, 1));
    } };
    list.items = names.map((name) => ({ name, x: 50, y: 50,
        setWidgetRelativePositionX(v) { this.x = v; }, setWidgetRelativePositionY(v) { this.y = v; },
        getWidgetWidth: () => 30, getWidgetHeight: () => 20, getWidgetDatasAsParent: () => list }));
    const pane = { getEditScreenView: () => view,
        getEditingPaneData: () => ({ getEnableTabs: () => false, getWidgetDatasForNoTabs: () => list }) };
    return { list, pane, names: () => list.items.map((w) => w.name).join("") };
}
function press(view, widgetData, keyCode, selectedElementExists = true) {
    const ev = { keyCode, prevented: false, stopPropagation() {}, preventDefault() { this.prevented = true; } };
    const rect = (left, top) => () => ({ left, top });
    const el = { parentElement: { scrollLeft: 0, scrollTop: 0, getBoundingClientRect: rect(0, 0) },
        getBoundingClientRect: rect(widgetData.x, widgetData.y) };
    ev.target = { querySelector: () => (selectedElementExists ? el : null) };
    EditorWidget.onSelectingEditorWidgetKeyDownByEditScreenView_static(view, ev, widgetData);
    return ev;
}

test("arrow keys work when no EditorWidget was created since the last removal", () => {
    const view = makeView();
    const p = makePane(view, ["a", "b"]);
    const [a] = p.list.items;
    press(view, a, KEYS.right);
    assert.deepEqual([a.x, a.y, view.commits, p.names()], [60, 50, 1, "ba"]);
});

test("arrow keys reorder the widget's own pane, not the pane created last", () => {
    const view = makeView();
    const p1 = makePane(view, ["a", "b"]);
    const p2 = makePane(view, ["c", "d"]);
    for (const p of [p1, p2]) for (const w of p.list.items) new EditorWidget({ editorPane: p.pane, widgetData: w });
    press(view, p1.list.items[0], KEYS.down);
    assert.deepEqual([p1.names(), p2.names()], ["ba", "cd"]);
});

test("each arrow key moves by one grid", () => {
    for (const [key, x, y] of [["left", 40, 50], ["right", 60, 50], ["up", 50, 40], ["down", 50, 60]]) {
        const view = makeView();
        const p = makePane(view, ["a"]);
        const [a] = p.list.items;
        new EditorWidget({ editorPane: p.pane, widgetData: a });
        press(view, a, KEYS[key]);
        assert.deepEqual([Math.round(a.x), Math.round(a.y)], [x, y], key);
    }
});

test("other keys, or no selected element under the focus, change nothing", () => {
    const view = makeView();
    const p = makePane(view, ["a", "b"]);
    const [a] = p.list.items;
    new EditorWidget({ editorPane: p.pane, widgetData: a });
    assert.equal(press(view, a, 65).prevented, false);
    assert.equal(press(view, a, KEYS.right, false).prevented, false);
    assert.deepEqual([a.x, a.y, view.commits, p.names()], [50, 50, 0, "ab"]);
});

test("dragging snaps to the grid, puts the widget last, commits and selects it", () => {
    const view = makeView();
    const p = makePane(view, ["a", "b"]);
    const [a] = p.list.items;
    const w = new EditorWidget({ editorPane: p.pane, widgetData: a });
    w._onDragStop({ stopPropagation() {}, preventDefault() {} }, { lastX: 73, lastY: 88 }, a);
    assert.deepEqual([a.x, a.y, view.commits, view.selected === a, p.names()], [70, 90, 1, true, "ba"]);
});
