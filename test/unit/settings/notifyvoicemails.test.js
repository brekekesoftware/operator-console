import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import NotifyVoicemailsInfo from "../../../src/NotifyVoicemailsInfo";
import BrekekeOperatorConsole from "../stubs/index.js";
import Notification from "antd/lib/notification";

const parent = { getLoggedinUsername: () => "alice" };

function installOc(result) {
    const oc = {
        calls: [], states: [],
        getPalRestApi: () => ({
            callPalRestApiMethodAsync: (opts) => { oc.calls.push(opts); return typeof result === "function" ? result() : Promise.resolve(result); },
        }),
        setState(s) { oc.states.push(s); },
    };
    BrekekeOperatorConsole.setStaticInstance(oc);
    return oc;
}

beforeEach(() => Notification.reset());

test("initially unknown (undefined)", () => {
    assert.equal(new NotifyVoicemailsInfo(parent).hasVoicemail(), undefined);
});

test("login: asks getVoicemails offset 0 limit 1", async () => {
    const oc = installOc([]);
    await new NotifyVoicemailsInfo(parent).onLoggedinForNotifyVoicemailsInfo(null);
    assert.deepEqual(oc.calls, [{ methodName: "getVoicemails", methodParams: { offset: 0, limit: 1 } }]);
});

test("login: one voicemail -> true and rerender", async () => {
    const oc = installOc([{ id: 1 }]);
    const n = new NotifyVoicemailsInfo(parent);
    await n.onLoggedinForNotifyVoicemailsInfo(null);
    assert.equal(n.hasVoicemail(), true);
    assert.deepEqual(oc.states, [{ rerender: true }]);
});

test("login: empty list -> false, no rerender", async () => {
    const oc = installOc([]);
    const n = new NotifyVoicemailsInfo(parent);
    await n.onLoggedinForNotifyVoicemailsInfo(null);
    assert.equal(n.hasVoicemail(), false);
    assert.equal(oc.states.length, 0);
});

test("login: API failure -> notification, hasVoicemail falsy", async () => {
    installOc(() => Promise.reject(new Error("net")));
    const origErr = console.error; console.error = () => {};
    const n = new NotifyVoicemailsInfo(parent);
    try { await n.onLoggedinForNotifyVoicemailsInfo(null); } finally { console.error = origErr; }
    assert.equal(!!n.hasVoicemail(), false);
    assert.equal(Notification.calls.length, 1);
    assert.equal(Notification.calls[0].type, "error");
});

test("logout resets to undefined", async () => {
    installOc([{ id: 1 }]);
    const n = new NotifyVoicemailsInfo(parent);
    await n.onLoggedinForNotifyVoicemailsInfo(null);
    n.onLogoutForNotifyVoicemailsInfo(null);
    assert.equal(n.hasVoicemail(), undefined);
});

for (const field of ["saved", "new", "read"]) {
    test(`event for me with ${field}>0 -> true`, () => {
        const n = new NotifyVoicemailsInfo(parent);
        assert.equal(n.onPalNotifyVoiceMailDebounceByOperatorConsole(null, [{ user: "alice", [field]: 1 }]), true);
        assert.equal(n.hasVoicemail(), true);
    });
}

test("event for me with all zero -> false (updated)", () => {
    const n = new NotifyVoicemailsInfo(parent);
    n._hasVoicemail = true;
    assert.equal(n.onPalNotifyVoiceMailDebounceByOperatorConsole(null, [{ user: "alice", saved: 0, new: 0, read: 0 }]), true);
    assert.equal(n.hasVoicemail(), false);
});

test("event counts as strings are not integers -> false", () => {
    const n = new NotifyVoicemailsInfo(parent);
    n.onPalNotifyVoiceMailDebounceByOperatorConsole(null, [{ user: "alice", new: "3" }]);
    assert.equal(n.hasVoicemail(), false);
});

test("event for another user is ignored", () => {
    const n = new NotifyVoicemailsInfo(parent);
    assert.equal(n.onPalNotifyVoiceMailDebounceByOperatorConsole(null, [{ user: "bob", new: 5 }]), false);
    assert.equal(n.hasVoicemail(), undefined);
});

test("batch: the last event for me wins", () => {
    const n = new NotifyVoicemailsInfo(parent);
    const evs = [{ user: "alice", new: 1 }, { user: "alice", new: 0 }, { user: "bob", new: 9 }];
    assert.equal(n.onPalNotifyVoiceMailDebounceByOperatorConsole(null, evs), true);
    assert.equal(n.hasVoicemail(), false);
});

test("batch: earlier events are not read once a later one for me matched", () => {
    const n = new NotifyVoicemailsInfo(parent);
    const evs = [{ user: "alice", new: 0 }, { user: "alice", saved: 2 }];
    n.onPalNotifyVoiceMailDebounceByOperatorConsole(null, evs);
    assert.equal(n.hasVoicemail(), true);
});

test("batch: only other users -> not updated", () => {
    const n = new NotifyVoicemailsInfo(parent);
    assert.equal(n.onPalNotifyVoiceMailDebounceByOperatorConsole(null, [{ user: "x" }, { user: "y" }]), false);
});

test("batch: empty -> not updated", () => {
    const n = new NotifyVoicemailsInfo(parent);
    assert.equal(n.onPalNotifyVoiceMailDebounceByOperatorConsole(null, []), false);
});
