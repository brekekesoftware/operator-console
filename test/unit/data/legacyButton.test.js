import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData } from "./_load";
import { FakeWST, accessorPairs, fakeSystemSettings, serialize } from "./_helpers";

const D = await loadData();
const { LegacyButtonWidgetData, LegacyButtonWidgetSubData, LegacyButtonWidgetSubDataFactory, WidgetData, WidgetDataFactory, Notification, EditScreenView, subs } = D;
const SUB = LegacyButtonWidgetSubData.LEGACY_BUTTON_WIDGET_SUBTYPE_IDS;
const NAMES = LegacyButtonWidgetSubData.LEGACY_BUTTON_WIDGET_SUBTYPE_NAMES_MAP;
const factory = LegacyButtonWidgetSubDataFactory.getLegacyButtonWidgetSubDataFactoryStaticInstance();
const BTN = WidgetData.WIDGET_TYPE_IDS.legacyButton;
const INTERNAL = new Set(["legacyButtonWidgetDataAsParent", "legacyButtonWidgetSubDataObject", "legacyButtonWidgetSubTypeId"]);

const classOf = (key) => subs[key + "Button"];
const ENTRIES = Object.entries(SUB); // [key, id]

// Keys a subtype reads from (dataOptions, subDataOptions) for a given data version.
function readKeys(C, dataVersion = null) {
    const fromData = new Set(), fromSub = new Set();
    const rec = (set) => new Proxy({}, { get(t, k) { if (typeof k === "string") set.add(k); return undefined; } });
    try { new C(rec(fromData), rec(fromSub), dataVersion); } catch (e) { /* ignore */ }
    for (const k of INTERNAL) { fromData.delete(k); fromSub.delete(k); }
    return { fromData: [...fromData], fromSub: [...fromSub] };
}
function subOptions(key, id) {
    const o = { legacyButtonWidgetSubTypeId: id };
    for (const k of readKeys(classOf(key)).fromSub) o[k] = "v:" + k;
    return o;
}
function button(subOpts, extra = {}) {
    return new LegacyButtonWidgetData({ widgetTypeId: BTN, widgetUuid: "u", legacyButtonWidgetSubDataOptions: subOpts, ...extra });
}
function withSettings(fn) {
    const settings = fakeSystemSettings({ AutoDialTableHeaderFontSize: 11, AutoDialTableBodyFontSize: 12, AutoDialSwitchSize: "small", AutoDialLampSize: 3, AutoDialIconSize: 4, AutoDialButtonSize: 5, AutoDialInputFieldHeight: 6, AutoDialInputFieldFontSize: 7, AutoDialTabFontSize: 8, AutoDialOtherFontSize: 9 });
    EditScreenView.__setInstance({ getCloneSystemSettingsData: () => settings });
    try { return fn(settings); } finally { EditScreenView.__setInstance(null); }
}
function quietNotify(fn) {
    Notification.reset();
    const orig = console.error;
    console.error = () => {};
    try { return fn(); } finally { console.error = orig; }
}

// ---- subtype maps ----

test("subtype ids: 0..35, unique, frozen", () => {
    const ids = Object.values(SUB).sort((a, b) => a - b);
    assert.deepEqual(ids, Array.from({ length: 36 }, (_, i) => i));
    assert.ok(Object.isFrozen(SUB));
    assert.ok(Object.isFrozen(NAMES));
});

test("subtype names: one per id, unique, 'Legacy<Key>Button'", () => {
    assert.equal(Object.keys(NAMES).length, 36);
    assert.equal(new Set(Object.values(NAMES)).size, 36);
    for (const [key, id] of ENTRIES) {
        const expected = "Legacy" + key[0].toUpperCase() + key.slice(1) + "Button";
        assert.equal(NAMES[id], expected, key);
        assert.equal(LegacyButtonWidgetSubData.getLegacyButtonWidgetSubtypeName(id), expected);
        assert.equal(LegacyButtonWidgetSubData.getLegacyButtonWidgetSubtypeId(expected), id);
    }
});

test("subtype name/id lookups: unknown", () => {
    assert.equal(LegacyButtonWidgetSubData.getLegacyButtonWidgetSubtypeName(99), undefined);
    assert.equal(LegacyButtonWidgetSubData.getLegacyButtonWidgetSubtypeId("LegacyNoSuchButton"), null);
    assert.equal(LegacyButtonWidgetSubData.getLegacyButtonWidgetSubtypeId(undefined), null);
});

test("every subtype id has a sub data class and vice versa", () => {
    for (const [key] of ENTRIES) assert.equal(typeof classOf(key), "function", key);
    assert.equal(Object.keys(subs).length, ENTRIES.length);
});

// ---- factory ----

test("sub data factory is a singleton", () => {
    assert.equal(factory, LegacyButtonWidgetSubDataFactory.getLegacyButtonWidgetSubDataFactoryStaticInstance());
});

for (const [key, id] of ENTRIES) {
    test(`sub data factory: ${key} (${id}) builds its class`, () => {
        const parent = {};
        const s = factory.newLegacyButtonWidgetSubDataInstance(null, { legacyButtonWidgetSubTypeId: id, legacyButtonWidgetDataAsParent: parent });
        assert.ok(s instanceof classOf(key));
        assert.ok(s instanceof LegacyButtonWidgetSubData);
        assert.equal(s.getLegacyButtonWidgetSubTypeId(), id);
        assert.equal(s.getLegacyButtonWidgetSubTypeName(), NAMES[id]);
        assert.equal(s.getLegacyButtonWidgetDataAsParent(), parent);
    });
}

test("sub data factory: id inside legacyButtonWidgetSubDataObject", () => {
    const s = factory.newLegacyButtonWidgetSubDataInstance(null, { legacyButtonWidgetSubDataObject: { legacyButtonWidgetSubTypeId: SUB.keypad, symbol: "7" } });
    assert.ok(s instanceof subs.keypadButton);
    assert.equal(s.getSymbol(), "7");
});

test("sub data factory: no id anywhere falls back to dummy", () => {
    const s = factory.newLegacyButtonWidgetSubDataInstance(null, { legacyButtonWidgetSubDataObject: {} });
    assert.ok(s instanceof subs.dummyButton);
});

test("sub data factory: no id and no sub data object falls back to dummy",
    { todo: "BUG: src/data/widgetData/legacyButtonWidgetSubData/LegacyButtonWidgetSubDataFactory.js:64 reads oSubData[...] while oSubData is undefined (TypeError) before the dummy fallback" }, () => {
    const s = factory.newLegacyButtonWidgetSubDataInstance(null, {});
    assert.ok(s instanceof subs.dummyButton);
});

test("sub data factory: unknown id throws and notifies the user once", () => {
    quietNotify(() => {
        assert.throws(() => factory.newLegacyButtonWidgetSubDataInstance(null, { legacyButtonWidgetSubTypeId: 36 }), /subtype is unknown\.subTypeId=36/);
        assert.equal(Notification.calls.length, 1);
        assert.match(JSON.stringify(Notification.calls[0]), /36/);
    });
});

test("WidgetDataFactory: button with unknown subtype gives null", () => {
    quietNotify(() => {
        const w = WidgetDataFactory.getStaticWidgetDataFactoryInstance().newWidgetDataInstance({ widgetTypeId: BTN, legacyButtonWidgetSubDataOptions: { legacyButtonWidgetSubTypeId: 77 } });
        assert.equal(w, null);
    });
});

test("LegacyButtonWidgetSubData base: abstract methods throw", () => {
    const b = new LegacyButtonWidgetSubData(null, { legacyButtonWidgetSubTypeId: 0 });
    assert.throws(() => b.setWidgetSubDataToObject({}), /Not implemented/);
    assert.throws(() => b.importLegacyButtonWidgetSubDataFromWidget_ver0_1({}), /Not implemented/);
    assert.throws(() => b.exportLegacyButtonWidgetSubDataToWidgetSettingsTemplate(new FakeWST()), /Not implemented/);
    assert.throws(() => b.importLegacyButtonWidgetSubDataFromWidgetSettingsTemplate(new FakeWST()), /Not implemented/);
});

test("findWidgetUuidIndexFromLegacyButtonWidgetSubData", () => {
    const a = new LegacyButtonWidgetData({ widgetTypeId: BTN, widgetUuid: "a" });
    const b = new LegacyButtonWidgetData({ widgetTypeId: BTN, widgetUuid: "b" });
    const c = new LegacyButtonWidgetData({ widgetTypeId: BTN, widgetUuid: "c" });
    const list = [a.getSubData(), b.getSubData()];
    assert.equal(LegacyButtonWidgetSubData.findWidgetUuidIndexFromLegacyButtonWidgetSubData(list, b.getSubData()), 1);
    assert.equal(LegacyButtonWidgetSubData.findWidgetUuidIndexFromLegacyButtonWidgetSubData(list, c.getSubData()), -1);
    assert.equal(LegacyButtonWidgetSubData.findWidgetUuidIndexFromLegacyButtonWidgetSubData([], c.getSubData()), -1);
});

// ---- LegacyButtonWidgetData ----

test("button without sub options is a dummy button", () => {
    const w = new LegacyButtonWidgetData({ widgetTypeId: BTN });
    assert.ok(w.getSubData() instanceof subs.dummyButton);
    assert.equal(w.getSubData().getLegacyButtonWidgetDataAsParent(), w);
    assert.deepEqual(serialize(w).legacyButtonWidgetSubDataOptions, { legacyButtonWidgetSubTypeId: 0 });
});

test("tooltips: per language, en is the fallback", () => {
    const w = new LegacyButtonWidgetData({ widgetTypeId: BTN, tooltipOfButtonWidget_en: "E", tooltipOfButtonWidget_ja: "J" });
    assert.equal(w.getTooltipOfButtonWidget_en(), "E");
    assert.equal(w.getTooltipOfButtonWidget_ja(), "J");
    assert.equal(w.getTooltipOfButtonWidget("ja"), "J");
    assert.equal(w.getTooltipOfButtonWidget("en"), "E");
    assert.equal(w.getTooltipOfButtonWidget("zh"), "E");
    w.setTooltipOfButtonWidget("J2", "ja");
    w.setTooltipOfButtonWidget("X", "fr");
    assert.equal(w.getTooltipOfButtonWidget_ja(), "J2");
    assert.equal(w.getTooltipOfButtonWidget_en(), "X");
    w.setTooltipOfButtonWidget_en("E3");
    w.setTooltipOfButtonWidget_ja("J3");
    assert.equal(w.getTooltipOfButtonWidget_en(), "E3");
    assert.equal(w.getTooltipOfButtonWidget_ja(), "J3");
});

test("tooltips: null/undefined are not saved, empty string is", () => {
    const w = new LegacyButtonWidgetData({ widgetTypeId: BTN, tooltipOfButtonWidget_ja: null });
    let o = serialize(w);
    assert.equal("tooltipOfButtonWidget_en" in o, false);
    assert.equal("tooltipOfButtonWidget_ja" in o, false);
    w.setTooltipOfButtonWidget_en("");
    o = serialize(w);
    assert.equal(o.tooltipOfButtonWidget_en, "");
});

test("setSubDataBySubtypeId switches class and keeps the common fields", () => {
    const w = button({ legacyButtonWidgetSubTypeId: SUB.dummy, label: "L", icon: "I", fgColor: "#f", outerBorderThickness: 2 });
    const old = w.getSubData();
    const s = w.setSubDataBySubtypeId(SUB.transfer);
    assert.equal(w.getSubData(), s);
    assert.notEqual(s, old);
    assert.ok(s instanceof subs.transferButton);
    assert.equal(s.getLegacyButtonWidgetSubTypeId(), SUB.transfer);
    assert.equal(s.getLegacyButtonWidgetDataAsParent(), w);
    assert.equal(s.getLabel(), "L");
    assert.equal(s.getIcon(), "I");
    assert.equal(s.getFgColor(), "#f");
    assert.equal(s.getOuterBorderThickness(), 2);
});

test("setSubDataBySubtypeId to every subtype", () => {
    const w = button({ legacyButtonWidgetSubTypeId: SUB.dummy, label: "L" });
    for (const [key, id] of ENTRIES) {
        const s = w.setSubDataBySubtypeId(id);
        assert.ok(s instanceof classOf(key), key);
        assert.equal(serialize(w).legacyButtonWidgetSubDataOptions.legacyButtonWidgetSubTypeId, id);
    }
});

test("setSubDataBySubtypeId with an unknown id throws and keeps the old sub data", () => {
    quietNotify(() => {
        const w = button({ legacyButtonWidgetSubTypeId: SUB.line, line: "L1" });
        const old = w.getSubData();
        assert.throws(() => w.setSubDataBySubtypeId(500));
        assert.equal(w.getSubData(), old);
    });
});

test("button importFromWidget_ver0_1 picks the subtype by name", () => {
    const w = new LegacyButtonWidgetData({ widgetTypeId: BTN });
    w.importFromWidget_ver0_1({ subtype: "LegacyParkCallButton", label: "Park", number: "700", icon: "i", buttonBgColor: "#b", buttonFgColor: "#f", buttonOuterBorderColor: "#o", buttonOuterBorderRadius: 3, buttonOuterBorderThickness: 1 });
    const s = w.getSubData();
    assert.ok(s instanceof subs.parkCallButton);
    assert.equal(s.getLabel(), "Park");
    assert.equal(s.getNumber(), "700");
    assert.equal(s.getIcon(), "i");
    assert.equal(s.getBgColor(), "#b");
    assert.equal(s.getFgColor(), "#f");
    assert.equal(s.getOuterBorderColor(), "#o");
    assert.equal(s.getOuterBorderRadius(), 3);
    assert.equal(s.getOuterBorderThickness(), 1);
});

test("button importFromWidget_ver0_1 with an unknown subtype name falls back to dummy",
    { todo: "BUG: unknown 0.1 subtype name gives id null; the factory then hits the TypeError at LegacyButtonWidgetSubDataFactory.js:64, so importFromWidget_ver0_1 throws (called without try at src/index.jsx:6841; LogacyButtonWidgetData.js:82 has a forBug note)" }, () => {
    const w = new LegacyButtonWidgetData({ widgetTypeId: BTN });
    w.importFromWidget_ver0_1({ subtype: "LegacyNoSuchButton", label: "x" });
    assert.ok(w.getSubData() instanceof subs.dummyButton);
    assert.equal(w.getSubData().getLabel(), "x");
});

test("button importFromWidget_ver0_1: per-subtype fields", () => {
    const cases = [
        ["LegacyLineButton", { line: "L3" }, (s) => s.getLine(), "L3"],
        ["LegacyKeypadButton", { symbol: "#" }, (s) => s.getSymbol(), "#"],
        ["LegacyOneTouchDialButton", { number: "123", onetouchdialMode: "m" }, (s) => [s.getNumber(), s.getOnetouchdialMode()].join(","), "123,m"],
        ["LegacyQuickCallButton", { keypad_zero: "0", keypad_sharp: "#", keypad_asterisk: "*" }, (s) => [s.getKeypadZero(), s.getKeypadSharp(), s.getKeypadAsterisk()].join(""), "0#*"],
    ];
    for (const [subtype, fields, read, expected] of cases) {
        const w = new LegacyButtonWidgetData({ widgetTypeId: BTN });
        w.importFromWidget_ver0_1({ subtype, ...fields });
        assert.equal(read(w.getSubData()), expected, subtype);
    }
});

test("button template: save writes subtype and tooltips; load with function switches subtype", () => {
    const src = button({ legacyButtonWidgetSubTypeId: SUB.keypad, symbol: "9", fgColor: "#f" }, { tooltipOfButtonWidget_en: "E", tooltipOfButtonWidget_ja: "J", widgetWidth: 50, widgetHeight: 60 });
    const wst = new FakeWST();
    src.saveToWidgetSettingsTemplate(wst, null);
    assert.equal(wst.f[WidgetData.WIDGET_FIELD_NAME__LEGACY_BUTTON_WIDGET_SUB_TYPE_ID], SUB.keypad);
    assert.equal(wst.f[WidgetData.WIDGET_FIELD_NAME_TOOLTIP_EN], "E");
    assert.equal(wst.f[WidgetData.WIDGET_FIELD_NAME_TOOLTIP_JA], "J");
    const dst = new LegacyButtonWidgetData({ widgetTypeId: BTN });
    dst.loadFromWidgetSettingsTemplate(wst, true);
    assert.ok(dst.getSubData() instanceof subs.keypadButton);
    assert.equal(dst.getSubData().getSymbol(), "9");
    assert.equal(dst.getSubData().getFgColor(), "#f");
    assert.equal(dst.getTooltipOfButtonWidget_ja(), "J");
    assert.equal(dst.getWidgetWidth(), 50);
});

test("button template: load without function keeps the current subtype", () => {
    const wst = new FakeWST();
    button({ legacyButtonWidgetSubTypeId: SUB.makeCall, label: "K" }).saveToWidgetSettingsTemplate(wst, null);
    const dst = button({ legacyButtonWidgetSubTypeId: SUB.hangUpCall });
    dst.loadFromWidgetSettingsTemplate(wst, false);
    assert.ok(dst.getSubData() instanceof subs.hangUpCallButton);
    assert.equal(dst.getSubData().getLabel(), "K", "look is applied");
});

// ---- per subtype (table driven) ----

for (const [key, id] of ENTRIES) {
    const C = classOf(key);

    test(`${key}: every sub option survives a JSON round trip through the button`, () => {
        const opts = subOptions(key, id);
        const saved = JSON.stringify(serialize(button(structuredClone(opts))));
        const o = JSON.parse(saved);
        for (const k of Object.keys(opts)) assert.equal(o.legacyButtonWidgetSubDataOptions[k], opts[k], k);
        assert.deepEqual(Object.keys(o.legacyButtonWidgetSubDataOptions).sort(), Object.keys(opts).sort());
        const again = JSON.parse(JSON.stringify(serialize(button(o.legacyButtonWidgetSubDataOptions))));
        assert.deepEqual(again, JSON.parse(saved));
    });

    test(`${key}: getters return the option of the same name`, () => {
        const opts = subOptions(key, id);
        const s = new C(null, structuredClone(opts));
        const lower = new Map(Object.keys(opts).map((k) => [k.toLowerCase(), k]));
        let n = 0;
        for (const [g] of accessorPairs(C.prototype)) {
            const k = lower.get(g.slice(3).toLowerCase());
            if (!k) continue;
            assert.equal(s[g](), opts[k], g);
            n++;
        }
        assert.ok(n >= 11, "getters checked: " + n);
    });

    test(`${key}: every setter is read back by its getter and saved`, () => {
        const s = new C(null, { legacyButtonWidgetSubTypeId: id });
        const opts = subOptions(key, id);
        const lower = new Map(Object.keys(opts).map((k) => [k.toLowerCase(), k]));
        const expected = {};
        for (const [g, set] of accessorPairs(C.prototype)) {
            const v = "set:" + set;
            s[set](v);
            assert.equal(s[g](), v, `${set} -> ${g}`);
            const k = lower.get(g.slice(3).toLowerCase());
            if (k) expected[k] = v;
        }
        const o = {};
        s.setWidgetSubDataToObject(o);
        for (const [k, v] of Object.entries(expected)) assert.equal(o[k], v, k);
    });

    test(`${key}: minimal sub data saves only the subtype id`, () => {
        const o = {};
        new C(null, { legacyButtonWidgetSubTypeId: id }).setWidgetSubDataToObject(o);
        assert.deepEqual(o, { legacyButtonWidgetSubTypeId: id });
    });

    test(`${key}: widget settings template round trip`, () => {
        withSettings((settings) => {
            const opts = subOptions(key, id);
            const src = new C(null, structuredClone(opts));
            const wst = new FakeWST();
            src.exportLegacyButtonWidgetSubDataToWidgetSettingsTemplate(wst, null);
            const dst = new C(null, { legacyButtonWidgetSubTypeId: id });
            if (key === "autoDial") settings.values.AutoDialTabFontSize = "overwritten";
            dst.importLegacyButtonWidgetSubDataFromWidgetSettingsTemplate(wst);
            const a = {}, b = {};
            src.setWidgetSubDataToObject(a);
            dst.setWidgetSubDataToObject(b);
            assert.deepEqual(b, a);
            if (key === "autoDial") {
                assert.equal(wst.f[WidgetData.WIDGET_FIELD_NAME_TABLE_HEADER_FONT_SIZE], 11);
                assert.equal(wst.f[WidgetData.WIDGET_FIELD_NAME_OTHER_FONT_SIZE], 9);
                assert.equal(settings.values.AutoDialTabFontSize, 8, "import writes the template values back to system settings");
            }
        });
    });

    test(`${key}: dataVersion 2.0.0 fills every field from widget-level or sub options`, () => {
        const { fromData, fromSub } = readKeys(C, "2.0.0");
        const dataOptions = {}, sub = { legacyButtonWidgetSubTypeId: id };
        for (const k of fromData) dataOptions[k] = "d:" + k;
        for (const k of fromSub) sub[k] = "s:" + k;
        const s = new C(dataOptions, sub, "2.0.0");
        const o = {};
        s.setWidgetSubDataToObject(o);
        const current = Object.keys(subOptions(key, id));
        for (const k of current) {
            if (k === "legacyButtonWidgetSubTypeId") continue;
            assert.ok(o[k] === "d:" + k || o[k] === "s:" + k, `${k} = ${o[k]}`);
        }
        if (current.includes("label")) {
            assert.ok(fromSub.includes("label"), "label comes from the sub options");
            assert.equal(fromData.includes("label"), false);
        }
    });
}
