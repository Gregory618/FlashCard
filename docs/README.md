# English FlashCard — Web/PWA

这是 English-FlashCard 微信小程序之外的独立 Web/PWA 版本。

## 功能
- 目标词/短语大字号显示，例句明显小一级
- 点击翻卡
- 记住了 / 忘记了
- 间隔复习：1 / 2 / 4 / 7 / 15 / 30 / 60 天
- 忘记后第二天再出现
- 今日到期数量、已掌握数量、总卡片数
- 可搜索词库
- JSON 导出/导入复习进度
- Service Worker 离线缓存，并优先获取最新词卡数据

## GitHub Pages
把 GitHub Pages 发布目录设为 docs/，即可运行这个版本。

## 数据策略
`docs/data/cards.json` 保存卡片内容。复习进度默认保存在浏览器 `localStorage`，不会把个人复习记录公开到 GitHub。通过“导出进度”生成 JSON 备份，可在另一台设备导入。

## 当前词库
当前仓库的 `docs/data/cards.json` 包含 75 张卡片。以该文件的实际内容为准。

## 缓存更新机制
Service Worker 使用独立版本缓存。新版本安装后会立即接管页面，并清理旧版应用缓存；词卡 JSON 使用网络优先策略，网络不可用时才回退到缓存副本。更新缓存不会清除浏览器中的复习进度。
