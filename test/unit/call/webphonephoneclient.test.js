// WebphonePhoneClient: PAL requests, DTMF mode, ringtone selection, SIP header parsing, webphone event wiring.
import { test, describe, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { setupWebphone, quiet, makeFakeWebphone, makeFakeWebrtcclient } from "./webphone-setup";
import WebphonePhoneClient from "../../../src/WebphonePhoneClient";
import WebphoneCallInfos from "../../../src/WebphoneCallInfos";
import Notification from "antd/lib/notification";
import i18n from "../../../src/i18n";
import { makeCallObject, statusEvent, tick } from "./fakes";

quiet();
let s;
beforeEach(() => { s = setupWebphone(); localStorage.clear(); });

describe("basics", () => {
    test("video supported; PAL not ready until the pal event", () => {
        assert.equal(s.client.getIsToggleVideoSupport(), true);
        assert.equal(s.client.isPalReady(), false);
        assert.ok(s.client.getCallInfos() instanceof WebphoneCallInfos);
        assert.equal(s.client.getWebphone(), s.webphone);
    });

    test("onBeginSetSystemSettingsData... sets the notification interval", () => {
        s.client.onBeginSetSystemSettingsDataByOperatorConsoleAsParentForPhoneClient(s.oc, { desktopNotificationInterval: 7 });
        assert.equal(s.webphone._notificationOptions.notificationInterval, 7);
    });

    test("hangup terminates the webrtc session of the call", () => {
        s.infos.addCallInfoByWebphoneCallObject(makeCallObject({ id: "c1" }));
        s.client.hangup(s.infos.getCallInfoAt(0));
        assert.deepEqual(s.webrtc.terminated, ["c1"]);
    });

    test("onDisconnectByWebphoneCallInfo removes the call", () => {
        s.infos.addCallInfoByWebphoneCallObject(makeCallObject({ id: "c1" }));
        const e = { status: "-1" };
        s.client.onDisconnectByWebphoneCallInfo(s.infos.getCallInfoAt(0), e);
        assert.equal(s.infos.getCallInfoCount(), 0);
        assert.equal(s.oc.named("onRemoveCallInfoByCallInfos")[0].args[2], e);
    });
});

describe("PAL requests (call_pal)", () => {
    const last = () => s.pal.requests[s.pal.requests.length - 1];

    test("barge: listen only (string flags)", async () => {
        assert.equal(await s.client.bargeAsync("t1", "200", "42"), "ok");
        assert.deepEqual(last(), { method: "barge", params: { tenant: "t1", user: "200", talker_id: "42", listen: "true", speak: "false" } });
    });

    test("transfer with / without tenant", async () => {
        await s.client.transferAsync("t1", "300", "11", "attended");
        assert.deepEqual(last(), { method: "transfer", params: { to: "300", tid: "11", mode: "attended", tenant: "t1" } });
        await s.client.transferAsync(null, "300", "11", "blind");
        assert.deepEqual(last().params, { to: "300", tid: "11", mode: "blind" });
    });

    test("cancelTransfer with / without tenant", async () => {
        await s.client.cancelTransferAsync("t1", "11");
        assert.deepEqual(last(), { method: "cancelTransfer", params: { tid: "11", tenant: "t1" } });
        await s.client.cancelTransferAsync(undefined, "11");
        assert.deepEqual(last().params, { tid: "11" });
    });

    test("park / line", async () => {
        await s.client.parkAsync("t1", "11", "700");
        assert.deepEqual(last(), { method: "park", params: { tenant: "t1", tid: "11", number: "700" } });
        await s.client.lineAsync("L1", "off");
        assert.deepEqual(last(), { method: "line", params: { line: "L1", status: "off" } });
    });

    test("PAL rejection propagates", async () => {
        s.client.pal.call_pal = () => Promise.reject(new Error("pal down"));
        await assert.rejects(s.client.transferAsync("t1", "1", "2", "blind"), /pal down/);
        await assert.rejects(s.client.parkAsync("t1", "2", "700"), /pal down/);
    });
});

describe("callByPhoneClient", () => {
    test("with line: X-PBX-RPI header", () => {
        s.client.callByPhoneClient("300", "L1");
        const c = s.webphone.named("call")[0];
        assert.deepEqual(c.args, ["300", { extraHeaders: ["X-PBX-RPI: L1"] }]);
    });

    test("without line: video flag passed", () => {
        s.client.callByPhoneClient("300", "", true);
        s.client.callByPhoneClient("301");
        const c = s.webphone.named("call");
        assert.deepEqual(c[0].args, ["300", null, true, null, null]);
        assert.deepEqual(c[1].args, ["301", null, false, null, null]);
    });
});

describe("sendDTMF mode", () => {
    function send(user, system, canInsert = true) {
        s.app.st.userDtmfMode = user;
        s.app.st.systemDtmfMode = system;
        const co = makeCallObject({ rawSession: { sessionId: "S1", rtcSession: { connection: { getSenders: () => [{ dtmf: { canInsertDTMF: canInsert } }] } } } });
        s.infos.addCallInfoByWebphoneCallObject(co);
        const ci = s.infos.getCallInfoFromCallObject(co);
        s.client.sendDTMF("t1", "5", ci);
        const sd = s.webrtc.named("sendDTMF");
        assert.deepEqual(sd[sd.length - 1].args, ["5", "S1"]);
        return s.webrtc.dtmfSendMode;
    }

    test("user setting wins", () => assert.equal(send(1, 2), 1));
    test("user 0 (SIP INFO) is kept, not treated as unset", () => assert.equal(send(0, 1), 0));
    test("user unset -> system", () => {
        assert.equal(send(undefined, 1), 1);
        assert.equal(send(null, 1), 1);
    });
    test("user 'use layout' (-100000000) -> system", () => assert.equal(send(-100000000, 1), 1));
    test("both unset -> 0", () => assert.equal(send(undefined, undefined), 0));
    test("system 0 -> 0", () => assert.equal(send(undefined, 0), 0));
    test("mode 2 with DTMF sender -> 2, no warning", () => {
        assert.equal(send(2, 0, true), 2);
        assert.equal(Notification.calls.length, 0);
    });
    test("mode 2 without DTMF sender -> falls back to 0 with a warning", () => {
        assert.equal(send(2, 0, false), 0);
        assert.equal(Notification.calls[0].type, "warning");
        assert.equal(Notification.calls[0].message, i18n.t("The_DTMF_send_mode_is_set_to_2_but~"));
    });
    test("system mode 2 without DTMF sender also falls back", () => assert.equal(send(undefined, 2, false), 0));
});

describe("_isUserFromWebphoneUser", () => {
    const f = WebphonePhoneClient._isUserFromWebphoneUser;
    test("same user", () => assert.equal(f("t1_888_phone4_webphone", "t1", "888"), true));
    test("user containing underscores", () => assert.equal(f("my_tenant_111_222_phone4_webphone", "my_tenant", "111_222"), true));
    test("other user", () => assert.equal(f("t1_889_phone4_webphone", "t1", "888"), false));
    test("no _phone -> null", () => assert.equal(f("t1_888_webphone", "t1", "888"), null));
    test("too short -> null", () => {
        assert.equal(f("t1_", "t1", "888"), null);
        assert.equal(f("t1", "t1", "888"), null);
    });
});

describe("SIP sessionStatusChanged parsing", () => {
    const invite = (data, sessionId = "S1") => ({ sessionId, incomingMessage: { method: "INVITE", data } });
    const cancel = (data, sessionId = "S1", status = "terminated") => ({ sessionId, sessionStatus: status, incomingMessage: { method: "CANCEL", data } });
    const reason = (text) => `CANCEL sip:x SIP/2.0\r\nFrom: "666" <sip:666@h>\r\nReason: SIP ;cause=200 ;text="Call completed by ${text}"\r\nContent-Length: 0\r\n\r\n`;
    function withCall(id = "S1") {
        const co = makeCallObject({ id });
        s.webphone.ctx.call.calls.push(co);
        s.infos.addCallInfoByWebphoneCallObject(co);
        return s.infos.getCallInfoFromCallObject(co);
    }

    test("INVITE with X-Ringtone stores the URL for the session", (t) => {
        t.mock.timers.enable({ apis: ["setTimeout"] });
        s.client._onWebrtcclientSessionStatusChanged(invite("INVITE sip:x SIP/2.0\r\nX-Ringtone: https://h/r.wav \r\nContent-Length: 0\r\n\r\n"));
        assert.equal(s.client._RingtoneUrls.S1.ringtoneUrl, "https://h/r.wav");
        assert.equal(s.client._RingtoneUrlRemoveTimeoutIds.length, 1);
        t.mock.timers.tick(60000);
        assert.equal(s.client._RingtoneUrls.S1, undefined, "dropped after 60 s");
        assert.equal(s.client._RingtoneUrlRemoveTimeoutIds.length, 0);
    });

    test("INVITE without X-Ringtone / without data: nothing stored", () => {
        s.client._onWebrtcclientSessionStatusChanged(invite("INVITE sip:x SIP/2.0\r\nContent-Length: 0\r\n\r\n"));
        s.client._onWebrtcclientSessionStatusChanged(invite(undefined));
        s.client._onWebrtcclientSessionStatusChanged({ sessionId: "S1" });
        assert.deepEqual(s.client._RingtoneUrls, {});
    });

    test("INVITE with empty X-Ringtone: nothing stored", () => {
        s.client._onWebrtcclientSessionStatusChanged(invite("INVITE sip:x SIP/2.0\r\nX-Ringtone:  \r\n\r\n"));
        assert.deepEqual(s.client._RingtoneUrls, {});
    });

    test("_deinitRingtoneUrlFromSessionId / _deinitRingtoneUrls", (t) => {
        t.mock.timers.enable({ apis: ["setTimeout"] });
        s.client._onWebrtcclientSessionStatusChanged(invite("INVITE\r\nX-Ringtone: a\r\n\r\n", "A"));
        s.client._onWebrtcclientSessionStatusChanged(invite("INVITE\r\nX-Ringtone: b\r\n\r\n", "B"));
        assert.equal(s.client._deinitRingtoneUrlFromSessionId("A"), true);
        assert.equal(s.client._deinitRingtoneUrlFromSessionId("A"), false);
        assert.deepEqual(Object.keys(s.client._RingtoneUrls), ["B"]);
        s.client._deinitRingtoneUrls();
        assert.deepEqual(s.client._RingtoneUrls, {});
        assert.deepEqual(s.client._RingtoneUrlRemoveTimeoutIds, []);
    });

    test("CANCEL 'Call completed by 777' sets the responder", () => {
        const ci = withCall();
        s.client._onWebrtcclientSessionStatusChanged(cancel(reason("777")));
        assert.equal(ci.getResponder(), "777");
    });

    test("CANCEL 'Call completed by 777(Alice)' keeps the part before '('", () => {
        const ci = withCall();
        s.client._onWebrtcclientSessionStatusChanged(cancel(reason("777(Alice)")));
        assert.equal(ci.getResponder(), "777");
    });

    test("CANCEL not terminated: ignored", () => {
        const ci = withCall();
        s.client._onWebrtcclientSessionStatusChanged(cancel(reason("777"), "S1", "progress"));
        assert.equal(ci.getResponder(), undefined);
    });

    test("CANCEL without Reason / other reason text: no responder", () => {
        const ci = withCall();
        s.client._onWebrtcclientSessionStatusChanged(cancel("CANCEL sip:x SIP/2.0\r\n\r\n"));
        s.client._onWebrtcclientSessionStatusChanged(cancel('CANCEL\r\nReason: SIP ;cause=487 ;text="Request Terminated"\r\n\r\n'));
        assert.equal(ci.getResponder(), undefined);
    });

    test("CANCEL for a session we have no call for: no throw", () => {
        withCall("S1");
        s.client._onWebrtcclientSessionStatusChanged(cancel(reason("777"), "OTHER"));
    });
});

describe("ringtone selection on incoming call", () => {
    const incoming = (over = {}) => {
        const co = makeCallObject({ incoming: true, partyNumber: "0312345678", ...over });
        s.client._onCall(co);
        return co;
    };
    const lastRingtone = () => {
        const r = s.webphone.named("setIncomingRingtone");
        return r.length ? r[r.length - 1].args[0] : "(not set)";
    };

    test("_onCall adds the call info", () => {
        incoming();
        assert.equal(s.infos.getCallInfoCount(), 1);
    });

    test("outgoing call: ringtone untouched", () => {
        s.client._onCall(makeCallObject({ incoming: false }));
        assert.equal(lastRingtone(), "(not set)");
    });

    test("answered call is not treated as incoming", () => {
        s.client._onCall(makeCallObject({ incoming: true, answered: true }));
        assert.equal(lastRingtone(), "(not set)");
    });

    test("X-Ringtone from INVITE wins and is consumed", (t) => {
        t.mock.timers.enable({ apis: ["setTimeout"] });
        s.app.st.userRingtones = [{ ringtoneCaller: ".*", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "https://h/user.wav" }];
        s.client._onWebrtcclientSessionStatusChanged({ sessionId: "SX", incomingMessage: { method: "INVITE", data: "I\r\nX-Ringtone: https://h/x.wav\r\n\r\n" } });
        incoming({ rawSession: { sessionId: "SX" } });
        assert.equal(lastRingtone(), "https://h/x.wav");
        assert.equal(s.client._RingtoneUrls.SX, undefined);
        incoming({ rawSession: { sessionId: "SX" } });
        assert.equal(lastRingtone(), "https://h/user.wav");
    });

    test("user setting (URL) matching the caller", () => {
        s.app.st.userRingtones = [
            { ringtoneCaller: "^09", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "https://h/a.wav" },
            { ringtoneCaller: "^03", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "https://h/b.wav" },
            { ringtoneCaller: ".*", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "https://h/c.wav" },
        ];
        incoming();
        assert.equal(lastRingtone(), "https://h/b.wav");
    });

    test("user setting preset -> preset file URL", () => {
        s.app.st.userRingtones = [{ ringtoneCaller: ".*", ringtoneResourceType: "preset", preset: "bell.wav" }];
        s.app.st.presetFiles["bell.wav"] = { urlOrPath: "https://h/preset/bell.wav" };
        incoming();
        assert.equal(lastRingtone(), "https://h/preset/bell.wav");
    });

    test("user setting uploaded file -> object URL, cached and reused", () => {
        const blob = new Blob(["x"], { type: "audio/wav" });
        s.app.st.userRingtones = [{ ringtoneCaller: ".*", ringtoneResourceType: "uploadedFile", uploadedFileId: "f1" }];
        s.app.st.uploadedFiles = [{ id: "f0", file: blob }, { id: "f1", file: blob }];
        try {
            incoming();
            const u1 = lastRingtone();
            assert.match(u1, /^blob:/);
            incoming();
            assert.equal(lastRingtone(), u1);
            assert.ok(s.client.getObjectUrlCachesForRingtone().getObjectUrlCache("f1"));
        } finally {
            s.client.getObjectUrlCachesForRingtone().clearObjectUrlCaches();
        }
    });

    test("user setting uploaded file id not found -> falls back to system setting", () => {
        s.app.st.userRingtones = [{ ringtoneCaller: ".*", ringtoneResourceType: "uploadedFile", uploadedFileId: "zz" }];
        s.app.st.uploadedFiles = [];
        s.oc.sys.ringtones = [{ ringtoneCaller: ".*", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "https://h/sys.wav" }];
        incoming();
        assert.equal(lastRingtone(), "https://h/sys.wav");
    });

    test("only the first matching user rule is used (no fall-through to later rules)", () => {
        s.app.st.userRingtones = [
            { ringtoneCaller: ".*", ringtoneResourceType: "preset", preset: "missing.wav" },
            { ringtoneCaller: ".*", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "https://h/second.wav" },
        ];
        s.oc.sys.ringtones = [{ ringtoneCaller: ".*", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "https://h/sys.wav" }];
        incoming();
        assert.equal(lastRingtone(), "https://h/sys.wav");
    });

    test("no user rule matches -> system rule", () => {
        s.app.st.userRingtones = [{ ringtoneCaller: "^09", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "https://h/a.wav" }];
        s.oc.sys.ringtones = [{ ringtoneCaller: "^03", ringtoneResourceType: "preset", preset: "p.wav" }];
        s.app.st.presetFiles["p.wav"] = { urlOrPath: "https://h/p.wav" };
        incoming();
        assert.equal(lastRingtone(), "https://h/p.wav");
    });

    test("relative path is resolved against the app root URL", () => {
        s.app.st.userRingtones = [{ ringtoneCaller: ".*", ringtoneResourceType: "urlOrRelativePath", urlOrRelativePath: "sounds/r.wav" }];
        incoming();
        assert.ok(lastRingtone().startsWith("http://localhost/"));
        assert.ok(lastRingtone().endsWith("/sounds/r.wav"));
    });

    test("system uploadedFile is not supported -> empty", () => {
        s.oc.sys.ringtones = [{ ringtoneCaller: ".*", ringtoneResourceType: "uploadedFile", uploadedFileId: "f1" }];
        incoming();
        assert.equal(lastRingtone(), "");
    });

    test("no rules anywhere -> empty (default ringtone)", () => {
        s.oc.sys.ringtones = [];
        incoming();
        assert.equal(lastRingtone(), "");
    });

    test("system ringtone list missing -> default ringtone (falsy)", () => {
        s.oc.sys.ringtones = null;
        incoming();
        assert.ok(!lastRingtone());
    });
});

describe("initPhoneClient event wiring", () => {
    async function init(t, opts = {}) {
        t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
        const wp = makeFakeWebphone();
        globalThis.document = { getElementById: () => ({}) };
        globalThis.focus = () => {};
        window.Brekeke = { Phone: { render: (el, args) => { wp.renderArgs = args; return wp; }, getCurrentVersion: () => ({ webphone: "2.0", jssip: "3.0" }) } };
        const got = { ok: [], fail: [] };
        const client = new WebphonePhoneClient({ operatorConsoleAsParent: s.oc });
        s.oc.setCurrentCallIndex = (i) => client.getCallInfos().setCurrentCallIndexByOperatorConsole(i);
        await client.initPhoneClient({
            onInitSuccessFunction: (x) => got.ok.push(x),
            onInitFailFunction: (x) => got.fail.push(x),
            ...opts,
        }, { desktopNotificationInterval: 3 }, opts.userCore ?? null);
        return { client, wp, got, infos: client.getCallInfos() };
    }
    const palFake = (exts = [["100", "A"]]) => {
        const reqs = [];
        return { reqs, call_pal: (m, p) => { reqs.push({ m, p }); return Promise.resolve(m === "getExtensions" ? exts : "ok"); } };
    };

    test("render args subscribe to all users/lines/parks", async (t) => {
        const { wp } = await init(t);
        assert.equal(wp.renderArgs["webphone.pal.param.user"], "*");
        assert.equal(wp.renderArgs["webphone.pal.param.line"], "*");
        assert.equal(wp.renderArgs["webphone.pal.param.park"], "*");
        assert.equal(wp.renderArgs.notificationInterval, 3);
        assert.deepEqual(wp.renderArgs.palEvents.sort(), ["notify_line", "notify_park", "notify_serverstatus", "notify_status", "onClose", "onError"]);
    });

    test("phoneIndex from user settings is put into the account", async (t) => {
        const { wp } = await init(t, { userCore: { phoneIndex: 3 } });
        assert.equal(wp.renderArgs.accounts[0].phoneIndex, 3);
    });

    test("phoneIndex -1 is not put into the account", async (t) => {
        const { wp } = await init(t, { userCore: { phoneIndex: -1 } });
        assert.equal("phoneIndex" in wp.renderArgs.accounts[0], false);
    });

    test("locale: ja stays ja, others become en", async (t) => {
        s.app.st.language = "zh";
        const a = await init(t);
        assert.deepEqual(a.wp.ctx.intl.named("setLocale")[0].args, ["en"]);
        t.mock.timers.reset();
        s.app.st.language = "ja";
        const b = await init(t);
        assert.deepEqual(b.wp.ctx.intl.named("setLocale")[0].args, ["ja"]);
    });

    test("call / call_update / call_end drive the call list", async (t) => {
        const { wp, infos } = await init(t);
        const co = makeCallObject({ id: "c1", incoming: false });
        wp.emit("call", co);
        assert.equal(infos.getCallInfoCount(), 1);
        wp.emit("call_update", { ...co, partyName: "Upd" });
        assert.equal(infos.getCallInfoAt(0).getPartyName(), "Upd");
        wp.emit("call_end", co);
        assert.equal(infos.getCallInfoCount(), 0);
        wp.emit("call_end", co); // duplicate
        assert.equal(s.oc.named("onRemoveCallInfoByCallInfos").length, 1);
    });

    test("pal event: ready, notify_status reaches call infos and extensions status", async (t) => {
        const { wp, client, infos } = await init(t);
        const pal = palFake();
        wp.emit("pal", pal);
        assert.equal(client.isPalReady(), true);
        assert.equal(client.pal, pal);
        const co = makeCallObject({ id: "c1", pbxTalkerId: "11", holding: true });
        wp.emit("call", co);
        wp.emit("pal.notify_status", statusEvent({ status: "36", talker_id: "11" }));
        wp.emit("pal.notify_status", null); // ignored
        client.flushStatusEvents.flush();
        assert.equal(infos.getCallInfoAt(0).getIsHolding(), false);
        assert.equal(s.oc.state.extensionsStatus["100"].callStatus["11"], "talking");
        assert.equal(s.oc.named("onPalNotifyStatus").length, 1);
    });

    test("same pal emitted twice: listeners registered once", async (t) => {
        const { wp } = await init(t);
        const pal = palFake();
        wp.emit("pal", pal);
        wp.emit("pal", pal);
        assert.equal(wp.listeners["pal.notify_status"].length, 1);
    });

    test("notify_line / notify_park via webphone events", async (t) => {
        const { wp, client } = await init(t);
        wp.emit("pal", palFake());
        wp.emit("pal.notify_line", { line: "L1", status: "on" });
        wp.emit("pal.notify_park", { park: "700", status: "on" });
        client.flushLineEvents.flush();
        client.flushParkEvents.flush();
        assert.deepEqual(Object.keys(s.oc.state.linesStatus), ["L1"]);
        assert.deepEqual(Object.keys(s.oc.state.parksStatus), ["700"]);
    });

    test("pal.onClose not clean -> reconnecting warning; old handler still called", async (t) => {
        const { wp } = await init(t);
        const pal = palFake();
        let oldCalled = 0;
        pal.onClose = () => oldCalled++;
        wp.emit("pal", pal);
        pal.onClose({ wasClean: true });
        assert.equal(Notification.calls.length, 0);
        pal.onClose({ wasClean: false });
        assert.equal(oldCalled, 2);
        assert.equal(Notification.calls[0].type, "warning");
        assert.equal(Notification.calls[0].message, i18n.t("reconnecting_pbx"));
    });

    test("webrtcclient event: stored and sessionStatusChanged listener attached; replaced on re-emit", async (t) => {
        const { wp, client } = await init(t);
        const w1 = makeFakeWebrtcclient();
        wp.emit("webrtcclient", w1);
        assert.equal(client._webrtcclient, w1);
        const add = w1.named("addEventListener")[0].args;
        assert.equal(add[0], "sessionStatusChanged");
        assert.equal(wp.listeners.webrtcclient, undefined, "one-shot");
    });

    test("serverstatus active -> getExtensions, waits for webrtcclient, then success", async (t) => {
        const { wp, client, got } = await init(t);
        const pal = palFake([["100", "A"], ["200", "B"]]);
        wp.emit("pal", pal);
        wp.emit("pal.notify_serverstatus", { status: "active" });
        await tick();
        assert.equal(pal.reqs[0].m, "getExtensions");
        assert.deepEqual(pal.reqs[0].p, { tenant: "t1", pattern: "..*", limit: -1, type: "user", property_names: ["name"] });
        t.mock.timers.tick(1000);
        assert.equal(got.ok.length, 0, "no webrtcclient yet");
        client._webrtcclient = makeFakeWebrtcclient();
        t.mock.timers.tick(1000);
        assert.deepEqual(got.ok, [[{ id: "100", name: "A" }, { id: "200", name: "B" }]]);
        assert.equal(s.oc.named("onPalNotifyServerstatusByWebphonePhoneClient").length, 1);
    });

    test("no webrtcclient for 20 s -> WSS error notification", async (t) => {
        const { wp } = await init(t);
        wp.emit("pal", palFake());
        wp.emit("pal.notify_serverstatus", { status: "active" });
        await tick();
        t.mock.timers.tick(19000);
        assert.equal(Notification.calls.filter((c) => c.type === "error").length, 0);
        t.mock.timers.tick(1000);
        const e = Notification.calls.filter((c) => c.type === "error");
        assert.equal(e.length, 1);
        assert.equal(e[0].message, i18n.t("webrtc_wss_connection_failed"));
    });

    test("serverstatus not active: no initialize", async (t) => {
        const { wp } = await init(t);
        const pal = palFake();
        wp.emit("pal", pal);
        wp.emit("pal.notify_serverstatus", { status: "inactive" });
        await tick();
        assert.equal(pal.reqs.length, 0);
        assert.equal(s.oc.named("onPalNotifyServerstatusByWebphonePhoneClient").length, 1);
    });

    test("_initialize selects only devices that exist", async (t) => {
        const { wp, client } = await init(t);
        wp.emit("pal", palFake());
        wp.devices = { cameras: [{ deviceId: "cam1" }], mics: [{ deviceId: "micX" }], speakers: [{ deviceId: "spk1" }] };
        await client._initialize(null, { webphone_camera: "cam1", webphone_microphone: "mic1", webphone_speaker: "spk1" });
        assert.deepEqual(wp.named("setVideoInputDevice").map((c) => c.args[0]), ["cam1"]);
        assert.equal(wp.named("setAudioInputDevice").length, 0);
        assert.deepEqual(wp.named("setAudioOutputDevice").map((c) => c.args[0]), ["spk1"]);
        assert.equal(wp.named("acceptBrowserPermission").length, 1);
    });

    test("device token ok -> no failure; invalid -> onInitFailFunction", async (t) => {
        localStorage.setItem("br+dtoken+t1+100", "DT");
        const a = await init(t);
        const call = a.wp.named("setDeviceToken")[0].args[0];
        assert.deepEqual(call, { tenant: "t1", user: "100", hostname: "pbx.example", port: 8443, token: "DT" });
        assert.equal(a.got.fail.length, 0);
        t.mock.timers.reset();

        const wpBad = makeFakeWebphone();
        wpBad.deviceTokenResult = { ok: false };
        t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
        window.Brekeke.Phone.render = () => wpBad;
        const got = { fail: [] };
        const c2 = new WebphonePhoneClient({ operatorConsoleAsParent: s.oc });
        await c2.initPhoneClient({ onInitFailFunction: (e) => got.fail.push(e) }, { desktopNotificationInterval: 1 }, null);
        assert.equal(got.fail.length, 1);
        assert.equal(got.fail[0].name, "WebphoneInvalidDeviceTokenError");
    });

    test("deinit removes listeners, cleans up the webphone and the webrtc listener", async (t) => {
        const { wp, client } = await init(t);
        const w1 = makeFakeWebrtcclient();
        wp.emit("webrtcclient", w1);
        wp.emit("pal", palFake());
        client.deinitPhoneClient();
        assert.equal(client.isPalReady(), false);
        assert.equal(client.getWebphone(), null);
        assert.equal(client._webrtcclient, null);
        assert.equal(wp.named("cleanup").length, 1);
        assert.equal(w1.named("removeEventListener")[0].args[0], "sessionStatusChanged");
        for (const n of ["call", "call_update", "call_end", "pal", "pal.notify_status", "pal.notify_line", "pal.notify_park", "pal.notify_serverstatus", "error", "close"]) {
            assert.equal(wp.listeners[n], undefined, n);
        }
    });
});
