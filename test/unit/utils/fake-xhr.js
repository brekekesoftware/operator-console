// Minimal XMLHttpRequest stand-in for FilesFile / FileInfosLoader tests. Not a test file.
export default class FakeXHR {
    static instances = [];
    static install() {
        FakeXHR.instances = [];
        globalThis.XMLHttpRequest = FakeXHR;
    }
    static last() {
        return FakeXHR.instances[FakeXHR.instances.length - 1];
    }
    constructor() {
        this.readyState = 0;
        this.status = 0;
        this.responseText = "";
        this.timeout = 0;
        this.sent = false;
        FakeXHR.instances.push(this);
    }
    open(method, url, async) {
        this.method = method;
        this.url = url;
        this.async = async;
        this.readyState = 1;
    }
    send(body) {
        this.sent = true;
        this.body = body;
    }
    respond(status, text = "") {
        this.readyState = 4;
        this.status = status;
        this.responseText = text;
        this.onload && this.onload({});
    }
    fireError() {
        this.onerror && this.onerror({ type: "error" });
    }
    fireTimeout() {
        this.ontimeout && this.ontimeout({ type: "timeout" });
    }
}
