import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import UserSettingsData, { USER_SETTINGS_DATA_CALL_SELECTION } from "../../../src/UserSettingsData";
import UserSettingsRingtoneFiles from "../../../src/UserSettingsRingtoneFiles";
import BrekekeOperatorConsole from "../stubs/index.js";
import Notification from "antd/lib/notification";

const parent = {
    getLoggedinPbxHost: () => "pbx.example",
    getLoggedinPbxPort: () => "8443",
    getLoggedinTenant: () => "ten",
    getLoggedinUsername: () => "alice",
};
const KEY = "Brekeke\tOperatorConsole\tUserSettingsData\tpbx.example\t8443\tten\talice";

function installOc({ fileIds = [], begin } = {}) {
    const oc = {
        begins: [],
        fileArray: fileIds === null ? null : fileIds.map((id) => ({ id })),
        getUserSettingsRingtoneFiles: () => ({ getRingtoneFileDataArray: () => oc.fileArray }),
        async onBeginSaveUserSettingsDataForOperatorConsole(usd, data, ok, fail) {
            oc.begins.push(data);
            if (begin) return begin(ok, fail);
            ok();
        },
    };
    BrekekeOperatorConsole.setStaticInstance(oc);
    return oc;
}

beforeEach(() => {
    localStorage.clear();
    Notification.reset();
    installOc();
});

test("call selection enum values", () => {
    assert.deepEqual(USER_SETTINGS_DATA_CALL_SELECTION, { Voice: 0, Video: 1, Choice: 2 });
});

test("new instance has empty data and undefined getters", () => {
    const u = new UserSettingsData(parent);
    assert.deepEqual(u.getData(), {});
    for (const g of ["getRingtoneInfos2Array", "getPhoneIndex", "getWebphoneCamera", "getWebphoneMicrophone",
        "getWebphoneSpeaker", "getCallSelection", "getPhoneTerminal", "getShortDials", "getDtmfSendMode"]) {
        assert.equal(u[g](), undefined, g);
    }
});

test("localStorage key: host/port/tenant/user joined by tabs", () => {
    assert.equal(new UserSettingsData(parent)._getLocalstorageKey(), KEY);
});

test("load: nothing stored -> {}", () => {
    const u = new UserSettingsData(parent);
    u._data = { stale: 1 };
    u.load();
    assert.deepEqual(u.getData(), {});
});

test("load: reads stored JSON and getters map keys", () => {
    localStorage.setItem(KEY, JSON.stringify({
        ringtoneInfos2: [{ a: 1 }], phoneIndex: 2, webphone_camera: "cam", webphone_microphone: "mic",
        webphone_speaker: "spk", callSelection: 1, phoneTerminal: "phoneTerminal_webphone",
        shortDials: [{ n: "1" }], dtmfSendMode: 1,
    }));
    const u = new UserSettingsData(parent);
    u.load();
    assert.deepEqual(u.getRingtoneInfos2Array(), [{ a: 1 }]);
    assert.equal(u.getPhoneIndex(), 2);
    assert.equal(u.getWebphoneCamera(), "cam");
    assert.equal(u.getWebphoneMicrophone(), "mic");
    assert.equal(u.getWebphoneSpeaker(), "spk");
    assert.equal(u.getCallSelection(), 1);
    assert.equal(u.getPhoneTerminal(), "phoneTerminal_webphone");
    assert.deepEqual(u.getShortDials(), [{ n: "1" }]);
    assert.equal(u.getDtmfSendMode(), 1);
});

test("load: old data missing fields leaves them undefined", () => {
    localStorage.setItem(KEY, JSON.stringify({ phoneIndex: 0 }));
    const u = new UserSettingsData(parent);
    u.load();
    assert.equal(u.getPhoneIndex(), 0);
    assert.equal(u.getDtmfSendMode(), undefined);
    assert.equal(u.getShortDials(), undefined);
});

test("load: broken JSON throws (caller must handle)", () => {
    localStorage.setItem(KEY, "{not json");
    assert.throws(() => new UserSettingsData(parent).load(), SyntaxError);
});

test("setPhoneIndex + updateSave + load round trip", () => {
    const u = new UserSettingsData(parent);
    u.setPhoneIndex(3);
    u.updateSave();
    const v = new UserSettingsData(parent);
    v.load();
    assert.equal(v.getPhoneIndex(), 3);
});

test("clear empties data", () => {
    const u = new UserSettingsData(parent);
    u.setPhoneIndex(1);
    u.clear();
    assert.deepEqual(u.getData(), {});
});

test("updateSave: quota exceeded -> error notification, no throw", () => {
    const u = new UserSettingsData(parent);
    const orig = localStorage.setItem;
    localStorage.setItem = () => { const e = new Error("q"); e.name = "QuotaExceededError"; throw e; };
    const origErr = console.error; console.error = () => {};
    try {
        u.updateSave();
    } finally {
        localStorage.setItem = orig;
        console.error = origErr;
    }
    assert.equal(Notification.calls.length, 1);
    assert.equal(Notification.calls[0].type, "error");
});

test("updateSave: Firefox quota name also handled", () => {
    const u = new UserSettingsData(parent);
    const orig = localStorage.setItem;
    localStorage.setItem = () => { const e = new Error("q"); e.name = "NS_ERROR_DOM_QUOTA_REACHED"; throw e; };
    const origErr = console.error; console.error = () => {};
    try { u.updateSave(); } finally { localStorage.setItem = orig; console.error = origErr; }
    assert.equal(Notification.calls.length, 1);
});

test("updateSave: other storage errors are rethrown", () => {
    const u = new UserSettingsData(parent);
    const orig = localStorage.setItem;
    localStorage.setItem = () => { throw new TypeError("other"); };
    try {
        assert.throws(() => u.updateSave(), TypeError);
    } finally { localStorage.setItem = orig; }
});

test("save: success stores a clone and persists it", async () => {
    const u = new UserSettingsData(parent);
    const data = { phoneIndex: 1, dtmfSendMode: 2, shortDials: [{ n: "9" }] };
    let ok = 0;
    await u.saveUserSettingsData(data, () => ok++, () => assert.fail("fail"));
    assert.equal(ok, 1);
    assert.deepEqual(u.getData(), data);
    assert.notEqual(u.getData(), data, "must be a copy");
    data.shortDials[0].n = "changed";
    assert.equal(u.getShortDials()[0].n, "9", "deep copy");
    assert.deepEqual(JSON.parse(localStorage.getItem(KEY)), { phoneIndex: 1, dtmfSendMode: 2, shortDials: [{ n: "9" }] });
});

test("save: dtmfSendMode string is parsed to integer", async () => {
    const u = new UserSettingsData(parent);
    await u.saveUserSettingsData({ dtmfSendMode: "2" }, () => {}, () => {});
    assert.equal(u.getDtmfSendMode(), 2);
});

test("save: dtmfSendMode '0' string -> 0", async () => {
    const u = new UserSettingsData(parent);
    await u.saveUserSettingsData({ dtmfSendMode: "0" }, () => {}, () => {});
    assert.equal(u.getDtmfSendMode(), 0);
});

test("save: dtmfSendMode integer 0 is kept", async () => {
    const u = new UserSettingsData(parent);
    await u.saveUserSettingsData({ dtmfSendMode: 0 }, () => {}, () => {});
    assert.equal(u.getDtmfSendMode(), 0);
});

for (const v of [undefined, null, ""]) {
    test(`save: dtmfSendMode ${JSON.stringify(v)} -> -100000000 (use layout setting)`, async () => {
        const u = new UserSettingsData(parent);
        await u.saveUserSettingsData({ dtmfSendMode: v }, () => {}, () => {});
        assert.equal(u.getDtmfSendMode(), -100000000);
    });
}

test("save: missing dtmfSendMode key -> -100000000", async () => {
    const u = new UserSettingsData(parent);
    await u.saveUserSettingsData({}, () => {}, () => {});
    assert.equal(u.getDtmfSendMode(), -100000000);
});

test("save: the input object's dtmfSendMode is not rewritten", async () => {
    const u = new UserSettingsData(parent);
    const d = { dtmfSendMode: "1" };
    await u.saveUserSettingsData(d, () => {}, () => {});
    assert.equal(d.dtmfSendMode, "1");
});

test("save: begin hook receives the data; fail path calls fail and does not store", async () => {
    const oc = installOc({ begin: (ok, fail) => fail(new Error("x")) });
    const u = new UserSettingsData(parent);
    let err = null;
    await u.saveUserSettingsData({ phoneIndex: 5 }, () => assert.fail("ok"), (e) => { err = e; });
    assert.equal(err.message, "x");
    assert.deepEqual(oc.begins, [{ phoneIndex: 5 }]);
    assert.deepEqual(u.getData(), {});
    assert.equal(localStorage.getItem(KEY), null);
});

test("save: drops uploadedFile ringtones whose file no longer exists, keeps others", async () => {
    installOc({ fileIds: ["f1", "f3"] });
    const u = new UserSettingsData(parent);
    const infos = [
        { ringtoneResourceType: "uploadedFile", uploadedFileId: "f1" },
        { ringtoneResourceType: "uploadedFile", uploadedFileId: "f2" },
        { ringtoneResourceType: "uploadedFile", uploadedFileId: "gone" },
        { ringtoneResourceType: "preset", uploadedFileId: "f2" },
        { ringtoneResourceType: "uploadedFile", uploadedFileId: "f3" },
    ];
    await u.saveUserSettingsData({ ringtoneInfos2: infos }, () => {}, () => {});
    assert.deepEqual(u.getRingtoneInfos2Array().map((i) => i.uploadedFileId), ["f1", "f2", "f3"]);
    assert.equal(u.getRingtoneInfos2Array()[1].ringtoneResourceType, "preset");
});

test("save: consecutive missing uploads are all removed (splice index handling)", async () => {
    installOc({ fileIds: [] });
    const u = new UserSettingsData(parent);
    const infos = [1, 2, 3].map((n) => ({ ringtoneResourceType: "uploadedFile", uploadedFileId: "x" + n }));
    await u.saveUserSettingsData({ ringtoneInfos2: infos }, () => {}, () => {});
    assert.deepEqual(u.getRingtoneInfos2Array(), []);
});

test("save: file array not yet loaded (null) is treated as no files", async () => {
    installOc({ fileIds: null });
    const u = new UserSettingsData(parent);
    await u.saveUserSettingsData({ ringtoneInfos2: [{ ringtoneResourceType: "uploadedFile", uploadedFileId: "a" }] }, () => {}, () => {});
    assert.deepEqual(u.getRingtoneInfos2Array(), []);
});

test("save: bRemoveNotExistUploadFileReferences=false keeps missing uploads", async () => {
    installOc({ fileIds: [] });
    const u = new UserSettingsData(parent);
    const infos = [{ ringtoneResourceType: "uploadedFile", uploadedFileId: "a" }];
    await u.saveUserSettingsData({ ringtoneInfos2: infos }, () => {}, () => {}, false);
    assert.equal(u.getRingtoneInfos2Array().length, 1);
});

test("save: ringtoneInfos2 not an array is left alone", async () => {
    const u = new UserSettingsData(parent);
    await u.saveUserSettingsData({ ringtoneInfos2: "x" }, () => {}, () => {});
    assert.equal(u.getRingtoneInfos2Array(), "x");
});

test("save + load round trip", async () => {
    const u = new UserSettingsData(parent);
    const d = { phoneIndex: 2, callSelection: 2, webphone_camera: "c1", dtmfSendMode: 1, ringtoneInfos2: [] };
    await u.saveUserSettingsData(d, () => {}, () => {});
    const v = new UserSettingsData(parent);
    v.load();
    assert.deepEqual(v.getData(), d);
});

test("removeAndSaveNotExistRingtoneFilesReferences: no array -> false, no save", async () => {
    const oc = installOc();
    const u = new UserSettingsData(parent);
    assert.equal(await u.removeAndSaveNotExistRingtoneFilesReferences({ getRingtoneFileDataArray: () => [] }), false);
    assert.equal(oc.begins.length, 0);
});

test("removeAndSaveNotExistRingtoneFilesReferences: all present -> false, no save", async () => {
    const oc = installOc();
    const u = new UserSettingsData(parent);
    u._data = { ringtoneInfos2: [{ ringtoneResourceType: "uploadedFile", uploadedFileId: "a" }, { ringtoneResourceType: "preset" }] };
    assert.equal(await u.removeAndSaveNotExistRingtoneFilesReferences({ getRingtoneFileDataArray: () => [{ id: "a" }] }), false);
    assert.equal(oc.begins.length, 0);
});

test("removeAndSaveNotExistRingtoneFilesReferences: removes missing and saves", async () => {
    const oc = installOc({ fileIds: [] });
    const u = new UserSettingsData(parent);
    u._data = { ringtoneInfos2: [
        { ringtoneResourceType: "uploadedFile", uploadedFileId: "a" },
        { ringtoneResourceType: "uploadedFile", uploadedFileId: "gone1" },
        { ringtoneResourceType: "preset" },
        { ringtoneResourceType: "uploadedFile", uploadedFileId: "gone2" },
    ], dtmfSendMode: 1 };
    const files = { getRingtoneFileDataArray: () => [{ id: "a" }] };
    assert.equal(await u.removeAndSaveNotExistRingtoneFilesReferences(files), true);
    assert.equal(oc.begins.length, 1);
    // saved with bRemove...=false, so the oc's (empty) file list must not remove "a"
    assert.deepEqual(u.getRingtoneInfos2Array().map((i) => i.uploadedFileId ?? i.ringtoneResourceType), ["a", "preset"]);
    assert.deepEqual(JSON.parse(localStorage.getItem(KEY)).ringtoneInfos2.length, 2);
});

test("removeAndSaveNotExistRingtoneFilesReferences: null file array treated as empty", async () => {
    installOc();
    const u = new UserSettingsData(parent);
    u._data = { ringtoneInfos2: [{ ringtoneResourceType: "uploadedFile", uploadedFileId: "a" }] };
    assert.equal(await u.removeAndSaveNotExistRingtoneFilesReferences({ getRingtoneFileDataArray: () => null }), true);
    assert.deepEqual(u.getRingtoneInfos2Array(), []);
});

// --- UserSettingsRingtoneFiles (IndexedDB parts need a browser; only the pure parts here) ---

test("RingtoneFiles: before reinit, file array is undefined; clear() nulls it", () => {
    const f = new UserSettingsRingtoneFiles(parent);
    assert.equal(f.getRingtoneFileDataArray(), undefined);
    f._ringtoneFileDataArray = [{ id: "x" }];
    f.clear();
    assert.equal(f.getRingtoneFileDataArray(), null);
    assert.equal(f._dbName, null);
});

test("RingtoneFiles: db name is per host/port/tenant/user", () => {
    const f = new UserSettingsRingtoneFiles(parent);
    const other = new UserSettingsRingtoneFiles({ ...parent, getLoggedinUsername: () => "bob" });
    assert.notEqual(f._getDbName(), other._getDbName());
    assert.ok(f._getDbName().endsWith("\tpbx.example\t8443\tten\talice"));
});

test("RingtoneFiles: db name literal (persisted key; '\\U' in source is not a tab)", () => {
    // CAREFUL: source has "OperatorConsole\UserSettingsRingtoneFiles" -> "\U" is just "U".
    // Existing users' IndexedDB is stored under this exact name; changing it orphans uploaded ringtones.
    const f = new UserSettingsRingtoneFiles(parent);
    assert.equal(f._getDbName(), "Brekeke\tOperatorConsoleUserSettingsRingtoneFiles\tpbx.example\t8443\tten\talice");
});
