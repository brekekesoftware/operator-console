// ACallInfo / ACallInfos: abstract behaviour, list bookkeeping and current index.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import ACallInfo from "../../../src/ACallInfo";
import ACallInfos from "../../../src/ACallInfos";
import { makeFakeOC } from "./fakes";

class TCallInfo extends ACallInfo {
    constructor(parent, o) {
        super(parent);
        this.o = { holding: false, answered: false, incoming: false, ...o };
    }
    getCallId() { return this.o.id; }
    getPbxRoomId() { return this.o.room; }
    getPbxTalkerId() { return this.o.talker; }
    getIsHolding() { return this.o.holding; }
    getIsAnswered() { return this.o.answered; }
    getIsIncoming() { return this.o.incoming; }
    getPartyNumber() { return this.o.number; }
}

class TCallInfos extends ACallInfos {
    constructor(options) {
        super(options);
        this.arr = [];
        this.obj = {};
        this.cur = -1;
    }
    _getCallInfoObjects() { return this.obj; }
    getCallInfoArray() { return this.arr; }
    getCurrentCallIndex() { return this.cur; }
    setCurrentCallIndexByOperatorConsole(i) { this.cur = i; }
    add(o) {
        const ci = new TCallInfo(this, o);
        this.arr.push(ci);
        this.obj[o.id] = ci;
        this.onAddCallInfoByCallInfosSubclass(this, ci);
        return ci;
    }
}

function setup() {
    let infos;
    const oc = makeFakeOC(() => infos);
    const pc = { getOperatorConsoleAsParent: () => oc };
    infos = new TCallInfos({ phoneClient: pc });
    return { infos, oc, pc };
}

describe("ACallInfo", () => {
    test("abstract methods throw Not implemented", () => {
        const ci = new ACallInfo(null);
        for (const m of ["getWasIncoming", "hangupWithUnhold", "hangup", "conference", "getPbxRoomId", "getPbxTalkerId",
            "getIsIncoming", "getIsAnswered", "getPartyNumber", "getPartyName", "getCallId", "answerCall", "getAnsweredAt",
            "getIsHolding", "getIsLocalVideoEnabled", "getIsRemoteVideoEnabled", "getIsRecording", "getIsMuted",
            "setHolding", "toggleHoldWithCheck", "toggleMutedAsync", "toggleRecordingAsync", "addOnHoldFunction",
            "removeOnHoldFunction", "toggleVideo"]) {
            assert.throws(() => ci[m](), /Not implemented/, m);
        }
    });

    test("initial flags", () => {
        const ci = new ACallInfo(null);
        assert.equal(ci.getIsTransferring(), false);
        assert.equal(ci.getIsHangupSelf(), false);
        assert.equal(ci.getIsDisconnected(), false);
        assert.equal(ci.getResponder(), undefined);
    });

    test("each call info gets a distinct uuid", () => {
        const a = new ACallInfo(null), b = new ACallInfo(null);
        assert.match(a.getCallInfoUuid(), /^[0-9a-f-]{36}$/);
        assert.notEqual(a.getCallInfoUuid(), b.getCallInfoUuid());
    });

    test("transferring and responder setters", () => {
        const ci = new ACallInfo(null);
        ci.setIsTransferring(true);
        assert.equal(ci.getIsTransferring(), true);
        ci.setIsTransferring(false);
        assert.equal(ci.getIsTransferring(), false);
        ci.setResponder("777");
        assert.equal(ci.getResponder(), "777");
    });

    test("setIsDisconnectedToTrue twice keeps true (second call only logs)", () => {
        const ci = new ACallInfo(null);
        const orig = console.error;
        let logged = 0;
        console.error = () => { logged++; };
        try {
            ci.setIsDisconnectedToTrue();
            ci.setIsDisconnectedToTrue();
        } finally { console.error = orig; }
        assert.equal(ci.getIsDisconnected(), true);
        assert.equal(logged, 1);
    });

    test("getCallStatus priority: holding > talking > incoming > calling", () => {
        const S = ACallInfo.CALL_STATUSES;
        const st = (o) => new TCallInfo(null, o).getCallStatus();
        assert.equal(st({}), S.calling);
        assert.equal(st({ incoming: true }), S.incoming);
        assert.equal(st({ incoming: true, answered: true }), S.talking);
        assert.equal(st({ answered: true }), S.talking);
        assert.equal(st({ holding: true }), S.holding);
        assert.equal(st({ holding: true, answered: true, incoming: true }), S.holding);
    });

    test("getCallStatus treats truthy non-boolean as false (=== true)", () => {
        const S = ACallInfo.CALL_STATUSES;
        assert.equal(new TCallInfo(null, { holding: 1, answered: "true", incoming: 1 }).getCallStatus(), S.calling);
    });

    test("CALL_STATUSES values", () => {
        assert.deepEqual({ ...ACallInfo.CALL_STATUSES }, { talking: 1, holding: 2, calling: 3, incoming: 4 });
    });
});

describe("ACallInfos lookups", () => {
    function filled() {
        const s = setup();
        s.a = s.infos.add({ id: "a", room: "r1", talker: "t1", incoming: true });
        s.b = s.infos.add({ id: "b", room: "r2", talker: "t2", incoming: true });
        s.c = s.infos.add({ id: "c", room: "r2", talker: "t3", incoming: true });
        return s;
    }

    test("count / at / index lookups", () => {
        const { infos, a, b, c } = filled();
        assert.equal(infos.getCallInfoCount(), 3);
        assert.equal(infos.getCallInfoAt(1), b);
        assert.equal(infos.getCallInfoAt(5), undefined);
        assert.equal(infos.getCallIndexByCallId("c"), 2);
        assert.equal(infos.getCallIndexByCallId("zz"), -1);
        assert.equal(infos.getCallIndexWhereCallIdEqual("b"), 1);
        assert.equal(infos.getCallIndexWhereCallIdEqual("zz"), -1);
        assert.equal(infos.getCallInfoIndexByCallInfo(c), 2);
        assert.equal(infos.getCallInfoIndexByCallInfo({}), -1);
        assert.equal(infos._getCallInfoIndexByTalkerId("t2"), 1);
        assert.equal(infos._getCallInfoIndexByTalkerId("nope"), -1);
        assert.equal(infos._getCallInfoByCallId("a"), a);
        assert.equal(infos._getCallInfoByCallId("nope"), undefined);
    });

    test("getCallIdByIndex bounds", () => {
        const { infos } = filled();
        assert.equal(infos.getCallIdByIndex(0), "a");
        assert.equal(infos.getCallIdByIndex(2), "c");
        assert.equal(infos.getCallIdByIndex(3), null);
        assert.equal(infos.getCallIdByIndex(-1), null);
    });

    test("getCallInfoWherePbxRoomIdEqual returns the first match / undefined", () => {
        const { infos, b } = filled();
        assert.equal(infos.getCallInfoWherePbxRoomIdEqual("r2"), b);
        assert.equal(infos.getCallInfoWherePbxRoomIdEqual("r9"), undefined);
        assert.equal(infos.getCallInfoWherePbxRoomIdEqual(undefined), undefined);
    });

    test("getCallInfoWhereTalkerIdEqual", () => {
        const { infos, c } = filled();
        assert.equal(infos.getCallInfoWhereTalkerIdEqual("t3"), c);
        assert.equal(infos.getCallInfoWhereTalkerIdEqual("t9"), undefined);
    });

    test("talker id match is strict (string vs number)", () => {
        const { infos } = filled();
        assert.equal(infos.getCallInfoWhereTalkerIdEqual(1), undefined);
    });

    test("current call info / id", () => {
        const { infos, b } = filled();
        infos.setCurrentCallIndexByOperatorConsole(1);
        assert.equal(infos.getCurrentCallInfo(), b);
        assert.equal(infos.getCurrentCallId(), "b");
        assert.equal(infos.isCurrentCallByCallId("b"), true);
        assert.equal(infos.isCurrentCallByCallId("a"), false);
        infos.setCurrentCallIndexByOperatorConsole(-1);
        assert.equal(infos.getCurrentCallInfo(), null);
        assert.equal(infos.getCurrentCallId(), null);
    });

    test("empty list", () => {
        const { infos } = setup();
        assert.equal(infos.getCallInfoCount(), 0);
        assert.equal(infos.getCurrentCallInfo(), null);
        assert.equal(infos.getCallIdByIndex(0), null);
        assert.equal(infos.getCallInfoWherePbxRoomIdEqual("r1"), undefined);
    });
});

describe("ACallInfos add", () => {
    test("first incoming call becomes current (index 0)", () => {
        const { infos, oc } = setup();
        const a = infos.add({ id: "a", incoming: true });
        assert.equal(infos.getCurrentCallIndex(), 0);
        const add = oc.named("onAddCallInfoByCallInfos");
        assert.equal(add.length, 1);
        assert.equal(add[0].args[0], infos);
        assert.equal(add[0].args[1], a);
    });

    test("second incoming call does not steal current", () => {
        const { infos } = setup();
        infos.add({ id: "a", incoming: true });
        infos.add({ id: "b", incoming: true });
        assert.equal(infos.getCurrentCallIndex(), 0);
    });

    test("outgoing (calling) call becomes current", () => {
        const { infos } = setup();
        infos.add({ id: "a", incoming: true });
        infos.add({ id: "b", incoming: true });
        infos.add({ id: "c" });
        assert.equal(infos.getCurrentCallIndex(), 2);
        assert.equal(infos.getCurrentCallId(), "c");
    });

    test("answered call added does not become current if another is current", () => {
        const { infos } = setup();
        infos.add({ id: "a", incoming: true });
        infos.add({ id: "b", answered: true });
        assert.equal(infos.getCurrentCallIndex(), 0);
    });

    test("current -1 with existing calls: the next add resets current to 0", () => {
        const { infos } = setup();
        infos.add({ id: "a", incoming: true });
        infos.add({ id: "b", incoming: true });
        infos.setCurrentCallIndexByOperatorConsole(-1);
        infos.add({ id: "c", incoming: true });
        assert.equal(infos.getCurrentCallIndex(), 0);
    });
});

describe("ACallInfos onEndCallByPhoneClient", () => {
    function three(current) {
        const s = setup();
        s.a = s.infos.add({ id: "a", incoming: true });
        s.b = s.infos.add({ id: "b", incoming: true });
        s.c = s.infos.add({ id: "c", incoming: true });
        s.infos.setCurrentCallIndexByOperatorConsole(current);
        s.oc.clear();
        return s;
    }
    const ids = (infos) => infos.getCallInfoArray().map((c) => c.getCallId());

    test("unknown call id: nothing happens", () => {
        const { infos, oc } = three(1);
        infos.onEndCallByPhoneClient("zz");
        assert.deepEqual(ids(infos), ["a", "b", "c"]);
        assert.equal(infos.getCurrentCallIndex(), 1);
        assert.equal(oc.calls.length, 0);
    });

    test("remove before current: current shifts down", () => {
        const { infos } = three(2);
        infos.onEndCallByPhoneClient("a");
        assert.deepEqual(ids(infos), ["b", "c"]);
        assert.equal(infos.getCurrentCallId(), "c");
        assert.equal(infos.getCurrentCallIndex(), 1);
    });

    test("remove after current: current unchanged", () => {
        const { infos } = three(0);
        infos.onEndCallByPhoneClient("c");
        assert.deepEqual(ids(infos), ["a", "b"]);
        assert.equal(infos.getCurrentCallId(), "a");
    });

    test("remove current (others remain): current goes to 0", () => {
        const { infos } = three(1);
        infos.onEndCallByPhoneClient("b");
        assert.deepEqual(ids(infos), ["a", "c"]);
        assert.equal(infos.getCurrentCallIndex(), 0);
    });

    test("remove current last element (others remain): current goes to 0", () => {
        const { infos } = three(2);
        infos.onEndCallByPhoneClient("c");
        assert.equal(infos.getCurrentCallIndex(), 0);
        assert.equal(infos.getCurrentCallId(), "a");
    });

    test("remove the only call: current -1", () => {
        const { infos } = setup();
        infos.add({ id: "a", incoming: true });
        infos.onEndCallByPhoneClient("a");
        assert.equal(infos.getCallInfoCount(), 0);
        assert.equal(infos.getCurrentCallIndex(), -1);
        assert.equal(infos.getCurrentCallInfo(), null);
    });

    test("no current call: removing keeps -1", () => {
        const { infos } = three(-1);
        infos.onEndCallByPhoneClient("b");
        assert.equal(infos.getCurrentCallIndex(), -1);
    });

    test("removed call is marked disconnected, removed from map, and reported with the event", () => {
        const { infos, oc, b } = three(0);
        const ev = { status: "-1" };
        infos.onEndCallByPhoneClient("b", ev);
        assert.equal(b.getIsDisconnected(), true);
        assert.equal(infos._getCallInfoByCallId("b"), undefined);
        const rm = oc.named("onRemoveCallInfoByCallInfos");
        assert.equal(rm.length, 1);
        assert.deepEqual(rm[0].args, [infos, b, ev]);
        // setCurrentCallIndex is called before the remove notification
        assert.deepEqual(oc.names(), ["setCurrentCallIndex", "onRemoveCallInfoByCallInfos"]);
    });

    test("duplicate end for the same call: second is ignored", () => {
        const { infos, oc } = three(0);
        infos.onEndCallByPhoneClient("b");
        oc.clear();
        infos.onEndCallByPhoneClient("b");
        assert.equal(oc.calls.length, 0);
        assert.deepEqual(ids(infos), ["a", "c"]);
    });

    test("remove all one by one from the current position", () => {
        const { infos } = three(0);
        infos.onEndCallByPhoneClient("a");
        assert.equal(infos.getCurrentCallId(), "b");
        infos.onEndCallByPhoneClient("b");
        assert.equal(infos.getCurrentCallId(), "c");
        infos.onEndCallByPhoneClient("c");
        assert.equal(infos.getCurrentCallIndex(), -1);
    });
});
