import { test } from "node:test";
import assert from "node:assert/strict";
import { loadData } from "./_load";

const D = await loadData();
const { BaseDividerData, HorizontalDividerData, VerticalDividerData, DividerDataFactory } = D;
const DIR = BaseDividerData.DIVIDER_DIRECTIONS;

test("DIVIDER_DIRECTIONS: horizontal=0, vertical=1", () => {
    assert.deepEqual({ ...DIR }, { horizontal: 0, vertical: 1 });
});

test("BaseDividerData.getDividerDirection is abstract", () => {
    const b = new BaseDividerData(null);
    assert.throws(() => b.getDividerDirection(), /Not implemented/);
    assert.throws(() => b.setDividerDataToObject({}), /Not implemented/);
});

test("Horizontal/Vertical report their direction", () => {
    assert.equal(new HorizontalDividerData(null).getDividerDirection(), DIR.horizontal);
    assert.equal(new VerticalDividerData(null).getDividerDirection(), DIR.vertical);
    assert.ok(new HorizontalDividerData(null) instanceof BaseDividerData);
    assert.ok(new VerticalDividerData(null) instanceof BaseDividerData);
});

test("setDividerDataToObject writes only dividerDirection", () => {
    const o = {};
    new VerticalDividerData({}).setDividerDataToObject(o);
    assert.deepEqual(o, { dividerDirection: 1 });
    const o2 = { other: 1 };
    new HorizontalDividerData({}).setDividerDataToObject(o2);
    assert.deepEqual(o2, { other: 1, dividerDirection: 0 });
});

test("DividerDataFactory is a singleton", () => {
    assert.equal(DividerDataFactory.getDividerDataFactoryStaticInstance(), DividerDataFactory.getDividerDataFactoryStaticInstance());
    assert.ok(DividerDataFactory.getDividerDataFactoryStaticInstance() instanceof DividerDataFactory);
});

test("DividerDataFactory dispatches every direction", () => {
    const f = DividerDataFactory.getDividerDataFactoryStaticInstance();
    const parent = {};
    const v = f.createDividerDataFromObject(parent, { dividerDirection: DIR.vertical });
    const h = f.createDividerDataFromObject(parent, { dividerDirection: DIR.horizontal });
    assert.ok(v instanceof VerticalDividerData);
    assert.ok(h instanceof HorizontalDividerData);
    assert.equal(v._PanelDataAsParent, parent);
});

test("DividerDataFactory round trip: object -> data -> object", () => {
    const f = DividerDataFactory.getDividerDataFactoryStaticInstance();
    for (const dir of Object.values(DIR)) {
        const o = {};
        f.createDividerDataFromObject(null, { dividerDirection: dir }).setDividerDataToObject(o);
        assert.deepEqual(o, { dividerDirection: dir });
    }
});

test("DividerDataFactory rejects unknown / missing / string directions", () => {
    const f = DividerDataFactory.getDividerDataFactoryStaticInstance();
    assert.throws(() => f.createDividerDataFromObject(null, { dividerDirection: 2 }), /Invalid operation/);
    assert.throws(() => f.createDividerDataFromObject(null, {}), /Invalid operation/);
    assert.throws(() => f.createDividerDataFromObject(null, { dividerDirection: "1" }), /Invalid operation/);
    assert.throws(() => f.createDividerDataFromObject(null, { dividerDirection: null }), /Invalid operation/);
});
