const seed = require("./utils/seed.js");
const SRS = require("./utils/srs.js");

const PROGRESS_KEY = "efc_progress";
const LEGACY_CARDS_KEY = "efc_cards";
const SEED_VERSION_KEY = "efc_seed_version";
const LOG_KEY = "efc_review_log";

function normalizeWord(word) {
  return String(word || "").trim().toLowerCase().replace(/[·,，、]/g, " ").replace(/\s+/g, " ");
}

function toIso(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

// 旧版把卡片内容和进度混存在 efc_cards（id 是 seed-1…）。这里按“单词”把旧进度映射到
// 新词库的稳定 id（sha1 派生），存入 efc_progress；词卡内容之后只从 seed.js 读取。
function migrateLegacyCardsProgress() {
  const legacy = wx.getStorageSync(LEGACY_CARDS_KEY);
  const out = {};
  if (!Array.isArray(legacy)) return out;
  const wordToId = {};
  const idSet = {};
  seed.cards.forEach(card => {
    wordToId[normalizeWord(card.word)] = card.id;
    idSet[card.id] = true;
  });
  legacy.forEach(card => {
    if (!card || typeof card !== "object") return;
    const id = wordToId[normalizeWord(card.word)];
    if (!id || !idSet[id]) return; // 词库里已不存在的旧卡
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

function loadProgress() {
  const stored = wx.getStorageSync(PROGRESS_KEY);
  if (stored && typeof stored === "object" && !Array.isArray(stored)) {
    const normalized = {};
    Object.keys(stored).forEach(id => { normalized[id] = SRS.normalizeProgress(stored[id]); });
    wx.setStorageSync(PROGRESS_KEY, normalized);
    return normalized;
  }
  const migrated = migrateLegacyCardsProgress();
  wx.setStorageSync(PROGRESS_KEY, migrated);
  return migrated;
}

App({
  onLaunch() {
    loadProgress();
    wx.setStorageSync(SEED_VERSION_KEY, seed.version);
    if (!Array.isArray(wx.getStorageSync(LOG_KEY))) wx.setStorageSync(LOG_KEY, []);
  }
});
