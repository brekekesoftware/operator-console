// Shared fakes for the call tests (imported by *.test.js; not a test entry itself).

// Object that records every method call. Methods given in `impl` run (and are recorded too);
// any other method is a no-op recorder returning undefined.
export function makeRecorder(impl = {}) {
    const calls = [];
    const target = { calls };
    const proxy = new Proxy(target, {
        get(t, prop) {
            if (prop in t) return t[prop];
            if (prop === "then" || typeof prop === "symbol") return undefined;
            const fn = impl[prop];
            if (fn !== undefined && typeof fn !== "function") return fn;
            return (...args) => {
                calls.push({ name: prop, args });
                return fn ? fn.apply(proxy, args) : undefined;
            };
        },
        set(t, prop, v) { t[prop] = v; return true; },
    });
    target.named = (name) => calls.filter((c) => c.name === name);
    target.names = () => calls.map((c) => c.name);
    target.clear = () => { calls.length = 0; };
    return proxy;
}

// Fake operator console (the "parent" of a phone client). setCurrentCallIndex forwards to the
// call infos like index.jsx does. `getCallInfos` is a thunk so the client can be created later.
export function makeFakeOC(getCallInfos, impl = {}) {
    const state = {
        username: "100",
        tenant: "t1",
        extensionsStatus: {},
        monitoringExtension: "",
        linesStatus: {},
        usingLine: "",
        parksStatus: {},
        myParksStatus: {},
    };
    const extStatus = makeRecorder();
    const oc = makeRecorder({
        setCurrentCallIndex(i) { getCallInfos().setCurrentCallIndexByOperatorConsole(i); },
        getLoggedinUsername() { return state.username; },
        getLoggedinTenant() { return state.tenant; },
        getExtensionsStatus() { return state.extensionsStatus; },
        getMonitoringExtension() { return state.monitoringExtension; },
        getExtensionsStatusInstance() { return extStatus; },
        setExtensionsStatusAndMonitoringExtension(s, m) { state.extensionsStatus = s; state.monitoringExtension = m; },
        getLinesStatus() { return state.linesStatus; },
        getUsingLine() { return state.usingLine; },
        setLinesStatusAndUsingLine(l, u) { state.linesStatus = l; state.usingLine = u; },
        getParksStatus() { return state.parksStatus; },
        getMyParksStatus() { return state.myParksStatus; },
        setParksStatusAndMyParksStatus(p, m) { state.parksStatus = p; state.myParksStatus = m; },
        ...impl,
    });
    oc.state = state;
    oc.extStatus = extStatus;
    return oc;
}

// Fake PAL (WebSocket style: pal.method(options, onOk, onErr)). Each call is kept in `requests`;
// the test answers with req.ok(res) / req.err(e). `autoOk` answers immediately with the given value.
export function makeFakePal(autoOk) {
    const requests = [];
    const pal = new Proxy({ requests }, {
        get(t, prop) {
            if (prop in t) return t[prop];
            if (prop === "then" || typeof prop === "symbol") return undefined;
            return (options, ok, err) => {
                if (typeof options === "function") { err = ok; ok = options; options = undefined; } // login(ok, err)
                const req = { method: prop, options, ok, err };
                requests.push(req);
                if (autoOk !== undefined && ok) ok(autoOk, {});
            };
        },
        set(t, prop, v) { t[prop] = v; return true; },
    });
    pal.last = (method) => {
        const r = method ? requests.filter((q) => q.method === method) : requests;
        return r[r.length - 1];
    };
    pal.of = (method) => requests.filter((q) => q.method === method);
    return pal;
}

// Fake webphone PAL (promise style: pal.call_pal(method, params)).
export function makeFakeCallPal(result = "ok") {
    const requests = [];
    return {
        requests,
        call_pal(method, params) {
            requests.push({ method, params });
            return typeof result === "function" ? result(method, params) : Promise.resolve(result);
        },
    };
}

// PAL notify_status event as PAL sends it (all values are strings).
export function statusEvent(over = {}) {
    return {
        tenant: "t1",
        user: "100",
        talker_id: "11",
        room_id: "r1",
        status: "0",
        phone_idx: "1",
        role: "c",
        other_number: "200",
        other_display_name: "Bob",
        time: "1700000000000",
        ...over,
    };
}

// Minimal webphone call object (the fields WebphoneCallInfo copies).
let nextId = 1;
export function makeCallObject(over = {}) {
    const id = over.id ?? "call-" + nextId++;
    const co = {
        id,
        pbxRoomId: "r-" + id,
        pbxTalkerId: "t-" + id,
        incoming: false,
        answered: false,
        answeredAt: 0,
        partyNumber: "200",
        partyName: "Bob",
        holding: false,
        recording: false,
        muted: false,
        rawSession: { sessionId: "s-" + id },
        calls: [],
        ...over,
    };
    const rec = (name, ret) => function (...args) { co.calls.push({ name, args }); return typeof ret === "function" ? ret(...args) : ret; };
    for (const name of ["hangup", "answer", "toggleHoldWithCheck", "toggleMuted", "toggleRecording", "setHoldWithCallkeep", "toggleVideo"]) {
        if (!(name in over)) co[name] = rec(name);
    }
    if (!("conferenceTransferring" in over)) co.conferenceTransferring = rec("conferenceTransferring", () => Promise.resolve(true));
    return co;
}

export const tick = () => new Promise((r) => setImmediate(r));
