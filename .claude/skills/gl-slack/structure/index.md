# Code structure: where code lives, adding a handler, moving or splitting files

Code is grouped by feature, not by Slack listener type. Read the Layout table in `AGENTS.md` first.

## Where to look

- `/request-overtime` and everything after it: `features/overtime/`. Start at `index.js`; it lists every command, shortcut, view and action of the feature with its handler
- `/part-time`, `/my-hour`: `features/part-time/`. `command.js` only routes subcommands: new entry `entry.js`, `edit` `edit.js`, `duplicate` `duplicate.js`, `my-hour` inline
- Modals both commands go through (project, task code, time entry): `features/shared/`. They branch on `private_metadata.mode === 'overtime'`
- Google Sheets: `utils/googleSheetsClient.js` (generic calls) + `utils/sheets/worktime.js`, `utils/sheets/projects.js`. Sheet IDs and tab names (`WORKTIME_TAB`, `worktimeSpreadsheetId()`, overtime ID/tab, project and task-code defaults) live only in `utils/sheets/constants.js`; import them from there instead of writing the string again
- Vietnam time and admin checks: `utils/vnTime.js` (`vnToday`, `vnMonth`) and `utils/admin.js`. Never write the `+ 7 * 60 * 60 * 1000` offset or parse `ADMIN_EMAILS` inline again
- Sheet time and date values and the sheet timestamp: `utils/sheetFormat.js` (`toHHMM(t, fallback)`, `toMinutes`, `toIsoDate`, `vnTimestamp`). Import them directly; do not add another 오전/오후 or date regex
- `listeners/`: only `index.js` (calls each feature's `register`), `events/` (App Home) and the Bolt template `sample-*` listeners. The sample message listener answers "hi"/"hello", so deleting it is a behavior change, not cleanup

## Overtime module graph

`format.js` and `config.js` are leaves (neither imports the other) <- `sheet.js`, `messages.js` <- `approval.js` <- `reminders.js`, `confirmation-submission.js`. Import a name from the module that defines it; never import from a handler file (`approval.js`) just to reach a constant or formatter. `config.js` imports `utils/googleSheetsClient.js` on purpose: that module runs `dotenv.config()`, and it must load before `createClient()` builds the Vercel Flags client.

## Adding a handler or a command

1. Write the handler in the feature folder (or a new `features/<feature>/` with its own `index.js` exporting `register(app)`, then call it from `listeners/index.js`)
2. Register it in that feature's `index.js`. Slack IDs are string literals there
3. Add the `[kind, id, handlerName]` row to `EXPECTED` in `tests/registrations.spec.js`; that test fails on any missing, extra or re-pointed registration
4. New slash command or shortcut: also add it to `manifest.json` and tell the user to paste the manifest into the Slack app config (see `gl-slack:deploy-and-env`)

## Adding a Sheets method

Generic calls go in the `GoogleSheetsClient` class. Worktime-row or project methods go in the class in `utils/sheets/*.js`; `googleSheetsClient.js` copies those methods onto the same prototype, so every caller and every test mock still uses `sheetsClient.<method>`. Keep it that way: a standalone function that a feature imports directly is not reached by `mock.method(sheetsClient, ...)` in the specs, and an unmocked call reads the real sheets via `.env`.

## Moving or splitting a file (no behavior change)

How the 2026-12-11 restructure was done safely; repeat it for the next one:

1. `git mv` first, then fix import paths only, in their own commit. Split code in a second commit
2. Move function bodies verbatim; change only imports and exports. Each file keeps one job, around 200-300 lines
3. Check for new import cycles and for module-level side effects whose order changes (`dotenv.config()`, `createClient()`, in-memory `Map`s and caches that must stay one instance)
4. Run the full suite: `tests/registrations.spec.js` catches lost or re-pointed handlers; the rest catches broken imports in covered flows
5. Not covered by tests: `/part-time` command, edit, duplicate, task-code selection, `/my-hour`, the shortcuts. Diff those bodies against the originals by hand, then ask the user to try them in the local Socket Mode app (`pnpm dev`)
6. Catch missing imports in untested paths: `pnpm exec biome lint --only=correctness/noUndeclaredVariables <moved files>` (plus `pnpm check` for the rest). For a split, compare each moved function body with its `git show origin/main:<old path>` version; only imports and exports may differ
7. Find docs still naming old paths. The docs sit under `.claude/`, which plain `rg` skips: `rg --hidden -n '<old path or name>' .claude AGENTS.md README.md`
8. Update this topic, the feature topic and the `AGENTS.md` Layout table in the same commit

## Lint and format (Biome with the Ultracite preset)

- `pnpm check` before each commit (the test hook does not lint). `pnpm fix` applies the safe fixes; one rule on a few files: `pnpm exec biome lint --only=<group/rule> <files>`
- `biome.json` extends `ultracite/biome/core`, `next`, `react` and keeps the repo style (2 spaces, single quotes, 120 columns). `files.includes` excludes `**/*.md`, `**/*.svg`, `**/*.css`: Biome would pad every Markdown table to one width. Do not add a leading `"**"` there (`noBiomeFirstException`: the preset already has one), and do not bring back `"recommended": true` (deprecated in Biome 2.6)
- Rules off on purpose, with the reason: `noAwaitInLoops` (sheet calls run one after another on purpose), `useFilenamingConvention` (`utils/` files are camelCase), `noEqualsToNull` (`== null` is used for null-or-undefined), `useAwait` (Bolt handlers are async by signature), `useThisInClassMethods` (sheet methods are copied onto the singleton), plus style-only rules (regex flags and named groups, `useBlockStatements`, `noForEach`, `useDestructuring`, `noIncrementDecrement`, `noNestedTernary`, cognitive complexity, `noExportedImports`, `noJsxPropsBind`). `tests/**` also turns off `noEmptyBlockStatements`, `noShadow`, `noLoopFunc`, `useDefaultParameterLast` for stubs
- A new finding: fix the code when the rule catches something real (unused variable, import cycle, a forEach callback returning a value); turn a rule off in `biome.json` only when it fights a deliberate pattern, and add it to the list above
- `7b87468` and later `style(lint)` commits are formatter output only; skip them when reviewing or bisecting

## Hooks (`.claude/settings.json`)

- `.claude/hooks/run-tests.sh` (PostToolUse on Edit/Write): after editing a `.js` file under `features/`, `utils/`, `listeners/`, `api/`, `tests/` or `app.js`, runs the whole suite (about 1s) and reports failures back. Silent when green. It runs after every single-file edit, so a multi-file refactor shows failures partway through; finish all the edits, then run the suite once. Edit existing files by anchor rather than rewriting them whole: a rewrite makes the global Korean-comment hook flag English comments that were already there
