const seed = require("../../utils/seed.js");
const SRS = require("../../utils/srs.js");

const PROGRESS_KEY = "efc_progress";

Page({
  data: { cards: [], filtered: [], keyword: "" },
  onShow() { this.refresh(); },
  refresh() {
    const progress = wx.getStorageSync(PROGRESS_KEY) || {};
    const cards = seed.cards.map(card => {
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
  filter(cards, keyword) {
    if (!keyword) return cards;
    return cards.filter(c => [c.word, c.example, c.meaning, c.memory, c.synonyms, c.notes].join(" ").toLowerCase().includes(keyword));
  }
});
