// Loads src/data/** for the data tests through a second esbuild pass.
// Why: run.mjs cannot bundle src/data as is. Three imports drag in (or fail to resolve) UI code:
//   src/data/HorizontalDividerData.js            -> "./base/BaseDivider"  (no such file under src/data; unused)
//   src/data/widgetData/WidgetDataFactory.js     -> editor/widget/editor/EditorWidgetFactory (unused; pulls the editor UI)
//   legacyButtonWidgetSubData/..._autoDialButton -> editor/EditScreenView (React UI)
// This pass replaces those three with test/unit/data/_stubs/*, and otherwise uses the same stubs as run.mjs.
// Once src drops the two unused imports and injects the system-settings lookup, tests can import src directly.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

let promise = null;

export function loadData() {
    if (!promise) promise = build();
    return promise;
}

async function build() {
    const root = process.cwd();
    const unit = path.join(root, "test", "unit");
    const here = path.join(unit, "data");
    const srcDir = path.join(root, "src");
    const esbuildName = "esbuild"; // non-literal so the outer bundle leaves it alone
    const esbuild = await import(esbuildName);
    const outDir = path.join(unit, ".out", "data");
    fs.mkdirSync(outDir, { recursive: true });
    const outfile = path.join(outDir, `_bundle.${process.pid}.mjs`);

    const plugin = {
        name: "oc-data-stubs",
        setup(b) {
            b.onResolve({ filter: /^antd\/lib\/notification$/ }, () => ({ path: path.join(unit, "stubs", "notification.js") }));
            b.onResolve({ filter: /^\.\.?(\/\.\.)*\/index(\.jsx)?$/ }, (args) => {
                const resolved = path.resolve(args.resolveDir, args.path.replace(/\.jsx$/, ""));
                if (resolved === path.join(srcDir, "index")) return { path: path.join(unit, "stubs", "index.js") };
                return undefined;
            });
            b.onResolve({ filter: /\/EditorWidgetFactory$/ }, () => ({ path: path.join(here, "_stubs", "EditorWidgetFactory.js") }));
            b.onResolve({ filter: /^\.\/base\/BaseDivider$/ }, (args) =>
                args.resolveDir === path.join(srcDir, "data") ? { path: path.join(here, "_stubs", "BaseDivider.js") } : undefined);
            b.onResolve({ filter: /\/editor\/EditScreenView$/ }, () => ({ path: path.join(here, "_stubs", "EditScreenView.js") }));
            b.onLoad({ filter: /\.(css|scss|less)$/ }, () => ({ contents: "", loader: "js" }));
        },
    };

    await esbuild.build({
        entryPoints: [path.join(here, "_entry.js")],
        outfile,
        bundle: true,
        platform: "node",
        format: "esm",
        target: "node20",
        sourcemap: "inline",
        loader: { ".js": "jsx", ".jsx": "jsx", ".png": "dataurl", ".svg": "dataurl" },
        inject: [path.join(unit, "stubs", "globals.js")],
        define: { "process.env.NODE_ENV": '"test"' },
        plugins: [plugin],
        banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
        logLevel: "error",
    });
    return import(pathToFileURL(outfile).href);
}
