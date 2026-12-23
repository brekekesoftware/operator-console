import { test, describe } from "node:test";
import assert from "node:assert/strict";
import ExtensionsStatus from "../../../src/ExtensionsStatus";

function make() {
    const calls = [];
    const campon = { onDeleteExtensionStatusFromExtensionsStatus: (caller, ext, talker) => calls.push([caller, ext, talker]) };
    const oc = { getCampon: () => campon };
    return { es: new ExtensionsStatus(oc), oc, calls };
}
const ev = (user, talker_id) => ({ user, talker_id });

describe("ExtensionsStatus", () => {
    test("parent getter", () => {
        const { es, oc } = make();
        assert.equal(es.getOperatorConsoleAsParent(), oc);
    });

    describe("onDeleteExtensionStatusProperty", () => {
        test("extension absent -> notifies campon", () => {
            const { es, calls } = make();
            es.onDeleteExtensionStatusProperty(null, {}, "1.callStatus.t", "hanging", ev("1", "t"));
            assert.deepEqual(calls.map((c) => c.slice(1)), [["1", "t"]]);
            assert.equal(calls[0][0], es);
        });
        test("extension object empty -> notifies", () => {
            const { es, calls } = make();
            es.onDeleteExtensionStatusProperty(null, { 1: {} }, "", "hanging", ev("1", "t"));
            assert.equal(calls.length, 1);
        });
        test("talker removed but other talkers remain -> notifies (per talker)", () => {
            const { es, calls } = make();
            es.onDeleteExtensionStatusProperty(null, { 1: { callStatus: { other: "talking" } } }, "", "hanging", ev("1", "t"));
            assert.deepEqual(calls.map((c) => c.slice(1)), [["1", "t"]]);
        });
        test("talker still present -> no notification", () => {
            const { es, calls } = make();
            es.onDeleteExtensionStatusProperty(null, { 1: { callStatus: { t: "talking" } } }, "", "hanging", ev("1", "t"));
            assert.equal(calls.length, 0);
        });
        test("numeric talker id matches string key", () => {
            const { es, calls } = make();
            es.onDeleteExtensionStatusProperty(null, { 1: { callStatus: { 5: "talking" } } }, "", "hanging", ev("1", 5));
            assert.equal(calls.length, 0);
        });
        test("inherited keys do not count (hasOwn)", () => {
            const { es, calls } = make();
            const st = Object.create({ 1: { callStatus: { t: "talking" } } });
            es.onDeleteExtensionStatusProperty(null, st, "", "hanging", ev("1", "t"));
            assert.equal(calls.length, 1);
        });
        test("extension present without callStatus does not throw",
            { todo: "BUG(latent): ExtensionsStatus.js:62 Object.hasOwn(undefined, ...) throws TypeError when the extension entry has other keys but no callStatus" },
            () => {
                const { es, calls } = make();
                es.onDeleteExtensionStatusProperty(null, { 1: { registered: true } }, "", "hanging", ev("1", "t"));
                assert.equal(calls.length, 1);
            });
    });

    test("onSetExtensionStatusProperty is a no-op", () => {
        const { es, calls } = make();
        assert.equal(es.onSetExtensionStatusProperty(null, {}, "1.callStatus.t", "talking", ev("1", "t")), undefined);
        assert.equal(calls.length, 0);
    });

    describe("_getExtensionIdByPropertyPath", () => {
        test("takes the part before the first dot", () => {
            assert.equal(ExtensionsStatus._getExtensionIdByPropertyPath("1001.callStatus.abc"), "1001");
            assert.equal(ExtensionsStatus._getExtensionIdByPropertyPath(".x"), "");
        });
        test("no dot -> empty string (substring(0,-1))", () => {
            assert.equal(ExtensionsStatus._getExtensionIdByPropertyPath("1001"), "");
        });
    });
});
