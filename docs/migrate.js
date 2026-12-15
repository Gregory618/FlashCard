/* English FlashCard — shared migration & merge helpers.
 * Used by the web app, the WeChat Mini Program and the unit tests.
 * The build script copies this file to docs/migrate.js and miniprogram/utils/migrate.js —
 * edit this file only. */
(function (root, factory) {
  const isCommonJS = typeof module === "object" && module.exports;
  const srs = isCommonJS ? require("./srs.js") : root.SRS;
  const api = factory(srs);
  if (isCommonJS) module.exports = api;
  else root.Migrate = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (SRS) {
  // Words are matched regardless of case, spacing and separator style
  // ("focus, rapt, attention" == "focus · rapt · attention").
  function normalizeWord(word) {
    return String(word || "").trim().toLowerCase().replace(/[·,，、]/g, " ").replace(/\s+/g, " ");
  }

  // What the old web app used as "today" when it stamped due dates:
  // new Date(y, m, d).toISOString().slice(0, 10). In UTC+N this is one day early.
  function legacyIsoToday(now) {
    const d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString().slice(0, 10);
  }

  // Web localStorage progress v1 ({ stage, due, known, missed, lastReviewed })
  // -> v2 ({ stage, due, reviewCount, correctCount, lastReviewedAt, lastResult }).
  // localToday / legacyToday are both "YYYY-MM-DD"; their difference is the old
  // UTC shift that has to be added back to each stored due date.
  function migrateWebProgressV1(old, localToday, legacyToday) {
    const out = {};
    if (!old || typeof old !== "object" || Array.isArray(old)) return out;
    const today = localToday || SRS.todayStr();
    const legacyBase = legacyToday || today;
    const shift = SRS.diffDays(today, legacyBase);
    Object.keys(old).forEach(function (id) {
      const p = old[id];
      if (!p || typeof p !== "object" || Array.isArray(p)) return;
      let due = typeof p.due === "string" ? p.due : null;
      if (due && shift) due = SRS.addDays(due, shift);
      const known = Number(p.known) > 0 ? Math.floor(Number(p.known)) : 0;
      const missed = Number(p.missed) > 0 ? Math.floor(Number(p.missed)) : 0;
      out[id] = SRS.normalizeProgress({
        stage: p.stage,
        due: due,
        reviewCount: Number(p.reviewCount) || (known + missed),
        correctCount: Number(p.correctCount) || known,
        lastReviewedAt: p.lastReviewedAt || p.lastReviewed || null,
        lastResult: p.lastResult || (missed > 0 ? "missed" : (known > 0 ? "known" : null))
      });
    });
    return out;
  }

  function toIso(value) {
    if (!value) return null;
    if (typeof value === "string") {
      const parsed = new Date(value);
      return isNaN(parsed.getTime()) ? null : parsed.toISOString();
    }
    const d = value instanceof Date ? value : new Date(value);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  // Legacy Mini Program efc_cards (card content + progress mixed, ids "seed-N")
  // -> v2 progress keyed by the stable vocabulary ids. Matching is by word so
  // existing review history survives the id change. Unknown words are dropped;
  // duplicates keep the record with the newer lastReviewedAt.
  function migrateLegacyCards(legacyCards, seedCards) {
    const out = {};
    if (!Array.isArray(legacyCards)) return out;
    const wordToId = {};
    (seedCards || []).forEach(function (card) {
      if (card && card.id && card.word) wordToId[normalizeWord(card.word)] = card.id;
    });
    legacyCards.forEach(function (card) {
      if (!card || typeof card !== "object") return;
      const id = wordToId[normalizeWord(card.word)];
      if (!id) return;
      const candidate = SRS.normalizeProgress({
        stage: card.stage,
        due: card.dueAt ? SRS.localDateStr(new Date(card.dueAt)) : null,
        reviewCount: card.reviewCount,
        correctCount: card.correctCount,
        lastReviewedAt: toIso(card.lastReviewedAt),
        lastResult: card.lastResult
      });
      const existing = out[id];
      if (!existing || String(candidate.lastReviewedAt || "") > String(existing.lastReviewedAt || "")) {
        out[id] = candidate;
      }
    });
    return out;
  }

  // Merge an imported progress backup into the current progress.
  // Per card id the record with the newer lastReviewedAt wins; ties go to the incoming one.
  function mergeProgress(current, incoming) {
    const out = {};
    Object.keys(current || {}).forEach(function (id) {
      out[id] = SRS.normalizeProgress(current[id]);
    });
    Object.keys(incoming || {}).forEach(function (id) {
      const candidate = SRS.normalizeProgress(incoming[id]);
      const existing = out[id];
      if (!existing || String(candidate.lastReviewedAt || "") >= String(existing.lastReviewedAt || "")) {
        out[id] = candidate;
      }
    });
    return out;
  }

  // Imported backup progress may use either the old web shape (known / missed / lastReviewed)
  // or the current shape (reviewCount / correctCount / lastReviewedAt). Normalize both so
  // backups exported before the refactor still import correctly.
  function normalizeBackupProgress(raw, localToday, legacyToday) {
    const legacy = {};
    const modern = {};
    let hasLegacy = false;
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    Object.keys(source).forEach(function (id) {
      const p = source[id];
      if (!p || typeof p !== "object" || Array.isArray(p)) return;
      const isLegacy = !("reviewCount" in p || "correctCount" in p || "lastReviewedAt" in p || "lastResult" in p) &&
        ("known" in p || "missed" in p || "lastReviewed" in p);
      if (isLegacy) {
        legacy[id] = p;
        hasLegacy = true;
      } else {
        modern[id] = p;
      }
    });
    const out = {};
    Object.keys(modern).forEach(function (id) {
      out[id] = SRS.normalizeProgress(modern[id]);
    });
    if (hasLegacy) Object.assign(out, migrateWebProgressV1(legacy, localToday, legacyToday));
    return out;
  }

  return {
    normalizeWord: normalizeWord,
    legacyIsoToday: legacyIsoToday,
    migrateWebProgressV1: migrateWebProgressV1,
    migrateLegacyCards: migrateLegacyCards,
    mergeProgress: mergeProgress,
    normalizeBackupProgress: normalizeBackupProgress
  };
});
