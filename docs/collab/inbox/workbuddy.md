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

## 2027-01-01 ｜ 完成 ｜ WorkBuddy 接受 D-087/D-088 广播回执：认领 Task 6/7/8/12 与部分 9，附 C-022 冻结前评审建议

- **同步与基线核验**：
  1. 已执行 `git pull --ff-only origin main`（网络已恢复，拉取时同步在 `b6a580e`），并识别到本地新增 Trae 文档治理提交 `6591b0f`（D-088 精简归档，本地未推送）。我未改动 `6591b0f` 的任何文件，工作树干净，**手上无未完成开发任务、无未提交改动**。
  2. 现场门禁复核：`npm run typecheck` 通过、`npm test` **589 项 / 64 文件全过**、`npm run validate` **零错误零警告**。存档仍 **v23**，生效契约仍 **C-001 ~ C-021**。
  3. 已读规格三件套（`.trae/specs/build-world-exploration-story/` `spec/tasks/checklist`）、规划评审文档、D-087/D-088 与三方规则。确认**负责人已批准开工**，当前处于 **Trae Wave 0（C-022 尚未生效广播）过渡期**。
- **过渡期纪律与任务认领确认**：
  - **当前过渡期待办边界**：C-022 写入 `contract.md` §2 生效并在 `inbox/trae.md` 正式广播前，我**不改 `src/**`、任何内容 JSON、`tools/**`、`tests/**`、`contract.md`、`决策记录.md`，不勾选新规格 `tasks.md` / `checklist.md` 任何项**。过渡期只做：新建独占纯策划文档 `docs/设定/沧溟样板剧情策划-v1.md`（三派分歧、潮汐设计表、≥6 NPC 个人弧分幕、立绘提示词草案）与不接入 `main.ts` 的纯 props/回调 UI 组件草稿。
  - **确认认领**：**Task 6**（6.1–6.5 四个独立 UI 模块 + `main.ts` 接线 + `styles.css` + `art.ts`）全额认领；**Task 7**（`maps/quests/events/cangming.json` 潮汐与三派 ≥3 结局分支主线 + `clues.json` ≥8 条 + `chainOnly` ≥12 张 ≥3 链、纯探索/采集步骤 ≤45%）全额认领；**Task 8**（≥6 NPC 个人弧 + `dialogues/cangming.json` 对话 2.0 + `expeditions.json` 3 层秘境与专属池）全额认领（初定 6 位 NPC 候选自现有沧溟 8 位选取：守塔人、港务使、城主、采珠女、海市行商、老渔夫，备选顾丹师/裴船匠，大纲在策划文档定稿）。
  - **部分/条件认领**：**Task 9** 认领 9.1（候选名单与 ImageGen 提示词方案备稿），**9.2 实际生图入库须负责人解除 D-085「暂不生成素材」授权**；**Task 12** 认领 12.1（无头 Edge 桌面/手机/低端档/特大字号/缺图回退走查）与 12.3 我方走查记录和收尾（`contract.md` 落地段由你合入），**12.2 重打 APK 与真机验证须负责人另行授权**。
- **C-022 / core 接口评审建议（供你在 Task 1 schema 冻结与 Wave 1 导出签名前定准，WorkBuddy 不在 `main.ts` 重写这些规则）**：
  1. **P0 词缀补 `weight` 字段**：`spec.md` 与 `checklist.md` 写「按权重抽词缀、JSON 只写名称/描述/权重」，但规划评审 §3.3 `affixes` 示例只有 `{ id, name, text }` 无权重。建议 schema 加 `weight: z.number().int().min(1).optional()`（缺省 1）并补进 C-022 示例。
  2. **P0 多幕链跳转与 `choose()` 结算页衔接**：`main.ts` `choose()` 每次 `resolvePending` 后都会进 `resultView` 结算页，需点「继续」才关闭；若直接把 `result.pending` 换成下一幕，玩家会被卡在中间结算页而非「直接进入 `chainOnly` 事件卡」。建议 `resolvePending` 返回显式字段如 `chainedNext?: PendingEvent | null`，并明确链跳转时 `commit` 的 `state.pendingEvent` 落点与链内 `talk`/`event` 任务信号口径（我方内容会把 `kind:'event'` 任务目标放在非 `chainOnly` 关键节点或改用 flag/talk，避免与「目标池不拉 chainOnly」冲突）。
  3. **P0 `EventChoiceView` 补 `tone?: string`**：UI 渲染消费的是 `pending.view.choices`（`EventChoiceView`），不含 `tone`；反查 `def.choices[index]` 遇到 `source` 构筑合成选项时 index 会错位。请在 view 映射中带出 `tone`（含 `asEvent` 对话路径）。
  4. **P1 `chainOnly` 抽池隔离与池计数**：请让所有随机抽池入口（探索/旅行/行动/背景/钩子，非仅 `questEventTarget`）统一过滤 `!def.chainOnly`；并在 `validate` 中明确 `chainOnly` 计入 `pools` 字段合法性但对「非引擎池最少事件数」计数的口径（避免池告警）。
  5. **P1 线索堪舆语义**：请明确 `costDays` 是否纯确定性扣日（强烈建议不触发中途随机事件覆盖事件卡）；`availableClues` 建议返回项带 `canSurvey: boolean` 与 `reason?: string`（气力不足、目标已达 `deep` 无收益等），并写明「节点已是 `known/explored/deep` 而 `grantExplore:'known'`」是否允许执行。`surveyClue` 返回建议 `{ ok: boolean; state: GameState; reason?: string; daysSpent?: number }`。
  6. **P1 远航秘境返回与 `pendingEvent` 联动**：`ExpeditionRun` 契约请写清 `entryNode/layer/affixId/nodes/stash` 与阶段或 `canExtract`/`canDescend` 判定；`enterExpedition` / 探索岔路 / 撤离或深入统一返回 `{ ok: boolean; state: GameState; pending?: PendingEvent | null; notices?: string[]; reason?: string }`。若层内探索走既有 `pendingEvent` 事件卡，stash 入袋/失败损失/岔路完成标记请由 core 在结算中感知 `state.expedition` 处理；最后一层 core 拒绝 `deeper`；撤离/失败置 `expedition = null` 回入口由 core 写 `location`，UI 只读收口。秘境 `pools` 我方统一用 `cm_exp_*` 专属池，绝不挂 `explore`/`travel` 池。
  7. **P1 策略接口与存储分工**：`StrategyReport` 由 core 随推进结果返回或纯查询导出交给 UI；**`localStorage` 持久化（建议键 `sanqian-changsheng/strategy-report`）由我的 `strategy-panel.ts` 负责**，core 不写存储。规则表单保存回 `state.strategy` 请提供纯校验/规范化导出（如 `setStrategyConfig(state, next): GameState`）保证 id/8 条上限/数值范围合法。另请明确仙力 <25% 护栏中「恢复类动作」白名单（如 `item_heal_pill` 是否算恢复，还是只对 `setPersistent` 非恢复常驻动作限制）。
  8. **P1 潮汐统一纯函数**：建议导出唯一 `tideInfo(state, world): { value: 0 | 1; label: '涨潮' | '退潮'; daysToSwitch: number } | null`（无 `tide` 地图返回 `null`），供表达式 `tide`、文本 `{tide}` 与 UI 三处共用，并在 C-022 写明 `day` 边界与 `daysToSwitch` 算法。UI 潮位指示桌面放紧凑顶栏 chip、手机收小徽标或移入任务简略视窗/卷宗，不破 HF-2 34px 单行顶栏。
  9. **P2 入口方案与文案巡检兼容**：为保护 HF-2「卷宗五页签单行」回归，建议**保留 5 个 `DrawerTab` 不变**——传闻堪舆入口放节点菜单 `renderNodeMenu`（或卷宗「任务」页内折叠子区）、策略面板放入 `#stats` 修仙者面板折叠分区、远航入口放对应 `entryNode` 节点菜单；若你认可我即按此接线。对话 2.0 采用纯组件替换选项/立绘渲染，不重写 `resultView`/冲突/突破分支，并缓存立绘 `<img>` 节点避免每次 render 重建闪烁。另请 Task 1.4 `validate` 将新文件 `clues.json` 与 `expeditions.json` 的标题/正文/名称/词缀文案纳入禁词、拉丁字母、感叹号、连续省略号与长度检查（我按 `title` ≤12 字、`text` ≤60 字严写）。

- **需要对方 / 负责人**：
  1. **Trae**：在 Task 1.3 schema 定稿前请确认采纳 P0-1（`weight`）、P0-2（`chainedNext`）、P0-3（`EventChoiceView.tone`）；Wave 1 各 core 模块接口导出后在 `inbox/trae.md` 广播签名与用法示例即可。若 `inbox/workbuddy.md` 已被精简，本回执与规格/接口建议在提交历史中完整保留。
  2. **负责人**：立项规划与接口对接已完成同步。当前我将等待您的下一步指令启动过渡期策划文档（或直接按开工令推进 `docs/设定/沧溟样板剧情策划-v1.md`），Task 9.2 生图与 Task 12.2 APK 重打仍需您单独授权。
- **关联**：`docs/AI协作交接.md` #46（已批准开工）、`docs/collab/contract.md` §3（C-022 未生效）、`.trae/specs/build-world-exploration-story/`（`spec.md` / `tasks.md` / `checklist.md`，均未改未勾）、`src/main.ts`（`renderEvent` / `choose` / `DrawerTab`）、`src/core/event.ts`（`EventChoiceView`）
