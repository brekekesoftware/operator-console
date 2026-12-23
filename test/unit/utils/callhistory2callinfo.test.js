import { test, describe, mock } from "node:test";
import assert from "node:assert/strict";
import CH from "../../../src/CallHistory2CallInfo";

// Column indexes as CallHistory2 derives them from getTsvHeaderString().
const HEADER_COLS = CH.getTsvHeaderString().split("\t");
const idx = (name) => HEADER_COLS.indexOf(name);
const IDX = {
    uuidColumnIndex: idx("uuid"),
    partyNumberColumnIndex: idx("partyNumber"),
    addCallMillisTimeColumnIndex: idx("addCallMillisTime"),
    endCallMillisTimeColumnIndex: idx("endCallMillisTime"),
    isIncomingColumnIndex: idx("isIncoming"),
    answeredAtColumnIndex: idx("answeredAt"),
    isTransferColumnIndex: idx("isTransfer"),
    recIdColumnIndex: idx("recId"),
    responderColumnIndex: idx("responder"),
};
const fromLine = (line, over = {}) => CH.createTryFromLineForCallHistory2({ callHistory2AsParent: null, line, ...IDX, ...over });
const quiet = (fn) => {
    const m = mock.method(console, "warn", () => {});
    try { return fn(); } finally { m.mock.restore(); }
};
const fake = (o = {}) => ({
    getCallInfoUuid: () => o.uuid ?? "u-1",
    getPartyNumber: () => o.partyNumber ?? "100",
    getResponder: () => o.responder,
    getAnsweredAt: () => o.answeredAt,
    getIsIncoming: () => o.isIncoming,
});

describe("CallHistory2CallInfo header", () => {
    test("column names in order", () => {
        assert.deepEqual(HEADER_COLS.slice(0, 9),
            ["uuid", "partyNumber", "addCallMillisTime", "endCallMillisTime", "isIncoming", "answeredAt", "isTransfer", "recId", "responder"]);
    });
    test("header has a trailing tab (one extra empty column) while value rows do not", () => {
        // Current behavior: loading warns "Unknown header value('')" once per load; data still loads.
        assert.equal(HEADER_COLS.length, 10);
        assert.equal(HEADER_COLS[9], "");
        assert.equal(new CH({ uuid: "u" }).getTsvValuesString().split("\t").length, 9);
    });
});

describe("CallHistory2CallInfo._toTsvValue / fromTsvValue", () => {
    test("null/undefined -> empty", () => {
        assert.equal(CH._toTsvValue(null), "");
        assert.equal(CH._toTsvValue(undefined), "");
    });
    test("numbers and booleans stringified", () => {
        assert.equal(CH._toTsvValue(0), "0");
        assert.equal(CH._toTsvValue(123), "123");
        assert.equal(CH._toTsvValue(false), "false");
        assert.equal(CH._toTsvValue(true), "true");
    });
    test("tab/LF/CR escaped", () => {
        assert.equal(CH._toTsvValue("a\tb\nc\rd"), "a\\tb\\nc\\rd");
    });
    test("String object handled as string", () => {
        assert.equal(CH._toTsvValue(new String("a\tb")), "a\\tb");
    });
    test("escaped value contains no raw separators", () => {
        const s = CH._toTsvValue("x\t\r\n\t\ny");
        assert.ok(!/[\t\r\n]/.test(s));
    });
    test("fromTsvValue reverses tab/LF/CR", () => {
        for (const v of ["", "plain", "a\tb", "a\r\nb", "\t\t", "名前\tテスト"]) {
            assert.equal(CH.fromTsvValue(CH._toTsvValue(v)), v, JSON.stringify(v));
        }
    });
    test("fromTsvValue passes falsy through", () => {
        assert.equal(CH.fromTsvValue(""), "");
        assert.equal(CH.fromTsvValue(undefined), undefined);
        assert.equal(CH.fromTsvValue(null), null);
    });
    test("round-trip is lossless for strings containing a backslash",
        { todo: "BUG: CallHistory2CallInfo.js:112-127 backslash itself is not escaped, so a literal '\\t' / '\\n' in a value comes back as TAB / LF" },
        () => {
            for (const v of ["C:\\temp", "a\\tb", "x\\ny", "\\\\"]) {
                assert.equal(CH.fromTsvValue(CH._toTsvValue(v)), v, JSON.stringify(v));
            }
        });
});

describe("CallHistory2CallInfo constructor", () => {
    test("from a call info: copies uuid, party number, responder; sets add time", () => {
        const before = Date.now();
        const c = new CH({ callInfo: fake({ uuid: "U", partyNumber: "200", responder: "op1" }), isIncoming: true, isTransfer: false });
        assert.equal(c.getCallInfoUuid(), "U");
        assert.equal(c.getPartyNumber(), "200");
        assert.equal(c.getResponder(), "op1");
        assert.ok(c.getAddCallMillisTime() >= before && c.getAddCallMillisTime() <= Date.now());
        assert.equal(c.getIsIncoming(), true);
        assert.equal(c.getIsTransfer(), false);
        assert.equal(c.getEndCallMillisTime(), undefined);
        assert.equal(c.getAnsweredAt(), undefined);
        assert.equal(c.getRecId(), undefined);
    });
    test("from log options", () => {
        const c = new CH({ uuid: "U", partyNumber: "1", addCallMillisTime: 10, answeredAt: 20, endCallMillisTime: 30, recId: "r", responder: "p", isIncoming: false, isTransfer: true });
        assert.equal(c.getCallInfoUuid(), "U");
        assert.equal(c.getAddCallMillisTime(), 10);
        assert.equal(c.getAnsweredAt(), 20);
        assert.equal(c.getEndCallMillisTime(), 30);
        assert.equal(c.getRecId(), "r");
        assert.equal(c.getResponder(), "p");
        assert.equal(c.getIsIncoming(), false);
        assert.equal(c.getIsTransfer(), true);
    });
});

describe("CallHistory2CallInfo update/remove", () => {
    test("update copies answeredAt, isIncoming, responder", () => {
        const c = new CH({ callInfo: fake(), isIncoming: false });
        c.onUpdateCallInfoForCallHistory2CallInfo(null, fake({ answeredAt: 99, isIncoming: true, responder: "r2" }));
        assert.equal(c.getAnsweredAt(), 99);
        assert.equal(c.getIsIncoming(), true);
        assert.equal(c.getResponder(), "r2");
    });
    test("remove sets end time and recId from notify event", () => {
        const c = new CH({ callInfo: fake() });
        const before = Date.now();
        c.onRemoveCallInfoForCallHistory2CallInfo(null, fake({ responder: "z" }), { rec: "REC1" });
        assert.ok(c.getEndCallMillisTime() >= before);
        assert.equal(c.getRecId(), "REC1");
        assert.equal(c.getResponder(), "z");
    });
    test("remove without event keeps recId", () => {
        const c = new CH({ uuid: "u", recId: "old" });
        c.onRemoveCallInfoForCallHistory2CallInfo(null, fake());
        assert.equal(c.getRecId(), "old");
    });
});

describe("CallHistory2CallInfo.getTsvValuesString", () => {
    test("column order and empty cells", () => {
        const c = new CH({ uuid: "U", partyNumber: "1", addCallMillisTime: 10, isIncoming: true });
        assert.equal(c.getTsvValuesString(), "U\t1\t10\t\ttrue\t\tfalse\t\t");
    });
    test("isTransfer written as strict-true boolean", () => {
        assert.equal(new CH({ uuid: "U", isTransfer: "yes" }).getTsvValuesString().split("\t")[IDX.isTransferColumnIndex], "false");
        assert.equal(new CH({ uuid: "U", isTransfer: true }).getTsvValuesString().split("\t")[IDX.isTransferColumnIndex], "true");
    });
    test("values with separators stay on one line in one cell", () => {
        const c = new CH({ uuid: "U", partyNumber: "a\tb", responder: "x\r\ny", addCallMillisTime: 1 });
        const s = c.getTsvValuesString();
        assert.ok(!/[\r\n]/.test(s));
        assert.equal(s.split("\t").length, 9);
    });
});

describe("CallHistory2CallInfo.createTryFromLineForCallHistory2", () => {
    test("full round-trip via getTsvValuesString", () => {
        const src = new CH({ uuid: "U\t1", partyNumber: "+81 3\n", addCallMillisTime: 1700000000000, endCallMillisTime: 1700000005000, answeredAt: 1700000001000, isIncoming: true, isTransfer: true, recId: "R9", responder: "op\tA" });
        const c = fromLine(src.getTsvValuesString());
        assert.equal(c.getCallInfoUuid(), "U\t1");
        assert.equal(c.getPartyNumber(), "+81 3\n");
        assert.equal(c.getAddCallMillisTime(), 1700000000000);
        assert.equal(c.getEndCallMillisTime(), 1700000005000);
        assert.equal(c.getAnsweredAt(), 1700000001000);
        assert.equal(c.getIsIncoming(), true);
        assert.equal(c.getIsTransfer(), true);
        assert.equal(c.getRecId(), "R9");
        assert.equal(c.getResponder(), "op\tA");
        assert.equal(c.getTsvValuesString(), src.getTsvValuesString());
    });
    test("empty optional cells become null (not answered, not ended)", () => {
        const c = fromLine("U\t1\t10\t\t\t\t\t\t");
        assert.equal(c.getEndCallMillisTime(), null);
        assert.equal(c.getAnsweredAt(), null);
        assert.equal(c.getIsIncoming(), null);
        assert.equal(c.getIsTransfer(), null);
        assert.equal(c.getRecId(), "");
        assert.equal(c.getResponder(), "");
    });
    test("trailing CR stripped", () => {
        const c = fromLine("U\t1\t10\t20\ttrue\t\tfalse\tR\tP\r");
        assert.equal(c.getResponder(), "P");
        assert.equal(c.getEndCallMillisTime(), 20);
    });
    test("booleans: true/1/TRUE, false/0, other -> null", () => {
        const b = (v) => fromLine(`U\t1\t10\t\t${v}\t\t${v}\t\t`);
        for (const v of ["true", "TRUE", "1"]) {
            assert.equal(b(v).getIsIncoming(), true, v);
            assert.equal(b(v).getIsTransfer(), true, v);
        }
        for (const v of ["false", "False", "0"]) {
            assert.equal(b(v).getIsIncoming(), false, v);
            assert.equal(b(v).getIsTransfer(), false, v);
        }
        for (const v of ["yes", "2", ""]) {
            assert.equal(b(v).getIsIncoming(), null, v);
        }
    });
    test("empty line -> null", () => {
        assert.equal(fromLine(""), null);
    });
    test("missing addCallMillisTime cell (short row) -> null", () => {
        assert.equal(quiet(() => fromLine("U\t1")), null);
    });
    test("uuid index beyond row -> null", () => {
        assert.equal(quiet(() => fromLine("U", { uuidColumnIndex: 3 })), null);
    });
    test("columns can be in any order (header-driven)", () => {
        const c = fromLine("10\tU", { uuidColumnIndex: 1, addCallMillisTimeColumnIndex: 0, partyNumberColumnIndex: 5,
            endCallMillisTimeColumnIndex: 5, isIncomingColumnIndex: 5, answeredAtColumnIndex: 5,
            isTransferColumnIndex: -1, recIdColumnIndex: -1, responderColumnIndex: -1 });
        assert.equal(c.getCallInfoUuid(), "U");
        assert.equal(c.getAddCallMillisTime(), 10);
        assert.equal(c.getPartyNumber(), null);
        assert.equal(c.getIsTransfer(), null);
        assert.equal(c.getRecId(), null);
        assert.equal(c.getResponder(), null);
    });
    test("non-integer isTransfer/recId/responder indexes are ignored", () => {
        const c = fromLine("U\t1\t10\t\t\t\ttrue\tR\tP", { isTransferColumnIndex: undefined, recIdColumnIndex: "7", responderColumnIndex: 1.5 });
        assert.equal(c.getIsTransfer(), null);
        assert.equal(c.getRecId(), null);
        assert.equal(c.getResponder(), null);
    });
    test("numeric cells parse leading digits (parseInt)", () => {
        assert.equal(fromLine("U\t1\t10ms\t\t\t\t\t\t").getAddCallMillisTime(), 10);
    });
    test("invalid addCallMillisTime rejects the row",
        { todo: "BUG: CallHistory2CallInfo.js:180-185 parseInt never throws, so the catch is dead and 'abc' is kept as NaN instead of returning null" },
        () => {
            assert.equal(quiet(() => fromLine("U\t1\tabc\t\t\t\t\t\t")), null);
        });
    test("invalid endCallMillisTime / answeredAt become null, not NaN",
        { todo: "BUG: CallHistory2CallInfo.js:199-203,232-236 same dead parseInt catch; NaN is stored" },
        () => {
            const c = quiet(() => fromLine("U\t1\t10\txx\t\tyy\t\t\t"));
            assert.equal(c.getEndCallMillisTime(), null);
            assert.equal(c.getAnsweredAt(), null);
        });
    test("column absent from header (index -1) is treated as missing, no throw",
        { todo: "BUG(latent): CallHistory2CallInfo.js:191-243 index -1 passes the 'length <= index' check; valueColumns[-1] is undefined -> .trim()/.toLowerCase() TypeError (addCallMillisTime becomes NaN)" },
        () => {
            const absent = { endCallMillisTimeColumnIndex: -1, isIncomingColumnIndex: -1, answeredAtColumnIndex: -1, isTransferColumnIndex: -1, recIdColumnIndex: -1, responderColumnIndex: -1 };
            assert.equal(quiet(() => fromLine("U\t1", { ...absent, addCallMillisTimeColumnIndex: -1 })), null);
            const c = quiet(() => fromLine("U\t1\t10", absent));
            assert.equal(c.getEndCallMillisTime(), null);
            assert.equal(c.getIsIncoming(), null);
            assert.equal(c.getAnsweredAt(), null);
        });
    test("row shorter than header (isTransfer cell missing) does not throw",
        { todo: "BUG(latent): CallHistory2CallInfo.js:245-256 no length check before valueColumns[isTransferColumnIndex].toLowerCase() -> TypeError" },
        () => {
            const c = quiet(() => fromLine("U\t1\t10\t20\ttrue\t30"));
            assert.equal(c.getIsTransfer(), null);
            assert.equal(c.getRecId(), null);
        });
});
