#!/usr/bin/env node
/* English FlashCard — build & validate script.
 *
 * Single source of truth: data/cards.source.json
 * Generated files (never edit by hand):
 *   docs/data/cards.json        — web/PWA deck
 *   docs/srs.js                 — copy of shared/srs.js
 *   docs/migrate.js             — copy of shared/migrate.js
 *   docs/sw.js                  — from scripts/sw.template.js, cache version auto-hashed
 *   miniprogram/utils/seed.js   — Mini Program deck
 *   miniprogram/utils/srs.js    — copy of shared/srs.js
 *   miniprogram/utils/migrate.js— copy of shared/migrate.js
 *
 * Usage:
 *   node scripts/build.mjs           regenerate all files
 *   node scripts/build.mjs --check   fail if source is invalid or generated files are stale
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "data/cards.source.json";
const CHECK = process.argv.includes("--check");
const WEB_FIELDS = ["id", "word", "example", "meaning", "memory", "synonyms", "notes", "image"];
const MINI_FIELDS = WEB_FIELDS.concat(["addedIn"]);
const STRING_FIELDS = ["word", "example", "meaning", "memory", "synonyms", "notes", "image"];
const FORBIDDEN = [
  "data/seed.js",
  "utils/srs.js",
  "utils/storage.js",
  "miniprogram/utils/scheduler.js"
];

// Line endings must never affect validation or cache hashing: Windows checkouts
// may contain CRLF while Linux CI checks out LF.
const normalize = text => String(text).replace(/\r\n/g, "\n");

function fail(lines) {
  const list = Array.isArray(lines) ? lines : [lines];
  list.forEach(line => console.error("[build] " + line));
  process.exit(1);
}

function validate(data) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) fail(SOURCE + ": top level must be an object");
  if (!Number.isInteger(data.version) || data.version < 1) errors.push('"version" must be a positive integer');
  if (!Array.isArray(data.cards) || data.cards.length === 0) errors.push('"cards" must be a non-empty array');

  const ids = new Set();
  const words = new Map();
  (data.cards || []).forEach((card, i) => {
    const where = "cards[" + i + "]" + (card && card.word ? " (" + card.word + ")" : "");
    if (!card || typeof card !== "object" || Array.isArray(card)) {
      errors.push(where + ": must be an object");
      return;
    }
    if (typeof card.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(card.id)) {
      errors.push(where + ': "id" must be a lowercase slug (a-z, 0-9, "-")');
    } else if (ids.has(card.id)) {
      errors.push(where + ': duplicate id "' + card.id + '"');
    } else {
      ids.add(card.id);
    }
    STRING_FIELDS.forEach(field => {
      if (typeof card[field] !== "string") errors.push(where + ': field "' + field + '" must be a string');
    });
    if (!Number.isInteger(card.addedIn) || card.addedIn < 1) errors.push(where + ': "addedIn" must be a positive integer');

    if (typeof card.word === "string") {
      const word = card.word.trim();
      const key = word.toLowerCase().replace(/[·,，、]/g, " ").replace(/\s+/g, " ");
      if (!word) errors.push(where + ': "word" must not be empty');
      else {
        if (word !== card.word) errors.push(where + ': "word" has leading/trailing whitespace');
        if (words.has(key)) errors.push(where + ': duplicate word, also at cards[' + words.get(key) + "]");
        else words.set(key, i);
        if (word.length > 80) errors.push(where + ': "word" is longer than 80 characters');
        if (typeof card.example === "string" && card.example.trim() === word) {
          errors.push(where + ': "word" must not equal "example" — the card front should be the target word/phrase');
        }
      }
    }
    if (typeof card.example === "string" && !card.example.trim()) errors.push(where + ': "example" must not be empty');
    if (typeof card.meaning === "string" && !card.meaning.trim()) errors.push(where + ': "meaning" must not be empty');
  });

  if (errors.length) {
    console.error("[build] validation failed for " + SOURCE + ":");
    errors.forEach(error => console.error("  - " + error));
    process.exit(1);
  }
}

function loadSource() {
  let raw;
  try {
    raw = normalize(fs.readFileSync(path.join(ROOT, SOURCE), "utf8"));
  } catch (error) {
    fail("cannot read " + SOURCE + ": " + error.message);
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    fail(SOURCE + " is not valid JSON: " + error.message);
  }
  validate(data);
  return data;
}

function pick(card, fields) {
  const out = {};
  fields.forEach(field => { out[field] = card[field]; });
  return out;
}

function buildOutputs(data) {
  const outputs = new Map();

  // 1. Web/PWA deck
  const webCards = data.cards.map(card => pick(card, WEB_FIELDS));
  outputs.set(
    "docs/data/cards.json",
    JSON.stringify({ version: data.version, title: data.title || "English FlashCard", cards: webCards }, null, 2) + "\n"
  );

  // 2. Shared scheduler + migration copies
  const srsSource = normalize(fs.readFileSync(path.join(ROOT, "shared/srs.js"), "utf8"));
  const migrateSource = normalize(fs.readFileSync(path.join(ROOT, "shared/migrate.js"), "utf8"));
  outputs.set("docs/srs.js", srsSource);
  outputs.set("miniprogram/utils/srs.js", srsSource);
  outputs.set("docs/migrate.js", migrateSource);
  outputs.set("miniprogram/utils/migrate.js", migrateSource);

  // 3. Mini Program seed
  const miniCards = data.cards.map(card => pick(card, MINI_FIELDS));
  outputs.set(
    "miniprogram/utils/seed.js",
    "/* Generated by scripts/build.mjs from data/cards.source.json — do not edit by hand. */\n" +
      "const seed = " + JSON.stringify({ version: data.version, cards: miniCards }, null, 2) + ";\n\nmodule.exports = seed;\n"
  );

  // 4. Service Worker with content-hashed cache version (no manual bumps)
  const template = normalize(fs.readFileSync(path.join(ROOT, "scripts/sw.template.js"), "utf8"));
  const hash = crypto.createHash("sha256");
  ["docs/index.html", "docs/styles.css", "docs/app.js", "docs/srs.js", "docs/migrate.js", "docs/data/cards.json", "docs/manifest.json", "docs/icon.svg"].forEach(file => {
    hash.update(file + "\0");
    const content = outputs.has(file) ? outputs.get(file) : normalize(fs.readFileSync(path.join(ROOT, file), "utf8"));
    hash.update(content);
    hash.update("\0");
  });
  const version = hash.digest("hex").slice(0, 10);
  if (!template.includes("__CACHE_VERSION__")) fail("scripts/sw.template.js is missing __CACHE_VERSION__ placeholder");
  outputs.set("docs/sw.js", template.replace(/__CACHE_VERSION__/g, version));

  return { outputs, version };
}

function checkForbidden() {
  const found = FORBIDDEN.filter(file => fs.existsSync(path.join(ROOT, file)));
  if (found.length) {
    fail([
      "legacy / manually duplicated files found:",
      ...found.map(file => "  - " + file),
      "Vocabulary must live only in " + SOURCE + "; generated files are listed in scripts/build.mjs."
    ]);
  }
}

function main() {
  const data = loadSource();
  const { outputs, version } = buildOutputs(data);
  checkForbidden();

  if (CHECK) {
    const stale = [];
    outputs.forEach((expected, file) => {
      const full = path.join(ROOT, file);
      const actual = fs.existsSync(full) ? normalize(fs.readFileSync(full, "utf8")) : null;
      if (actual !== expected) stale.push(file);
    });
    if (stale.length) {
      fail([
        "generated files are stale or missing:",
        ...stale.map(file => "  - " + file),
        "Run `node scripts/build.mjs` and commit the result."
      ]);
    }
    console.log("[build] OK — " + data.cards.length + " cards, version " + data.version + ", sw cache " + version);
    return;
  }

  outputs.forEach((content, file) => {
    const full = path.join(ROOT, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
    console.log("[build] wrote " + file);
  });
  console.log("[build] done — " + data.cards.length + " cards, version " + data.version + ", sw cache " + version);
}

main();
