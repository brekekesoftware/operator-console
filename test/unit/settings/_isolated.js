// Loads a src module whose import graph does not bundle in node (React views, editor widgets),
// by bundling it again with extra stubs. Not a test entry (no .test.js); imported by tests.
// Shared singletons (Notification stub, BrekekeOperatorConsole stub, i18n) are handed over via globalThis
// so the test and the isolated module see the same objects.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Notification from "antd/lib/notification";
import BrekekeOperatorConsole from "../stubs/index.js";
import i18n from "../../../src/i18n";

globalThis.__ocNotification = Notification;
globalThis.__ocIndex = BrekekeOperatorConsole;
globalThis.__ocI18n = i18n;

const root = process.cwd();
const srcDir = path.join(root, "src");
const outDir = path.join(root, "test", "unit", ".out", "_isolated");

const SHARED = {
    [path.join(srcDir, "index")]: "export default globalThis.__ocIndex; export const brOcDisplayStates = {};",
    [path.join(srcDir, "i18n")]: "export default globalThis.__ocI18n;",
};
const SHARED_PKG = {
    "antd/lib/notification": "export default globalThis.__ocNotification;",
    "@dnd-kit/sortable/dist/hooks/defaults": "export const defaultTransition = {};",
    "mobx/lib/utils/utils": "export function fail(m){ throw new Error(m); }",
};

// React views reached from SystemSettingsData / CallHistory2. Test may set globalThis.__ocAutoDialView.
export const VIEW_STUBS = {
    "SystemSettingsForm": "export default class SystemSettingsForm {}",
    "runtime/QuickBusy_ver2": "export default class QuickBusy_ver2 { static getDefaultQuickBusyClickToCall(){ return true; } }",
    "runtime/AutoDialView_ver2": "export default class AutoDialView_ver2 { static getStaticInstance(){ return globalThis.__ocAutoDialView || null; } }",
    "PalRestApi": "export default class PalRestApi {}",
};

/**
 * @param {string} entryRel  path under src without extension, e.g. "CallHistory2"
 * @param {Object<string,string>} stubs  key = path under src without extension, value = module source
 * @returns {Promise<object>} the module namespace
 */
export async function loadIsolated(entryRel, stubs = {}) {
    const esbuildName = "esbuild";
    const { build } = await import(esbuildName);
    const map = { ...SHARED };
    for (const [k, v] of Object.entries(stubs)) map[path.join(srcDir, k)] = v;
    const plugin = {
        name: "isolated-stubs",
        setup(b) {
            b.onResolve({ filter: /.*/ }, (args) => {
                if (SHARED_PKG[args.path] !== undefined) return { path: args.path, namespace: "stub" };
                if (!args.path.startsWith(".")) return undefined;
                const abs = path.resolve(args.resolveDir, args.path).replace(/\.(jsx?|tsx?)$/, "");
                if (map[abs] !== undefined) return { path: abs, namespace: "stub" };
                return undefined;
            });
            b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
                contents: SHARED_PKG[args.path] ?? map[args.path],
                loader: "js",
            }));
            b.onLoad({ filter: /\.(css|scss|less)$/ }, () => ({ contents: "", loader: "js" }));
        },
    };
    const outfile = path.join(outDir, entryRel.replace(/[\\/]/g, "_") + "-" + process.pid + ".mjs");
    fs.mkdirSync(outDir, { recursive: true });
    const abs = path.join(srcDir, entryRel).replace(/\\/g, "/");
    await build({
        stdin: { contents: `import * as M from ${JSON.stringify(abs)}; export default M;`, resolveDir: srcDir, loader: "js" },
        outfile,
        bundle: true,
        platform: "node",
        format: "esm",
        target: "node20",
        loader: { ".js": "jsx", ".jsx": "jsx", ".png": "dataurl", ".svg": "dataurl", ".jpg": "dataurl" },
        define: { "process.env.NODE_ENV": '"test"' },
        plugins: [plugin],
        banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
        logLevel: "error",
    });
    const ns = await import(pathToFileURL(outfile).href);
    return ns.default;
}
