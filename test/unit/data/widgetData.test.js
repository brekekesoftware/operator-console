import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadData } from "./_load";
import { FakeWST, keysRead, accessorPairs, serialize, NON_POSITION_SKIP } from "./_helpers";

const D = await loadData();
const { WidgetData, WidgetDataFactory } = D;
const IDS = WidgetData.WIDGET_TYPE_IDS;

const CLASS_BY_ID = {
    [IDS.legacyButton]: D.LegacyButtonWidgetData,
    [IDS.callPanel]: D.CallPanelWidgetData,
    [IDS.legacyExtensionStatus]: D.LegacyExtensionStatusWidgetData,
    [IDS.text]: D.TextWidgetData,
    [IDS.callTable]: D.CallTableWidgetData,
    [IDS.extensionTable]: D.ExtensionTableWidgetData,
    [IDS.note]: D.NoteWidgetData,
    [IDS.lineTable]: D.LineTableWidgetData,
    [IDS.legacyUccac]: D.LegacyUccacWidgetData,
    [IDS.videoCallWindows]: D.VideoCallWindowsWidgetData,
};
// Plain widget classes (everything but the legacy button, which has its own file).
const PLAIN = Object.entries(CLASS_BY_ID).filter(([id]) => Number(id) !== IDS.legacyButton).map(([id, C]) => [Number(id), C]);
const LINE_ARRAY = [{ resourceName: "r0", lineLabel: "l0" }, { resourceName: "r1", lineLabel: "l1" }];
const SPECIAL = { lineCount: 2, lineDataArray: LINE_ARRAY };
const BASE_KEYS = new Set(["widgetDatasAsParent", "widgetUuid", "widgetTypeId", "widgetRelativePositionX", "widgetRelativePositionY", "widgetWidth", "widgetHeight", "dataVersion"]);

// Every option the class reads, each with a distinct value.
function fullOptions(id, C) {
    const o = {};
    for (const k of keysRead((p) => new C(p()))) {
        if (k === "widgetDatasAsParent" || k === "dataVersion") continue;
        o[k] = k in SPECIAL ? structuredClone(SPECIAL[k]) : "v:" + k;
    }
    o.widgetTypeId = id;
    o.widgetUuid = "uuid-" + id;
    return o;
}

function quiet(fn) {
    const orig = console.error;
    const calls = [];
    console.error = (...a) => calls.push(a.join(" "));
    try { return [fn(), calls]; } finally { console.error = orig; }
}

// ---- constants ----

test("WIDGET_TYPE_IDS: 0..9, unique, frozen", () => {
    const ids = Object.values(IDS);
    assert.deepEqual([...ids].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.ok(Object.isFrozen(IDS));
    assert.equal(WidgetData.WIDGET_TYPE_ID__LEGACY_BUTTON, IDS.legacyButton);
});

test("type names map: getWidgetTypeIdByWidgetTypeName round-trips every id", () => {
    for (const id of Object.values(IDS)) {
        const name = new CLASS_BY_ID[id]({ widgetTypeId: id }).getWidgetNameForI18n();
        assert.equal(typeof name, "string", "id " + id);
        assert.equal(WidgetData.getWidgetTypeIdByWidgetTypeName(name), id);
    }
});

test("type names used by the 0.1 importer", () => {
    const expected = { LegacyButton: 0, LegacyCallPanel: 1, LegacyExtensionStatus: 2, Text: 3, CallTable: 4, ExtensionTable: 5, Note: 6, LineTable: 7, LegacyUccacWidget: 8, VideoCallWindows: 9 };
    for (const [name, id] of Object.entries(expected)) assert.equal(WidgetData.getWidgetTypeIdByWidgetTypeName(name), id, name);
});

test("getWidgetTypeIdByWidgetTypeName: unknown / wrong case / empty -> -1", () => {
    assert.equal(WidgetData.getWidgetTypeIdByWidgetTypeName("Nope"), -1);
    assert.equal(WidgetData.getWidgetTypeIdByWidgetTypeName("text"), -1);
    assert.equal(WidgetData.getWidgetTypeIdByWidgetTypeName(""), -1);
    assert.equal(WidgetData.getWidgetTypeIdByWidgetTypeName(undefined), -1);
});

test("getWidgetNameForI18n of an unknown type is undefined", () => {
    assert.equal(new D.TextWidgetData({ widgetTypeId: 77 }).getWidgetNameForI18n(), undefined);
});

test("default widths/heights cover types 3..9 with positive numbers", () => {
    for (const id of [3, 4, 5, 6, 7, 8, 9]) {
        assert.ok(WidgetData.WIDGET_TYPE_DEFAULT_WIDTHS[id] > 0, "w " + id);
        assert.ok(WidgetData.WIDGET_TYPE_DEFAULT_HEIGHTS[id] > 0, "h " + id);
    }
    assert.equal(WidgetData.WIDGET_TYPE_DEFAULT_WIDTHS[IDS.callTable], 640);
    assert.equal(WidgetData.WIDGET_TYPE_DEFAULT_HEIGHTS[IDS.legacyUccac], 300);
    assert.equal(WidgetData.WIDGET_TYPE_DEFAULT_WIDTHS[IDS.legacyButton], undefined);
});

test("WIDGET_FIELD_NAME_* values are distinct non-empty strings", () => {
    const names = Object.getOwnPropertyNames(WidgetData).filter((n) => n.startsWith("WIDGET_FIELD_NAME"));
    assert.ok(names.length > 150);
    const seen = new Map();
    for (const n of names) {
        const v = WidgetData[n];
        assert.equal(typeof v, "string", n);
        assert.ok(v.length > 0, n);
        assert.equal(seen.has(v), false, `${n} and ${seen.get(v)} share "${v}"`);
        seen.set(v, n);
    }
});

test("each WIDGET_FIELD_NAME_X getter returns the constant of the same name (source check)", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src", "data", "widgetData", "WidgetData.js"), "utf8");
    const re = /static\s+get\s+(WIDGET_FIELD_NAME\w+)\s*\(\)\s*\{\s*return\s+(\w+)\s*;?\s*\}/g;
    // Name-only mismatch; the value ("transfer-button_cancelTransfer-outerBorderRadius") is right.
    const allowed = new Set(["WIDGET_FIELD_NAME_TRANSFER_BUTTON__CANCEL_TRANSFER_OUTER_BORDER_RADIUS"]);
    let n = 0;
    for (const m of src.matchAll(re)) {
        n++;
        if (allowed.has(m[1])) continue;
        assert.equal(m[2], "_" + m[1], `getter ${m[1]} returns ${m[2]}`);
    }
    assert.ok(n > 150, "getters found: " + n);
    assert.equal(WidgetData.WIDGET_FIELD_NAME_TRANSFER_BUTTON__CANCEL_TRANSFER_OUTER_BORDER_RADIUS, "transfer-button_cancelTransfer-outerBorderRadius");
});

// ---- base class ----

test("WidgetData base: fields from options, setters, abstract methods throw", () => {
    const w = new WidgetData({ widgetDatasAsParent: "P", widgetUuid: "u", widgetTypeId: 3, widgetRelativePositionX: 1, widgetRelativePositionY: 2, widgetWidth: 3, widgetHeight: 4 });
    assert.equal(w.getWidgetDatasAsParent(), "P");
    assert.equal(w.getWidgetUuid(), "u");
    assert.equal(w.getWidgetTypeId(), 3);
    assert.equal(w.getWidgetRelativePositionX(), 1);
    assert.equal(w.getWidgetRelativePositionY(), 2);
    assert.equal(w.getWidgetWidth(), 3);
    assert.equal(w.getWidgetHeight(), 4);
    w.setWidgetRelativePositionX(10);
    w.setWidgetRelativePositionY(20);
    w.setWidgetWidth(30);
    w.setWidgetHeight(40);
    assert.deepEqual([w.getWidgetRelativePositionX(), w.getWidgetRelativePositionY(), w.getWidgetWidth(), w.getWidgetHeight()], [10, 20, 30, 40]);
    assert.throws(() => w.setWidgetDataToObject({}), /Not implemented/);
    assert.throws(() => w.importFromWidget_ver0_1({}), /Not implemented/);
    assert.throws(() => w.loadFromWidgetSettingsTemplate(new FakeWST()), /Not implemented/);
    assert.throws(() => w.saveToWidgetSettingsTemplate(new FakeWST()), /Not implemented/);
});

test("setWidgetDataToObject writes the base fields; parent only when given", () => {
    const t = new D.TextWidgetData({ widgetUuid: "u", widgetTypeId: 3, widgetRelativePositionX: 1, widgetRelativePositionY: 2, widgetWidth: 3, widgetHeight: 4 });
    const o = {};
    t.setWidgetDataToObject(o);
    assert.deepEqual(o, { widgetUuid: "u", widgetRelativePositionX: 1, widgetRelativePositionY: 2, widgetWidth: 3, widgetHeight: 4, widgetTypeId: 3 });
    const p = {};
    const o2 = {};
    t.setWidgetDataToObject(o2, p);
    assert.equal(o2.widgetDatasAsParent, p);
});

// ---- factory ----

test("WidgetDataFactory is a singleton", () => {
    assert.equal(WidgetDataFactory.getStaticWidgetDataFactoryInstance(), WidgetDataFactory.getStaticWidgetDataFactoryInstance());
});

test("WidgetDataFactory: every type id builds its class", () => {
    const f = WidgetDataFactory.getStaticWidgetDataFactoryInstance();
    for (const id of Object.values(IDS)) {
        const w = f.newWidgetDataInstance({ widgetTypeId: id });
        assert.ok(w instanceof CLASS_BY_ID[id], "id " + id);
        assert.ok(w instanceof WidgetData);
        assert.equal(w.getWidgetTypeId(), id);
    }
});

test("WidgetDataFactory: widgetTypeId taken from options.oWidgetData when absent", () => {
    const f = WidgetDataFactory.getStaticWidgetDataFactoryInstance();
    assert.ok(f.newWidgetDataInstance({ oWidgetData: { widgetTypeId: IDS.note } }) instanceof D.NoteWidgetData);
});

test("WidgetDataFactory: unknown / missing / string ids give null and log", () => {
    const f = WidgetDataFactory.getStaticWidgetDataFactoryInstance();
    for (const opts of [{ widgetTypeId: 10 }, { widgetTypeId: -1 }, {}, { widgetTypeId: "3" }, { widgetTypeId: null }, { oWidgetData: {} }]) {
        const [w, errs] = quiet(() => f.newWidgetDataInstance(opts));
        assert.equal(w, null, JSON.stringify(opts));
        assert.equal(errs.length, 1);
    }
});

// ---- per class (table driven) ----

for (const [id, C] of PLAIN) {
    const name = C.name;

    test(`${name}: every option read is saved back under the same key`, () => {
        const opts = fullOptions(id, C);
        const o = serialize(new C(structuredClone(opts)));
        for (const k of Object.keys(opts)) assert.deepEqual(o[k], opts[k], k);
        for (const k of Object.keys(o)) assert.ok(k in opts, "unexpected key " + k);
    });

    test(`${name}: JSON round trip is stable`, () => {
        const o = JSON.parse(JSON.stringify(serialize(new C(fullOptions(id, C)))));
        const o2 = serialize(new C({ ...structuredClone(o) }));
        assert.deepEqual(JSON.parse(JSON.stringify(o2)), o);
    });

    test(`${name}: getters return the option of the same name`, () => {
        const opts = fullOptions(id, C);
        const w = new C(structuredClone(opts));
        const lowerKeys = new Map(Object.keys(opts).map((k) => [k.toLowerCase(), k]));
        let checked = 0;
        for (const [g] of accessorPairs(C.prototype)) {
            const key = lowerKeys.get(g.slice(3).toLowerCase());
            if (!key || typeof opts[key] !== "string") continue;
            assert.equal(w[g](), opts[key], g);
            checked++;
        }
        assert.ok(checked >= 4, "getters checked: " + checked);
    });

    test(`${name}: every setter is read back by its getter`, () => {
        const w = new C({ widgetTypeId: id });
        const pairs = accessorPairs(C.prototype);
        assert.ok(pairs.length >= 4);
        for (const [g, s] of pairs) {
            if (g === "getLineDataArray") continue;
            const v = { token: s };
            w[s](v);
            assert.equal(w[g](), v, `${s} -> ${g}`);
        }
    });

    test(`${name}: setters are saved`, () => {
        const w = new C({ widgetTypeId: id, widgetUuid: "u" });
        const opts = fullOptions(id, C);
        const lowerKeys = new Map(Object.keys(opts).map((k) => [k.toLowerCase(), k]));
        const expected = {};
        for (const [g, s] of accessorPairs(C.prototype)) {
            const key = lowerKeys.get(g.slice(3).toLowerCase());
            if (!key || typeof opts[key] !== "string") continue;
            w[s]("set:" + key);
            expected[key] = "set:" + key;
        }
        const o = serialize(w);
        for (const [k, v] of Object.entries(expected)) assert.equal(o[k], v, k);
    });

    test(`${name}: minimal options save only the base fields`, () => {
        const o = serialize(new C({ widgetTypeId: id, widgetUuid: "u" }));
        const extra = Object.keys(o).filter((k) => !BASE_KEYS.has(k) && k !== "lineCount");
        assert.deepEqual(extra, []);
    });

    test(`${name}: empty strings and null are not saved`, () => {
        const opts = fullOptions(id, C);
        for (const k of Object.keys(opts)) if (!BASE_KEYS.has(k) && !(k in SPECIAL)) opts[k] = k.length % 2 ? "" : null;
        const o = serialize(new C(opts));
        const extra = Object.keys(o).filter((k) => !BASE_KEYS.has(k) && !(k in SPECIAL));
        assert.deepEqual(extra, []);
    });

    test(`${name}: widget settings template round trip`, () => {
        const src = new C(fullOptions(id, C));
        const wst = new FakeWST();
        src.saveToWidgetSettingsTemplate(wst, null);
        assert.equal(wst.f.width, src.getWidgetWidth());
        assert.equal(wst.f.height, src.getWidgetHeight());
        const dst = new C({ widgetTypeId: id, widgetUuid: "other", widgetRelativePositionX: 9, widgetRelativePositionY: 9 });
        dst.loadFromWidgetSettingsTemplate(wst, false);
        const a = serialize(src), b = serialize(dst);
        for (const k of Object.keys({ ...a, ...b })) {
            if (NON_POSITION_SKIP.has(k)) continue;
            assert.deepEqual(b[k], a[k], k);
        }
        assert.equal(dst.getWidgetUuid(), "other", "template does not carry identity");
        assert.equal(dst.getWidgetRelativePositionX(), 9, "template does not carry position");
    });

    test(`${name}: saveToWidgetSettingsTemplate clears old fields first`, () => {
        const wst = new FakeWST({ stale: 1 });
        new C({ widgetTypeId: id }).saveToWidgetSettingsTemplate(wst, null);
        assert.equal(wst.isWidgetSettingsTemplateFieldExists("stale"), false);
    });

    test(`${name}: loading an empty template keeps style fields (size becomes undefined)`, () => {
        const opts = fullOptions(id, C);
        const w = new C(structuredClone(opts));
        const before = serialize(w);
        w.loadFromWidgetSettingsTemplate(new FakeWST(), false);
        const after = serialize(w);
        assert.equal(w.getWidgetWidth(), undefined);
        assert.equal(w.getWidgetHeight(), undefined);
        for (const k of Object.keys(before)) {
            if (k === "widgetWidth" || k === "widgetHeight") continue;
            assert.deepEqual(after[k], before[k], k);
        }
    });

    test(`${name}: importFromWidget_ver0_1 with an empty old widget changes nothing`, () => {
        const opts = fullOptions(id, C);
        const w = new C(structuredClone(opts));
        const before = serialize(w);
        if (id === IDS.lineTable) {
            w.importFromWidget_ver0_1({});
            assert.equal(w.getLineDataArray().length, 0, "line table: no lineCount clears the lines");
            return;
        }
        w.importFromWidget_ver0_1({});
        assert.deepEqual(serialize(w), before);
    });
}

test("zero radius/thickness is saved (0 is a value)", () => {
    const zeroKeys = {
        [IDS.text]: ["textBorderRadius"],
        [IDS.note]: ["noteBorderRadius"],
        [IDS.lineTable]: ["linetableOuterBorderThickness", "linetableOuterBorderRadius", "linetableHeaderRowUnderlineThickness"],
    };
    for (const [id, ks] of Object.entries(zeroKeys)) {
        const C = CLASS_BY_ID[id];
        const opts = { widgetTypeId: Number(id) };
        for (const k of ks) opts[k] = 0;
        const o = serialize(new C(opts));
        for (const k of ks) assert.equal(o[k], 0, `${C.name}.${k}`);
    }
});

// ---- 0.1 import, per class ----

test("Text importFromWidget_ver0_1", () => {
    const t = new D.TextWidgetData({ widgetTypeId: IDS.text });
    t.importFromWidget_ver0_1({ text: "hi", textBgColor: "#b", textFgColor: "#f", textBorderRadius: 4 });
    assert.equal(t.getText(), "hi");
    assert.equal(t.getTextBgColor(), "#b");
    assert.equal(t.getTextFgColor(), "#f");
    assert.equal(t.getTextBorderRadius(), 4);
});

test("VideoCallWindows importFromWidget_ver0_1 imports fg/bg colors",
    { todo: "BUG: src/data/widgetData/VideoCallWindowsWidgetData.js:242,245 test widget_ver0_1.getBgColor/getFgColor (never set) instead of bgColor/fgColor" }, () => {
    const v = new D.VideoCallWindowsWidgetData({ widgetTypeId: IDS.videoCallWindows });
    v.importFromWidget_ver0_1({ bgColor: "#b", fgColor: "#f", borderRadius: 3 });
    assert.equal(v.getBorderRadius(), 3);
    assert.equal(v.getBgColor(), "#b");
    assert.equal(v.getFgColor(), "#f");
});

test("LegacyUccac importFromWidget_ver0_1 imports colors and shadows", () => {
    const u = new D.LegacyUccacWidgetData({ widgetTypeId: IDS.legacyUccac });
    u.importFromWidget_ver0_1({ uccacwidgetBgColor: "#b", uccacwidgetFgColor: "#f", insideShadow_blur: 2, outsideShadow_color: "#c" });
    assert.equal(u.getUccacwidgetBgColor(), "#b");
    assert.equal(u.getUccacwidgetFgColor(), "#f");
    assert.equal(u.getInsideShadow_blur(), 2);
    assert.equal(u.getOutsideShadow_color(), "#c");
});

// ---- LineTable specifics ----

test("LineTable: lines from options are independent copies with a parent", () => {
    const arr = structuredClone(LINE_ARRAY);
    const lt = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable, lineCount: 2, lineDataArray: arr });
    const lines = lt.getLineDataArray();
    assert.equal(lines.length, 2);
    assert.ok(lines[0] instanceof D.LineTableWidgetLineData);
    assert.equal(lines[1].getResourceName(), "r1");
    assert.equal(lines[1].getLineLabel(), "l1");
    assert.equal(lines[0]._LineTableWidgetDataAsParent, lt);
    lines[0].setResourceName("changed");
    assert.equal(arr[0].resourceName, "r0");
    assert.equal("lineTableWidgetDataAsParent" in arr[0], false, "input not modified");
});

test("LineTable: lineCount decides how many lines load", () => {
    const lt = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable, lineCount: 1, lineDataArray: structuredClone(LINE_ARRAY) });
    assert.equal(lt.getLineDataArray().length, 1);
    assert.equal(new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable, lineDataArray: structuredClone(LINE_ARRAY) }).getLineDataArray().length, 0);
});

test("LineTable: zero lines saves lineCount 0 and no lineDataArray", () => {
    const o = serialize(new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable }));
    assert.equal(o.lineCount, 0);
    assert.equal("lineDataArray" in o, false);
});

test("LineTable: setLineDataArrayCount grows with empty lines and shrinks", () => {
    const lt = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable, lineCount: 2, lineDataArray: structuredClone(LINE_ARRAY) });
    const first = lt.getLineDataArray()[0];
    lt.setLineDataArrayCount(4);
    assert.equal(lt.getLineDataArray().length, 4);
    assert.equal(lt.getLineDataArray()[0], first, "existing lines kept");
    assert.equal(lt.getLineDataArray()[3].getResourceName(), undefined);
    lt.setLineDataArrayCount(1);
    assert.equal(lt.getLineDataArray().length, 1);
    assert.equal(lt.getLineDataArray()[0], first);
    lt.setLineDataArrayCount(0);
    assert.equal(lt.getLineDataArray().length, 0);
    const o = serialize(lt);
    assert.equal(o.lineCount, 0);
});

test("LineTable: lines added by setLineDataArrayCount point at the widget",
    { todo: "BUG: src/data/widgetData/LineTableWidgetData.js:355 static _resizeLineDatasArray passes `this` (the class) as lineTableWidgetDataAsParent; latent, nothing reads it yet" }, () => {
    const lt = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable });
    lt.setLineDataArrayCount(1);
    assert.equal(lt.getLineDataArray()[0]._LineTableWidgetDataAsParent, lt);
});

test("LineTable: lines saved only with set fields", () => {
    const lt = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable });
    lt.setLineDataArrayCount(3);
    lt.getLineDataArray()[1].setResourceName("r");
    lt.getLineDataArray()[2].setLineLabel("l");
    assert.deepEqual(serialize(lt).lineDataArray, [{}, { resourceName: "r" }, { lineLabel: "l" }]);
});

test("LineTable importFromWidget_ver0_1: lines and labels by index", () => {
    const lt = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable });
    lt.importFromWidget_ver0_1({ lineCount: 3, line0: "a", lineLabel0: "A", line2: "c", lineButtonBgColor: "#b" });
    const lines = lt.getLineDataArray();
    assert.equal(lines.length, 3);
    assert.deepEqual(lines.map((l) => l.getResourceName()), ["a", "", "c"]);
    assert.deepEqual(lines.map((l) => l.getLineLabel()), ["A", "", ""]);
    assert.equal(lt.getLineButtonBgColor(), "#b");
});

test("LineTable importFromWidget_ver0_1: non-integer lineCount clears the lines", () => {
    const lt = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable, lineCount: 2, lineDataArray: structuredClone(LINE_ARRAY) });
    lt.importFromWidget_ver0_1({ lineCount: "2" });
    assert.equal(lt.getLineDataArray().length, 0);
});

test("LineTable template round trip keeps lines independent", () => {
    const src = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable, lineCount: 2, lineDataArray: structuredClone(LINE_ARRAY) });
    const wst = new FakeWST();
    src.saveToWidgetSettingsTemplate(wst);
    const dst = new D.LineTableWidgetData({ widgetTypeId: IDS.lineTable });
    dst.loadFromWidgetSettingsTemplate(wst);
    assert.equal(dst.getLineDataArray()[1].getLineLabel(), "l1");
    dst.getLineDataArray()[0].setResourceName("changed");
    assert.equal(src.getLineDataArray()[0].getResourceName(), "r0");
    assert.equal(wst.f[WidgetData.WIDGET_FIELD_NAME_LINE_DATA_ARRAY][0].resourceName, "r0");
});

test("LineTableWidgetLineData: getters/setters/serialize", () => {
    const l = new D.LineTableWidgetLineData({ resourceName: "r", lineLabel: "l" });
    assert.equal(l.getResourceName(), "r");
    assert.equal(l.getLineLabel(), "l");
    l.setResourceName("r2");
    l.setLineLabel("");
    const o = {};
    l.setLineTableWidgetLineDataToObject(o);
    assert.deepEqual(o, { resourceName: "r2" });
});
