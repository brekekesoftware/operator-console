import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Info from "../../../src/runtime/PhonebookContactInfozInfo_AutoDialView_ver2";
import TelInfo from "../../../src/runtime/PhonebookContactInfozTelInfo_AutoDialView_ver2";
import Factory from "../../../src/runtime/PhonebookContactInfozInfoFactory_AutoDialView_ver2";
import Contact from "../../../src/runtime/PhonebookContact_AutoDialView_ver2";
import ContactInfo from "../../../src/runtime/PhonebookContactInfo_AutoDialView_ver2";
import BrekekeOperatorConsole from "../stubs/index.js";

const ITEMS = [
    { id: "$firstname", caption: "First Name", type: "text", onscreen: true },
    { id: "$tel_work", caption: "Work", type: "phone", onscreen: true },
    { id: "$tel_home", caption: "Home", type: "phone", onscreen: true },
    { id: "$tel_mobile", caption: "Mobile", type: "phone", onscreen: false },
    { id: "$email", caption: "Email", type: "text", onscreen: true },
];

beforeEach(() => {
    let lastLang = null;
    globalThis.Brekeke = { Phonebook: { getManager: (lang) => { lastLang = lang; return { item: ITEMS }; } } };
    globalThis.__lastLang = () => lastLang;
    BrekekeOperatorConsole.setStaticInstance({ getLoggedinLanguage: () => "ja" });
});

// ---- static helpers ----

test("isTelKey: '$tel_' prefix only", () => {
    assert.equal(Info.isTelKey("$tel_work"), true);
    assert.equal(Info.isTelKey("$tel_"), true);
    assert.equal(Info.isTelKey("tel_work"), false);
    assert.equal(Info.isTelKey("$TEL_work"), false);
    assert.equal(Info.isTelKey("$email"), false);
});

test("isTelKey: empty / missing is falsy", () => {
    assert.ok(!Info.isTelKey(""));
    assert.ok(!Info.isTelKey(null));
    assert.ok(!Info.isTelKey(undefined));
});

test("getTelTitle strips '$tel_'", () => {
    assert.equal(Info.getTelTitle("$tel_mobile"), "mobile");
    assert.equal(Info.getTelTitle("$tel_"), "");
    assert.equal(Info.getTelTitle("$email"), "$email");
});

test("isHiddenCustomKey: only $lang", () => {
    assert.equal(Info.isHiddenCustomKey("$lang"), true);
    assert.equal(Info.isHiddenCustomKey("$Lang"), false);
    assert.equal(Info.isHiddenCustomKey("$email"), false);
});

test("getTitleByPhonebookItem: caption first", () => {
    assert.equal(Info.getTitleByPhonebookItem({ id: "$tel_work", caption: "Office" }), "Office");
});

test("getTitleByPhonebookItem: no caption -> id after first underscore", () => {
    assert.equal(Info.getTitleByPhonebookItem({ id: "$tel_work" }), "work");
    assert.equal(Info.getTitleByPhonebookItem({ id: "$tel_work_2" }), "work_2");
});

test("getTitleByPhonebookItem: no caption, no underscore -> id without '$'", () => {
    assert.equal(Info.getTitleByPhonebookItem({ id: "$email" }), "email");
    assert.equal(Info.getTitleByPhonebookItem({ id: "custom" }), "custom");
});

test("getTitleByPhonebookItem: no caption, no id -> undefined", () => {
    assert.equal(Info.getTitleByPhonebookItem({}), undefined);
});

// ---- Info ----

test("Info: title falls back to key; value falsy -> ''", () => {
    const i = new Info("$email", null, undefined, "text");
    assert.equal(i.getTitle(), "$email");
    assert.equal(i.getValue(), "");
    assert.equal(i.getInfoKeyName(), "$email");
    assert.equal(i.isTelKey(), false);
    assert.equal(i.isCustomKey(), false);
    assert.equal(i.getPhonebookItem(), null);
});

test("Info: value is not trimmed", () => {
    assert.equal(new Info("$email", "E", "  a@b  ", "text").getValue(), "  a@b  ");
});

test("Info: key without '$' is a custom key", () => {
    assert.equal(new Info("myfield", "My", "v", "text").isCustomKey(), true);
});

test("Info: empty key -> empty title, not custom", () => {
    const i = new Info("", null, "v", null);
    assert.equal(i.getTitle(), "");
    assert.equal(i.isCustomKey(), false);
});

test("Info: type 'phone' marks tel and derives tel title when no title", () => {
    const i = new Info("$tel_mobile", "", "1", "phone");
    assert.equal(i.isTelKey(), true);
    assert.equal(i.getTitle(), "mobile");
});

test("Info: explicit title wins over derived tel title", () => {
    assert.equal(new Info("$tel_mobile", "Cell", "1", "phone").getTitle(), "Cell");
});

test("Info: phonebookItem kept", () => {
    const item = { id: "$email" };
    assert.equal(new Info("$email", "E", "v", "text", item).getPhonebookItem(), item);
});

// ---- TelInfo ----

test("TelInfo: value is trimmed", () => {
    assert.equal(new TelInfo("$tel_work", "Work", "  0312 ", "phone").getValue(), "0312");
});

test("TelInfo: null/undefined/empty value -> ''", () => {
    for (const v of [null, undefined, ""]) assert.equal(new TelInfo("$tel_work", "Work", v, "phone").getValue(), "");
});

test("TelInfo: whitespace-only value -> ''", () => {
    assert.equal(new TelInfo("$tel_work", "Work", "   ", "phone").getValue(), "");
});

test("TelInfo: icon by title (case-insensitive) work/mobile/home/other", () => {
    const work = new TelInfo("$tel_work", "WORK", "1", "phone").getSvgPathD();
    const mobile = new TelInfo("$tel_x", "Mobile", "1", "phone").getSvgPathD();
    const home = new TelInfo("$tel_x", "home", "1", "phone").getSvgPathD();
    const other = new TelInfo("$tel_x", "Fax", "1", "phone").getSvgPathD();
    assert.equal(new Set([work, mobile, home, other]).size, 4);
    assert.ok(work.startsWith("M10,2H14"));
    assert.ok(mobile.startsWith("M17,19H7"));
    assert.ok(home.startsWith("M10,20V14"));
    assert.ok(other.startsWith("M6.62,10.79"));
});

test("TelInfo is an Info", () => {
    assert.ok(new TelInfo("$tel_work", "W", "1", "phone") instanceof Info);
});

// ---- Factory ----

test("Factory: empty / missing key -> null", () => {
    assert.equal(Factory.createPhonebookContactInfozInfoTry("", "t", "v"), null);
    assert.equal(Factory.createPhonebookContactInfozInfoTry(null, "t", "v"), null);
    assert.equal(Factory.createPhonebookContactInfozInfoTry(undefined, "t", "v"), null);
});

test("Factory: '$tel_' key -> TelInfo with trimmed value", () => {
    const i = Factory.createPhonebookContactInfozInfoTry("$tel_work", "Work", " 12 ", "phone");
    assert.ok(i instanceof TelInfo);
    assert.equal(i.getValue(), "12");
});

test("Factory: non-tel key -> plain Info", () => {
    const i = Factory.createPhonebookContactInfozInfoTry("$email", "Email", "a", "text");
    assert.ok(i instanceof Info);
    assert.ok(!(i instanceof TelInfo));
});

test("Factory: phonebookItem is passed through", () => {
    const item = { id: "$tel_work" };
    assert.equal(Factory.createPhonebookContactInfozInfoTry("$tel_work", "W", "1", "phone", item).getPhonebookItem(), item);
});

test("Factory: tel info reports isTelKey() true",
    { todo: "BUG: Factory passes isTelKey (boolean) into the `type` slot, so Info's `type === \"phone\"` is never true" }, () => {
    const i = Factory.createPhonebookContactInfozInfoTry("$tel_work", "Work", "1", "phone");
    assert.equal(i.isTelKey(), true);
});

test("Factory: tel info without title gets the derived title ('mobile') and mobile icon",
    { todo: "BUG: same as above; title stays '$tel_mobile' and the icon falls back to the generic tel icon" }, () => {
    const i = Factory.createPhonebookContactInfozInfoTry("$tel_mobile", null, "1", null);
    assert.equal(i.getTitle(), "mobile");
    assert.equal(i.getSvgPathD(), new TelInfo("$tel_x", "mobile", "1", "phone").getSvgPathD());
});

// ---- Contact (list entry) ----

test("Contact: maps list fields; latest info starts null", () => {
    const c = new Contact({ aid: "7", display_name: "Bob", phonebook: "pb1", user: "alice" });
    assert.equal(c.getAid(), "7");
    assert.equal(c.getDisplayName(), "Bob");
    assert.equal(c.getPhonebookName(), "pb1");
    assert.equal(c.getUser(), "alice");
    assert.equal(c.getLatestPhonebookContactInfo(), null);
});

test("Contact: missing fields -> undefined", () => {
    const c = new Contact({});
    assert.equal(c.getAid(), undefined);
    assert.equal(c.getDisplayName(), undefined);
});

test("Contact: setLatestPhonebookContactInfo keeps the reference", () => {
    const c = new Contact({ aid: "1" });
    const info = {};
    c.setLatestPhonebookContactInfo(info);
    assert.equal(c.getLatestPhonebookContactInfo(), info);
});

// ---- ContactInfo (getContact result) ----

function contact(info, extra = {}) {
    return { aid: "9", display_name: "Carol", phonebook: "pb", shared: true, info, ...extra };
}

test("ContactInfo: basic fields and language passed to Phonebook manager", () => {
    const ci = new ContactInfo(contact({}));
    assert.equal(ci.getAid(), "9");
    assert.equal(ci.getDisplayName(), "Carol");
    assert.equal(ci.getPhonebookName(), "pb");
    assert.equal(ci.getIsShared(), true);
    assert.equal(globalThis.__lastLang(), "ja");
});

for (const [v, exp] of [[true, true], [false, false], ["true", true], ["TRUE", true], ["false", false], ["yes", false], [1, false], [undefined, false], [null, false]]) {
    test(`ContactInfo: shared=${JSON.stringify(v)} -> ${exp}`, () => {
        assert.equal(new ContactInfo(contact({}, { shared: v })).getIsShared(), exp);
    });
}

test("ContactInfo: collects infos; tels with value only in tel array, all tels in key/title arrays", () => {
    const ci = new ContactInfo(contact({ "$firstname": "Carol", "$tel_work": " 100 ", "$tel_home": "", "$email": "c@x" }));
    assert.deepEqual(ci.getFreezedTelInfoKeyNameArray(), ["$tel_work", "$tel_home"]);
    assert.deepEqual(ci.getFreezedTelInfoTitleArray(), ["Work", "Home"]);
    assert.deepEqual(ci.getFreezedPhonebookContactInfozTelInfoArray().map((i) => i.getValue()), ["100"]);
    assert.equal(ci.getFreezedPhonebookContactInfozInfoArray().length, 4);
});

test("ContactInfo: arrays are frozen", () => {
    const ci = new ContactInfo(contact({ "$tel_work": "1" }));
    for (const a of [ci.getFreezedTelInfoKeyNameArray(), ci.getFreezedTelInfoTitleArray(),
        ci.getFreezedPhonebookContactInfozTelInfoArray(), ci.getFreezedPhonebookContactInfozInfoArray()]) {
        assert.ok(Object.isFrozen(a));
    }
});

test("ContactInfo: title from phonebook caption; phonebookItem attached", () => {
    const ci = new ContactInfo(contact({ "$email": "c@x" }));
    const i = ci.getPhonebookContactInfozInfoByInfoKeyName("$email");
    assert.equal(i.getTitle(), "Email");
    assert.equal(i.getPhonebookItem(), ITEMS[4]);
});

test("ContactInfo: key not defined in phonebook -> title = key, item null", () => {
    const ci = new ContactInfo(contact({ "custom1": "v" }));
    const i = ci.getPhonebookContactInfoByKeyname("custom1");
    assert.equal(i.getTitle(), "custom1");
    assert.equal(i.getPhonebookItem(), null);
    assert.equal(i.isCustomKey(), true);
});

test("ContactInfo: empty info key is skipped", () => {
    const ci = new ContactInfo(contact({ "": "x", "$email": "e" }));
    assert.equal(ci.getFreezedPhonebookContactInfozInfoArray().length, 1);
});

test("ContactInfo: lookup by unknown key -> undefined", () => {
    const ci = new ContactInfo(contact({ "$email": "e" }));
    assert.equal(ci.getPhonebookContactInfozInfoByInfoKeyName("$nope"), undefined);
    assert.equal(ci.getPhonebookContactInfoByKeyname("$nope"), undefined);
});

test("ContactInfo (empty/new): only onscreen phonebook items, empty values, no tel values", () => {
    const ci = new ContactInfo();
    assert.equal(ci.getAid(), null);
    assert.equal(ci.getDisplayName(), null);
    assert.equal(ci.getPhonebookName(), null);
    assert.equal(ci.getIsShared(), false);
    assert.deepEqual(ci.getFreezedPhonebookContactInfozInfoArray().map((i) => i.getInfoKeyName()), ["$firstname", "$tel_work", "$tel_home", "$email"]);
    assert.deepEqual(ci.getFreezedTelInfoKeyNameArray(), ["$tel_work", "$tel_home"]);
    assert.deepEqual(ci.getFreezedTelInfoTitleArray(), ["Work", "Home"]);
    assert.deepEqual(ci.getFreezedPhonebookContactInfozTelInfoArray(), []);
    for (const i of ci.getFreezedPhonebookContactInfozInfoArray()) assert.equal(i.getValue(), "");
});

test("ContactInfo (empty/new): onscreen must be exactly true", () => {
    globalThis.Brekeke.Phonebook.getManager = () => ({ item: [{ id: "$email", caption: "E", onscreen: "true" }, { id: "$x", caption: "X", onscreen: 1 }] });
    assert.equal(new ContactInfo().getFreezedPhonebookContactInfozInfoArray().length, 0);
});
