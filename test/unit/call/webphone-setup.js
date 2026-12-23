// Shared setup for the webphone call tests (not a test entry).
import WebphonePhoneClient from "../../../src/WebphonePhoneClient";
import BrekekeOperatorConsole from "../stubs/index"; // same module the sources get for ./index
import Notification from "antd/lib/notification";
import { makeFakeOC, makeFakeCallPal, makeRecorder } from "./fakes";

export function quiet() {
    console.log = () => {};
    console.error = () => {};
    console.warn = () => {};
}

// Minimal event emitter standing in for the Brekeke.Phone webphone object.
export function makeFakeWebphone(over = {}) {
    const listeners = {};
    const wp = makeRecorder({
        on(name, fn) { (listeners[name] ||= []).push(fn); },
        removeAllListeners(name) { delete listeners[name]; },
        getCurrentAccountCtx() { return wp.ctx; },
        setDeviceToken() { return Promise.resolve(wp.deviceTokenResult); },
        getAvailableCameras() { return Promise.resolve(wp.devices.cameras); },
        getAvailableMicrophones() { return Promise.resolve(wp.devices.mics); },
        getAvailableSpeakers() { return Promise.resolve(wp.devices.speakers); },
        ...over,
    });
    wp.listeners = listeners;
    wp.emit = (name, ...args) => (listeners[name] || []).map((fn) => fn(...args));
    wp.ctx = { call: { calls: [] }, intl: makeRecorder() };
    wp._notificationOptions = {};
    wp.deviceTokenResult = { ok: true };
    wp.devices = { cameras: [], mics: [], speakers: [] };
    return wp;
}

export function makeFakeWebrtcclient() {
    const sessions = {};
    const terminated = [];
    const w = makeRecorder({
        getSession(id) {
            return sessions[id] ||= { rtcSession: { terminate: () => terminated.push(id) } };
        },
    });
    w.terminated = terminated;
    return w;
}

// User/system settings data the webphone client reads through the app instance.
export function makeApp(over = {}) {
    const st = {
        userRingtones: null,
        userDtmfMode: undefined,
        systemDtmfMode: undefined,
        presetFiles: {},
        uploadedFiles: [],
        phoneIndex: -1,
        userData: {},
        language: "en",
    };
    const app = makeRecorder({
        getUserSettingsData() {
            return {
                getRingtoneInfos2Array: () => st.userRingtones,
                getDtmfSendMode: () => st.userDtmfMode,
                getPhoneIndex: () => st.phoneIndex,
                getData: () => st.userData,
            };
        },
        getSystemSettingsData() { return { getDtmfSendMode: () => st.systemDtmfMode }; },
        getPresetRingtoneSoundFilesInfos() { return { getFileInfoByFilename: (n) => st.presetFiles[n] }; },
        getUserSettingsRingtoneFiles() { return { getRingtoneFileDataArray: () => st.uploadedFiles }; },
        getLoggedinLanguage() { return st.language; },
        getLoginTenantname() { return "t1"; },
        getLoginUsername() { return "100"; },
        getLoginHostname() { return "pbx.example"; },
        getLoginPort() { return 8443; },
        ...over,
    });
    app.st = st;
    return app;
}

export function setupWebphone() {
    let client;
    const sys = { ringtones: null };
    const oc = makeFakeOC(() => client.getCallInfos(), {
        getSystemSettingsData() { return { getRingtoneInfos2: () => sys.ringtones }; },
    });
    oc.sys = sys;
    client = new WebphonePhoneClient({ operatorConsoleAsParent: oc });
    const app = makeApp();
    BrekekeOperatorConsole.setStaticInstance(app);
    Notification.reset();
    const pal = makeFakeCallPal("ok");
    client.pal = pal;
    const webphone = makeFakeWebphone();
    client._webphone = webphone;
    const webrtc = makeFakeWebrtcclient();
    client._webrtcclient = webrtc;
    const infos = client.getCallInfos();
    const fire = (...events) => {
        for (const e of events) { client.statusEvents.push(e); client.flushStatusEvents(); }
        client.flushStatusEvents.flush();
    };
    return { client, oc, app, pal, webphone, webrtc, infos, fire };
}
