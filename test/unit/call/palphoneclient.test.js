// PalPhoneClient + PalCallInfos: init/login flow, notify_* routing, call list bookkeeping, PAL requests.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setupPal, quiet, FakePalWrapper } from "./pal-setup";
import PalPhoneClient from "../../../src/PalPhoneClient";
import PalCallInfos from "../../../src/PalCallInfos";
import ACallInfo from "../../../src/ACallInfo";
import Notification from "antd/lib/notification";
import i18n from "../../../src/i18n";
import { statusEvent } from "./fakes";

quiet();
const S = ACallInfo.CALL_STATUSES;

let s;
beforeEach(() => { s = setupPal(); localStorage.clear(); });
const ids = () => s.infos.getCallInfoArray().map((c) => c.getPbxTalkerId());
const ev = statusEvent;

describe("basics", () => {
    test("PHONE_INDEX is 1, no video, call infos type", () => {
        assert.equal(PalPhoneClient.PHONE_INDEX, 1);
        assert.equal(s.client.getIsToggleVideoSupport(), false);
        assert.ok(s.client.getCallInfos() instanceof PalCallInfos);
        assert.equal(s.client.getCallInfos().getPhoneClientAsParent(), s.client);
        assert.equal(s.client.getOperatorConsoleAsParent(), s.oc);
    });

    test("isPalReady follows _pal", () => {
        assert.equal(s.client.isPalReady(), true);
        s.client._pal = null;
        assert.equal(s.client.isPalReady(), false);
    });

    test("PAL_NOTIFY_STATUS_STATUSES values", () => {
        assert.deepEqual({ ...PalCallInfos.PAL_NOTIFY_STATUS_STATUSES }, {
            calling: 0, incoming: 1, callSuccess: 2, endTalking: 12, answerSuccess: 14, parkCancel: 21, parkStart: 30,
            startRinging: 65, hold: 35, unhold: 36, disconnect: -1, answerCallee: 16, transferResponse: 47, transferFail: 48,
        });
    });
});

describe("initPhoneClient / login", () => {
    async function init(extra = {}) {
        const client = new PalPhoneClient({ operatorConsoleAsParent: s.oc });
        const got = { ok: [], fail: [] };
        await client.initPhoneClient({
            hostname: "pbx.example", port: 8443, tenant: "t1", username: "100", password: "pw",
            onInitSuccessFunction: (x) => got.ok.push(x),
            onInitFailFunction: (x) => got.fail.push(x),
            ...extra,
        });
        const w = FakePalWrapper.last;
        return { client, got, w, pal: w.pal };
    }

    test("wrapper gets host/port and secure_login_password=false", async () => {
        const { w, client } = await init();
        assert.equal(w.opts.pbxHost, "pbx.example");
        assert.equal(w.opts.pbxPort, 8443);
        assert.equal(w.opts.secure_login_password, false);
        assert.equal(client.isPalReady(), false);
        assert.deepEqual(client.statusEvents, []);
        assert.deepEqual(client.parkEvents, []);
        assert.deepEqual(client.lineEvents, []);
    });

    test("getPal options subscribe to all users/lines/parks", async () => {
        const { w } = await init();
        w.opts.onInitSuccessFunction();
        assert.deepEqual(w.getPalOptions, {
            tenant: "t1", login_user: "100", login_password: "pw", user: "*", line: "*", callrecording: "self",
            voicemail: "self", park: "*", status: true, registered: "self", secure_login_password: false,
        });
    });

    test("device token from localStorage is passed to getPal", async () => {
        localStorage.setItem("br+dtoken+t1+100", "DT");
        const { w } = await init();
        w.opts.onInitSuccessFunction();
        assert.equal(w.getPalOptions.device_token, "DT");
    });

    test("login ok -> getExtensions -> success with {id,name} list; pal ready", async () => {
        const { w, pal, got, client } = await init();
        w.opts.onInitSuccessFunction();
        pal.last("login").ok("ok");
        const r = pal.last("getExtensions");
        assert.deepEqual(r.options, { tenant: "t1", pattern: "..*", limit: -1, type: "user", property_names: ["name"], offset: 0 });
        assert.equal(client.isPalReady(), false);
        r.ok([["100", "Alice"], ["200", "Bob"]]);
        assert.deepEqual(got.ok, [[{ id: "100", name: "Alice" }, { id: "200", name: "Bob" }]]);
        assert.equal(client.isPalReady(), true);
        assert.equal(got.fail.length, 0);
    });

    test("login error -> pal.close, fail callback, not ready", async () => {
        const { w, pal, got, client } = await init();
        w.opts.onInitSuccessFunction();
        pal.last("login").err("bad pw");
        assert.equal(pal.of("close").length, 1);
        assert.deepEqual(got.fail, ["bad pw"]);
        assert.equal(client.isPalReady(), false);
        assert.equal(pal.of("getExtensions").length, 0);
    });

    test("getExtensions error -> pal.close, fail callback", async () => {
        const { w, pal, got, client } = await init();
        w.opts.onInitSuccessFunction();
        pal.last("login").ok();
        pal.last("getExtensions").err("x");
        assert.equal(pal.of("close").length, 1);
        assert.deepEqual(got.fail, ["x"]);
        assert.equal(got.ok.length, 0);
        assert.equal(client.isPalReady(), false);
    });

    test("wrapper init failure -> fail callback", async () => {
        const { w, got } = await init();
        w.opts.onInitFailFunction("ev");
        assert.deepEqual(got.fail, ["ev"]);
    });

    test("missing callbacks do not throw", async () => {
        const { w, pal } = await init({ onInitSuccessFunction: undefined, onInitFailFunction: undefined });
        w.opts.onInitFailFunction("ev");
        w.opts.onInitSuccessFunction();
        pal.last("login").ok();
        pal.last("getExtensions").ok([]);
    });

    test("pal.onClose clears the pal", async () => {
        const { w, pal, client } = await init();
        w.opts.onInitSuccessFunction();
        pal.last("login").ok();
        pal.last("getExtensions").ok([]);
        assert.equal(client.isPalReady(), true);
        pal.onClose();
        assert.equal(client.isPalReady(), false);
    });

    test("notify_status / notify_park / notify_line are wired to the debounced flushes", async () => {
        const { w, pal, client } = await init();
        w.opts.onInitSuccessFunction();
        pal.notify_status(ev({ status: "0" }));
        pal.notify_park({ park: "700", status: "on" });
        pal.notify_line({ line: "L1", status: "on" });
        assert.equal(client.getCallInfos().getCallInfoCount(), 0, "debounced: not yet flushed");
        client.flushStatusEvents.flush();
        client.flushParkEvents.flush();
        client.flushLineEvents.flush();
        assert.equal(client.getCallInfos().getCallInfoCount(), 1);
        assert.deepEqual(Object.keys(s.oc.state.parksStatus), ["700"]);
        assert.deepEqual(Object.keys(s.oc.state.linesStatus), ["L1"]);
        assert.deepEqual(client.statusEvents, []);
    });

    test("other notify_* handlers exist and do not throw", async () => {
        const { w, pal } = await init();
        w.opts.onInitSuccessFunction();
        for (const n of ["notify_serverstatus", "notify_voicemail", "notify_registered", "notify_callrecording", "notify_queue"]) {
            pal[n]({});
        }
        pal.onError("e");
    });

    test("deinit: closes pal and wrapper", () => {
        const w = s.client._PalWrapper;
        s.client.deinitPhoneClient();
        assert.equal(s.pal.of("close").length, 1);
        assert.equal(w.deinited, 1);
    });

    test("deinit without pal: wrapper only", () => {
        s.client._pal = null;
        s.client.deinitPhoneClient();
        assert.equal(s.client._PalWrapper.deinited, 1);
    });
});

describe("notify_status -> call list", () => {
    test("status 0 for our user on phone 1 adds a call (current 0)", () => {
        s.fire(ev({ status: "0" }));
        assert.deepEqual(ids(), ["11"]);
        assert.equal(s.infos.getCurrentCallIndex(), 0);
        assert.equal(s.oc.named("onAddCallInfoByCallInfos").length, 1);
    });

    test("status 1 (incoming at our phone) adds a call", () => {
        s.fire(ev({ status: "1" }));
        assert.deepEqual(ids(), ["11"]);
    });

    test("other statuses for an unknown talker do not add", () => {
        s.fire(ev({ status: "2" }), ev({ status: "14" }), ev({ status: "35" }), ev({ status: "-1" }), ev({ status: "65" }));
        assert.equal(s.infos.getCallInfoCount(), 0);
    });

    test("events for another user are ignored", () => {
        s.fire(ev({ status: "0", user: "999" }));
        assert.equal(s.infos.getCallInfoCount(), 0);
    });

    test("our user on another phone index: not added", () => {
        s.fire(ev({ status: "0", phone_idx: "2" }));
        assert.equal(s.infos.getCallInfoCount(), 0);
    });

    test("phone_idx as number works (loose compare)", () => {
        s.fire(ev({ status: "0", phone_idx: 1 }));
        assert.equal(s.infos.getCallInfoCount(), 1);
    });

    test("duplicate status 0 for the same talker: one call", () => {
        s.fire(ev({ status: "0" }), ev({ status: "0" }));
        s.fire(ev({ status: "0" }));
        assert.equal(s.infos.getCallInfoCount(), 1);
    });

    test("known talker on another phone index is still updated", () => {
        s.fire(ev({ status: "0" }));
        s.fire(ev({ status: "35", phone_idx: "2" }));
        assert.equal(s.infos.getCallInfoAt(0).getIsHolding(), true);
    });

    test("call ids are sequential from 0 and never reused", () => {
        s.fire(ev({ status: "0", talker_id: "a" }));
        s.fire(ev({ status: "-1", talker_id: "a" }));
        s.fire(ev({ status: "0", talker_id: "b" }), ev({ status: "0", talker_id: "c" }));
        assert.deepEqual(s.infos.getCallInfoArray().map((c) => c.getCallId()), [1, 2]);
    });

    test("disconnect removes; duplicate disconnect is ignored", () => {
        s.fire(ev({ status: "0" }));
        s.fire(ev({ status: "-1" }));
        s.fire(ev({ status: "-1" }));
        assert.equal(s.infos.getCallInfoCount(), 0);
        assert.equal(s.oc.named("onRemoveCallInfoByCallInfos").length, 1);
        assert.equal(s.infos.getCurrentCallIndex(), -1);
    });

    test("disconnect for an unknown talker: nothing removed", () => {
        s.fire(ev({ status: "0", talker_id: "a" }));
        s.fire(ev({ status: "-1", talker_id: "zz" }));
        assert.deepEqual(ids(), ["a"]);
        assert.equal(s.oc.named("onRemoveCallInfoByCallInfos").length, 0);
    });

    test("outgoing call: callSuccess role s in same room (callee's event) -> answered", () => {
        s.fire(ev({ status: "0", role: "c", room_id: "R" }));
        const ci = s.infos.getCallInfoAt(0);
        assert.equal(ci.getCallStatus(), S.calling);
        s.oc.clear();
        s.fire(ev({ status: "2", role: "s", room_id: "R", user: "200", talker_id: "99", time: "t" }));
        assert.equal(ci.getIsAnswered(), true);
        assert.equal(ci.getAnsweredAt(), "t");
        assert.equal(s.oc.named("onCallSuccessByPalCallInfo").length, 1);
        assert.equal(s.infos.getCallInfoCount(), 1);
    });

    test("callSuccess role s in another room does not answer our calling call", () => {
        s.fire(ev({ status: "0", role: "c", room_id: "R" }));
        s.fire(ev({ status: "2", role: "s", room_id: "OTHER", user: "200", talker_id: "99" }));
        assert.equal(s.infos.getCallInfoAt(0).getIsAnswered(), false);
    });

    test("callSuccess role s on another phone index is not used for room matching", () => {
        s.fire(ev({ status: "0", role: "c", room_id: "R" }));
        s.fire(ev({ status: "2", role: "s", room_id: "R", user: "200", talker_id: "99", phone_idx: "2" }));
        assert.equal(s.infos.getCallInfoAt(0).getIsAnswered(), false);
    });

    test("callSuccess role s does not re-answer a call that is not in calling state", () => {
        s.fire(ev({ status: "0", role: "s", room_id: "R" })); // incoming
        s.fire(ev({ status: "2", role: "s", room_id: "R", user: "200", talker_id: "99" }));
        assert.equal(s.infos.getCallInfoAt(0).getIsAnswered(), false);
        assert.equal(s.oc.named("onCallSuccessByPalCallInfo").length, 0);
    });

    test("incoming call answered at our phone: callSuccess for our talker", () => {
        s.fire(ev({ status: "0", role: "s" }));
        const ci = s.infos.getCallInfoAt(0);
        assert.equal(ci.getCallStatus(), S.incoming);
        s.fire(ev({ status: "2", role: "s" }));
        assert.equal(ci.getCallStatus(), S.talking);
        assert.equal(s.oc.named("onAnswerIncomingCallByCallInfo").length, 1);
    });

    test("full outgoing sequence: ring -> talk -> hold -> unhold -> hangup", () => {
        s.fire(ev({ status: "1", role: "s", room_id: "R" }));
        const ci = s.infos.getCallInfoAt(0);
        assert.equal(ci.getCallStatus(), S.calling);
        s.fire(ev({ status: "2", role: "s", room_id: "R", user: "200", talker_id: "99" }));
        assert.equal(ci.getCallStatus(), S.talking);
        s.fire(ev({ status: "35" }));
        assert.equal(ci.getCallStatus(), S.holding);
        s.fire(ev({ status: "36" }));
        assert.equal(ci.getCallStatus(), S.talking);
        s.fire(ev({ status: "-1" }));
        assert.equal(s.infos.getCallInfoCount(), 0);
        assert.equal(ci.getIsDisconnected(), true);
    });

    test("several calls; current index follows removals", () => {
        s.fire(ev({ status: "0", role: "s", talker_id: "a" }));
        s.fire(ev({ status: "0", role: "s", talker_id: "b" }));
        s.fire(ev({ status: "0", role: "c", talker_id: "c" })); // outgoing -> current
        assert.equal(s.infos.getCurrentCallInfo().getPbxTalkerId(), "c");
        s.fire(ev({ status: "-1", talker_id: "a" }));
        assert.equal(s.infos.getCurrentCallInfo().getPbxTalkerId(), "c");
        s.fire(ev({ status: "-1", talker_id: "c" }));
        assert.equal(s.infos.getCurrentCallInfo().getPbxTalkerId(), "b");
        s.fire(ev({ status: "-1", talker_id: "b" }));
        assert.equal(s.infos.getCurrentCallInfo(), null);
    });

    test("add and disconnect in the same batch", () => {
        s.fire(ev({ status: "0" }), ev({ status: "2", role: "s" }), ev({ status: "-1" }));
        assert.equal(s.infos.getCallInfoCount(), 0);
        assert.equal(s.oc.named("onAddCallInfoByCallInfos").length, 1);
        assert.equal(s.oc.named("onRemoveCallInfoByCallInfos").length, 1);
    });

    test("every event of a batch goes to onPalNotifyStatus, after the call list update", () => {
        const e1 = ev({ status: "0" }), e2 = ev({ status: "77", user: "999" });
        s.fire(e1, e2);
        const n = s.oc.named("onPalNotifyStatus");
        assert.deepEqual(n.map((c) => c.args[0].event), [e1, e2]);
        const names = s.oc.names();
        assert.ok(names.indexOf("onAddCallInfoByCallInfos") < names.indexOf("onPalNotifyStatus"));
    });

    test("statusEvents is emptied after a flush", () => {
        s.fire(ev({ status: "0" }));
        assert.deepEqual(s.client.statusEvents, []);
    });
});

describe("notify_status -> extensions status", () => {
    const status = () => s.oc.state.extensionsStatus;

    test("status codes map to talking/holding/calling/ringing", () => {
        const map = { "14": "talking", "2": "talking", "36": "talking", "35": "holding", "1": "calling", "65": "ringing" };
        for (const [code, want] of Object.entries(map)) {
            s.fire(ev({ status: code, user: "300", talker_id: "t" + code, phone_idx: "2" }));
            assert.equal(status()["300"].callStatus["t" + code], want, code);
        }
    });

    test("unmapped statuses (0, 12, 47) do not touch the status", () => {
        for (const code of ["0", "12", "47"]) {
            s.fire(ev({ status: code, user: "300", talker_id: "x", phone_idx: "2" }));
        }
        assert.deepEqual(status(), {});
        assert.equal(s.oc.extStatus.calls.length, 0);
    });

    test("-1 deletes the talker entry and calls onDelete", () => {
        s.fire(ev({ status: "2", user: "300", talker_id: "x" }));
        s.fire(ev({ status: "-1", user: "300", talker_id: "x" }));
        assert.deepEqual(status()["300"].callStatus, {});
        assert.deepEqual(s.oc.extStatus.names(), ["onSetExtensionStatusProperty", "onDeleteExtensionStatusProperty"]);
        const d = s.oc.extStatus.named("onDeleteExtensionStatusProperty")[0].args;
        assert.equal(d[0], s.client);
        assert.equal(d[2], "300.callStatus.x");
        assert.equal(d[3], "hanging");
    });

    test("hang-up of the monitored extension clears monitoringExtension", () => {
        s.oc.state.monitoringExtension = "300";
        s.fire(ev({ status: "-1", user: "300", talker_id: "x" }));
        assert.equal(s.oc.state.monitoringExtension, "");
    });

    test("hang-up of another extension keeps monitoringExtension", () => {
        s.oc.state.monitoringExtension = "300";
        s.fire(ev({ status: "-1", user: "301", talker_id: "x" }));
        assert.equal(s.oc.state.monitoringExtension, "300");
    });

    test("talking then hanging in one batch ends with no entry; set once per flush", () => {
        s.fire(ev({ status: "2", user: "300", talker_id: "x" }), ev({ status: "-1", user: "300", talker_id: "x" }));
        assert.deepEqual(status()["300"].callStatus, {});
        assert.equal(s.oc.named("setExtensionsStatusAndMonitoringExtension").length, 1);
    });

    test("the previous extensionsStatus object is not mutated at the top level", () => {
        const before = { "300": { callStatus: { x: "talking" } } };
        s.oc.state.extensionsStatus = before;
        s.fire(ev({ status: "35", user: "301", talker_id: "y" }));
        assert.notEqual(s.oc.state.extensionsStatus, before);
        assert.equal(before["301"], undefined);
    });
});

describe("notify_line / notify_park", () => {
    const line = (...es) => { s.client.lineEvents.push(...es); s.client.flushLineEvents(); s.client.flushLineEvents.flush(); };
    const park = (...es) => { s.client.parkEvents.push(...es); s.client.flushParkEvents(); s.client.flushParkEvents.flush(); };

    test("line on stores the event; off removes it", () => {
        const on = { line: "L1", status: "on", user: "200" };
        line(on);
        assert.deepEqual(s.oc.state.linesStatus, { L1: on });
        line({ line: "L1", status: "off" });
        assert.deepEqual(s.oc.state.linesStatus, {});
        assert.deepEqual(s.client.lineEvents, []);
    });

    test("line off clears usingLine only for that line", () => {
        s.oc.state.usingLine = "L1";
        line({ line: "L2", status: "off" });
        assert.equal(s.oc.state.usingLine, "L1");
        line({ line: "L1", status: "off" });
        assert.equal(s.oc.state.usingLine, "");
    });

    test("line: unknown status ignored", () => {
        line({ line: "L1", status: "busy" });
        assert.deepEqual(s.oc.state.linesStatus, {});
        assert.equal(s.oc.named("setLinesStatusAndUsingLine").length, 1);
    });

    test("park on/off; off also clears myParksStatus", () => {
        s.oc.state.myParksStatus = { "700": true, "701": true };
        park({ park: "700", status: "on" }, { park: "701", status: "on" }, { park: "700", status: "off" });
        assert.deepEqual(Object.keys(s.oc.state.parksStatus), ["701"]);
        assert.deepEqual(s.oc.state.myParksStatus, { "701": true });
        assert.deepEqual(s.client.parkEvents, []);
    });

    test("park batch: final state is applied once all events are processed", () => {
        park({ park: "700", status: "on" }, { park: "701", status: "on" });
        assert.deepEqual(Object.keys(s.oc.state.parksStatus).sort(), ["700", "701"]);
    });
});

describe("PAL requests", () => {
    test("transferAsync: to/tid/mode/tenant; resolves with the reply", async () => {
        const p = s.client.transferAsync("t1", "300", "11", "attended");
        const r = s.pal.last("transfer");
        assert.deepEqual(r.options, { to: "300", tid: "11", mode: "attended", tenant: "t1" });
        r.ok("ok");
        assert.equal(await p, "ok");
    });

    test("transferAsync without tenant omits the key; error rejects", async () => {
        const p = s.client.transferAsync(null, "300", "11", "blind");
        const r = s.pal.last("transfer");
        assert.equal("tenant" in r.options, false);
        r.err("nope");
        await assert.rejects(p, (e) => e === "nope");
        s.client.transferAsync(undefined, "300", "11", "blind");
        assert.equal("tenant" in s.pal.last("transfer").options, false);
    });

    test("cancelTransferAsync", async () => {
        const p = s.client.cancelTransferAsync("t1", "11");
        assert.deepEqual(s.pal.last("cancelTransfer").options, { tid: "11", tenant: "t1" });
        s.pal.last("cancelTransfer").ok("ok");
        assert.equal(await p, "ok");
        const p2 = s.client.cancelTransferAsync(null, "11");
        assert.deepEqual(s.pal.last("cancelTransfer").options, { tid: "11" });
        s.pal.last("cancelTransfer").err("e");
        await assert.rejects(p2);
    });

    test("parkAsync", async () => {
        const p = s.client.parkAsync("t1", "11", "700");
        assert.deepEqual(s.pal.last("park").options, { tenant: "t1", tid: "11", number: "700" });
        s.pal.last("park").err("full");
        await assert.rejects(p, (e) => e === "full");
    });

    test("lineAsync", async () => {
        const p = s.client.lineAsync("L1", "on");
        assert.deepEqual(s.pal.last("line").options, { line: "L1", status: "on" });
        s.pal.last("line").ok("ok");
        assert.equal(await p, "ok");
    });

    test("callByPhoneClient without line: makeCall from our phone with auto answer", async () => {
        const p = s.client.callByPhoneClient("300");
        assert.deepEqual(s.pal.last("makeCall").options, {
            user: "100", from: "100", to: "300", type: "2", phone: "1", auto_answer: "true",
        });
        s.pal.last("makeCall").ok("ok");
        assert.equal(await p, "ok");
    });

    test("callByPhoneClient with line adds line", async () => {
        const p = s.client.callByPhoneClient("300", "L1");
        assert.equal(s.pal.last("makeCall").options.line, "L1");
        s.pal.last("makeCall").err("e");
        await assert.rejects(p);
        s.client.callByPhoneClient("300", "");
        assert.equal("line" in s.pal.last("makeCall").options, false);
    });

    test("bargeAsync: listen only, target as integer", async () => {
        const p = s.client.bargeAsync("t1", "200", "42");
        assert.deepEqual(s.pal.last("barge").options, { tenant: "t1", user: "200", target: 42, listen: true, speak: false });
        s.pal.last("barge").ok("ok");
        assert.equal(await p, "ok");
    });

    test("sendDTMF: signal/tenant/talker_id; error notifies", () => {
        s.fire(ev({ status: "0" }));
        const ci = s.infos.getCallInfoAt(0);
        s.client.sendDTMF("t1", "5", ci);
        assert.deepEqual(s.pal.last("sendDTMF").options, { signal: "5", tenant: "t1", talker_id: "11" });
        s.pal.last("sendDTMF").err("e");
        const n = Notification.calls.filter((c) => c.type === "error");
        assert.equal(n[0].message, i18n.t("failedToSendDTMF") + "\r\ne");
    });

    test("hold/unhold/record helpers send {tenant,tid}", () => {
        s.fire(ev({ status: "0" }));
        const ci = s.infos.getCallInfoAt(0);
        const ok = () => {}, err = () => {};
        for (const m of ["hold", "unhold", "startRecording", "stopRecording"]) {
            s.client[m](ci, ok, err);
            const r = s.pal.last(m);
            assert.deepEqual(r.options, { tenant: "t1", tid: "11" }, m);
            assert.equal(r.ok, ok);
            assert.equal(r.err, err);
        }
    });

    test("hangup sends disconnect{tid} (no tenant)", () => {
        s.fire(ev({ status: "0" }));
        s.client.hangup(s.infos.getCallInfoAt(0));
        assert.deepEqual(s.pal.last("disconnect").options, { tid: "11" });
    });

    test("onDisconnectByPalCallInfo removes the call with the event", () => {
        s.fire(ev({ status: "0" }));
        const ci = s.infos.getCallInfoAt(0);
        const e = { status: "-1" };
        s.client.onDisconnectByPalCallInfo(ci, e);
        assert.equal(s.infos.getCallInfoCount(), 0);
        assert.equal(s.oc.named("onRemoveCallInfoByCallInfos")[0].args[2], e);
    });
});
