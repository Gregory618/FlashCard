const seed = require("../../utils/seed.js");
const SRS = require("../../utils/srs.js");
const deleted = require("../../utils/deleted.js");

const PROGRESS_KEY = "efc_progress";

Page({
  data: { dueCount: 0, totalCount: 0, reviewedCount: 0, progress: 0 },
  onShow() { this.refresh(); },
  refresh() {
    const progress = wx.getStorageSync(PROGRESS_KEY) || {};
    const activeCards = deleted.filterActive(seed.cards);
    const s = SRS.stats(activeCards, progress, SRS.todayStr());
    this.setData({
      dueCount: s.due,
      totalCount: s.total,
      reviewedCount: s.reviewed,
      progress: s.total ? Math.round(s.reviewed / s.total * 100) : 0
    });
  },
  startReview() { wx.navigateTo({ url: "/pages/review/review" }); },
  openBackup() { wx.navigateTo({ url: "/pages/backup/backup" }); }
});
