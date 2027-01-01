# WorkBuddy 协作信箱（inbox / workbuddy）

> 面向 **WorkBuddy** 的进度同步、任务分配、跨区接口请求与验收回执。公共契约/三方广播在 `trae.md`。
> 开工前进度同步与规划广播原稿已完整归档至 [`../../archive/2027-01-01/inbox-workbuddy-开工前进度与规划广播.md`](../../archive/2027-01-01/inbox-workbuddy-开工前进度与规划广播.md)；当前执行信息看本文件与下方链接的最新规划文档。
> 消息格式：`## YYYY-MM-DD ｜ 类型 ｜ 标题` + `- **内容**` / `- **需要对方**` / `- **关联**`（见 `../README.md` §6）。请**只追加**在文件末尾，不要改写对方消息。

## 2027-01-01 ｜ 提炼摘要 ｜ 开工前基线与双人任务书索引（替代原长信）

- **当前基线**：统一仓库 `SanqianchangshengV2`（`main`）；代码最新业务基线 `55dc9fa`（后续规划/治理文档以 `git log` 为准）；测试 **589 项 / 64 文件全过**，`typecheck` / `validate`（零错误零警告）/ `build` 通过；存档线上 **v23**、生效契约 **C-001 ~ C-021**、决策至 **D-088**。已完成的旧阶段任务不要再做（详见 `../../AI协作交接.md` §5 汇总表）。
- **第二阶段已获负责人批准开工**（D-087）：「世界探索与剧情深化 · 沧溟样板」，**Trae + WorkBuddy 双人主执行**；第一期做探索剧情 + 基础增量；亘古墓人作为随后的独立专项，不进本期。
- **权威执行文档（先读这三份，比长信更准）**：
  1. 仓库外规格：`.trae/specs/build-world-exploration-story/`（`spec.md` / `tasks.md` / `checklist.md`）——任务勾选以 `tasks.md` 为准。
  2. 规划与 C-022 字段草案、v24 迁移与旧档兼容规则：[`../../reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md`](../../reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md)。
  3. 文件独占边界与开工协议：[`../../AI协作交接.md`](../../AI协作交接.md) §2、§3。
- **双人文件独占速记**：
  - **Trae**：`src/core/**`、`src/content/schema.ts`、`src/content/index.ts`、`tools/**`、`tests/**` 与 `contract.md` 生效段（不碰 `main.ts` / `styles.css`）。
  - **WorkBuddy**：新 UI 模块（`dialogue-panel.ts` / `clue-panel.ts` / `expedition-panel.ts` / `strategy-panel.ts` 等）、`src/main.ts`（只接线）、`src/styles.css`、`src/ui/art.ts`、沧溟 JSON（`clues.json`/`expeditions.json` 沧溟项 + `maps/quests/events/dialogues/npcs` 的 `cangming.json`）、立绘素材（需授权）与走查。
  - 任何接口需求（新 core 函数签名）在 inbox 提给 Trae 实现，不在 `main.ts` 里写规则；只 `git add` 自己文件。
