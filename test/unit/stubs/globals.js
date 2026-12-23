// Injected at the top of every test bundle: browser globals the sources touch, and the English strings.
import fs from "node:fs";
import path from "node:path";
import i18n from "../../../src/i18n";

class MemoryStorage {
    constructor() { this._m = new Map(); }
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }
    setItem(k, v) { this._m.set(k, String(v)); }
    removeItem(k) { this._m.delete(k); }
    clear() { this._m.clear(); }
    key(i) { return [...this._m.keys()][i] ?? null; }
    get length() { return this._m.size; }
}
if (!globalThis.localStorage) globalThis.localStorage = new MemoryStorage();
if (!globalThis.sessionStorage) globalThis.sessionStorage = new MemoryStorage();
if (!globalThis.window) globalThis.window = globalThis;
if (!globalThis.location) globalThis.location = { href: "http://localhost/pbx/etc/operator-console/operator-console.html", search: "", protocol: "http:", host: "localhost", hostname: "localhost" };
if (!globalThis.navigator) globalThis.navigator = { userAgent: "node", language: "en" };

const en = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "dist", "locales", "en.json"), "utf8"));
i18n.store(en);
i18n.locale = "en";
