import { test, describe } from "node:test";
import assert from "node:assert/strict";
import DummyCallInfo from "../../../src/DummyCallInfo";
import ACallInfo from "../../../src/ACallInfo";

describe("DummyCallInfo", () => {
    test("getters return the options", () => {
        const d = new DummyCallInfo({ partyNumber: "100", partyName: "Alice", isIncoming: true, isAnswered: false, isHolding: true, isRecording: false, isMuted: true, answeredAt: 123 });
        assert.equal(d.getPartyNumber(), "100");
        assert.equal(d.getPartyName(), "Alice");
        assert.equal(d.getIsIncoming(), true);
        assert.equal(d.getIsAnswered(), false);
        assert.equal(d.getIsHolding(), true);
        assert.equal(d.getIsRecording(), false);
        assert.equal(d.getIsMuted(), true);
        assert.equal(d.getAnsweredAt(), 123);
    });
    test("missing options -> undefined", () => {
        const d = new DummyCallInfo({});
        for (const g of ["getPartyNumber", "getPartyName", "getIsIncoming", "getIsAnswered", "getIsHolding", "getIsRecording", "getIsMuted", "getAnsweredAt"]) {
            assert.equal(d[g](), undefined, g);
        }
    });
    test("is an ACallInfo with no parent and its own uuid", () => {
        const a = new DummyCallInfo({});
        const b = new DummyCallInfo({});
        assert.ok(a instanceof ACallInfo);
        assert.equal(a._CallInfosAsParent, null);
        assert.equal(a._isTransferring, false);
        assert.equal(a.getIsDisconnected(), false);
        assert.notEqual(a._CallInfoUuid, b._CallInfoUuid);
        assert.match(a._CallInfoUuid, /^[0-9a-f-]{36}$/);
    });
    test("responder default undefined and settable", () => {
        const d = new DummyCallInfo({});
        assert.equal(d.getResponder(), undefined);
        d.setResponder("op");
        assert.equal(d.getResponder(), "op");
    });
    test("throws without options", () => {
        assert.throws(() => new DummyCallInfo());
    });
});
