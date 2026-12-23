// WebphoneCallInfo / WebphoneCallInfos: mapping of webphone call objects, mobx field reactions, PAL events.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { observable, runInAction } from "mobx";
import { setupWebphone, quiet } from "./webphone-setup";
import WebphoneCallInfo from "../../../src/WebphoneCallInfo";
import ACallInfo from "../../../src/ACallInfo";
import Notification from "antd/lib/notification";
import i18n from "../../../src/i18n";
import { makeCallObject, statusEvent, tick } from "./fakes";

quiet();
const S = ACallInfo.CALL_STATUSES;

let s;
beforeEach(() => { s = setupWebphone(); });
const add = (over) => {
    const co = makeCallObject(over);
    s.infos.addCallInfoByWebphoneCallObject(co);
    return { co, ci: s.infos.getCallInfoFromCallObject(co) };
};
const addObservable = (over) => {
    const co = observable(makeCallObject(over), {}, { deep: false });
    s.infos.addCallInfoByWebphoneCallObject(co);
    return { co, ci: s.infos._getCallInfoByCallId(co.id) };
};
const set = (co, field, v) => runInAction(() => { co[field] = v; });

describe("WebphoneCallInfo mapping", () => {
    test("copies the call object fields", () => {
        const { ci, co } = add({ id: "x", incoming: true, partyNumber: "300", partyName: "Carol", answeredAt: 0 });
        assert.equal(ci.getCallId(), "x");
        assert.equal(ci.getPbxRoomId(), co.pbxRoomId);
        assert.equal(ci.getPbxTalkerId(), co.pbxTalkerId);
        assert.equal(ci.getIsIncoming(), true);
        assert.equal(ci.getWasIncoming(), true);
        assert.equal(ci.getIsAnswered(), false);
        assert.equal(ci.getPartyNumber(), "300");
        assert.equal(ci.getPartyName(), "Carol");
        assert.equal(ci.getIsHolding(), false);
        assert.equal(ci.getIsMuted(), false);
        assert.equal(ci.getIsRecording(), false);
        assert.equal(ci.getSessionId(), "s-x");
        assert.equal(ci.getCallObject(), co);
        assert.equal(ci.getWebphoneCallObject(), co);
        assert.equal(ci.getCallStatus(), S.incoming);
    });

    test("constructor requires rawSession", () => {
        assert.throws(() => new WebphoneCallInfo(s.infos, { id: "z" }), TypeError);
    });

    test("status from fields", () => {
        assert.equal(add({}).ci.getCallStatus(), S.calling);
        assert.equal(add({ answered: true }).ci.getCallStatus(), S.talking);
        assert.equal(add({ answered: true, holding: true }).ci.getCallStatus(), S.holding);
    });

    test("canInsertDTMF looks at the RTP senders", () => {
        const mk = (senders) => add({ rawSession: { sessionId: "q", rtcSession: { connection: { getSenders: () => senders } } } }).ci;
        assert.equal(mk([{ dtmf: { canInsertDTMF: true } }]).canInsertDTMF(), true);
        assert.equal(mk([{ dtmf: null }, { dtmf: { canInsertDTMF: false } }]).canInsertDTMF(), false);
        assert.equal(mk([]).canInsertDTMF(), false);
    });

    test("video delegates to the call object", () => {
        const { ci, co } = add({ getLocalVideoEnabled: () => true, getRemoteVideoEnabled: () => false });
        assert.equal(ci.getIsLocalVideoEnabled(), true);
        assert.equal(ci.getIsRemoteVideoEnabled(), false);
        ci.toggleVideo();
        assert.deepEqual(co.calls.map((c) => c.name), ["toggleVideo"]);
    });
});

describe("WebphoneCallInfo operations", () => {
    test("hangup calls call.hangup and marks hang-up-self", () => {
        const { ci, co } = add();
        ci.hangup();
        assert.deepEqual(co.calls.map((c) => c.name), ["hangup"]);
        assert.equal(ci.getIsHangupSelf(), true);
    });

    test("answerCall calls call.answer and notifies the app", () => {
        const { ci, co } = add({ incoming: true });
        ci.answerCall();
        assert.deepEqual(co.calls.map((c) => c.name), ["answer"]);
        const a = s.app.named("onAnsweredCallByWebphoneCallInfo");
        assert.equal(a.length, 1);
        assert.equal(a[0].args[0], ci);
    });

    test("setHolding / toggleHoldWithCheck delegate", () => {
        const { ci, co } = add();
        ci.setHolding(true);
        ci.setHolding(false);
        ci.toggleHoldWithCheck();
        assert.deepEqual(co.calls.map((c) => [c.name, ...c.args]), [["setHoldWithCallkeep", true], ["setHoldWithCallkeep", false], ["toggleHoldWithCheck"]]);
    });

    test("conference resolving true clears transferring", async () => {
        const { ci } = add();
        ci.setIsTransferring(true);
        ci.conference();
        await tick();
        assert.equal(ci.getIsTransferring(), false);
    });

    test("conference resolving 'true' (string) also clears transferring", async () => {
        const { ci } = add({ conferenceTransferring: () => Promise.resolve("true") });
        ci.setIsTransferring(true);
        ci.conference();
        await tick();
        assert.equal(ci.getIsTransferring(), false);
    });

    test("conference resolving false keeps transferring, no notification", async () => {
        const { ci } = add({ conferenceTransferring: () => Promise.resolve(false) });
        ci.setIsTransferring(true);
        ci.conference();
        await tick();
        assert.equal(ci.getIsTransferring(), true);
        assert.equal(Notification.calls.length, 0);
    });

    test("conference rejection -> error notification", async () => {
        const { ci } = add({ conferenceTransferring: () => Promise.reject("nope") });
        ci.setIsTransferring(true);
        ci.conference();
        await tick();
        assert.equal(ci.getIsTransferring(), true);
        assert.equal(Notification.calls[0].type, "error");
        assert.equal(Notification.calls[0].message, i18n.t("failedToConferenceCall") + "\r\nnope");
    });

    test("toggleMutedAsync / toggleRecordingAsync resolve and delegate", async () => {
        const { ci, co } = add();
        await ci.toggleMutedAsync();
        await ci.toggleRecordingAsync();
        assert.deepEqual(co.calls.map((c) => c.name), ["toggleMuted", "toggleRecording"]);
    });

    test("toggleMutedAsync / toggleRecordingAsync reject with the localized message on throw", async () => {
        const boom = () => { throw "E"; };
        const { ci } = add({ toggleMuted: boom, toggleRecording: boom });
        await assert.rejects(ci.toggleMutedAsync(), (m) => m === i18n.t("failedToToggleMuted") + "\r\nE");
        await assert.rejects(ci.toggleRecordingAsync(), (m) => m === i18n.t("failedToToggleRecording") + "\r\nE");
    });

    test("hold listeners add/remove", () => {
        const { ci } = add();
        const f = () => {};
        ci.addOnHoldFunction(f);
        assert.equal(ci.removeOnHoldFunction(f), true);
        assert.equal(ci.removeOnHoldFunction(f), false);
    });
});

describe("onUpdateWebphoneCallObjectProperty", () => {
    test("holding true -> onHoldByCallInfo + hold listeners; false -> onUnholdByCallInfo", () => {
        const { ci } = add();
        const got = [];
        ci.addOnHoldFunction((x) => got.push(x));
        s.oc.clear();
        ci.onUpdateWebphoneCallObjectProperty("holding", true);
        assert.equal(ci.getIsHolding(), true);
        assert.deepEqual(got, [ci]);
        assert.deepEqual(s.oc.names(), ["onHoldByCallInfo"]);
        s.oc.clear();
        ci.onUpdateWebphoneCallObjectProperty("holding", false);
        assert.equal(ci.getIsHolding(), false);
        assert.deepEqual(s.oc.names(), ["onUnholdByCallInfo"]);
        assert.equal(got.length, 1);
    });

    test("holding with a non-boolean value updates the field but fires nothing", () => {
        const { ci } = add();
        s.oc.clear();
        ci.onUpdateWebphoneCallObjectProperty("holding", undefined);
        assert.equal(s.oc.calls.length, 0);
    });

    test("answered on a non-current call puts it on hold", () => {
        const a = add({ incoming: true });
        const b = add({ incoming: true });
        assert.equal(s.infos.getCurrentCallInfo(), a.ci);
        b.ci.onUpdateWebphoneCallObjectProperty("answered", true);
        assert.deepEqual(b.co.calls.map((c) => c.name), ["toggleHoldWithCheck"]);
    });

    test("answered on the current call does not hold it", () => {
        const a = add({ incoming: true });
        a.ci.onUpdateWebphoneCallObjectProperty("answered", true);
        assert.deepEqual(a.co.calls, []);
    });

    test("answered while already holding does not toggle hold again", () => {
        add({ incoming: true });
        const b = add({ incoming: true, holding: true });
        b.ci.onUpdateWebphoneCallObjectProperty("answered", true);
        assert.deepEqual(b.co.calls, []);
    });

    test("other fields just update", () => {
        const { ci } = add();
        ci.onUpdateWebphoneCallObjectProperty("muted", true);
        ci.onUpdateWebphoneCallObjectProperty("recording", true);
        assert.equal(ci.getIsMuted(), true);
        assert.equal(ci.getIsRecording(), true);
    });
});

describe("onUpdateWebphoneCallObject (call_update)", () => {
    test("replaces fields and reports update", () => {
        const { ci, co } = add();
        s.oc.clear();
        const co2 = { ...co, pbxTalkerId: "T2", pbxRoomId: "R2", partyName: "New", holding: true, answered: true, answeredAt: 5 };
        ci.onUpdateWebphoneCallObject(co2);
        assert.equal(ci.getPbxTalkerId(), "T2");
        assert.equal(ci.getPbxRoomId(), "R2");
        assert.equal(ci.getPartyName(), "New");
        assert.equal(ci.getCallObject(), co2);
        assert.equal(ci.getCallStatus(), S.holding);
        assert.deepEqual(s.oc.names(), ["onUpdateCallInfoByCallInfo"]);
    });

    test("incoming call: answeredAt 0 -> >0 fires onAnswerIncomingCallByCallInfo once", () => {
        const { ci, co } = add({ incoming: true, answeredAt: 0 });
        s.oc.clear();
        ci.onUpdateWebphoneCallObject({ ...co, answered: true, answeredAt: 1000 });
        ci.onUpdateWebphoneCallObject({ ...co, answered: true, answeredAt: 1000 });
        assert.equal(s.oc.named("onAnswerIncomingCallByCallInfo").length, 1);
    });

    test("outgoing call answered: no incoming-answer callback", () => {
        const { ci, co } = add({ incoming: false, answeredAt: 0 });
        ci.onUpdateWebphoneCallObject({ ...co, answered: true, answeredAt: 1000 });
        assert.equal(s.oc.named("onAnswerIncomingCallByCallInfo").length, 0);
    });

    test("after the first PAL status role is known, call_update does not overwrite incoming", () => {
        const { ci, co } = add({ incoming: true, pbxTalkerId: "11" });
        ci.onFlushPalNotifyStatusEventByWebphoneCallInfos(statusEvent({ status: "0", role: "c" }));
        assert.equal(ci.getIsIncoming(), false);
        ci.onUpdateWebphoneCallObject({ ...co, incoming: true });
        assert.equal(ci.getIsIncoming(), false);
    });

    test("without a PAL role, call_update overwrites incoming", () => {
        const { ci, co } = add({ incoming: false });
        ci.onUpdateWebphoneCallObject({ ...co, incoming: true });
        assert.equal(ci.getIsIncoming(), true);
        assert.equal(ci.getWasIncoming(), true);
    });
});

describe("onFlushPalNotifyStatusEventByWebphoneCallInfos", () => {
    const flush = (ci, over) => ci.onFlushPalNotifyStatusEventByWebphoneCallInfos(statusEvent(over));

    test("disconnect(-1) removes the call", () => {
        const { ci } = add({ pbxTalkerId: "11" });
        flush(ci, { status: "-1" });
        assert.equal(s.infos.getCallInfoCount(), 0);
        assert.equal(s.oc.named("onRemoveCallInfoByCallInfos").length, 1);
    });

    test("transferFail(48) clears transferring; transferResponse(47) keeps it", () => {
        const { ci } = add();
        ci.setIsTransferring(true);
        flush(ci, { status: "47" });
        assert.equal(ci.getIsTransferring(), true);
        flush(ci, { status: "48" });
        assert.equal(ci.getIsTransferring(), false);
    });

    test("unhold(36) while holding: releases hold through callkeep", () => {
        const { ci, co } = add({ holding: true });
        flush(ci, { status: "36" });
        assert.equal(ci.getIsHolding(), false);
        assert.deepEqual(co.calls.map((c) => [c.name, ...c.args]), [["setHoldWithCallkeep", false]]);
    });

    test("unhold(36) while not holding: nothing", () => {
        const { ci, co } = add({ holding: false });
        flush(ci, { status: "36" });
        assert.deepEqual(co.calls, []);
    });

    test("first status 0 with role c turns a call seen as incoming into outgoing", () => {
        const { ci } = add({ incoming: true });
        s.oc.clear();
        flush(ci, { status: "0", role: "c" });
        assert.equal(ci.getIsIncoming(), false);
        assert.deepEqual(s.oc.names(), ["onUpdateCallInfoByCallInfo"]);
    });

    test("only the first status 0 counts", () => {
        const { ci } = add({ incoming: true });
        flush(ci, { status: "0", role: "s" });
        flush(ci, { status: "0", role: "c" });
        assert.equal(ci.getIsIncoming(), true);
    });

    test("status 0 role c on an outgoing call: no update", () => {
        const { ci } = add({ incoming: false });
        s.oc.clear();
        flush(ci, { status: "0", role: "c" });
        assert.equal(s.oc.calls.length, 0);
    });

    test("getWasIncoming keeps the original direction after the PAL role flips it", () => {
        const { ci } = add({ incoming: true });
        flush(ci, { status: "0", role: "c" });
        assert.equal(ci.getWasIncoming(), true);
    });
});

describe("WebphoneCallInfos", () => {
    test("add: list, map, current index, onAdd callback", () => {
        const { ci, co } = add({ id: "a", incoming: true });
        assert.equal(s.infos.getCallInfoCount(), 1);
        assert.equal(s.infos._getCallInfoByCallId("a"), ci);
        assert.equal(s.infos.getCallInfoFromCallObject(co), ci);
        assert.equal(s.infos.getCurrentCallIndex(), 0);
        assert.equal(s.oc.named("onAddCallInfoByCallInfos").length, 1);
        assert.equal(s.infos.getWebphonePhoneClientAsParent(), s.client);
    });

    test("getCallInfoFromCallObject matches by identity", () => {
        const { co } = add({ id: "a" });
        assert.equal(s.infos.getCallInfoFromCallObject({ ...co }), undefined);
    });

    test("outgoing add becomes current", () => {
        add({ incoming: true });
        const b = add({ incoming: false });
        assert.equal(s.infos.getCurrentCallInfo(), b.ci);
    });

    test("onUpdateCallObjectByWebphoneClient routes to the right call info", () => {
        add({ id: "a" });
        const b = add({ id: "b" });
        s.infos.onUpdateCallObjectByWebphoneClient({ ...b.co, partyName: "Upd" });
        assert.equal(b.ci.getPartyName(), "Upd");
        assert.equal(s.infos._getCallInfoByCallId("a").getPartyName(), "Bob");
    });

    test("mobx reaction: holding change on the call object reaches the call info", () => {
        const { co, ci } = addObservable({ id: "m1" });
        s.oc.clear();
        set(co, "holding", true);
        assert.equal(ci.getIsHolding(), true);
        assert.deepEqual(s.oc.names(), ["onHoldByCallInfo"]);
        set(co, "holding", false);
        assert.equal(ci.getIsHolding(), false);
    });

    test("mobx reaction: muted / recording / answeredAt", () => {
        const { co, ci } = addObservable({ id: "m2" });
        set(co, "muted", true);
        set(co, "recording", true);
        set(co, "answeredAt", 99);
        assert.equal(ci.getIsMuted(), true);
        assert.equal(ci.getIsRecording(), true);
        assert.equal(ci.getAnsweredAt(), 99);
    });

    test("mobx reaction: same value does not fire", () => {
        const { co } = addObservable({ id: "m3" });
        s.oc.clear();
        set(co, "holding", false);
        assert.equal(s.oc.calls.length, 0);
    });

    test("mobx reaction after the call is removed: ignored", () => {
        const { co, ci } = addObservable({ id: "m4" });
        s.infos.onEndCallByPhoneClient("m4");
        s.oc.clear();
        set(co, "holding", true);
        assert.equal(ci.getIsHolding(), false);
        assert.equal(s.oc.calls.length, 0);
    });

    test("PAL status: only our user, routed by talker id", () => {
        const a = add({ pbxTalkerId: "11", incoming: true });
        const b = add({ pbxTalkerId: "12", holding: true });
        s.infos.onFlushPalNofityStatusEventByWebphonePhoneClient(statusEvent({ user: "999", status: "36", talker_id: "12" }));
        assert.equal(b.ci.getIsHolding(), true);
        s.infos.onFlushPalNofityStatusEventByWebphonePhoneClient(statusEvent({ status: "36", talker_id: "12" }));
        assert.equal(b.ci.getIsHolding(), false);
        assert.equal(a.ci.getIsHolding(), false);
    });

    test("PAL status for an unknown talker: no call added", () => {
        s.infos.onFlushPalNofityStatusEventByWebphonePhoneClient(statusEvent({ status: "0", talker_id: "nope" }));
        assert.equal(s.infos.getCallInfoCount(), 0);
    });

    test("PAL disconnect then call_end for the same call: removed once", () => {
        add({ id: "a", pbxTalkerId: "11" });
        s.infos.onFlushPalNofityStatusEventByWebphonePhoneClient(statusEvent({ status: "-1", talker_id: "11" }));
        s.infos.onEndCallByPhoneClient("a");
        assert.equal(s.oc.named("onRemoveCallInfoByCallInfos").length, 1);
    });
});
