import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import SRS from "../shared/srs.js";
import Migrate from "../shared/migrate.js";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeWx(initial, clipboard) {
  const store = {};
  Object.keys(initial || {}).forEach(key => { store[key] = JSON.parse(JSON.stringify(initial[key])); });
  const api = {
    store,
    clipboard: clipboard || "",
    modals: [],
    toasts: [],
    getStorageSync: key => (key in store ? JSON.parse(JSON.stringify(store[key])) : ""),
    setStorageSync: (key, value) => { store[key] = JSON.parse(JSON.stringify(value)); },
    setClipboardData(opts) { api.clipboard = opts.data; if (opts.success) opts.success(); },
    getClipboardData(opts) { opts.success({ data: api.clipboard }); },
    showModal(opts) { api.modals.push(opts); },
    showToast(opts) { api.toasts.push(opts); },
    navigateTo() {},
    switchTab() {}
  };
  return api;
}

function loadBackupPage(wx) {
  globalThis.wx = wx;
  let captured = null;
  globalThis.Page = cfg => { captured = cfg; };
  const file = path.join(ROOT, "miniprogram/pages/backup/backup.js");
  delete require.cache[require.resolve(file)];
  require(file);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data));
  page.setData = function (patch) { Object.assign(this.data, patch); };
  return page;
}

const OLD_ID = "grace-period-5c5c9216cf";
const OTHER_ID = "exempt-from-c642dd1493";

test("normalizeBackupProgress：旧版网页备份里的 v1 字段被转换成 v2", () => {
  const normalized = Migrate.normalizeBackupProgress({
    [OLD_ID]: { stage: 1, due: "2026-12-10", known: 2, missed: 1, lastReviewed: "2026-12-08T00:00:00.000Z" },
    [OTHER_ID]: { stage: 2, due: "2026-12-20", reviewCount: 3, correctCount: 3, lastReviewedAt: "2026-12-12T00:00:00.000Z", lastResult: "known" },
    broken: null
  }, "2026-12-15", "2026-12-14");
  assert.equal(normalized[OLD_ID].reviewCount, 3);
  assert.equal(normalized[OLD_ID].correctCount, 2);
  assert.equal(normalized[OLD_ID].lastReviewedAt, "2026-12-08T00:00:00.000Z");
  assert.equal(normalized[OLD_ID].lastResult, "missed");
  assert.equal(normalized[OLD_ID].due, "2026-12-11"); // UTC+8 偏移校正
  assert.equal(normalized[OTHER_ID].reviewCount, 3);
  assert.equal("broken" in normalized, false);
});

test("小程序进度备份：导出格式与网页版一致，剪贴板传到另一台设备后可合并", () => {
  // 设备 A：复习过 grace period，隐藏过 1 张卡
  const wxA = makeWx({
    efc_progress: { [OLD_ID]: { stage: 1, due: "2026-12-18", reviewCount: 2, correctCount: 2, lastReviewedAt: "2026-12-14T00:00:00.000Z", lastResult: "known" } },
    efc_deleted: ["buy-into-walmart-giveaway-scam-20261201"]
  });
  const pageA = loadBackupPage(wxA);
  pageA.onShow();
  assert.match(pageA.data.summary, /已复习 1 张/);
  pageA.exportProgress();
  const payload = JSON.parse(wxA.clipboard);
  assert.equal(payload.app, "English FlashCard");
  assert.equal(payload.schemaVersion, 2);
  assert.equal(typeof payload.exportedAt, "string");
  assert.equal(payload.progress[OLD_ID].reviewCount, 2);
  assert.deepEqual(payload.deletedCardIds, ["buy-into-walmart-giveaway-scam-20261201"]);

  // 设备 B：另一张卡有更新的记录；grace period 是更旧的记录；还没隐藏过卡
  const wxB = makeWx({
    efc_progress: {
      [OLD_ID]: { stage: 0, due: "2026-12-10", reviewCount: 1, correctCount: 1, lastReviewedAt: "2026-12-01T00:00:00.000Z", lastResult: "known" },
      [OTHER_ID]: { stage: 3, due: "2026-12-25", reviewCount: 4, correctCount: 4, lastReviewedAt: "2026-12-15T00:00:00.000Z", lastResult: "known" }
    }
  }, wxA.clipboard);
  const pageB = loadBackupPage(wxB);
  pageB.importProgress();
  assert.equal(wxB.modals[0].title, "导入完成");
  assert.equal(wxB.store.efc_progress[OLD_ID].reviewCount, 2); // A 的记录更新，生效
  assert.equal(wxB.store.efc_progress[OTHER_ID].reviewCount, 4); // B 的记录更新，保留
  assert.deepEqual(wxB.store.efc_deleted, ["buy-into-walmart-giveaway-scam-20261201"]); // 隐藏清单取并集
  assert.match(pageB.data.summary, /已隐藏 1 张/);
});

test("小程序进度备份：可导入旧版网页备份（v1 字段、含 cards 字段也不回滚词库）", () => {
  const wx = makeWx({});
  const page = loadBackupPage(wx);
  wx.clipboard = JSON.stringify({
    app: "English FlashCard",
    version: 2,
    cards: [{ id: "bogus", word: "bogus" }],
    progress: { [OLD_ID]: { stage: 2, due: "2026-12-10", known: 3, missed: 0, lastReviewed: "2026-12-09T00:00:00.000Z" } },
    deletedCardIds: [OTHER_ID]
  });
  page.importProgress();
  assert.equal(wx.modals[0].title, "导入完成");
  assert.equal(wx.store.efc_progress[OLD_ID].reviewCount, 3);
  assert.equal(wx.store.efc_progress[OLD_ID].correctCount, 3);
  assert.equal(wx.store.efc_progress[OLD_ID].lastResult, "known");
  assert.equal(wx.store.efc_progress["bogus"], undefined);
  assert.deepEqual(wx.store.efc_deleted, [OTHER_ID]);
  assert.equal(SRS.stats(
    require(path.join(ROOT, "miniprogram/utils/seed.js")).cards,
    wx.store.efc_progress,
    SRS.todayStr()
  ).reviewed, 1);
});

test("小程序进度备份：无效剪贴板内容给出提示且不改动本机数据", () => {
  const wx = makeWx({ efc_progress: { [OLD_ID]: { stage: 1, due: "2026-12-18", reviewCount: 2, correctCount: 2 } } });
  const page = loadBackupPage(wx);
  wx.clipboard = "not json";
  page.importProgress();
  assert.equal(wx.modals[0].title, "导入失败");
  wx.clipboard = JSON.stringify({ hello: "world" });
  page.importProgress();
  assert.equal(wx.modals[1].title, "导入失败");
  assert.equal(Object.keys(wx.store.efc_progress).length, 1);
  assert.equal(wx.store.efc_progress[OLD_ID].reviewCount, 2);
});
