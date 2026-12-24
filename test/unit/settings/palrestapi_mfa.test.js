// PalRestApi._doMfa: failures reach the caller as the original error.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import BrekekeOperatorConsole from "../stubs/index.js";
import PalRestApi from "../../../src/PalRestApi";

const origError = console.error;
const origLog = console.log;
let logged;
beforeEach(() => { logged = []; console.error = (...a) => logged.push(a); console.log = () => {}; });
afterEach(() => { console.error = origError; console.log = origLog; });

function api({ check, start }) {
    const p = new PalRestApi();
    p.callPalRestApiMethodAsync = async () => check();
    p._startMfa = async () => start();
    return p;
}
const run = (p, token) => p._doMfa("t", "u", "p", "h", 1, "pbx", token);
const boom = (e) => () => { throw e; };

test("_doMfa: device_token/check failure rejects with that error", async () => {
    const err = new Error("check");
    await assert.rejects(run(api({ check: boom(err) }), "tok"), (e) => e === err);
    assert.equal(logged.length, 1);
});

test("_doMfa: mfa/start failure after a rejected token rejects with that error", async () => {
    const err = new Error("start");
    await assert.rejects(run(api({ check: () => ({ status: "NG" }), start: boom(err) }), "tok"), (e) => e === err);
});

test("_doMfa: mfa/start failure without a token rejects with that error", async () => {
    const err = new Error("start");
    await assert.rejects(run(api({ start: boom(err) }), null), (e) => e === err);
});

test("_doMfa: results are unchanged", async () => {
    BrekekeOperatorConsole.setStaticInstance({ onStartMfaOK() {} });
    const ng = () => ({ status: "NG" });
    assert.equal(await run(api({ check: () => ({ status: "OK" }) }), "tok"), 1);
    assert.equal(await run(api({ check: ng, start: () => ({ status: "OK", type: "code" }) }), "tok"), 2);
    assert.equal(await run(api({ check: ng, start: () => ({ status: "OK", type: "none" }) }), "tok"), 1);
    assert.equal(await run(api({ check: ng, start: ng }), "tok"), 0);
    BrekekeOperatorConsole.setStaticInstance(null);
});
