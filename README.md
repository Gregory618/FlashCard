# English FlashCard

Contextual English vocabulary learning with spaced repetition. The repository ships two clients backed by **one vocabulary source** and **one scheduler**:

- **Web / PWA** (`docs/`) — deployed to GitHub Pages
- **WeChat Mini Program** (`miniprogram/`) — import the repository root in WeChat Developer Tools; `project.config.json` points `miniprogramRoot` to `miniprogram/`

## Single source of truth

All vocabulary lives in `data/cards.source.json` (currently 86 cards). **Never edit the generated files by hand.**

| File | Role |
|---|---|
| `data/cards.source.json` | Only place to add / edit cards |
| `shared/srs.js` | Spaced-repetition scheduler (interval, due date, stats, date formatting) |
| `shared/migrate.js` | Progress migration (web v1 → v2, legacy Mini Program cards → progress) and backup merge |
| `scripts/build.mjs` | Validates the source and generates everything below |
| `scripts/sw.template.js` | Service-worker template; cache version is content-hashed at build time |
| `tests/srs.test.mjs`, `tests/migrate.test.mjs` | Scheduler + migration unit tests (`node --test`) |
| `docs/data/cards.json` | *Generated* — web deck |
| `docs/srs.js` | *Generated* — copy of `shared/srs.js` |
| `docs/migrate.js` | *Generated* — copy of `shared/migrate.js` |
| `docs/sw.js` | *Generated* — from the template + asset hash |
| `miniprogram/utils/seed.js` | *Generated* — Mini Program deck |
| `miniprogram/utils/srs.js` | *Generated* — copy of `shared/srs.js` |
| `miniprogram/utils/migrate.js` | *Generated* — copy of `shared/migrate.js` |

## Adding or editing a card

1. Edit **only** `data/cards.source.json`. Required fields: `id`, `word`, `example`, `meaning`, `memory`, `synonyms`, `notes`, `image`, `addedIn`.
   - `id` must stay stable for the life of the card (progress is keyed by it). Never regenerate an existing id.
   - `word` is the target word/phrase shown on the card front; it must not equal `example`.
2. Run `node scripts/build.mjs` and commit the generated files together with the source change.
3. CI (`pages.yml`) runs `node --test tests/` and `node scripts/build.mjs --check` before deploying; stale generated files or invalid source fail the deploy.

Quick check before committing: `npm run validate`.

## Card schema

`{ id, word, example, meaning, memory, synonyms, notes, image, addedIn }` — both clients read the same fields. `synonyms` is a `; `-separated string. `memory` holds mnemonic / word-family notes; `synonyms` and `notes` hold related words and usage notes.

## Features

- **Card front:** English word/phrase (large) and its English example sentence.
- **Card back:** Chinese meaning, mnemonic (`memory`), synonyms/related words and usage notes.
- **Spaced repetition (shared by both clients):** first success → 1 day, then 2, 4, 7, 15, 30, 60 days; a forgotten card returns the next day and resets to stage −1; dashboard stats are due / reviewed / total.
- **Local persistence:** review progress is stored per device — web in `localStorage` under `english-flashcard.progress.v2`, Mini Program in `efc_progress` — keyed by card id, separate from vocabulary content.
- **Backup (both clients, compatible format):** payload `{ app, schemaVersion: 2, exportedAt, progress, deletedCardIds }` — no vocabulary. Web: "导出进度" downloads it as a `.json` file, "导入进度" merges it. Mini Program: page `pages/backup/backup` ("进度备份" entry at the bottom of the home page) copies it to the clipboard / imports from the clipboard. Import merges by card id (newer `lastReviewedAt` wins via `shared/migrate.js`), unions `deletedCardIds`, upgrades legacy web `known/missed/lastReviewed` progress fields, and never rolls back the deck. To move progress between clients, save the clipboard JSON as a file for the web importer, or copy the web export file's text to the clipboard for the Mini Program importer.
- **Per-device deletion (both clients):** web keeps hidden card ids in `english-flashcard.deleted.v1`; the Mini Program keeps them in `efc_deleted` (review page "删除此卡" after flipping, library page "删除"). Hidden only on that device, shared deck untouched, review progress kept. Web deletion travels with the web backup.

## Run locally

**Web:** serve `docs/` (e.g. `npx serve docs`) or just open deployed GitHub Pages.

**Mini Program:** install [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html), import this repository folder, compile. Existing devices that installed the old version are migrated automatically on launch: progress stored inside `efc_cards` (old `seed-N` ids) is remapped to the new ids by word; `efc_cards` itself is no longer used.

## Notes

- `docs/README.md` describes the web/PWA client.
- The old root-level V1 Mini Program (`pages/`, `utils/`, `data/seed.js`) and `miniprogram/utils/scheduler.js` were removed in the V2 consolidation; do not re-create them.
