# Unit tests (not shipped)

`npm run test:unit` (or `node test/unit/run.mjs [path-filter]`). Node 20+; no extra packages (esbuild comes with esbuild-loader).

- `run.mjs` bundles every `**/*.test.js` with esbuild and runs `node --test`. One bundle error fails the whole run.
- `stubs/`: `src/index.jsx` (`BrekekeOperatorConsole.setStaticInstance(fake)`), `antd/lib/notification` (records `.calls`), and browser globals + English strings (`globals.js`). Import the app root in tests as `../stubs/index`, never `src/index`.
- Modules whose import chain reaches UI views (`SystemSettingsData`, `CallHistory2`, most of `src/data`) are bundled a second time from inside the test with those views stubbed: `settings/_isolated.js`, `data/_load.js`.
- `{ todo: "BUG: ..." }` tests assert the correct behaviour of a known bug. When fixing it, drop the `todo` option.
