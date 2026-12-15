import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import SRS from "../shared/srs.js";
import Migrate from "../shared/migrate.js";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seed = require(path.join(ROOT, "miniprogram/utils/seed.js"));

function makeWx(initial) {
  const store = {};
  Object.keys(initial || {}).forEach(key => { store[key] = JSON.parse(JSON.stringify(initial[key])); });
  return {
    store,
    getStorageSync: key => (key in store ? JSON.parse(JSON.stringify(store[key])) : ""),
    setStorageSync: (key, value) => { store[key] = JSON.parse(JSON.stringify(value)); },
    removeStorageSync: key => { delete store[key]; }
  };
}

// 旧版小程序 24 张基础卡的词表（旧 seed 的 word 原文，含旧的分隔符写法）
const LEGACY_WORDS = [
  "grace period", "exempt from", "exemption", "haze", "transboundary", "distribution", "episode", "change to",
  "obscure", "conceal", "trail", "dangle", "standing", "prestige", "scandal", "acquaintance", "playback",
  "rise through the ranks", "repulsed by", "self-respect", "haze affects air quality",
  "high prestige, poor reputation", "mutual", "focus · rapt · attention"
];

function legacyDeck() {
  return LEGACY_WORDS.map((word, i) => ({
    id: "seed-" + (i + 1),
    word: word,
    sentence: "old sentence",
    meaning: "旧释义",
    stage: (i % 5) - 1,
    dueAt: new Date(2026, 11, 10 + (i % 5)).getTime(),
    reviewCount: i,
    correctCount: i - (i % 3),
    lastReviewedAt: i ? new Date(2026, 11, 9).getTime() : null,
    lastResult: i % 2 ? "known" : "missed"
  }));
}

test("网页进度 v1 → v2：known/missed 折算为 reviewCount/correctCount", () => {
  const p = Migrate.migrateWebProgressV1({
    a: { stage: 1, due: "2026-12-10", known: 2, missed: 0, lastReviewed: "2026-12-08T00:00:00.000Z" },
    b: { stage: 0, due: "2026-12-10", known: 1, missed: 3 },
    c: null
  }, "2026-12-15", "2026-12-15");
  assert.deepEqual(p.a, {
    stage: 1, due: "2026-12-10", reviewCount: 2, correctCount: 2,
    lastReviewedAt: "2026-12-08T00:00:00.000Z", lastResult: "known"
  });
  assert.equal(p.b.reviewCount, 4);
  assert.equal(p.b.correctCount, 1);
  assert.equal(p.b.lastReviewedAt, null);
  assert.equal(p.b.lastResult, "missed");
  assert.equal("c" in p, false);
});

test("网页进度 v1 → v2：UTC+8 旧 due 偏移按天数校正，同一天则不动", () => {
  const old = { a: { stage: 1, due: "2026-12-10", known: 2, missed: 0 } };
  const shifted = Migrate.migrateWebProgressV1(old, "2026-12-15", "2026-12-14");
  assert.equal(shifted.a.due, "2026-12-11");
  const unshifted = Migrate.migrateWebProgressV1(old, "2026-12-15", "2026-12-15");
  assert.equal(unshifted.a.due, "2026-12-10");
});

test("网页进度 v1 → v2：79 张已删剩余的旧记录迁移后条数与复习次数守恒", () => {
  const old = {};
  let totalReviewCount = 0;
  seed.cards.slice(0, 79).forEach((card, i) => {
    const known = (i % 4) + 1;
    const missed = i % 3;
    totalReviewCount += known + missed;
    old[card.id] = { stage: i % 7, due: "2026-12-10", known: known, missed: missed, lastReviewed: "2026-12-08T00:00:00.000Z" };
  });
  const migrated = Migrate.migrateWebProgressV1(old, "2026-12-15", "2026-12-15");
  assert.equal(Object.keys(migrated).length, 79);
  const sum = Object.values(migrated).reduce((acc, p) => acc + p.reviewCount, 0);
  assert.equal(sum, totalReviewCount);
  const s = SRS.stats(seed.cards, migrated, "2026-12-15");
  assert.equal(s.total, seed.cards.length);
  assert.equal(s.reviewed, 79);
});

test("备份合并：同 id 取 lastReviewedAt 较新的一条", () => {
  const current = {
    a: { stage: 1, due: "2026-12-10", reviewCount: 2, correctCount: 2, lastReviewedAt: "2026-12-08T00:00:00.000Z", lastResult: "known" },
    b: { stage: 0, due: "2026-12-09", reviewCount: 1, correctCount: 1, lastReviewedAt: "2026-12-07T00:00:00.000Z", lastResult: "known" }
  };
  const incoming = {
    a: { stage: 5, due: "2027-01-01", reviewCount: 9, correctCount: 5, lastReviewedAt: "2026-01-01T00:00:00.000Z", lastResult: "missed" },
    b: { stage: 3, due: "2026-12-30", reviewCount: 6, correctCount: 4, lastReviewedAt: "2026-12-12T00:00:00.000Z", lastResult: "known" },
    c: { stage: -1, due: "2026-12-16", reviewCount: 1, correctCount: 0, lastReviewedAt: "2026-12-15T00:00:00.000Z", lastResult: "missed" }
  };
  const merged = Migrate.mergeProgress(current, incoming);
  assert.equal(merged.a.reviewCount, 2); // 旧记录不覆盖新记录
  assert.equal(merged.b.reviewCount, 6); // 较新的导入记录生效
  assert.equal(merged.c.reviewCount, 1); // 新卡补充进来
});

test("小程序旧 efc_cards → efc_progress：按单词映射到新 id，未知词丢弃", () => {
  const legacy = legacyDeck().concat([{ id: "seed-999", word: "已删除的旧词", stage: 0, dueAt: Date.now(), reviewCount: 1, correctCount: 1 }]);
  const migrated = Migrate.migrateLegacyCards(legacy, seed.cards);
  const seedIds = new Set(seed.cards.map(card => card.id));
  assert.equal(Object.keys(migrated).length, 24);
  Object.keys(migrated).forEach(id => assert.ok(seedIds.has(id), "unknown id " + id));
  assert.ok(migrated["grace-period-5c5c9216cf"]);
  assert.equal(migrated["grace-period-5c5c9216cf"].reviewCount, 0);
  const second = Migrate.migrateLegacyCards(legacy, seed.cards);
  assert.equal(second["exempt-from-c642dd1493"].reviewCount, 1);
  assert.equal(second["exempt-from-c642dd1493"].lastResult, "known");
  assert.equal(second["exempt-from-c642dd1493"].correctCount, 0);
  assert.equal(second["exempt-from-c642dd1493"].due, SRS.localDateStr(new Date(2026, 11, 11)));
  assert.equal(second["exemption-79f5cfdcc8"].lastResult, "missed");
  assert.equal(second["exemption-79f5cfdcc8"].reviewCount, 2);
  assert.equal(second["exemption-79f5cfdcc8"].correctCount, 0);
  assert.ok(migrated["focus-rapt-attention-79f6376daa"], "旧写法 focus · rapt · attention 应映射到新 id");
  const s = SRS.stats(seed.cards, migrated, "2026-12-20");
  assert.equal(s.reviewed, 23);
});

test("小程序 app.js onLaunch：旧 efc_cards 自动迁移，已有 efc_progress 不被覆盖", () => {
  const wx = makeWx({ efc_cards: legacyDeck(), efc_seed_version: 2 });
  const prevWx = globalThis.wx, prevApp = globalThis.App;
  let appConfig = null;
  globalThis.wx = wx;
  globalThis.App = cfg => { appConfig = cfg; };
  try {
    const appPath = path.join(ROOT, "miniprogram/app.js");
    delete require.cache[require.resolve(appPath)];
    require(appPath);
    assert.ok(appConfig && typeof appConfig.onLaunch === "function");
    appConfig.onLaunch();
    assert.equal(Object.keys(wx.store.efc_progress).length, 24);
    assert.deepEqual(wx.store.efc_review_log, []);
    assert.equal(wx.store.efc_seed_version, seed.version);

    // 模拟用户复习一张卡后再次启动：已迁移的 efc_progress 必须保留，不能被旧 efc_cards 覆盖
    const before = wx.store.efc_progress["grace-period-5c5c9216cf"];
    wx.store.efc_progress["grace-period-5c5c9216cf"] = SRS.nextReview(before, true, "2026-12-16");
    appConfig.onLaunch();
    assert.equal(wx.store.efc_progress["grace-period-5c5c9216cf"].due, "2026-12-17");
    assert.equal(Object.keys(wx.store.efc_progress).length, 24);
  } finally {
    globalThis.wx = prevWx;
    globalThis.App = prevApp;
  }
});

test("小程序删除清单：隐藏已删卡、去重、进度键不受影响", () => {
  const wx = makeWx({ efc_progress: { "grace-period-5c5c9216cf": { stage: 0, due: "2026-12-16", reviewCount: 1, correctCount: 1 } } });
  const prevWx = globalThis.wx;
  globalThis.wx = wx;
  try {
    const deleted = require(path.join(ROOT, "miniprogram/utils/deleted.js"));
    assert.deepEqual(deleted.getDeletedIds(), []);
    deleted.addDeletedId("grace-period-5c5c9216cf");
    deleted.addDeletedId("grace-period-5c5c9216cf");
    assert.deepEqual(deleted.getDeletedIds(), ["grace-period-5c5c9216cf"]);
    const active = deleted.filterActive(seed.cards);
    assert.equal(active.length, seed.cards.length - 1);
    assert.ok(!active.some(card => card.id === "grace-period-5c5c9216cf"));
    // 删除只影响展示，进度仍保留
    assert.equal(wx.store.efc_progress["grace-period-5c5c9216cf"].reviewCount, 1);
    assert.equal(SRS.stats(active, wx.store.efc_progress, "2026-12-16").total, seed.cards.length - 1);
  } finally {
    globalThis.wx = prevWx;
  }
});
