// Shared setup for the PAL call tests (not a test entry).
import PalPhoneClient from "../../../src/PalPhoneClient";
import BrekekeOperatorConsole from "../stubs/index"; // same module the sources get for ./index
import Notification from "antd/lib/notification";
import { makeFakeOC, makeFakePal, makeRecorder } from "./fakes";

// PalPhoneClient does `new PalWrapper()` (a global from pal.js in the browser).
export class FakePalWrapper {
    constructor() { this.pal = makeFakePal(); FakePalWrapper.last = this; this.deinited = 0; }
    initPalWrapper(o) { this.opts = o; }
    getPal(o) { this.getPalOptions = o; return this.pal; }
    deinitPalWrapper() { this.deinited++; }
}
globalThis.PalWrapper = FakePalWrapper;

export function quiet() {
    console.log = () => {};
    console.error = () => {};
    console.warn = () => {};
}

export function setupPal() {
    let client;
    const oc = makeFakeOC(() => client.getCallInfos());
    client = new PalPhoneClient({ operatorConsoleAsParent: oc });
    const pal = makeFakePal();
    client._pal = pal;
    client.statusEvents = [];
    client.parkEvents = [];
    client.lineEvents = [];
    const app = makeRecorder();
    BrekekeOperatorConsole.setStaticInstance(app);
    Notification.reset();
    const infos = client.getCallInfos();
    // Deliver notify_status events as one debounced batch.
    const fire = (...events) => {
        for (const e of events) { client.statusEvents.push(e); client.flushStatusEvents(); }
        client.flushStatusEvents.flush();
    };
    return { client, oc, pal, app, infos, fire };
}
