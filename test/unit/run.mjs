// Unit test runner. Not shipped (webpack bundles only from src/index.jsx).
// Each test/unit/**/*.test.js is bundled by esbuild (JSX, ESM, stubs below), then run with `node --test`.
// Usage: node test/unit/run.mjs [filter]
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const srcDir = path.join(root, "src");
// One folder per run so that parallel runs do not delete each other's bundles.
const outDir = path.join(here, ".out", `run-${process.pid}`);
const filter = process.argv[2];

function findTests(dir) {
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === ".out" || e.name === "stubs") continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...findTests(p));
        else if (e.name.endsWith(".test.js") && (!filter || p.includes(filter))) out.push(p);
    }
    return out;
}

// Modules replaced in tests: the app root (index.jsx pulls the whole UI) and antd's notification (needs a DOM).
const stubPlugin = {
    name: "oc-stubs",
    setup(b) {
        b.onResolve({ filter: /^antd\/lib\/notification$/ }, () => ({ path: path.join(here, "stubs", "notification.js") }));
        b.onResolve({ filter: /^\.\.?(\/\.\.)*\/index(\.jsx)?$/ }, (args) => {
            const resolved = path.resolve(args.resolveDir, args.path.replace(/\.jsx$/, ""));
            if (resolved === path.join(srcDir, "index")) return { path: path.join(here, "stubs", "index.js") };
            return undefined;
        });
        b.onLoad({ filter: /\.(css|scss|less)$/ }, () => ({ contents: "", loader: "js" }));
    },
};

const tests = findTests(here);
if (tests.length === 0) {
    console.error("no test files matched" + (filter ? `: ${filter}` : ""));
    process.exit(1);
}
await build({
    entryPoints: tests,
    outdir: outDir,
    outbase: here,
    outExtension: { ".js": ".mjs" },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    sourcemap: "inline",
    loader: { ".js": "jsx", ".jsx": "jsx", ".png": "dataurl", ".svg": "dataurl" },
    inject: [path.join(here, "stubs", "globals.js")],
    define: { "process.env.NODE_ENV": '"test"' },
    plugins: [stubPlugin],
    banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
    logLevel: "error",
});

const outs = tests.map((t) => path.join(outDir, path.relative(here, t)).replace(/\.js$/, ".mjs"));
const r = spawnSync(process.execPath, ["--enable-source-maps", "--test", "--test-reporter=spec", ...outs], { stdio: "inherit" });
fs.rmSync(outDir, { recursive: true, force: true });
process.exit(r.status ?? 1);
