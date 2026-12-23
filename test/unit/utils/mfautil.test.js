import { test, describe, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import MfaUtil from "../../../src/MfaUtil";

const VK = "brekeke_operator-console_mfa_block_verify_timelimit";
const RK = "brekeke_operator-console_mfa_block_resend_timelimit";
const NOW = 1_700_000_000_000;

// Own fake clock: node 22's mock.timers keeps an interval running when clearInterval is called from its own callback.
const clock = {
    now: NOW,
    seq: 0,
    timers: new Map(),
    tick(ms) {
        const end = clock.now + ms;
        for (;;) {
            let t = null;
            for (const c of clock.timers.values()) if (c.at <= end && (!t || c.at < t.at)) t = c;
            if (!t) break;
            clock.now = t.at;
            t.at += t.ms;
            t.fn();
        }
        clock.now = end;
    },
};
const mockTimers = {
    tick: (ms) => clock.tick(ms),
};
beforeEach(() => {
    localStorage.clear();
    clock.now = NOW;
    clock.timers.clear();
    mock.method(Date, "now", () => clock.now);
    mock.method(window, "setInterval", (fn, ms) => { const id = ++clock.seq; clock.timers.set(id, { fn, ms, at: clock.now + ms }); return id; });
    mock.method(window, "clearInterval", (id) => { clock.timers.delete(id); });
    const m = MfaUtil.getStaticInstance();
    m.stopWatchBlockVerify();
    m.stopWatchBlockResend();
});
afterEach(() => {
    mock.restoreAll();
});

describe("MfaUtil singleton and keys", () => {
    test("getStaticInstance and new return the same object", () => {
        const a = MfaUtil.getStaticInstance();
        assert.equal(new MfaUtil(), a);
        assert.equal(MfaUtil.getStaticInstance(), a);
    });
    test("storage keys", () => {
        assert.equal(MfaUtil.getBlockVerifyKey(), VK);
        assert.equal(MfaUtil.getBlockResendKey(), RK);
        assert.notEqual(VK, RK);
    });
});

describe("MfaUtil verify block (10 s)", () => {
    test("no key -> null, can verify", () => {
        const m = MfaUtil.getStaticInstance();
        assert.equal(m.getBlockVerifyTimelimit(), null);
        assert.equal(m.canVerifyMfaCode(), true);
    });
    test("reset sets now+10000 and blocks", () => {
        const m = MfaUtil.getStaticInstance();
        m.resetBlockVerifyTimelimit();
        assert.equal(localStorage.getItem(VK), String(NOW + 10000));
        assert.equal(m.getBlockVerifyTimelimit(), NOW + 10000);
        assert.equal(m.canVerifyMfaCode(), false);
    });
    test("still blocked exactly at the limit, free 1 ms after", () => {
        const m = MfaUtil.getStaticInstance();
        m.resetBlockVerifyTimelimit();
        mockTimers.tick(10000);
        assert.equal(m.canVerifyMfaCode(), false);
        mockTimers.tick(1);
        assert.equal(m.canVerifyMfaCode(), true);
    });
    test("garbage / zero value -> can verify", () => {
        const m = MfaUtil.getStaticInstance();
        localStorage.setItem(VK, "abc");
        assert.ok(Number.isNaN(m.getBlockVerifyTimelimit()));
        assert.equal(m.canVerifyMfaCode(), true);
        localStorage.setItem(VK, "0");
        assert.equal(m.canVerifyMfaCode(), true);
    });
    test("verify and resend are independent", () => {
        const m = MfaUtil.getStaticInstance();
        m.resetBlockVerifyTimelimit();
        assert.equal(m.canResendMfaCode(), true);
    });
});

describe("MfaUtil resend block (30 s)", () => {
    test("reset sets now+30000", () => {
        const m = MfaUtil.getStaticInstance();
        m.resetBlockResendTimelimit();
        assert.equal(m.getBlockResendTimelimit(), NOW + 30000);
        assert.equal(m.canResendMfaCode(), false);
        mockTimers.tick(30001);
        assert.equal(m.canResendMfaCode(), true);
    });
    test("garbage value -> can resend", () => {
        localStorage.setItem(RK, "x");
        assert.equal(MfaUtil.getStaticInstance().canResendMfaCode(), true);
    });
});

for (const kind of ["Verify", "Resend"]) {
    const key = kind === "Verify" ? VK : RK;
    const ms = kind === "Verify" ? 10000 : 30000;
    const start = (m, f) => m[`startWatchBlock${kind}`](f);
    const stop = (m) => m[`stopWatchBlock${kind}`]();
    const reset = (m) => m[`resetBlock${kind}Timelimit`]();

    describe(`MfaUtil.startWatchBlock${kind}`, () => {
        test("no key: calls back synchronously and returns false", () => {
            const m = MfaUtil.getStaticInstance();
            let n = 0;
            assert.equal(start(m, () => n++), false);
            assert.equal(n, 1);
            assert.equal(stop(m), false);
        });
        test("fires once after the limit passes and removes the key", () => {
            const m = MfaUtil.getStaticInstance();
            reset(m);
            let n = 0;
            assert.equal(start(m, () => n++), true);
            mockTimers.tick(ms);
            assert.equal(n, 0);
            mockTimers.tick(1000);
            assert.equal(n, 1);
            assert.equal(localStorage.getItem(key), null);
            mockTimers.tick(5000);
            assert.equal(n, 1, "interval is stopped");
            assert.equal(stop(m), false);
        });
        test("second start while watching returns false", () => {
            const m = MfaUtil.getStaticInstance();
            reset(m);
            assert.equal(start(m, () => {}), true);
            assert.equal(start(m, () => {}), false);
            assert.equal(stop(m), true);
        });
        test("stop prevents the callback", () => {
            const m = MfaUtil.getStaticInstance();
            reset(m);
            let n = 0;
            start(m, () => n++);
            assert.equal(stop(m), true);
            mockTimers.tick(ms + 5000);
            assert.equal(n, 0);
        });
        test("key removed elsewhere: fires at next tick", () => {
            const m = MfaUtil.getStaticInstance();
            reset(m);
            let n = 0;
            start(m, () => n++);
            localStorage.removeItem(key);
            mockTimers.tick(1000);
            assert.equal(n, 1);
        });
        test("key becomes garbage: fires and removes it", () => {
            const m = MfaUtil.getStaticInstance();
            reset(m);
            let n = 0;
            start(m, () => n++);
            localStorage.setItem(key, "zzz");
            mockTimers.tick(1000);
            assert.equal(n, 1);
            assert.equal(localStorage.getItem(key), null);
        });
        test("limit extended while watching: waits for the new limit", () => {
            const m = MfaUtil.getStaticInstance();
            reset(m);
            let n = 0;
            start(m, () => n++);
            mockTimers.tick(ms - 1000);
            reset(m);
            mockTimers.tick(2000);
            assert.equal(n, 0);
            mockTimers.tick(ms);
            assert.equal(n, 1);
        });
    });
}
