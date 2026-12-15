import test from "node:test";
import assert from "node:assert/strict";
import SRS from "../shared/srs.js";

test("首次答对：进入 stage 0，明天再到", () => {
  const p = SRS.nextReview(undefined, true, "2026-12-14", "2026-12-14T08:00:00.000Z");
  assert.equal(p.stage, 0);
  assert.equal(p.due, "2026-12-15");
  assert.equal(p.reviewCount, 1);
  assert.equal(p.correctCount, 1);
  assert.equal(p.lastResult, "known");
});

test("连续答对：间隔依次为 1 / 2 / 4 / 7 / 15 / 30 / 60 天，封顶 60 天", () => {
  const expected = [1, 2, 4, 7, 15, 30, 60, 60];
  const expectedStages = [0, 1, 2, 3, 4, 5, 6, 6];
  let today = "2026-12-14";
  let p;
  for (let i = 0; i < expected.length; i++) {
    const prevDue = p ? p.due : null;
    p = SRS.nextReview(p, true, today, "2026-12-14T08:00:00.000Z");
    assert.equal(p.stage, expectedStages[i]);
    assert.equal(p.due, SRS.addDays(today, expected[i]));
    if (prevDue) assert.equal(today, prevDue);
    today = p.due;
  }
});

test("答错：明天再来，stage 归 -1；之后答对回到 1 天而不是 2 天", () => {
  // 答对两次后再答错
  let p = SRS.nextReview(undefined, true, "2026-12-14");
  p = SRS.nextReview(p, true, "2026-12-15");
  assert.equal(p.stage, 1);
  p = SRS.nextReview(p, false, "2026-12-17");
  assert.equal(p.stage, -1);
  assert.equal(p.due, "2026-12-18");
  assert.equal(p.reviewCount, 3);
  assert.equal(p.correctCount, 2);
  assert.equal(p.lastResult, "missed");
  // 与网页版/旧版保持同一口径：忘记后再记住 → 1 天
  const again = SRS.nextReview(p, true, "2026-12-18");
  assert.equal(again.stage, 0);
  assert.equal(again.due, "2026-12-19");
});

test("到期判断", () => {
  assert.equal(SRS.isDue(undefined, "2026-12-14"), true);
  assert.equal(SRS.isDue({ stage: -1, due: null }, "2026-12-14"), true);
  assert.equal(SRS.isDue({ due: "2026-12-13" }, "2026-12-14"), true);
  assert.equal(SRS.isDue({ due: "2026-12-14" }, "2026-12-14"), true);
  assert.equal(SRS.isDue({ due: "2026-12-15" }, "2026-12-14"), false);
});

test("本地日期：不受 UTC 时区影响，跨月跨年闰年正确", () => {
  // 本地时间 2026-12-14 00:30（UTC+8 下 toISOString 会变成 12-13）
  assert.equal(SRS.localDateStr(new Date(2026, 11, 14, 0, 30)), "2026-12-14");
  assert.equal(SRS.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(SRS.addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(SRS.addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(SRS.addDays("2027-02-28", 1), "2027-03-01");
  assert.equal(SRS.diffDays("2026-12-15", "2026-12-14"), 1);
});

test("统计口径：今日到期 / 已复习 / 总数，逐端一致", () => {
  const cards = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const progress = {
    a: SRS.nextReview(undefined, true, "2026-12-14"), // due 12-15
    b: SRS.nextReview(undefined, true, "2026-12-13"), // due 12-14（今天到期）
    c: { stage: 1, due: "2026-12-14", reviewCount: 2, correctCount: 2, lastReviewedAt: "2026-12-12T00:00:00.000Z", lastResult: "known" }
  };
  const s = SRS.stats(cards, progress, "2026-12-14");
  assert.deepEqual(s, { total: 3, due: 2, reviewed: 3 });
  assert.deepEqual(SRS.stats(cards, {}, "2026-12-14"), { total: 3, due: 3, reviewed: 0 });
  assert.deepEqual(SRS.stats([], {}, "2026-12-14"), { total: 0, due: 0, reviewed: 0 });
});

test("脏数据容错", () => {
  assert.deepEqual(SRS.normalizeProgress(null), {
    stage: -1, due: null, reviewCount: 0, correctCount: 0, lastReviewedAt: null, lastResult: null
  });
  const p = SRS.normalizeProgress({ stage: 99, due: "2026/12/14", reviewCount: "3", correctCount: -2, lastResult: "x" });
  assert.equal(p.stage, 6);
  assert.equal(p.due, null);
  assert.equal(p.reviewCount, 3);
  assert.equal(p.correctCount, 0);
  assert.equal(p.lastResult, null);
});

test("日期展示", () => {
  assert.equal(SRS.formatDate("2026-12-15"), "12月15日");
  assert.equal(SRS.formatDate(""), "待复习");
  assert.equal(SRS.formatDate(null), "待复习");
});
