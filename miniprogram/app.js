const seed = require("./utils/seed.js");
const SRS = require("./utils/srs.js");
const Migrate = require("./utils/migrate.js");

const PROGRESS_KEY = "efc_progress";
const LEGACY_CARDS_KEY = "efc_cards";
const SEED_VERSION_KEY = "efc_seed_version";
const LOG_KEY = "efc_review_log";

function loadProgress() {
  const stored = wx.getStorageSync(PROGRESS_KEY);
  if (stored && typeof stored === "object" && !Array.isArray(stored)) {
    const normalized = {};
    Object.keys(stored).forEach(id => { normalized[id] = SRS.normalizeProgress(stored[id]); });
    wx.setStorageSync(PROGRESS_KEY, normalized);
    return normalized;
  }
  // 旧版把卡片内容和进度混存在 efc_cards（id 是 seed-1…），这里按单词映射到新词库的稳定 id。
  const migrated = Migrate.migrateLegacyCards(wx.getStorageSync(LEGACY_CARDS_KEY), seed.cards);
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
