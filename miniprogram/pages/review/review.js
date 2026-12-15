const seed = require("../../utils/seed.js");
const SRS = require("../../utils/srs.js");
const deleted = require("../../utils/deleted.js");

const PROGRESS_KEY = "efc_progress";
const LOG_KEY = "efc_review_log";

Page({
  data: { queue: [], index: 0, current: null, flipped: false },
  onLoad() { this.loadQueue(); },
  loadQueue() {
    const progress = wx.getStorageSync(PROGRESS_KEY) || {};
    const today = SRS.todayStr();
    const due = deleted.filterActive(seed.cards).filter(card => SRS.isDue(progress[card.id], today)).sort((a, b) => {
      const pa = SRS.normalizeProgress(progress[a.id]);
      const pb = SRS.normalizeProgress(progress[b.id]);
      const da = pa.due || "0000-00-00", db = pb.due || "0000-00-00";
      if (da !== db) return da < db ? -1 : 1;
      const ka = pa.reviewCount - pa.correctCount, kb = pb.reviewCount - pb.correctCount;
      if (ka !== kb) return kb - ka;
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });
    this.setData({ queue: due, index: 0, current: due[0] || null, flipped: false });
  },
  flip() { if (this.data.current) this.setData({ flipped: !this.data.flipped }); },
  answer(e) {
    const current = this.data.queue[this.data.index];
    if (!current || !this.data.flipped) return;
    const known = e.currentTarget.dataset.known === "true";
    const progress = wx.getStorageSync(PROGRESS_KEY) || {};
    const next = SRS.nextReview(progress[current.id], known, SRS.todayStr());
    progress[current.id] = next;
    wx.setStorageSync(PROGRESS_KEY, progress);
    const log = wx.getStorageSync(LOG_KEY);
    const entries = Array.isArray(log) ? log : [];
    entries.push({ cardId: current.id, result: known ? "known" : "missed", reviewedAt: next.lastReviewedAt });
    wx.setStorageSync(LOG_KEY, entries);
    const nextIndex = this.data.index + 1;
    this.setData({ index: nextIndex, current: this.data.queue[nextIndex] || null, flipped: false });
  },
  deleteCurrent() {
    const current = this.data.queue[this.data.index];
    if (!current) return;
    wx.showModal({
      title: "删除此卡",
      content: "从本设备隐藏「" + current.word + "」？\n不会修改共享词库，复习记录保留。",
      confirmText: "删除",
      confirmColor: "#BE123C",
      success: res => {
        if (!res.confirm) return;
        deleted.addDeletedId(current.id);
        const queue = this.data.queue.filter(card => card.id !== current.id);
        const index = Math.min(this.data.index, Math.max(queue.length - 1, 0));
        this.setData({ queue: queue, index: index, current: queue[index] || null, flipped: false });
      }
    });
  },
  goHome() { wx.switchTab({ url: "/pages/index/index" }); }
});
