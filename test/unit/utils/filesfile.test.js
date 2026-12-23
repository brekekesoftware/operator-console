import { test, describe, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import FakeXHR from "./fake-xhr";
import FilesFile from "../../../src/FilesFile";
import FileInfosLoader from "../../../src/FileInfosLoader";

beforeEach(() => FakeXHR.install());

// Loads text through FilesFile and returns getFileNames().
function parse(text) {
    const ff = new FilesFile();
    let ok = 0;
    ff.load({ urlOrPath: "x/filenames.txt", successFunction: () => ok++ });
    FakeXHR.last().respond(200, text);
    assert.equal(ok, 1);
    return ff.getFileNames();
}

describe("FilesFile request", () => {
    test("GET async to urlOrPath with send(null)", () => {
        new FilesFile().load({ urlOrPath: "a/b.txt" });
        const x = FakeXHR.last();
        assert.equal(x.method, "GET");
        assert.equal(x.url, "a/b.txt");
        assert.equal(x.async, true);
        assert.equal(x.body, null);
    });
    test("deprecated 'url' used when urlOrPath missing", () => {
        new FilesFile().load({ url: "old.txt" });
        assert.equal(FakeXHR.last().url, "old.txt");
    });
    test("urlOrPath wins over url", () => {
        new FilesFile().load({ urlOrPath: "new.txt", url: "old.txt" });
        assert.equal(FakeXHR.last().url, "new.txt");
    });
    test("custom method", () => {
        new FilesFile().load({ urlOrPath: "a", method: "POST" });
        assert.equal(FakeXHR.last().method, "POST");
    });
    test("timeout set only for integers", () => {
        new FilesFile().load({ urlOrPath: "a", timeoutMillisecond: 1500 });
        assert.equal(FakeXHR.last().timeout, 1500);
        new FilesFile().load({ urlOrPath: "a", timeoutMillisecond: 1.5 });
        assert.equal(FakeXHR.last().timeout, 0);
        new FilesFile().load({ urlOrPath: "a", timeoutMillisecond: "1000" });
        assert.equal(FakeXHR.last().timeout, 0);
    });
    test("fileNames is null before a response", () => {
        const ff = new FilesFile();
        ff.load({ urlOrPath: "a", successFunction: () => {} });
        assert.equal(ff.getFileNames(), null);
    });
});

describe("FilesFile parsing", () => {
    test("LF list", () => {
        assert.deepEqual(parse("a.wav\nb.wav\n"), ["a.wav", "b.wav"]);
    });
    test("CRLF list", () => {
        assert.deepEqual(parse("a.wav\r\nb.wav\r\n"), ["a.wav", "b.wav"]);
    });
    test("mixed CRLF/LF and no trailing newline", () => {
        assert.deepEqual(parse("a.wav\r\nb.wav\nc.wav"), ["a.wav", "b.wav", "c.wav"]);
    });
    test("blank lines (LF and CRLF) are skipped", () => {
        assert.deepEqual(parse("\n\r\na.wav\n\n\r\n\r\nb.wav\r\n\r\n"), ["a.wav", "b.wav"]);
    });
    test("empty / null response -> empty array", () => {
        assert.deepEqual(parse(""), []);
        assert.deepEqual(parse(null), []);
        assert.deepEqual(parse("\r\n\n"), []);
    });
    test("duplicates are kept in order", () => {
        assert.deepEqual(parse("a.wav\na.wav\nb.wav\na.wav"), ["a.wav", "a.wav", "b.wav", "a.wav"]);
    });
    test("only one trailing CR is stripped; inner spaces kept", () => {
        assert.deepEqual(parse("my file.wav\r\n"), ["my file.wav"]);
        assert.deepEqual(parse("a.wav\r\r\n"), ["a.wav\r"]);
    });
    test("whitespace-only line is kept (not trimmed)", () => {
        assert.deepEqual(parse("a\n  \nb"), ["a", "  ", "b"]);
    });
    test("lone CR is not a line separator", () => {
        assert.deepEqual(parse("a\rb"), ["a\rb"]);
    });
    test("non-ASCII names", () => {
        assert.deepEqual(parse("着信音.wav\r\nmélodie.mp3"), ["着信音.wav", "mélodie.mp3"]);
    });
    test("result never contains empty strings", () => {
        const r = parse("\n\na\r\n\r\n\nb\n\r\n");
        assert.ok(r.every((s) => s.length > 0));
    });
    test("reload resets previous result", () => {
        const ff = new FilesFile();
        ff.load({ urlOrPath: "a", successFunction: () => {} });
        FakeXHR.last().respond(200, "a");
        assert.deepEqual(ff.getFileNames(), ["a"]);
        ff.load({ urlOrPath: "a", successFunction: () => {} });
        assert.equal(ff.getFileNames(), null);
    });
});

describe("FilesFile callbacks", () => {
    test("success options carry xhr and caller", () => {
        const ff = new FilesFile();
        let got;
        ff.load({ urlOrPath: "a", successFunction: (o) => { got = o; } });
        const x = FakeXHR.last();
        x.respond(200, "a");
        assert.equal(got.xhrSuccess, x);
        assert.equal(got.caller, ff);
    });
    test("non-200 goes to fail (404, 204, 304)", () => {
        for (const st of [404, 204, 304, 500]) {
            const ff = new FilesFile();
            let ok = 0, fail;
            ff.load({ urlOrPath: "a", successFunction: () => ok++, failFunction: (o) => { fail = o; } });
            FakeXHR.last().respond(st, "a");
            assert.equal(ok, 0, String(st));
            assert.equal(fail.xhrFail.status, st);
            assert.equal(fail.caller, ff);
            assert.equal(ff.getFileNames(), null);
        }
    });
    test("fail without failFunction logs console.error", () => {
        const m = mock.method(console, "error", () => {});
        try {
            new FilesFile().load({ urlOrPath: "a" });
            FakeXHR.last().respond(500);
            assert.equal(m.mock.callCount(), 1);
        } finally { m.mock.restore(); }
    });
    test("onload with readyState != 4 does nothing", () => {
        let n = 0;
        new FilesFile().load({ urlOrPath: "a", successFunction: () => n++, failFunction: () => n++ });
        const x = FakeXHR.last();
        x.readyState = 3;
        x.onload({});
        assert.equal(n, 0);
    });
    test("error callback gets event, caller, xhr", () => {
        const ff = new FilesFile();
        let got;
        ff.load({ urlOrPath: "a", errorFunction: (o) => { got = o; } });
        const x = FakeXHR.last();
        x.fireError();
        assert.equal(got.caller, ff);
        assert.equal(got.xhrError, x);
        assert.equal(got.errorEventArguments.type, "error");
    });
    test("timeout callback gets event and caller", () => {
        const ff = new FilesFile();
        let got;
        ff.load({ urlOrPath: "a", timeoutFunction: (o) => { got = o; } });
        FakeXHR.last().fireTimeout();
        assert.equal(got.caller, ff);
        assert.equal(got.timeoutEventArguments.type, "timeout");
    });
    test("200 without successFunction: no throw, names not parsed (current behavior)", () => {
        const ff = new FilesFile();
        ff.load({ urlOrPath: "a" });
        FakeXHR.last().respond(200, "a\nb");
        assert.equal(ff.getFileNames(), null);
    });
});

// Runs FileInfosLoader against a response and returns the loader.
function loadInfos(path, text, extra = {}) {
    const l = new FileInfosLoader();
    let ok = 0;
    l.load({ filesFileUrlOrPath: path, loadSuccessFunction: (o) => { ok++; assert.equal(o.caller, l); }, ...extra });
    FakeXHR.last().respond(200, text);
    assert.equal(ok, 1);
    return l;
}

describe("FileInfosLoader", () => {
    test("relative path: names prefixed with the directory", () => {
        const l = loadInfos("components/button/icons/default/filenames.txt", "a.png\r\nb.png\r\n");
        assert.deepEqual(l.getFileInfos(), [
            { url: "components/button/icons/default/a.png", urlOrPath: "components/button/icons/default/a.png", name: "a.png" },
            { url: "components/button/icons/default/b.png", urlOrPath: "components/button/icons/default/b.png", name: "b.png" },
        ]);
    });
    test("requests the given path with GET", () => {
        loadInfos("d/f.txt", "");
        assert.equal(FakeXHR.last().url, "d/f.txt");
        assert.equal(FakeXHR.last().method, "GET");
    });
    test("deprecated filesFileUrl", () => {
        const l = new FileInfosLoader();
        l.load({ filesFileUrl: "d/f.txt", loadSuccessFunction: () => {} });
        assert.equal(FakeXHR.last().url, "d/f.txt");
    });
    test("absolute URL with query: query dropped before taking the directory", () => {
        const l = loadInfos("http://h/pbx/r/files.txt?v=1/2", "x.wav");
        assert.equal(l.getFileInfos()[0].urlOrPath, "http://h/pbx/r/x.wav");
    });
    test("bare file name (no directory): names get no prefix",
        { todo: "BUG(latent): FileInfosLoader.js:74-77 with no '/' the list file name itself stays as root, giving 'files.txt/x.wav' (callers always pass a directory today)" },
        () => {
        const l = loadInfos("files.txt", "x.wav");
        assert.equal(l.getFileInfos()[0].urlOrPath, "x.wav");
    });
    test("url and urlOrPath are always equal", () => {
        const l = loadInfos("a/b/c.txt", "1\n2\n3");
        for (const fi of l.getFileInfos()) assert.equal(fi.url, fi.urlOrPath);
    });
    test("empty list -> empty array", () => {
        assert.deepEqual(loadInfos("a/f.txt", "").getFileInfos(), []);
    });
    test("root-level absolute path keeps the leading slash",
        { todo: "BUG: FileInfosLoader.js:74-81 '/files.txt' gives prefix '' so 'x.wav' becomes relative instead of '/x.wav' (no caller uses this today)" },
        () => {
            const l = loadInfos("/files.txt", "x.wav");
            assert.equal(l.getFileInfos()[0].urlOrPath, "/x.wav");
        });
    test("getFileInfoByFilename: found / missing / before load", () => {
        const l = loadInfos("a/f.txt", "x.wav\ny.wav");
        assert.equal(l.getFileInfoByFilename("y.wav").urlOrPath, "a/y.wav");
        assert.equal(l.getFileInfoByFilename("z.wav"), undefined);
        assert.equal(new FileInfosLoader().getFileInfoByFilename("x.wav"), null);
    });
    test("getFileInfoByFilename returns the first of duplicates", () => {
        const l = loadInfos("a/f.txt", "x.wav\nx.wav");
        assert.equal(l.getFileInfos().length, 2);
        assert.equal(l.getFileInfoByFilename("x.wav"), l.getFileInfos()[0]);
    });
    test("fail is forwarded with xhr, caller, filesfile", () => {
        const l = new FileInfosLoader();
        let got;
        l.load({ filesFileUrlOrPath: "a", loadSuccessFunction: () => {}, loadFailFunction: (o) => { got = o; } });
        const x = FakeXHR.last();
        x.respond(404);
        assert.equal(got.caller, l);
        assert.equal(got.xhrFail, x);
        assert.ok(got.filesfile instanceof FilesFile);
        assert.equal(l.getFileInfos(), null);
    });
    test("error is forwarded", () => {
        const l = new FileInfosLoader();
        let got;
        l.load({ filesFileUrlOrPath: "a", loadErrorFunction: (o) => { got = o; } });
        FakeXHR.last().fireError();
        assert.equal(got.caller, l);
        assert.equal(got.errorEventArguments.type, "error");
        assert.ok(got.xhrError);
    });
    test("timeout is forwarded and timeoutMillisecond passed through", () => {
        const l = new FileInfosLoader();
        let got;
        l.load({ filesFileUrlOrPath: "a", timeoutMillisecond: 3000, loadTimeoutFunction: (o) => { got = o; } });
        const x = FakeXHR.last();
        assert.equal(x.timeout, 3000);
        x.fireTimeout();
        assert.equal(got.caller, l);
    });
});
