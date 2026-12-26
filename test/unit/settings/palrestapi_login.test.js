// PalRestApi.initPalRestApi: a rejected device token (401) is dropped and the login is retried once without it.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import BrekekeOperatorConsole from "../stubs/index.js";
import PalRestApi from "../../../src/PalRestApi";

const KEY = "br+dtoken+t+u";
const orig = { error: console.error, log: console.log, fetch: globalThis.fetch };
beforeEach(() => {
    console.error = console.log = () => {};
    BrekekeOperatorConsole.setStaticInstance({ setMfaRequired() {} });
    localStorage.clear();
});
afterEach(() => {
    console.error = orig.error;
    console.log = orig.log;
    globalThis.fetch = orig.fetch;
    BrekekeOperatorConsole.setStaticInstance(null);
});

const ok = { ok: true, status: 200, json: async () => ({ token: "T" }) };
const ng = (status) => ({ ok: false, status, text: async () => "rejected" });

/** Runs one login. Resolves after the first callback plus a tick, so that a second callback would be seen. */
async function login(responses) {
    const bodies = [], calls = [];
    globalThis.fetch = async (url, o) => { bodies.push(JSON.parse(o.body)); return responses.shift(); };
    await new Promise((resolve) => {
        const done = (name) => (arg) => { calls.push([name, arg]); setTimeout(resolve, 20); };
        new PalRestApi().initPalRestApi({
            tenant: "t", username: "u", password: "p", hostname: "h", port: 1, pbxDirectoryName: "pbx",
            onInitSuccessFunction: done("success"), onInitFailFunction: done("fail"),
        });
    });
    return { bodies, calls };
}

test("login: 401 with a device token retries without it and succeeds", async () => {
    localStorage.setItem(KEY, "old");
    const { bodies, calls } = await login([ng(401), ok]);
    assert.deepEqual(bodies.map((b) => b.device_token), ["old", undefined]);
    assert.deepEqual(calls, [["success", undefined]]);
    assert.equal(localStorage.getItem(KEY), null);
});

test("login: when the retry is rejected too, it fails once with that status", async () => {
    localStorage.setItem(KEY, "old");
    const { bodies, calls } = await login([ng(401), ng(401)]);
    assert.equal(bodies.length, 2);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "fail");
    assert.equal(calls[0][1].status, 401);
});

test("login: 401 without a device token, or another status with one, is not retried", async () => {
    let r = await login([ng(401)]);
    assert.equal(r.bodies.length, 1);
    assert.equal(r.calls[0][1].status, 401);
    localStorage.setItem(KEY, "keep");
    r = await login([ng(500)]);
    assert.equal(r.bodies.length, 1);
    assert.equal(r.calls[0][1].status, 500);
    assert.equal(localStorage.getItem(KEY), "keep");
});

test("login: an MFA start that is not OK fails with an Error", async () => {
    const p = { ok: true, status: 200, json: async () => ({ token: "T", mfa_required: true }) };
    const orig = PalRestApi.prototype._startMfa;
    PalRestApi.prototype._startMfa = async () => ({ status: "NG" });
    try {
        const { calls } = await login([p]);
        assert.equal(calls.length, 1);
        assert.equal(calls[0][0], "fail");
        assert.ok(calls[0][1] instanceof Error);
    } finally { PalRestApi.prototype._startMfa = orig; }
});
