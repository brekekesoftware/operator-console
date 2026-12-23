import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import Util from "../../../src/Util";

describe("Util.isNumber (non-negative integer, string or number)", () => {
    test("digits only", () => {
        assert.equal(Util.isNumber("0"), true);
        assert.equal(Util.isNumber("007"), true);
        assert.equal(Util.isNumber(255), true);
        assert.equal(Util.isNumber(0), true);
    });
    test("rejects signs, decimals, spaces, empty", () => {
        for (const v of ["-1", "+1", "1.0", " 1", "1 ", "", "1e3", "0x10", "1\n"]) {
            assert.equal(Util.isNumber(v), false, JSON.stringify(v));
        }
    });
    test("rejects null/undefined/NaN/booleans", () => {
        for (const v of [null, undefined, NaN, true, false, {}]) {
            assert.equal(Util.isNumber(v), false, String(v));
        }
    });
    test("number that stringifies to exponent form is rejected", () => {
        assert.equal(Util.isNumber(1e21), false);
    });
});

describe("Util.isNumeric", () => {
    test("integers and decimals, optional minus", () => {
        for (const v of ["0", "-1", "0.5", "-0.5", "10.25", 1, 0.5, -3]) {
            assert.equal(Util.isNumeric(v), true, String(v));
        }
    });
    test("rejects leading dot, trailing dot, plus, exponent, empty", () => {
        for (const v of [".5", "5.", "+1", "1e-7", "", "-", "1.2.3", null, undefined]) {
            assert.equal(Util.isNumeric(v), false, String(v));
        }
    });
});

describe("Util.isHex6 / isHex8", () => {
    test("isHex6 accepts #RRGGBB any case", () => {
        assert.equal(Util.isHex6("#AABBCC"), true);
        assert.equal(Util.isHex6("#aabbcc"), true);
        assert.equal(Util.isHex6("#012345"), true);
    });
    test("isHex6 rejects short form, missing #, 8 digits, non-hex", () => {
        for (const v of ["#ABC", "AABBCC", "#AABBCC80", "#GGGGGG", "", null, undefined]) {
            assert.equal(Util.isHex6(v), false, String(v));
        }
    });
    test("isHex8 accepts 6 and 8 digits", () => {
        assert.equal(Util.isHex8("#AABBCC"), true);
        assert.equal(Util.isHex8("#AABBCC80"), true);
        assert.equal(Util.isHex8("#aabbccFF"), true);
    });
    test("isHex8 rejects 9 digits and non-hex alpha", () => {
        assert.equal(Util.isHex8("#AABBCC800"), false);
        assert.equal(Util.isHex8("#AABBCCZZ"), false);
    });
    test("isHex8 currently accepts 7 digits (no caller; documented here)", () => {
        assert.equal(Util.isHex8("#AABBCC8"), true);
    });
});

describe("Util.getRgbaCSSStringFromHex6", () => {
    test("6 digits", () => {
        assert.equal(Util.getRgbaCSSStringFromHex6("#FF8000"), "rgba(255,128,0,1)");
        assert.equal(Util.getRgbaCSSStringFromHex6("#000000"), "rgba(0,0,0,1)");
        assert.equal(Util.getRgbaCSSStringFromHex6("#ffffff"), "rgba(255,255,255,1)");
    });
    test("3 digits are expanded", () => {
        assert.equal(Util.getRgbaCSSStringFromHex6("#F80"), "rgba(255,136,0,1)");
        assert.equal(Util.getRgbaCSSStringFromHex6("#abc"), "rgba(170,187,204,1)");
    });
    test("invalid returns null", () => {
        for (const v of ["FF8000", "#FF80", "#FF800080", "#GGG", "", null, undefined]) {
            assert.equal(Util.getRgbaCSSStringFromHex6(v), null, String(v));
        }
    });
});

describe("Util.getAntdRgbColorFromHex6", () => {
    test("returns {rgb:{r,g,b,a:1}}", () => {
        assert.deepEqual(Util.getAntdRgbColorFromHex6("#102030"), { rgb: { r: 16, g: 32, b: 48, a: 1 } });
        assert.deepEqual(Util.getAntdRgbColorFromHex6("#fff"), { rgb: { r: 255, g: 255, b: 255, a: 1 } });
    });
    test("invalid returns null", () => {
        assert.equal(Util.getAntdRgbColorFromHex6("#12"), null);
        assert.equal(Util.getAntdRgbColorFromHex6(undefined), null);
    });
    test("result is valid for isAntdRgbaProperty", () => {
        assert.equal(Util.isAntdRgbaProperty(Util.getAntdRgbColorFromHex6("#123456")), true);
    });
});

// AggregationColor stand-in: only toRgb()/toHexString() are used.
const aggColor = (rgba) => ({ toRgb: () => rgba, toHexString: () => "#000000" });

describe("Util.isAntdRgbaColor", () => {
    test("boundaries 0 and 255, alpha 0 and 1", () => {
        assert.equal(Util.isAntdRgbaColor({ r: 0, g: 0, b: 0, a: 0 }), true);
        assert.equal(Util.isAntdRgbaColor({ r: 255, g: 255, b: 255, a: 1 }), true);
        assert.equal(Util.isAntdRgbaColor({ r: 1, g: 2, b: 3, a: 0.5 }), true);
    });
    test("string components are accepted", () => {
        assert.equal(Util.isAntdRgbaColor({ r: "10", g: "20", b: "30", a: "0.3" }), true);
    });
    test("out of range / non-integer / missing", () => {
        assert.equal(Util.isAntdRgbaColor({ r: 256, g: 0, b: 0, a: 1 }), false);
        assert.equal(Util.isAntdRgbaColor({ r: 0, g: -1, b: 0, a: 1 }), false);
        assert.equal(Util.isAntdRgbaColor({ r: 0, g: 0, b: 1.5, a: 1 }), false);
        assert.equal(Util.isAntdRgbaColor({ r: 0, g: 0, b: 0, a: 1.01 }), false);
        assert.equal(Util.isAntdRgbaColor({ r: 0, g: 0, b: 0, a: -0.1 }), false);
        assert.equal(Util.isAntdRgbaColor({ r: 0, g: 0, b: 0 }), false);
        assert.equal(Util.isAntdRgbaColor(null), false);
        assert.equal(Util.isAntdRgbaColor(undefined), false);
    });
});

describe("Util.isAntdRgbaProperty", () => {
    test("legacy {rgb} shape", () => {
        assert.equal(Util.isAntdRgbaProperty({ rgb: { r: 1, g: 2, b: 3, a: 1 } }), true);
    });
    test("AggregationColor shape", () => {
        assert.equal(Util.isAntdRgbaProperty(aggColor({ r: 1, g: 2, b: 3, a: 0.2 })), true);
    });
    test("falsy / no rgb / invalid rgb", () => {
        assert.equal(Util.isAntdRgbaProperty(null), false);
        assert.equal(Util.isAntdRgbaProperty({}), false);
        assert.equal(Util.isAntdRgbaProperty({ rgb: { r: 300, g: 0, b: 0, a: 1 } }), false);
        assert.equal(Util.isAntdRgbaProperty("#FFFFFF"), false);
    });
});

describe("Util.getRgbaCSSStringFromAntdColor", () => {
    test("legacy and AggregationColor", () => {
        assert.equal(Util.getRgbaCSSStringFromAntdColor({ rgb: { r: 1, g: 2, b: 3, a: 0.5 } }), "rgba(1,2,3,0.5)");
        assert.equal(Util.getRgbaCSSStringFromAntdColor(aggColor({ r: 9, g: 8, b: 7, a: 1 })), "rgba(9,8,7,1)");
    });
    test("default for falsy or invalid", () => {
        assert.equal(Util.getRgbaCSSStringFromAntdColor(null, "D"), "D");
        assert.equal(Util.getRgbaCSSStringFromAntdColor({ rgb: { r: -1, g: 0, b: 0, a: 1 } }, "D"), "D");
        assert.equal(Util.getRgbaCSSStringFromAntdColor({}, undefined), undefined);
    });
});

describe("Util.toAntdColorPickerValue", () => {
    test("falsy passes through", () => {
        assert.equal(Util.toAntdColorPickerValue(null), null);
        assert.equal(Util.toAntdColorPickerValue(undefined), undefined);
        assert.equal(Util.toAntdColorPickerValue(""), "");
    });
    test("string passes through untouched", () => {
        assert.equal(Util.toAntdColorPickerValue("#ABCDEF"), "#ABCDEF");
        assert.equal(Util.toAntdColorPickerValue("not a color"), "not a color");
    });
    test("AggregationColor instance passes through by identity", () => {
        const c = aggColor({ r: 1, g: 1, b: 1, a: 1 });
        assert.equal(Util.toAntdColorPickerValue(c), c);
    });
    test("legacy object becomes rgba string", () => {
        const legacy = { rgb: { r: 10, g: 20, b: 30, a: 0.4 }, hex: "#0a141e", hsl: {}, hsv: {}, source: "rgb", oldHue: 0 };
        assert.equal(Util.toAntdColorPickerValue(legacy), "rgba(10,20,30,0.4)");
    });
    test("broken legacy object becomes undefined (antd treats as no value)", () => {
        assert.equal(Util.toAntdColorPickerValue({ rgb: { r: "x" } }), undefined);
        assert.equal(Util.toAntdColorPickerValue({}), undefined);
    });
});

describe("Util.fromAntdColorPickerOnChange", () => {
    test("AggregationColor -> plain {rgb}", () => {
        const out = Util.fromAntdColorPickerOnChange(aggColor({ r: 5, g: 6, b: 7, a: 0.8 }));
        assert.deepEqual(out, { rgb: { r: 5, g: 6, b: 7, a: 0.8 } });
    });
    test("result survives JSON round-trip and is accepted back", () => {
        const out = Util.fromAntdColorPickerOnChange(aggColor({ r: 5, g: 6, b: 7, a: 1 }));
        const back = JSON.parse(JSON.stringify(out));
        assert.equal(Util.toAntdColorPickerValue(back), "rgba(5,6,7,1)");
    });
    test("legacy {rgb} also accepted", () => {
        assert.deepEqual(Util.fromAntdColorPickerOnChange({ rgb: { r: 0, g: 0, b: 0, a: 0 } }), { rgb: { r: 0, g: 0, b: 0, a: 0 } });
    });
    test("null on falsy/invalid", () => {
        assert.equal(Util.fromAntdColorPickerOnChange(null), null);
        assert.equal(Util.fromAntdColorPickerOnChange(aggColor({ r: 0, g: 0, b: 0, a: 2 })), null);
        assert.equal(Util.fromAntdColorPickerOnChange({}), null);
    });
});

describe("Util.removeItemFromArray", () => {
    test("removes first occurrence only and returns index", () => {
        const a = [1, 2, 3, 2];
        assert.equal(Util.removeItemFromArray(a, 2), 1);
        assert.deepEqual(a, [1, 3, 2]);
    });
    test("not found returns -1 and keeps array", () => {
        const a = [1, 2];
        assert.equal(Util.removeItemFromArray(a, 9), -1);
        assert.deepEqual(a, [1, 2]);
    });
    test("strict equality (no coercion), objects by identity", () => {
        const o = { x: 1 };
        const a = ["1", o];
        assert.equal(Util.removeItemFromArray(a, 1), -1);
        assert.equal(Util.removeItemFromArray(a, { x: 1 }), -1);
        assert.equal(Util.removeItemFromArray(a, o), 1);
        assert.deepEqual(a, ["1"]);
    });
    test("empty array", () => {
        assert.equal(Util.removeItemFromArray([], undefined), -1);
    });
});

describe("Util.removeString", () => {
    test("removes first occurrence only", () => {
        assert.equal(Util.removeString("abcabc", "bc"), "aabc");
    });
    test("not found / empty target returns as is", () => {
        assert.equal(Util.removeString("abc", "x"), "abc");
        assert.equal(Util.removeString("abc", ""), "abc");
        assert.equal(Util.removeString("abc", null), "abc");
        assert.equal(Util.removeString("abc", undefined), "abc");
    });
    test("whole string and edges", () => {
        assert.equal(Util.removeString("abc", "abc"), "");
        assert.equal(Util.removeString("abc", "a"), "bc");
        assert.equal(Util.removeString("abc", "c"), "ab");
    });
});

describe("Util.getRootUrlString", () => {
    const saved = { href: location.href, search: location.search };
    afterEach(() => {
        location.href = saved.href;
        location.search = saved.search;
    });
    const set = (href, search = "") => {
        location.href = href;
        location.search = search;
    };

    test("dotted host: drops file name and query", () => {
        set("http://pbx.example.com/pbx/etc/operator-console/operator-console.html?a=1", "?a=1");
        assert.equal(Util.getRootUrlString(), "http://pbx.example.com/pbx/etc/operator-console");
    });
    test("dotted host with trailing slash: result has no trailing slash", () => {
        set("http://10.0.0.1:8080/pbx/oc/");
        assert.equal(Util.getRootUrlString(), "http://10.0.0.1:8080/pbx/oc");
    });
    test("result never ends with a slash for a file URL", () => {
        set("https://a.b/x/y/z.html");
        assert.equal(Util.getRootUrlString().endsWith("/"), false);
    });
    test("dotless host (localhost): file name should be dropped",
        { todo: "BUG: Util.js:180 looks for '.' before the last slash (host side), so on localhost the file name is kept (already TODO(P2) in source)" },
        () => {
            set("http://localhost/pbx/etc/operator-console/operator-console.html");
            assert.equal(Util.getRootUrlString(), "http://localhost/pbx/etc/operator-console");
        });
});

describe("Util.getHeadResposneCodeByUrl", () => {
    test("sends synchronous HEAD and returns status", () => {
        const calls = [];
        const xhr = {
            status: 0,
            open(m, u, async) { calls.push(["open", m, u, async]); },
            send() { calls.push(["send"]); this.status = 404; },
        };
        assert.equal(Util.getHeadResposneCodeByUrl("http://x/y.wav", xhr), 404);
        assert.deepEqual(calls, [["open", "HEAD", "http://x/y.wav", false], ["send"]]);
    });
});
