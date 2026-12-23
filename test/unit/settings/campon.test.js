import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Campon from "../../../src/Campon";
import Notification from "antd/lib/notification";

const BUSY = { callStatus: { t9: "talking" } };

function makeCall(dst, talkerId = "tk1") {
    return {
        camponDstExtensionId: dst,
        _transferring: false,
        hangups: 0,
        getPbxTalkerId: () => talkerId,
        setIsTransferring(b) { this._transferring = b; },
        getIsTransferring() { return this._transferring; },
        hangup() { this.hangups++; },
    };
}

function makeOc(extensionsStatus = {}) {
    const oc = {
        state: { extensionsStatus },
        transfers: [],
        states: [],
        callInfosByTalker: {},
        transferResult: "success",
        transferCallCore(ext, mode, callInfo, tenant, cb) {
            oc.transfers.push({ ext, mode, callInfo, tenant });
            cb(oc, oc.transferResult);
        },
        setState(s) { oc.states.push(s); },
        getPhoneClient: () => ({ getCallInfos: () => ({ getCallInfoWhereTalkerIdEqual: (id) => oc.callInfosByTalker[id] }) }),
        getOperatorConsoleAsParent: () => oc,
    };
    return oc;
}

beforeEach(() => Notification.reset());

test("default timeout is 1 hour", () => {
    assert.equal(Campon.getDefaultCamponTimeoutMilliSeconds(), 3600000);
});

test("idle target: transfers at once (attended) and does not queue", () => {
    const oc = makeOc({});
    const c = new Campon(oc);
    const call = makeCall("201");
    const queued = c.tryStartCamponOrTransfer(call, false, 1000, "title");
    assert.equal(queued, false);
    assert.equal(oc.transfers.length, 1);
    assert.equal(oc.transfers[0].ext, "201");
    assert.equal(oc.transfers[0].mode, "attended");
    assert.equal(call.getIsTransferring(), true);
    assert.deepEqual(c._WaitCamponObjects, {});
});

test("idle target, blind: transfers blind and hangs up the found call", () => {
    const oc = makeOc({});
    const call = makeCall("201", "tkA");
    oc.callInfosByTalker.tkA = call;
    new Campon(oc).tryStartCamponOrTransfer(call, true, 1000, "t");
    assert.equal(oc.transfers[0].mode, "blind");
    assert.equal(call.hangups, 1);
});

test("idle target, attended: does not hang up", () => {
    const oc = makeOc({});
    const call = makeCall("201", "tkA");
    oc.callInfosByTalker.tkA = call;
    new Campon(oc).tryStartCamponOrTransfer(call, false, 1000, "t");
    assert.equal(call.hangups, 0);
    assert.equal(Notification.calls.length, 0);
});

test("idle target: transfer failure shows an error", () => {
    const oc = makeOc({});
    oc.transferResult = "fail: x";
    new Campon(oc).tryStartCamponOrTransfer(makeCall("201"), false, 1000, "t");
    assert.equal(Notification.calls.length, 1);
    assert.equal(Notification.calls[0].type, "error");
    assert.equal(Notification.calls[0].message, "Failed to transfer the call");
});

test("idle target: transferred call not found afterwards shows an error", () => {
    const oc = makeOc({});
    new Campon(oc).tryStartCamponOrTransfer(makeCall("201", "gone"), false, 1000, "t");
    assert.equal(Notification.calls.length, 1);
    assert.equal(Notification.calls[0].type, "error");
});

for (const st of ["talking", "holding", "calling", "ringing"]) {
    test(`busy target (${st}): queues, no transfer`, (t) => {
        t.mock.timers.enable({ apis: ["setTimeout"] });
        const oc = makeOc({ "202": { callStatus: { x: st } } });
        const c = new Campon(oc);
        const queued = c.tryStartCamponOrTransfer(makeCall("202"), false, 1000, "t");
        assert.equal(queued, true);
        assert.equal(oc.transfers.length, 0);
        assert.equal(c._WaitCamponObjects["202"].length, 1);
    });
}

test("queued campon keeps all parameters", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const call = makeCall("202", "tkZ");
    c.tryStartCamponOrTransfer(call, true, 5000, "Title");
    const o = c._WaitCamponObjects["202"][0];
    assert.equal(o.callInfo, call);
    assert.equal(o.transferExtensionId, "202");
    assert.equal(o.transferTalkerId, "tkZ");
    assert.equal(o.isBlindTransfer, true);
    assert.equal(o.timeoutMillis, 5000);
    assert.equal(o.title, "Title");
    assert.equal(o.transferTenant, undefined);
});

test("several campons on one target are queued in order", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const a = makeCall("202", "a"), b = makeCall("202", "b");
    c.tryStartCamponOrTransfer(a, false, 1000, "A");
    c.tryStartCamponOrTransfer(b, false, 1000, "B");
    assert.deepEqual(c._WaitCamponObjects["202"].map((o) => o.callInfo), [a, b]);
});

test("timeout: removes the campon, clears camponDstExtensionId, notifies with title", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const call = makeCall("202");
    c.tryStartCamponOrTransfer(call, false, 1000, "Bob");
    t.mock.timers.tick(999);
    assert.equal(c._WaitCamponObjects["202"].length, 1);
    t.mock.timers.tick(1);
    assert.equal(c._WaitCamponObjects["202"], undefined);
    assert.equal("camponDstExtensionId" in call, false);
    assert.equal(Notification.calls.length, 1);
    assert.equal(Notification.calls[0].type, "info");
    assert.equal(Notification.calls[0].message, "Camp on Bob has timed out.");
    assert.deepEqual(oc.states.at(-1), { rerender: true });
    assert.equal(oc.transfers.length, 0);
});

test("timeout of the first of two keeps the second", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const a = makeCall("202", "a"), b = makeCall("202", "b");
    c.tryStartCamponOrTransfer(a, false, 1000, "A");
    c.tryStartCamponOrTransfer(b, false, 5000, "B");
    t.mock.timers.tick(1000);
    assert.deepEqual(c._WaitCamponObjects["202"].map((o) => o.callInfo), [b]);
    t.mock.timers.tick(4000);
    assert.equal(c._WaitCamponObjects["202"], undefined);
    assert.equal(Notification.calls.length, 2);
});

test("tryCancelCampOn: cancels, clears the timer and resets manual transferring", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const call = makeCall("202");
    c.tryStartCamponOrTransfer(call, false, 1000, "t");
    call.setIsTransferring(true);
    assert.equal(c.tryCancelCampOn(call), true);
    assert.equal(call.getIsTransferring(), false);
    assert.equal(c._WaitCamponObjects["202"], undefined);
    t.mock.timers.tick(2000);
    assert.equal(Notification.calls.length, 0, "timer must not fire after cancel");
});

test("tryCancelCampOn: unknown target -> false", () => {
    const c = new Campon(makeOc({}));
    assert.equal(c.tryCancelCampOn(makeCall("999")), false);
});

test("tryCancelCampOn: other call on the same target -> false, queue untouched", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const a = makeCall("202", "a");
    c.tryStartCamponOrTransfer(a, false, 1000, "A");
    assert.equal(c.tryCancelCampOn(makeCall("202", "other")), false);
    assert.equal(c._WaitCamponObjects["202"].length, 1);
});

test("tryCancelCampOn: second cancel of the same call -> false", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const a = makeCall("202");
    c.tryStartCamponOrTransfer(a, false, 1000, "A");
    assert.equal(c.tryCancelCampOn(a), true);
    // _removeCampon deleted camponDstExtensionId, so the lookup misses.
    assert.equal(c.tryCancelCampOn(a), false);
});

test("target freed: transfers the oldest waiting call (attended)", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const a = makeCall("202", "a"), b = makeCall("202", "b");
    c.tryStartCamponOrTransfer(a, false, 1000, "A");
    c.tryStartCamponOrTransfer(b, false, 1000, "B");
    c.onDeleteExtensionStatusFromExtensionsStatus(oc, "202", "t9");
    assert.equal(oc.transfers.length, 1);
    assert.equal(oc.transfers[0].callInfo, a);
    assert.equal(oc.transfers[0].mode, "attended");
    assert.equal(a.getIsTransferring(), true);
    assert.equal(a.camponDstExtensionId, null);
    assert.equal(a.hangups, 0);
    assert.deepEqual(c._WaitCamponObjects["202"].map((o) => o.callInfo), [b]);
    assert.deepEqual(oc.states.at(-1), { latestCamponCall: a });
    t.mock.timers.tick(1000);
    // a's timer was cleared, b's fires
    assert.equal(Notification.calls.length, 1);
    assert.ok(Notification.calls[0].message.includes("B"));
});

test("target freed, blind: hangs up after transfer", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    const a = makeCall("202");
    c.tryStartCamponOrTransfer(a, true, 1000, "A");
    c.onDeleteExtensionStatusFromExtensionsStatus(oc, "202", "t9");
    assert.equal(oc.transfers[0].mode, "blind");
    assert.equal(a.hangups, 1);
});

test("target freed, transfer fails: error notification, campon still removed", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    oc.transferResult = "fail";
    const c = new Campon(oc);
    const a = makeCall("202");
    c.tryStartCamponOrTransfer(a, true, 1000, "A");
    c.onDeleteExtensionStatusFromExtensionsStatus(oc, "202", "t9");
    assert.equal(Notification.calls[0].type, "error");
    assert.equal(a.hangups, 0);
    assert.equal(c._WaitCamponObjects["202"], undefined);
});

test("freed extension without campon: nothing happens", () => {
    const oc = makeOc({});
    new Campon(oc).onDeleteExtensionStatusFromExtensionsStatus(oc, "202", "t9");
    assert.equal(oc.transfers.length, 0);
});

test("logout clears every campon on every target and their timers", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY, "203": BUSY });
    const c = new Campon(oc);
    const calls = [makeCall("202", "a"), makeCall("202", "b"), makeCall("203", "c")];
    for (const k of calls) c.tryStartCamponOrTransfer(k, false, 1000, "x");
    c.onBeginLogout(oc);
    assert.deepEqual(c._WaitCamponObjects, {});
    for (const k of calls) assert.equal("camponDstExtensionId" in k, false);
    t.mock.timers.tick(5000);
    assert.equal(Notification.calls.length, 0);
});

test("server inactive clears campons; other statuses do not", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const oc = makeOc({ "202": BUSY });
    const c = new Campon(oc);
    c.tryStartCamponOrTransfer(makeCall("202"), false, 1000, "x");
    c.onPalNotifyServerstatus(oc, { status: "active" });
    assert.equal(c._WaitCamponObjects["202"].length, 1);
    c.onPalNotifyServerstatus(oc, { status: "inactive" });
    assert.deepEqual(c._WaitCamponObjects, {});
});
