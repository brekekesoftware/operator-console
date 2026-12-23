import { test, describe } from "node:test";
import assert from "node:assert/strict";
import DateFormatString from "../../../src/util/DateFormatString";
import DateFormatString_en from "../../../src/util/DateFormatString_en";
import DateFormatString_ja from "../../../src/util/DateFormatString_ja";
import DateFormatStringFactory from "../../../src/util/DateFormatStringFactory";

const d = new Date(2024, 0, 2, 3, 4, 5);

describe("DateFormatString parts (zero padded, local time)", () => {
    test("each part", () => {
        assert.equal(DateFormatString._get_YYYYByDate(d), "2024");
        assert.equal(DateFormatString._get_MMByDate(d), "01");
        assert.equal(DateFormatString._get_DDByDate(d), "02");
        assert.equal(DateFormatString._get_hhByDate(d), "03");
        assert.equal(DateFormatString._get_mmByDate(d), "04");
        assert.equal(DateFormatString._get_ssByDate(d), "05");
    });
    test("two-digit values are not padded further", () => {
        const e = new Date(2024, 11, 31, 23, 59, 58);
        assert.equal(DateFormatString._get_MMByDate(e), "12");
        assert.equal(DateFormatString._get_DDByDate(e), "31");
        assert.equal(DateFormatString._get_hhByDate(e), "23");
        assert.equal(DateFormatString._get_mmByDate(e), "59");
        assert.equal(DateFormatString._get_ssByDate(e), "58");
    });
    test("year below 1000 is padded to 4", () => {
        const e = new Date(2000, 0, 1);
        e.setFullYear(987);
        assert.equal(DateFormatString._get_YYYYByDate(e), "0987");
        e.setFullYear(5);
        assert.equal(DateFormatString._get_YYYYByDate(e), "0005");
    });
    test("abstract method throws", () => {
        assert.throws(() => new DateFormatString().getYYYYMMDDhhmmssStringFromDate(d), /Not implemented/);
    });
});

describe("DateFormatString_en / _ja", () => {
    test("en: MM/DD/YYYY hh:mm:ss", () => {
        assert.equal(new DateFormatString_en().getYYYYMMDDhhmmssStringFromDate(d), "01/02/2024 03:04:05");
    });
    test("ja: YYYY/MM/DD hh:mm:ss", () => {
        assert.equal(new DateFormatString_ja().getYYYYMMDDhhmmssStringFromDate(d), "2024/01/02 03:04:05");
    });
    test("midnight is 00, not 24", () => {
        const m = new Date(2024, 5, 6, 0, 0, 0);
        assert.equal(new DateFormatString_ja().getYYYYMMDDhhmmssStringFromDate(m), "2024/06/06 00:00:00");
    });
    test("fixed length 19 for 4-digit years", () => {
        for (const ms of [0, 86400000 * 400, Date.UTC(2099, 11, 31, 23, 59, 59)]) {
            const x = new Date(ms);
            assert.equal(new DateFormatString_en().getYYYYMMDDhhmmssStringFromDate(x).length, 19);
            assert.equal(new DateFormatString_ja().getYYYYMMDDhhmmssStringFromDate(x).length, 19);
        }
    });
    test("en and ja contain the same fields", () => {
        const en = new DateFormatString_en().getYYYYMMDDhhmmssStringFromDate(d);
        const ja = new DateFormatString_ja().getYYYYMMDDhhmmssStringFromDate(d);
        const [ymd, t] = ja.split(" ");
        const [Y, M, D] = ymd.split("/");
        assert.equal(en, `${M}/${D}/${Y} ${t}`);
    });
    test("subclasses are DateFormatString", () => {
        assert.ok(new DateFormatString_en() instanceof DateFormatString);
        assert.ok(new DateFormatString_ja() instanceof DateFormatString);
    });
});

describe("DateFormatStringFactory", () => {
    test("ja -> ja", () => {
        assert.ok(DateFormatStringFactory.newDateFormatStringInstance("ja") instanceof DateFormatString_ja);
    });
    test("anything else -> en", () => {
        for (const l of ["en", "zh", "JA", "ja-JP", "", null, undefined]) {
            assert.ok(DateFormatStringFactory.newDateFormatStringInstance(l) instanceof DateFormatString_en, String(l));
        }
    });
    test("new instance each call", () => {
        assert.notEqual(DateFormatStringFactory.newDateFormatStringInstance("ja"), DateFormatStringFactory.newDateFormatStringInstance("ja"));
    });
});
