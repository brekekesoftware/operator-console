// PalCallInfo: notify_status -> state mapping, and which PAL request each operation sends.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setupPal, quiet } from "./pal-setup";
import PalCallInfo from "../../../src/PalCallInfo";
import PalCallInfos from "../../../src/PalCallInfos";
import ACallInfo from "../../../src/ACallInfo";
import Notification from "antd/lib/notification";
import i18n from "../../../src/i18n";
import { statusEvent } from "./fakes";

quiet();
const S = ACallInfo.CALL_STATUSES;
const P = PalCallInfos.PAL_NOTIFY_STATUS_STATUSES;

let s;
beforeEach(() => { s = setupPal(); });

function newCall(over) {
    return new PalCallInfo(s.infos, 7, statusEvent(over));
}
// Add a call through the real path (status 0 from our phone).
function addCall(over = {}) {
    s.fire(statusEvent(over));
    return s.infos.getCallInfoWhereTalkerIdEqual(over.talker_id ?? "11");
}
const errNote = () => Notification.calls.filter((c) => c.type === "error");

describe("constructor mapping", () => {
    test("calling, role c: outgoing, not answered", () => {
        const ci = newCall({ status: "0", role: "c" });
        assert.equal(ci.getCallId(), 7);
        assert.equal(ci.getPbxRoomId(), "r1");
        assert.equal(ci.getPbxTalkerId(), "11");
        assert.equal(ci.getIsIncoming(), false);
        assert.equal(ci.getWasIncoming(), false);
        assert.equal(ci.getIsAnswered(), false);
        assert.equal(ci.getAnsweredAt(), null);
        assert.equal(ci.getIsHolding(), false);
        assert.equal(ci.getIsRecording(), false);
        assert.equal(ci.getIsMuted(), false);
        assert.equal(ci.getPartyNumber(), "200");
        assert.equal(ci.getPartyName(), "Bob");
        assert.equal(ci.getCallStatus(), S.calling);
    });

    test("calling, role other than c: incoming", () => {
        const ci = newCall({ status: "0", role: "s" });
        assert.equal(ci.getIsIncoming(), true);
        assert.equal(ci.getWasIncoming(), true);
        assert.equal(ci.getCallStatus(), S.incoming);
    });

    test("PAL 'incoming'(1) at our phone (click-to-call ring) is an outgoing call", () => {
        const ci = newCall({ status: "1", role: "s" });
        assert.equal(ci.getIsIncoming(), false);
        assert.equal(ci.getCallStatus(), S.calling);
    });

    test("missing other_number / other_display_name -> null", () => {
        const e = statusEvent();
        delete e.other_number;
        delete e.other_display_name;
        const ci = new PalCallInfo(s.infos, 1, e);
        assert.equal(ci.getPartyNumber(), null);
        assert.equal(ci.getPartyName(), null);
    });

    test("created from callSuccess(2) / answerSuccess(14): answered with time", () => {
        for (const st of ["2", "14"]) {
            const ci = newCall({ status: st, time: "123" });
            assert.equal(ci.getIsAnswered(), true, st);
            assert.equal(ci.getAnsweredAt(), "123", st);
            assert.equal(ci.getCallStatus(), S.talking, st);
        }
    });

    test("created from hold(35): holding", () => {
        const ci = newCall({ status: "35" });
        assert.equal(ci.getIsHolding(), true);
        assert.equal(ci.getCallStatus(), S.holding);
    });

    test("status as number works the same as string", () => {
        const ci = newCall({ status: 2 });
        assert.equal(ci.getIsAnswered(), true);
    });

    test("video is not supported", () => {
        const ci = newCall();
        assert.throws(() => ci.getIsLocalVideoEnabled(), /Not supported/);
        assert.throws(() => ci.getIsRemoteVideoEnabled(), /Not supported/);
        assert.throws(() => ci.toggleVideo(), /Not supported/);
    });
});

describe("onFlushPalNotifyStatusEventByPalCallInfos", () => {
    const flush = (ci, over) => ci.onFlushPalNotifyStatusEventByPalCallInfos(statusEvent(over));

    test("callSuccess with role s (we did not make the call): answered + onAnswerIncomingCallByCallInfo", () => {
        const ci = addCall({ role: "s" });
        s.oc.clear();
        flush(ci, { status: "2", role: "s", time: "55" });
        assert.equal(ci.getIsAnswered(), true);
        assert.equal(ci.getAnsweredAt(), "55");
        assert.deepEqual(s.oc.names(), ["onAnswerIncomingCallByCallInfo", "onUpdateCallInfoByCallInfo"]);
    });

    test("callSuccess with role c: not answered by this event", () => {
        const ci = addCall();
        s.oc.clear();
        flush(ci, { status: "2", role: "c" });
        assert.equal(ci.getIsAnswered(), false);
        assert.deepEqual(s.oc.names(), ["onUpdateCallInfoByCallInfo"]);
    });

    test("answerSuccess(14): answered, no incoming-answer callback", () => {
        const ci = addCall();
        s.oc.clear();
        flush(ci, { status: "14", time: "9" });
        assert.equal(ci.getIsAnswered(), true);
        assert.equal(ci.getAnsweredAt(), "9");
        assert.deepEqual(s.oc.names(), ["onUpdateCallInfoByCallInfo"]);
    });

    test("hold(35) then unhold(36)", () => {
        const ci = addCall();
        s.oc.clear();
        flush(ci, { status: "35" });
        assert.equal(ci.getIsHolding(), true);
        assert.equal(ci.getCallStatus(), S.holding);
        assert.deepEqual(s.oc.names(), ["onHoldByCallInfo", "onUpdateCallInfoByCallInfo"]);
        s.oc.clear();
        flush(ci, { status: "36" });
        assert.equal(ci.getIsHolding(), false);
        assert.deepEqual(s.oc.names(), ["onUnholdByCallInfo", "onUpdateCallInfoByCallInfo"]);
    });

    test("duplicate hold events keep holding and call hold listeners each time", () => {
        const ci = addCall();
        let n = 0;
        ci.addOnHoldFunction(() => n++);
        flush(ci, { status: "35" });
        flush(ci, { status: "35" });
        assert.equal(ci.getIsHolding(), true);
        assert.equal(n, 2);
    });

    test("hold listeners get the call info; removed listener is not called", () => {
        const ci = addCall();
        const got = [];
        const f1 = (x) => got.push(["f1", x]);
        const f2 = (x) => got.push(["f2", x]);
        ci.addOnHoldFunction(f1);
        ci.addOnHoldFunction(f2);
        assert.equal(ci.removeOnHoldFunction(f1), true);
        assert.equal(ci.removeOnHoldFunction(f1), false);
        flush(ci, { status: "35" });
        assert.deepEqual(got, [["f2", ci]]);
    });

    test("a hold listener removing itself does not skip the next listener", () => {
        const ci = addCall();
        const got = [];
        const f1 = () => { got.push("f1"); ci.removeOnHoldFunction(f1); };
        const f2 = () => got.push("f2");
        ci.addOnHoldFunction(f1);
        ci.addOnHoldFunction(f2);
        flush(ci, { status: "35" });
        flush(ci, { status: "35" });
        assert.deepEqual(got, ["f1", "f2", "f2"]);
    });

    test("unhold listeners are not hold listeners", () => {
        const ci = addCall();
        let n = 0;
        ci.addOnHoldFunction(() => n++);
        flush(ci, { status: "36" });
        assert.equal(n, 0);
    });

    test("answerCallee(16): room id replaced, answered, onAnswerCalleeByPalCallInfo", () => {
        const ci = addCall();
        s.oc.clear();
        flush(ci, { status: "16", room_id: "r9", time: "77" });
        assert.equal(ci.getPbxRoomId(), "r9");
        assert.equal(ci.getIsAnswered(), true);
        assert.equal(ci.getAnsweredAt(), "77");
        assert.deepEqual(s.oc.names(), ["onAnswerCalleeByPalCallInfo", "onUpdateCallInfoByCallInfo"]);
        assert.equal(s.infos.getCallInfoWherePbxRoomIdEqual("r9"), ci);
    });

    test("transferFail(48) clears transferring; transferResponse(47) does not", () => {
        const ci = addCall();
        ci.setIsTransferring(true);
        flush(ci, { status: "47" });
        assert.equal(ci.getIsTransferring(), true);
        flush(ci, { status: "48" });
        assert.equal(ci.getIsTransferring(), false);
    });

    test("disconnect(-1): removed, onRemove gets the event, no onUpdate", () => {
        const ci = addCall();
        s.oc.clear();
        const e = statusEvent({ status: "-1" });
        ci.onFlushPalNotifyStatusEventByPalCallInfos(e);
        assert.equal(s.infos.getCallInfoCount(), 0);
        assert.equal(ci.getIsDisconnected(), true);
        const rm = s.oc.named("onRemoveCallInfoByCallInfos");
        assert.equal(rm.length, 1);
        assert.equal(rm[0].args[2], e);
        assert.equal(s.oc.named("onUpdateCallInfoByCallInfo").length, 0);
    });

    test("other status (ringing 65, park 30): only onUpdate", () => {
        const ci = addCall();
        for (const st of ["65", "30", "12", "999"]) {
            s.oc.clear();
            flush(ci, { status: st });
            assert.deepEqual(s.oc.names(), ["onUpdateCallInfoByCallInfo"], st);
            assert.equal(ci.getIsAnswered(), false);
            assert.equal(ci.getIsHolding(), false);
        }
    });

    test("onCallSuccessByPalCallInfos: answered + onCallSuccessByPalCallInfo", () => {
        const ci = addCall();
        s.oc.clear();
        ci.onCallSuccessByPalCallInfos({ time: "5" });
        assert.equal(ci.getIsAnswered(), true);
        assert.equal(ci.getAnsweredAt(), "5");
        assert.deepEqual(s.oc.names(), ["onCallSuccessByPalCallInfo"]);
    });
});

describe("operations -> PAL requests", () => {
    test("hangup sends disconnect{tid}; isHangupSelf is set before the reply", () => {
        const ci = addCall();
        ci.hangup();
        const r = s.pal.last("disconnect");
        assert.deepEqual(r.options, { tid: "11" });
        assert.equal(ci.getIsHangupSelf(), true);
        r.ok("ok");
        assert.equal(ci.getIsHangupSelf(), true);
        assert.equal(errNote().length, 0);
    });

    test("hangup error: isHangupSelf reset, error notification", () => {
        const ci = addCall();
        ci.hangup();
        s.pal.last("disconnect").err("boom");
        assert.equal(ci.getIsHangupSelf(), false);
        const n = errNote();
        assert.equal(n.length, 1);
        assert.equal(n[0].message, i18n.t("failedToHangupCall") + "\r\nboom");
        assert.equal(n[0].duration, 0);
    });

    test("disconnect event arriving before the hangup reply still sees isHangupSelf", () => {
        const ci = addCall({ role: "s" }); // incoming, unanswered
        let seen;
        s.oc.onRemoveCallInfoByCallInfos = (infos, c) => { seen = c.getIsHangupSelf(); };
        ci.hangup();
        s.fire(statusEvent({ status: "-1", role: "s" }));
        assert.equal(seen, true);
    });

    test("hangupWithUnhold when not holding: disconnect only", () => {
        const ci = addCall();
        ci.hangupWithUnhold();
        assert.deepEqual(s.pal.requests.map((r) => r.method), ["disconnect"]);
    });

    test("hangupWithUnhold when holding: unhold{tenant,tid} then disconnect", () => {
        const ci = addCall();
        s.fire(statusEvent({ status: "35" }));
        ci.hangupWithUnhold();
        assert.deepEqual(s.pal.requests.map((r) => r.method), ["unhold"]);
        assert.deepEqual(s.pal.last("unhold").options, { tenant: "t1", tid: "11" });
        s.pal.last("unhold").ok("ok");
        assert.deepEqual(s.pal.requests.map((r) => r.method), ["unhold", "disconnect"]);
    });

    test("hangupWithUnhold: unhold reply 'failed...' -> notification, no disconnect", () => {
        const ci = addCall();
        s.fire(statusEvent({ status: "35" }));
        ci.hangupWithUnhold();
        s.pal.last("unhold").ok("failed: no such talker");
        assert.equal(s.pal.of("disconnect").length, 0);
        assert.equal(errNote()[0].message, i18n.t("failedToUnholdCall") + "\r\nfailed: no such talker");
    });

    test("hangupWithUnhold: unhold error -> notification, no disconnect", () => {
        const ci = addCall();
        s.fire(statusEvent({ status: "35" }));
        ci.hangupWithUnhold();
        s.pal.last("unhold").err("x");
        assert.equal(s.pal.of("disconnect").length, 0);
        assert.equal(errNote().length, 1);
    });

    test("setHolding(true) sends hold{tenant,tid}; state waits for the event", () => {
        const ci = addCall();
        ci.setHolding(true);
        const r = s.pal.last("hold");
        assert.deepEqual(r.options, { tenant: "t1", tid: "11" });
        r.ok("ok");
        assert.equal(ci.getIsHolding(), false);
    });

    test("setHolding(true) error -> failedToHoldCall", () => {
        const ci = addCall();
        ci.setHolding(true);
        s.pal.last("hold").err("e1");
        assert.equal(errNote()[0].message, i18n.t("failedToHoldCall") + "\r\ne1");
    });

    test("setHolding(false) sends unhold; 'failed' reply and error notify", () => {
        const ci = addCall();
        ci.setHolding(false);
        assert.deepEqual(s.pal.last("unhold").options, { tenant: "t1", tid: "11" });
        s.pal.last("unhold").ok("ok");
        assert.equal(errNote().length, 0);
        s.pal.last("unhold").ok("failed");
        s.pal.last("unhold").err("e");
        assert.equal(errNote().length, 2);
    });

    test("toggleHoldWithCheck picks hold / unhold by current state", () => {
        const ci = addCall();
        ci.toggleHoldWithCheck();
        assert.equal(s.pal.last().method, "hold");
        s.fire(statusEvent({ status: "35" }));
        ci.toggleHoldWithCheck();
        assert.equal(s.pal.last().method, "unhold");
        s.pal.last().err("x");
        assert.equal(errNote()[0].message.startsWith(i18n.t("failedToUnholdCall")), true);
    });

    test("toggleHoldWithCheck hold error -> failedToHoldCall", () => {
        const ci = addCall();
        ci.toggleHoldWithCheck();
        s.pal.last("hold").err("x");
        assert.equal(errNote()[0].message.startsWith(i18n.t("failedToHoldCall")), true);
    });

    test("answerCall sends remoteControl{tenant,talker_id,action:talk}; ok -> onAnsweredCallByPalCallInfo", () => {
        const ci = addCall({ role: "s" });
        ci.answerCall();
        const r = s.pal.last("remoteControl");
        assert.deepEqual(r.options, { tenant: "t1", talker_id: "11", action: "talk" });
        r.ok(undefined);
        const a = s.app.named("onAnsweredCallByPalCallInfo");
        assert.equal(a.length, 1);
        assert.equal(a[0].args[0], ci);
        assert.equal(errNote().length, 0);
    });

    test("answerCall 'failed' reply -> notification", () => {
        const ci = addCall({ role: "s" });
        ci.answerCall();
        s.pal.last("remoteControl").ok("failed");
        assert.equal(errNote()[0].message, i18n.t("failedToAnswerCall") + "\r\nfailed");
    });

    test("answerCall error -> notification, no answered callback", () => {
        const ci = addCall({ role: "s" });
        ci.answerCall();
        s.pal.last("remoteControl").err("e");
        assert.equal(errNote().length, 1);
        assert.equal(s.app.named("onAnsweredCallByPalCallInfo").length, 0);
    });

    test("conference: ok clears transferring", () => {
        const ci = addCall();
        ci.setIsTransferring(true);
        ci.conference();
        assert.deepEqual(s.pal.last("conference").options, { tenant: "t1", talker_id: "11", action: "talk" });
        s.pal.last("conference").ok("ok");
        assert.equal(ci.getIsTransferring(), false);
    });

    test("conference: 'failed' reply keeps transferring and notifies", () => {
        const ci = addCall();
        ci.setIsTransferring(true);
        ci.conference();
        s.pal.last("conference").ok("failed");
        assert.equal(ci.getIsTransferring(), true);
        assert.equal(errNote()[0].message, i18n.t("failedToConferenceCall") + "\r\nfailed");
    });

    test("conference: error notifies", () => {
        const ci = addCall();
        ci.conference();
        s.pal.last("conference").err("e");
        assert.equal(errNote().length, 1);
    });

    test("toggleRecordingAsync: start then stop", async () => {
        const ci = addCall();
        const p1 = ci.toggleRecordingAsync();
        assert.deepEqual(s.pal.last("startRecording").options, { tenant: "t1", tid: "11" });
        assert.equal(ci.getIsRecording(), false);
        s.pal.last("startRecording").ok("ok");
        await p1;
        assert.equal(ci.getIsRecording(), true);
        const p2 = ci.toggleRecordingAsync();
        assert.deepEqual(s.pal.last("stopRecording").options, { tenant: "t1", tid: "11" });
        s.pal.last("stopRecording").ok("ok");
        await p2;
        assert.equal(ci.getIsRecording(), false);
    });

    test("toggleRecordingAsync errors reject with the localized message", async () => {
        const ci = addCall();
        const p1 = ci.toggleRecordingAsync();
        s.pal.last("startRecording").err("e1");
        await assert.rejects(p1, (m) => m === i18n.t("failedToStartRecording") + "\r\ne1");
        assert.equal(ci.getIsRecording(), false);
        ci._recording = true;
        const p2 = ci.toggleRecordingAsync();
        s.pal.last("stopRecording").err("e2");
        await assert.rejects(p2, (m) => m === i18n.t("failedToStopRecording") + "\r\ne2");
        assert.equal(ci.getIsRecording(), true);
    });

    test("toggleMutedAsync is not supported (rejects, no PAL request)", async () => {
        const ci = addCall();
        await assert.rejects(ci.toggleMutedAsync(), (m) => m === i18n.t("thisFeatureIsNotSupported"));
        assert.equal(s.pal.requests.length, 0);
    });

    test("requests use the tenant from the operator console at call time", () => {
        const ci = addCall();
        s.oc.state.tenant = "t2";
        ci.setHolding(true);
        assert.equal(s.pal.last("hold").options.tenant, "t2");
    });
});
