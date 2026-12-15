const seed = require("../../utils/seed.js");
const SRS = require("../../utils/srs.js");
const Migrate = require("../../utils/migrate.js");
const deleted = require("../../utils/deleted.js");

const PROGRESS_KEY = "efc_progress";

Page({
  data: { summary: "", lastMessage: "" },
  onShow() { this.refreshSummary(); },
  refreshSummary() {
    const progress = wx.getStorageSync(PROGRESS_KEY) || {};
    const activeCards = deleted.filterActive(seed.cards);
    const s = SRS.stats(activeCards, progress, SRS.todayStr());
    const hidden = deleted.getDeletedIds().length;
    this.setData({
      summary: "本机已复习 " + s.reviewed + " 张 · 已隐藏 " + hidden + " 张 · 词库 " + s.total + " 张"
    });
  },
  exportProgress() {
    const progress = wx.getStorageSync(PROGRESS_KEY) || {};
    const payload = {
      app: "English FlashCard",
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      progress: progress,
      deletedCardIds: deleted.getDeletedIds()
    };
    wx.setClipboardData({
      data: JSON.stringify(payload),
      success: () => {
        this.setData({
          lastMessage: "进度已复制到剪贴板。可粘贴到备忘录或聊天，传到另一台设备后在“从剪贴板导入进度”。"
        });
      }
    });
  },
  importProgress() {
    wx.getClipboardData({
      success: res => {
        let data;
        try {
          data = JSON.parse(res.data);
        } catch (e) {
          wx.showModal({ title: "导入失败", content: "剪贴板里不是有效的进度备份 JSON。", showCancel: false });
          return;
        }
        if (!data || typeof data !== "object" || (!data.progress && !Array.isArray(data.deletedCardIds))) {
          wx.showModal({ title: "导入失败", content: "剪贴板内容不是英语闪卡进度备份。", showCancel: false });
          return;
        }
        const now = new Date();
        const rawProgress = data.progress && typeof data.progress === "object" && !Array.isArray(data.progress) ? data.progress : {};
        const incoming = Migrate.normalizeBackupProgress(rawProgress, SRS.todayStr(now), Migrate.legacyIsoToday(now));
        const current = wx.getStorageSync(PROGRESS_KEY) || {};
        const merged = Migrate.mergeProgress(current, incoming);
        wx.setStorageSync(PROGRESS_KEY, merged);

        let addedDeleted = 0;
        if (Array.isArray(data.deletedCardIds)) {
          const ids = deleted.getDeletedIds();
          data.deletedCardIds.forEach(id => {
            if (typeof id === "string" && !ids.includes(id)) {
              ids.push(id);
              addedDeleted += 1;
            }
          });
          wx.setStorageSync(deleted.KEY, ids);
        }

        this.refreshSummary();
        wx.showModal({
          title: "导入完成",
          content: "已合并进度：本机共 " + Object.keys(merged).length + " 条记录" +
            (addedDeleted ? "，新增隐藏 " + addedDeleted + " 张卡。" : "。"),
          showCancel: false
        });
      },
      fail: () => {
        wx.showModal({ title: "导入失败", content: "读取剪贴板失败，请重试。", showCancel: false });
      }
    });
  }
});
