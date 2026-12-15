const seed = require("../../utils/seed.js");
const SRS = require("../../utils/srs.js");
const deleted = require("../../utils/deleted.js");

const PROGRESS_KEY = "efc_progress";

Page({
  data: { cards: [], filtered: [], keyword: "" },
  onShow() { this.refresh(); },
  refresh() {
    const progress = wx.getStorageSync(PROGRESS_KEY) || {};
    const cards = deleted.filterActive(seed.cards).map(card => {
      const p = SRS.normalizeProgress(progress[card.id]);
      return Object.assign({}, card, {
        reviewCount: p.reviewCount,
        dueLabel: p.due ? SRS.formatDate(p.due) : "待复习"
      });
    });
    this.setData({ cards: cards, filtered: this.filter(cards, this.data.keyword) });
  },
  search(e) {
    const keyword = (e.detail.value || "").trim().toLowerCase();
    this.setData({ keyword: keyword, filtered: this.filter(this.data.cards, keyword) });
  },
  remove(e) {
    const id = e.currentTarget.dataset.id;
    const card = this.data.cards.find(c => c.id === id);
    if (!card) return;
    wx.showModal({
      title: "删除此卡",
      content: "从本设备隐藏「" + card.word + "」？\n不会修改共享词库，复习记录保留。",
      confirmText: "删除",
      confirmColor: "#BE123C",
      success: res => {
        if (!res.confirm) return;
        deleted.addDeletedId(id);
        this.refresh();
      }
    });
  },
  filter(cards, keyword) {
    if (!keyword) return cards;
    return cards.filter(c => [c.word, c.example, c.meaning, c.memory, c.synonyms, c.notes].join(" ").toLowerCase().includes(keyword));
  }
});
