import { test, describe, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import OCUtil, { BROC_BROCCALLOBJECT_CALL_STATUSES, NOTIFY_STATUS_CODES } from "../../../src/OCUtil";
import Notification from "antd/lib/notification";

describe("OCUtil.isValidDateObject", () => {
    test("valid date", () => {
        assert.equal(OCUtil.isValidDateObject(new Date()), true);
        assert.equal(OCUtil.isValidDateObject(new Date(0)), true);
    });
    test("invalid date and non-dates", () => {
        assert.equal(OCUtil.isValidDateObject(new Date("x")), false);
        for (const v of [null, undefined, 0, "2024-01-01", {}, { getTime: () => 0 }]) {
            assert.equal(OCUtil.isValidDateObject(v), false, String(v));
        }
    });
});

describe("OCUtil.getMaxDayDate (month is 1-based)", () => {
    const cases = [
        [2023, 1, 31], [2023, 2, 28], [2024, 2, 29], [1900, 2, 28], [2000, 2, 29],
        [2023, 4, 30], [2023, 6, 30], [2023, 9, 30], [2023, 11, 30], [2023, 12, 31], [2023, 7, 31], [2023, 8, 31],
    ];
    for (const [y, m, d] of cases) {
        test(`${y}-${m} -> ${d}`, () => {
            const r = OCUtil.getMaxDayDate(y, m);
            assert.equal(r.getFullYear(), y);
            assert.equal(r.getMonth(), m - 1);
            assert.equal(r.getDate(), d);
        });
    }
    test("all months of a year: next day is the 1st of the next month", () => {
        for (let m = 1; m <= 12; m++) {
            const r = OCUtil.getMaxDayDate(2025, m);
            const next = new Date(r.getFullYear(), r.getMonth(), r.getDate() + 1);
            assert.equal(next.getDate(), 1, `month ${m}`);
        }
    });
    test("time is local midnight", () => {
        const r = OCUtil.getMaxDayDate(2024, 3);
        assert.equal(r.getHours(), 0);
        assert.equal(r.getMinutes(), 0);
    });
    test("invalid year returns null", () => {
        assert.equal(OCUtil.getMaxDayDate(NaN, 1), null);
        assert.equal(OCUtil.getMaxDayDate(2024, NaN), null);
    });
    test("month out of 1..12 or not an integer returns null (used to loop forever)", () => {
        assert.equal(OCUtil.getMaxDayDate(2024, 0), null);
        assert.equal(OCUtil.getMaxDayDate(2024, 13), null);
        assert.equal(OCUtil.getMaxDayDate(2024, 1.5), null);
    });
});

describe("OCUtil.isSameDateYMD", () => {
    test("same instance / same day different time", () => {
        const d = new Date(2024, 0, 1, 1);
        assert.equal(OCUtil.isSameDateYMD(d, d), true);
        assert.equal(OCUtil.isSameDateYMD(new Date(2024, 0, 1, 0, 0), new Date(2024, 0, 1, 23, 59)), true);
    });
    test("different day/month/year", () => {
        assert.equal(OCUtil.isSameDateYMD(new Date(2024, 0, 1), new Date(2024, 0, 2)), false);
        assert.equal(OCUtil.isSameDateYMD(new Date(2024, 0, 1), new Date(2024, 1, 1)), false);
        assert.equal(OCUtil.isSameDateYMD(new Date(2024, 0, 1), new Date(2025, 0, 1)), false);
    });
    test("null === null is true (identity short-circuit)", () => {
        assert.equal(OCUtil.isSameDateYMD(null, null), true);
    });
});

describe("OCUtil.removeChar", () => {
    test("removes every occurrence", () => {
        assert.equal(OCUtil.removeChar("$a$b$$", "$"), "ab");
    });
    test("no occurrence / empty input", () => {
        assert.equal(OCUtil.removeChar("abc", "$"), "abc");
        assert.equal(OCUtil.removeChar("", "$"), "");
    });
    test("only that char", () => {
        assert.equal(OCUtil.removeChar("$$$", "$"), "");
    });
    test("empty c returns s unchanged (used to loop forever)", () => { assert.equal(OCUtil.removeChar("a$b", ""), "a$b"); });
});

describe("OCUtil.getExtensionStatusClassName / isExtensionBusy", () => {
    const st = {
        t: { callStatus: { a: "ringing", b: "talking" } },
        h: { callStatus: { a: "holding" } },
        c: { callStatus: { a: "calling" } },
        r: { callStatus: { a: "ringing" } },
        reg: { registered: true, callStatus: {} },
        idle: { callStatus: {} },
        other: { callStatus: { a: "hanging" } },
    };
    test("talking wins over others -> red", () => {
        assert.equal(OCUtil.getExtensionStatusClassName("t", st), "led-red");
        assert.equal(OCUtil.isExtensionBusy("t", st), true);
    });
    for (const id of ["h", "c", "r"]) {
        test(`${id} -> yellow / busy`, () => {
            assert.equal(OCUtil.getExtensionStatusClassName(id, st), "led-yellow");
            assert.equal(OCUtil.isExtensionBusy(id, st), true);
        });
    }
    test("registered without calls -> green", () => {
        assert.equal(OCUtil.getExtensionStatusClassName("reg", st), "led-green");
    });
    test("registered without calls counts as busy (current behavior; 'registered' is never set today)", () => {
        assert.equal(OCUtil.isExtensionBusy("reg", st), true);
    });
    test("idle / unknown status / missing -> grey, not busy", () => {
        for (const id of ["idle", "other", "nope"]) {
            assert.equal(OCUtil.getExtensionStatusClassName(id, st), "led-grey", id);
            assert.equal(OCUtil.isExtensionBusy(id, st), false, id);
        }
    });
    test("null/undefined extensionsStatus", () => {
        assert.equal(OCUtil.getExtensionStatusClassName("x", null), "led-grey");
        assert.equal(OCUtil.isExtensionBusy("x", undefined), false);
    });
    test("isExtensionBusy always returns a boolean", () => {
        for (const id of Object.keys(st).concat(["nope"])) {
            assert.equal(typeof OCUtil.isExtensionBusy(id, st), "boolean", id);
        }
    });
});

describe("OCUtil type checks", () => {
    test("isString", () => {
        assert.equal(OCUtil.isString(""), true);
        assert.equal(OCUtil.isString("a"), true);
        assert.equal(OCUtil.isString(new String("a")), false);
        assert.equal(OCUtil.isString(1), false);
        assert.equal(OCUtil.isString(null), false);
    });
    test("isBoolean", () => {
        assert.equal(OCUtil.isBoolean(true), true);
        assert.equal(OCUtil.isBoolean(false), true);
        assert.equal(OCUtil.isBoolean(0), false);
        assert.equal(OCUtil.isBoolean("true"), false);
        assert.equal(OCUtil.isBoolean(undefined), false);
    });
    test("isNumber (finite numbers only)", () => {
        assert.equal(OCUtil.isNumber(0), true);
        assert.equal(OCUtil.isNumber(-1.5), true);
        assert.equal(OCUtil.isNumber(NaN), false);
        assert.equal(OCUtil.isNumber(Infinity), false);
        assert.equal(OCUtil.isNumber("1"), false);
        assert.equal(OCUtil.isNumber(null), false);
    });
    test("isObject", () => {
        assert.equal(OCUtil.isObject({}), true);
        assert.equal(OCUtil.isObject([]), true);
        assert.equal(OCUtil.isObject(null), false);
        assert.equal(OCUtil.isObject(() => {}), false);
        assert.equal(OCUtil.isObject("s"), false);
    });
});

describe("OCUtil.logErrorWithNotification", () => {
    beforeEach(() => {
        Notification.reset();
    });
    const withConsole = (fn) => {
        const m = mock.method(console, "error", () => {});
        try { fn(m); } finally { m.mock.restore(); }
    };

    test("message only: console + notification with default duration 0", () => {
        withConsole((m) => {
            OCUtil.logErrorWithNotification("c", "n");
            assert.deepEqual(m.mock.calls[0].arguments, ["c"]);
        });
        assert.deepEqual(Notification.calls, [{ type: "error", message: "n", duration: 0 }]);
    });
    test("no notification message -> no notification", () => {
        withConsole(() => OCUtil.logErrorWithNotification("c"));
        assert.equal(Notification.calls.length, 0);
    });
    test("Error object: appended with toString after CRLF", () => {
        withConsole((m) => {
            OCUtil.logErrorWithNotification("c", "n", new Error("boom"), 5);
            assert.equal(m.mock.calls[0].arguments[0], "c");
        });
        assert.deepEqual(Notification.calls, [{ type: "error", message: "n\r\nError: boom", duration: 5 }]);
    });
    test("plain object: appended as JSON", () => {
        withConsole(() => OCUtil.logErrorWithNotification("c", "n", { a: 1 }));
        assert.equal(Notification.calls[0].message, 'n\r\n{"a":1}');
    });
    test("circular object does not throw", () => {
        const o = {};
        o.self = o;
        withConsole(() => OCUtil.logErrorWithNotification("c", "n", o));
        assert.equal(Notification.calls.length, 1);
        assert.ok(Notification.calls[0].message.startsWith("n\r\n"));
    });
    test("empty console message with error: nothing on console", () => {
        withConsole((m) => {
            OCUtil.logErrorWithNotification("", null, new Error("e"));
            assert.equal(m.mock.callCount(), 0);
        });
    });
    test("null console message with error: logs the error only", () => {
        const e = new Error("e");
        withConsole((m) => {
            OCUtil.logErrorWithNotification(null, null, e);
            assert.deepEqual(m.mock.calls[0].arguments, [e]);
        });
    });
});

describe("OCUtil.logWarningWithNotification", () => {
    beforeEach(() => Notification.reset());
    test("console.warn and an (error-styled) notification", () => {
        const m = mock.method(console, "warn", () => {});
        try {
            OCUtil.logWarningWithNotification("c", "n", new Error("x"), 3);
            assert.equal(m.mock.calls[0].arguments[0], "c");
        } finally { m.mock.restore(); }
        assert.equal(Notification.calls.length, 1);
        assert.equal(Notification.calls[0].message, "n\r\nError: x");
        assert.equal(Notification.calls[0].duration, 3);
        // Current behavior: warnings are shown with Notification.error.
        assert.equal(Notification.calls[0].type, "error");
    });
    test("no notification message -> none", () => {
        const m = mock.method(console, "warn", () => {});
        try { OCUtil.logWarningWithNotification("c"); } finally { m.mock.restore(); }
        assert.equal(Notification.calls.length, 0);
    });
});

describe("OCUtil.indexOfArrayFromExtensions", () => {
    test("found / not found / skips holes", () => {
        const exts = [null, { id: "1" }, undefined, { id: "2" }];
        assert.equal(OCUtil.indexOfArrayFromExtensions(exts, "2"), 3);
        assert.equal(OCUtil.indexOfArrayFromExtensions(exts, "9"), -1);
    });
    test("strict equality on id", () => {
        assert.equal(OCUtil.indexOfArrayFromExtensions([{ id: "1" }], 1), -1);
    });
    test("first match on duplicates", () => {
        assert.equal(OCUtil.indexOfArrayFromExtensions([{ id: "a" }, { id: "a" }], "a"), 0);
    });
    test("null/undefined/empty", () => {
        assert.equal(OCUtil.indexOfArrayFromExtensions(null, "1"), -1);
        assert.equal(OCUtil.indexOfArrayFromExtensions(undefined, "1"), -1);
        assert.equal(OCUtil.indexOfArrayFromExtensions([], "1"), -1);
    });
});

describe("OCUtil.getCallStatusFromWebphoneCallObject", () => {
    const S = BROC_BROCCALLOBJECT_CALL_STATUSES;
    test("priority holding > answered > incoming > calling", () => {
        assert.equal(OCUtil.getCallStatusFromWebphoneCallObject({ holding: true, answered: true, incoming: true }), S.holding);
        assert.equal(OCUtil.getCallStatusFromWebphoneCallObject({ answered: true, incoming: true }), S.talking);
        assert.equal(OCUtil.getCallStatusFromWebphoneCallObject({ incoming: true }), S.incoming);
        assert.equal(OCUtil.getCallStatusFromWebphoneCallObject({}), S.calling);
    });
    test("only strict true counts", () => {
        assert.equal(OCUtil.getCallStatusFromWebphoneCallObject({ holding: "true", answered: 1 }), S.calling);
    });
});

describe("OCUtil.getUrlStringFromPathOrUrl", () => {
    test("absolute URL passes through", () => {
        assert.equal(OCUtil.getUrlStringFromPathOrUrl("https://h/a.wav", "http://r"), "https://h/a.wav");
        assert.equal(OCUtil.getUrlStringFromPathOrUrl("blob:http://h/uuid", "http://r"), "blob:http://h/uuid");
    });
    test("relative path joined with exactly one slash", () => {
        assert.equal(OCUtil.getUrlStringFromPathOrUrl("a/b.wav", "http://r/x"), "http://r/x/a/b.wav");
        assert.equal(OCUtil.getUrlStringFromPathOrUrl("a.wav", "http://r/x/"), "http://r/x/a.wav");
        assert.equal(OCUtil.getUrlStringFromPathOrUrl("/a.wav", "http://r/x"), "http://r/x/a.wav");
    });
    test("both slashes: kept as double slash (current behavior)", () => {
        assert.equal(OCUtil.getUrlStringFromPathOrUrl("/a.wav", "http://r/x/"), "http://r/x//a.wav");
    });
    test("empty root / empty path", () => {
        assert.equal(OCUtil.getUrlStringFromPathOrUrl("a.wav", ""), "/a.wav");
        assert.equal(OCUtil.getUrlStringFromPathOrUrl("", "http://r"), "http://r/");
    });
});

describe("OCUtil constants", () => {
    test("NOTIFY_STATUS_CODES is frozen and has the PBX codes", () => {
        assert.ok(Object.isFrozen(NOTIFY_STATUS_CODES));
        assert.equal(NOTIFY_STATUS_CODES.DISCONNECT, -1);
        assert.equal(NOTIFY_STATUS_CODES.HOLD, 35);
        assert.equal(NOTIFY_STATUS_CODES.UNHOLD, 36);
    });
    test("call statuses are distinct", () => {
        const v = Object.values(BROC_BROCCALLOBJECT_CALL_STATUSES);
        assert.equal(new Set(v).size, v.length);
    });
});
