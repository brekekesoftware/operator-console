// Shared helpers for the data tests.

// Minimal stand-in for src/editor/widget/settings/template/WidgetSettingsTemplate (same four methods the data classes call).
export class FakeWST {
    constructor(fields = {}) { this.f = { ...fields }; }
    getWidgetSettingsTemplateFieldValue(k) { return this.f[k]; }
    isWidgetSettingsTemplateFieldExists(k) { return Object.prototype.hasOwnProperty.call(this.f, k); }
    setWidgetSettingsTemplateField(k, v) { this.f[k] = v; }
    clearWidgetSettingsTemplateFields() { this.f = {}; }
}

// Option keys a constructor reads, found by handing it a recording Proxy.
export function keysRead(construct) {
    const keys = new Set();
    const proxy = () => new Proxy({}, { get(t, k) { if (typeof k === "string") keys.add(k); return undefined; } });
    try { construct(proxy); } catch (e) { /* constructors that need real values still report what they read first */ }
    return [...keys];
}

// Own getter/setter pairs of a prototype (getX() with no args and a matching setX).
export function accessorPairs(proto) {
    const names = Object.getOwnPropertyNames(proto);
    const pairs = [];
    for (const n of names) {
        if (!n.startsWith("get") || typeof proto[n] !== "function" || proto[n].length > 0) continue;
        const s = "set" + n.slice(3);
        if (typeof proto[s] === "function") pairs.push([n, s]);
    }
    return pairs;
}

// System settings stand-in for autoDialButton's WST export/import (getAutoDialX / setAutoDialX for any X).
export function fakeSystemSettings(initial = {}) {
    const values = { ...initial };
    return new Proxy({ values }, {
        get(t, k) {
            if (k === "values") return values;
            if (typeof k !== "string") return undefined;
            if (k.startsWith("getAutoDial")) return () => values[k.slice(3)];
            if (k.startsWith("setAutoDial")) return (v) => { values[k.slice(3)] = v; };
            return undefined;
        },
    });
}

export const NON_POSITION_SKIP = new Set(["widgetUuid", "widgetRelativePositionX", "widgetRelativePositionY"]);

export function serialize(widgetData) {
    const o = {};
    widgetData.setWidgetDataToObject(o);
    return o;
}
