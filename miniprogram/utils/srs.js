/* English FlashCard — shared spaced-repetition scheduler.
 * Single source of truth for both the web/PWA app (docs/) and the WeChat Mini Program.
 * The build script (scripts/build.mjs) copies this file to docs/srs.js and
 * miniprogram/utils/srs.js — edit this file only. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SRS = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const INTERVALS = [1, 2, 4, 7, 15, 30, 60];
  const MAX_STAGE = INTERVALS.length - 1;
  const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  // Local calendar date "YYYY-MM-DD". Never use toISOString() here: in UTC+N
  // time zones it turns local midnight into the previous calendar day.
  function localDateStr(value) {
    const d = value instanceof Date ? value : new Date(value == null ? Date.now() : value);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function todayStr(now) {
    if (now == null) return localDateStr(new Date());
    return localDateStr(now instanceof Date ? now : new Date(now));
  }

  function parseDate(dateStr) {
    const m = DATE_RE.exec(String(dateStr || ""));
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function addDays(dateStr, n) {
    const d = parseDate(dateStr);
    if (!d) return null;
    d.setDate(d.getDate() + n);
    return localDateStr(d);
  }

  // Whole days from b to a (a - b), both "YYYY-MM-DD".
  function diffDays(a, b) {
    const da = parseDate(a), db = parseDate(b);
    if (!da || !db) return 0;
    return Math.round((da.getTime() - db.getTime()) / 86400000);
  }

  function normalizeProgress(p) {
    const src = p && typeof p === "object" ? p : {};
    let stage = Number.isInteger(src.stage) ? src.stage : -1;
    if (stage < -1) stage = -1;
    if (stage > MAX_STAGE) stage = MAX_STAGE;
    const due = typeof src.due === "string" && DATE_RE.test(src.due) ? src.due : null;
    const count = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
    return {
      stage: stage,
      due: due,
      reviewCount: count(src.reviewCount),
      correctCount: count(src.correctCount),
      lastReviewedAt: typeof src.lastReviewedAt === "string" && src.lastReviewedAt ? src.lastReviewedAt : null,
      lastResult: src.lastResult === "known" || src.lastResult === "missed" ? src.lastResult : null
    };
  }

  function isDue(progress, today) {
    const p = normalizeProgress(progress);
    if (!p.due) return true;
    return p.due <= (today || todayStr());
  }

  // known=true: advance one stage (first success: stage -1 -> 0 -> 1 day).
  // known=false: back to stage -1 and review again tomorrow.
  function nextReview(progress, known, today, nowIso) {
    const p = normalizeProgress(progress);
    const t = today || todayStr();
    const next = Object.assign({}, p);
    next.reviewCount = p.reviewCount + 1;
    next.lastReviewedAt = nowIso || new Date().toISOString();
    if (known) {
      next.stage = Math.min(p.stage + 1, MAX_STAGE);
      next.due = addDays(t, INTERVALS[next.stage]);
      next.correctCount = p.correctCount + 1;
      next.lastResult = "known";
    } else {
      next.stage = -1;
      next.due = addDays(t, 1);
      next.lastResult = "missed";
    }
    return next;
  }

  // Dashboard stats shared by both clients.
  function stats(cards, progressMap, today) {
    const map = progressMap && typeof progressMap === "object" ? progressMap : {};
    const t = today || todayStr();
    let due = 0, reviewed = 0;
    (cards || []).forEach(function (card) {
      const p = map[card.id];
      if (isDue(p, t)) due += 1;
      if (p && normalizeProgress(p).reviewCount > 0) reviewed += 1;
    });
    return { total: (cards || []).length, due: due, reviewed: reviewed };
  }

  // "2026-12-15" -> "12月15日"; empty -> "待复习"
  function formatDate(dateStr) {
    const d = parseDate(dateStr);
    if (!d) return "待复习";
    return (d.getMonth() + 1) + "月" + d.getDate() + "日";
  }

  return {
    INTERVALS: INTERVALS,
    MAX_STAGE: MAX_STAGE,
    localDateStr: localDateStr,
    todayStr: todayStr,
    addDays: addDays,
    diffDays: diffDays,
    normalizeProgress: normalizeProgress,
    isDue: isDue,
    nextReview: nextReview,
    stats: stats,
    formatDate: formatDate
  };
});
