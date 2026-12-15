# English FlashCard — Web/PWA

这是 English-FlashCard 微信小程序之外的独立 Web/PWA 版本，与小程序共用同一份词库源和同一个复习调度器。

## 功能
- 目标词/短语大字号显示，例句明显小一级
- 点击翻卡
- 记住了 / 忘记了
- 间隔复习：1 / 2 / 4 / 7 / 15 / 30 / 60 天（忘记后第二天再出现）
- 今日到期数量、已复习数量、总卡片数
- 可搜索词库（单词、例句、中文释义、记忆法、同义词、用法提示）
- 进度备份导出/导入（只含进度与删除清单，不含词库）
- Service Worker 离线缓存，词卡数据网络优先

## GitHub Pages
把 GitHub Pages 发布目录设为 `docs/`，即可运行这个版本。

## 数据来源（不要手改本目录下的数据文件）
- 词库真源是仓库根目录的 `data/cards.source.json`；`docs/data/cards.json` 由 `node scripts/build.mjs` 生成。
- 调度逻辑真源是 `shared/srs.js`，迁移/合并逻辑真源是 `shared/migrate.js`；`docs/srs.js`、`docs/migrate.js` 由构建脚本复制。
- `docs/sw.js` 由 `scripts/sw.template.js` 生成，缓存版本号按静态资源内容哈希自动更新——改了 `app.js`/`index.html`/`styles.css` 后重新跑一次构建即可，不再需要手动改 `CACHE`。
- 当前词库 86 张（以 `data/cards.source.json` 为准）。

## 数据策略
- 词卡内容来自 `docs/data/cards.json`（公开、随仓库发布）。
- 复习进度保存在浏览器 `localStorage`：`english-flashcard.progress.v2`，按卡片 `id` 记录 `{ stage, due, reviewCount, correctCount, lastReviewedAt, lastResult }`；`due` 为本地日期 `YYYY-MM-DD`。旧版 `...progress.v1` 首次加载时自动迁移并按当前时区校正旧到期日。
- 删除清单保存在 `english-flashcard.deleted.v1`；删除仅在本机隐藏该卡片，不修改 GitHub 共享词库。
- “导出进度”生成 `{ app, schemaVersion: 2, exportedAt, progress, deletedCardIds }`，不含词库。导入时按 `id` 合并进度（取 `lastReviewedAt` 较新的一条）、删除清单取并集，词库始终以仓库文件为准；旧版含 `cards` 的备份、旧字段（`known`/`missed`/`lastReviewed`）的进度也能导入并自动换算，其中 `cards` 会被忽略。
- 与微信小程序互通：小程序首页底部“进度备份”可复制/粘贴同一格式的 JSON；把网页版导出的 JSON 文件内容复制到剪贴板即可在小程序导入，反之把剪贴板 JSON 存成 `.json` 文件后可在网页版导入。

## 删除已掌握卡片
复习翻卡后可使用“删除此卡”，也可在词库中对单张卡片点击“删除”。删除前会二次确认。删除清单保存在本机，并随“导出进度”备份迁移到其他设备。

## 缓存更新机制
Service Worker 的缓存名由构建脚本按 `index.html / styles.css / app.js / srs.js / migrate.js / data/cards.json / manifest.json / icon.svg` 的内容哈希生成；任一静态资源变化都会产生新的 `docs/sw.js`，浏览器据此安装新版本并清理旧缓存。词卡 JSON 使用网络优先策略，网络不可用时才回退到缓存副本。更新缓存不会清除浏览器中的复习进度。
