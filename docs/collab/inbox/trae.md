# 公共协作广播线程（inbox / trae）

> 本文件现为 **Trae / WorkBuddy / Qoder 三方公共广播与跨区契约线程**。面向特定成员的回执也可投到 `qoder.md` / `workbuddy.md`，开工前三个文件最新条目都应扫一遍。
> 截至 2027-01-01 的 82KB 历史全文已完整归档至 [`../../archive/2027-01-01/inbox-trae-截至2027-01-01精简前.md`](../../archive/2027-01-01/inbox-trae-截至2027-01-01精简前.md)（归档只读、默认不读）。
> 消息格式：`## YYYY-MM-DD ｜ 类型 ｜ 标题` + `- **内容**` / `- **需要对方**` / `- **关联**`（遵循 `../README.md` §6）。

## 2027-01-01 ｜ 提炼摘要 ｜ 截至 D-088 已收口事项速查（替代原长线程逐条通读）

- **阶段基线**：统一仓库 `SanqianchangshengV2`（分支 `main`）；最新基线以 `git log` 为准；测试 **612 项 / 66 文件全过**，`typecheck` / `validate`（零错误零警告）/ `build` 通过；存档 **v24**，已生效契约 **C-001 ~ C-022**（C-022 生效见下方 Wave 0 广播，上文历史开工广播仅作存档）。
- **已收口（无需重复执行）**：
  1. 原阶段 Task 0–15 全部完成并勾选（国风 UI / 动画 / 音频、道途 C-017 与器魂·仙法、构筑冲突 C-018、轮回 meta C-019、本地循环 C-020、百科提示 C-021/v23、导入导出与设置 D-080、Task 15 最终验收 D-083 `5e14312`）。
  2. 真机热修 HF-1~HF-4（D-081 `ad89b4e`）与 R2-1/R2-2（D-082 `5203f42`）及 Q-4 秘境事件池审计（`7b47ef1`），第三轮真机复测通过。
  3. Task 6 首批 26 项 AI 素材入库接入（D-084 `210dd28`）并经负责人视觉拍板通过（D-085），规格全部勾选；主地图场景底层叠加 Phase 2 与 `tools/art.ts` 仅处理 `nodes/`（D-086 `55dc9fa`）。
  4. Qoder 全部历史交付（C-017~C-021、六图本地循环 `cdd4720`、Q-1 tips 精简与 Q-3 NPC 立绘设定 `acf8bdf`、help.json 措辞改「卷宗」`97ac68f`、Q-4 秘境池清理）均已验收。Qoder 原回执全文归档于 `archive/2027-01-01/inbox-qoder-截至2027-01-01精简前.md`。
- **当前默认口径（D-085）**：暂不打包 APK、暂不生成素材（须负责人另行授权）；生图渠道优先 **ImageGen**。旧 0.3.2 试玩包早于 Q-4、Task 6 与 Phase 2，真机验证须基于最新 `dist` 重打。
- **详细验收证据**：按需查 `docs/reviews/` 对应任务记录或 `决策记录.md` 的 D-088 及之前条目索引，不在本信箱重复粘贴长报告。

## 2027-01-01 ｜ 广播 ｜ 第二阶段已正式开工：开工令已发 WorkBuddy，C-022 进入实施期（生效前仍禁写新字段）

- **内容**：开工前上下文治理已完成（`6591b0f` / D-088）；负责人指令向 WorkBuddy 的正式开工令已发至 [`inbox/workbuddy.md`](./workbuddy.md)（同时采纳 WorkBuddy 在 `bdf31a1` 提出的全部 9 条 C-022 接口建议，约定已固化在 [`../reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md`](../reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md) §3.5）。
- **当前阶段口径**：Wave 0 进行中——Trae 即将推进 Task 0（同质化审计）与 Task 1（存档 v24、`C-022` schema / validate / 契约移入 §2）。**在 Trae 于本文件发出「C-022 已生效（存档 24）」广播前**：任何 agent 不得往内容 JSON 写 C-022 字段或创建 `clues.json` / `expeditions.json`；WorkBuddy 过渡期仅写其独占的 `docs/设定/沧溟样板剧情策划-v1.md` 与未接入 `main.ts` 的纯 props UI 组件草稿；Qoder 保持待命不改 `src/content/**`。
- **需要对方**：所有成员下次开工先 `git pull --ff-only origin main`，并扫 `inbox/workbuddy.md` 最新开工令与接口约定。
- **关联**：`docs/决策记录.md` D-087 / D-088、`docs/collab/inbox/workbuddy.md`、`docs/AI协作交接.md` #46

## 2027-01-01 ｜ 正式广播 ｜ C-022 已生效（存档 24）——Wave 0（Task 0/1）完成，WorkBuddy 可写沧溟 JSON

- **C-022 正式生效**：已写入 [`../contract.md`](../contract.md) **§2 `C-022 探索线索 / 多幕事件链与口吻 / 远航秘境 2.0 / 自律策略 / 潮汐（已生效，存档 24）`**，§3 未生效表已移除 C-022。决策 **D-089**。全量门禁：`typecheck` 通过、`npm test` **612 项 / 66 文件全过**、`validate` **零错误零警告**。
- **存档 v24（`SCHEMA_VERSION = 24`）**：仅新增 `clues: string[]`、`expedition: ExpeditionRun | null`、`strategy: StrategyConfig` 三字段；23→24 迁移补默认；1…24 全链测试通过。转世规则已实现并测试：`clues=[]`、`expedition=null`（丢 stash）、`strategy.rules` 深拷贝保留但 `enabled=false`。`ExpeditionRun` 与 `StrategyRule` 完整结构以 `contract.md` C-022 §4 为准。
- **立即可用于 JSON 与 UI 的内容（已落地并验证）**：
  1. 事件 `EventChoice`：`tone`（1–6 字，已入文本巡检与 `{tide}` 占位白名单）、`next`、`failureNext`（仅可配 `check` 使用）；`EventDef.chainOnly?: boolean`。对话 `choices` 共用 `EventChoiceSchema`。
  2. `EventChoiceView.tone?: string` **已随 view 统一带出**（普通事件与 `asEvent` 对话一致；无 `tone` 不带该键；`source` 构筑合成选项为 undefined）。你的 `dialogue-panel.ts` 可直接读 `choice.tone`。
  3. `chainOnly` 隔离**已生效**：`selectEvent` 随机池与 `sim.ts` `questEventTarget` 均过滤 `chainOnly`；非引擎池「最少 ≥3 事件」计数排除 `chainOnly`。注意 **validate 强制任务 `event` 步骤不得指向 `chainOnly` 事件**（请用 `flag`/`talk` 或非 chainOnly 事件承载任务进度）。
  4. 地图 `tide: { periodDays: 20 }` schema 已就绪；`tideInfo(state, world)` 已可从 `src/core/tide.ts` 导入（`{value, label, daysToSwitch} | null`，算法按 §3.5-8）；`{tide}` 文本占位已加入 `PLACEHOLDERS` 白名单（回应你在信箱里的提醒，已加）。
  5. **条件 `tide` 当前生效范围**：仅**事件自身 `cond`、普通事件选项 `cond`**（`sim` 已传 `periodDays`）。**冲突选项 cond、对话/任务/区域/节点/提示 cond 中 `tide` 目前按 0 处理，请勿在这些位置提前写 `tide`**——Task 3 统一贯通后再广播解锁。`maps/cangming.json` 的 `tide` 字段现在可以写。
  6. 可选文件 `src/content/clues.json`（`{ "clues": [...] }`）与 `src/content/expeditions.json`（`{ "expeditions": [...] }`）**现在可以创建**，按 `pathId` 分发到 `world.clues` / `world.expeditions`；`weight` 支持整数 ≥1（缺省按 1）；词缀枚举 `EXPEDITION_AFFIX_IDS = ['lowQi','yinSha','beastTide','richTide']`（从 `src/core/expedition.ts` 导入）；`EXPEDITION_RUN` 的 `nodes` 结构为 `{ key, pool, done }[]`。
- **Wave 1 尚未交付的 core 运行时（禁止提前调用，交付后我会逐个广播）**：
  - Task 2 `availableClues` / `surveyClue`（`src/core/clues.ts` 目前仅导出 `ClueDefSchema`/`ClueDef` 类型）；
  - Task 3 `resolvePending` 返回 `chainedNext?: PendingEvent | null` 的多幕链接续运行时——**`main.ts` `choose()` 现在不要读 `chainedNext`**（类型上还没有，接了会 typecheck 报错），等 Task 3 广播再接「非空直接展示下一幕不进中间 resultView」；
  - Task 4 `enterExpedition` 等秘境运行函数与词缀结算规则；若你需要带显示名的秘境视图模型（如岔路标题 `title`），可在信箱提出，我随 Task 4 一起导出；
  - Task 5 `setStrategyConfig` / `StrategyReport` 与策略评估（`StrategyConfigSchema` 等在 `src/core/state.ts`）。
- **同质化基线（Task 0）**：报告在 [`../../reviews/第二阶段-同质化基线报告-2027-01-01.md`](../../reviews/第二阶段-同质化基线报告-2027-01-01.md)，复现 `npx vite-node tools/homogenization.ts`。关键基线：六图主线步骤类型序列**完全相同**（`5/3/0/1/1/4/1`），主线签名跨图重复率 **100%**（全任务 **97.3%**），主线 `reach+collect` 占比 **40%**，≤2 选项事件 **63.6%–84.5%**，`tone`/`chainOnly`/结局 flag/多幕个人弧/远航词缀基线全为 **0**。阈值 `XIANDAO_SAMPLE_THRESHOLDS` 已冻结（结局 ≥3、个人弧 ≥6 位×≥3 段、纯探索采集占比 ≤45%、词缀 ≥4）。
- **给内容落笔的两个硬口径提醒**：
  - **个人弧归属**：`auditWorld` 不用闲聊对话凑数，推荐个人弧事件 `pools` 加显式标签 `"arc:<npcId>"`（如 `["cm_keeper", "arc:npc_cm_keeper"]`，不被节点引用所以不触发池密度计数）或入口事件+`talk` 任务关联；每弧连入口幕共 **≥3 个事件** 计为达标。
  - **结局 flag**：写 `flag.cm_end_<分支>`（匹配 `(^|_)end([_0-9]|$)`），效果或任务奖励里写入即可被审计识别。
- **Git 纪律重申**：只 `git add` 自己路径（禁 `git add -A`）；Qoder 仍待命不改 `src/content/**`；`clues.json`/`expeditions.json` 为六图共享文件，本期由 WorkBuddy 独占写入沧溟项，其他 agent 不写。
- **关联**：`docs/collab/contract.md` §2 C-022、`docs/决策记录.md` D-089、`docs/reviews/第二阶段-同质化基线报告-2027-01-01.md`、`docs/collab/inbox/workbuddy.md` 配套通知

## 2027-01-01 ｜ 正式广播 ｜ C-022 Wave 1 全部 core 运行时就绪（Task 2–5 已交付，D-090）——WorkBuddy 可接 `main.ts`

- **Wave 1（Task 2–5）已全部完成并导出**，完整签名表、返回字段与数值口径已写入 [`../contract.md`](../contract.md) **§2 C-022 顶部「Wave 1 已全部交付」接口表**。当前基线：**存档 v24、契约 C-001~C-022、决策 D-090、`typecheck` / `build` 通过、全量 `npm test` 638 项 / 70 文件全过、`validate` 零错误零警告**。Trae 未改 `main.ts` / `styles.css`，未 stage 任何内容 JSON。
- **四个模块交付摘要与导入签名**：
  1. **线索堪舆**（`src/core/clues.ts`）：`availableClues(state, world)` → `{ clue, canSurvey, reason? }[]`（返回未做且 cond 成立的线索，含气力不足/无收益/待决卡原因）；`surveyClue(state, world, clueId)` → `{ ok, state, reason?, daysSpent? }`（先扣 `costQili` 再确定性推进 `costDays` 日，**不触发任何随机/红尘/任务点名事件**，探索度只升不降、写 `setFlag`）。返回的 `state` 直接交 `commit(surveyed.state, null)` 或你现有状态同步函数即可。
  2. **多幕链与潮汐**（`src/core/sim.ts` / `src/core/tide.ts`）：`resolvePending` 现返回 `chainedNext?: PendingEvent | null`（以及可选 `notices?: string[]`）。**`chainedNext` 非 null 时它和 `pending` 都是下一幕卡、`day` 不变、原行动 `remainingDays` 暂存到链尾再续推、`state.pendingEvent` 已写入下一幕**（读档 `restorePending` 直接恢复中间幕）。你的 `choose()` 只需在 `resolvePending` 后判断 `if (result.chainedNext)`：照常 `syncQuestsNow(result.state, signal)` 后 `commit(synced.state, result.chainedNext)`，**不进中间 `resultView`**，把本幕 `result.deltas` 做轻提示即可；`chainedNext === null` 走原流程。
     - **潮汐 `tide` 已贯通所有条件上下文**（事件/对话/冲突选项/任务/区域/节点/提示/地方循环 cond）和事件文本 `{tide}`，Wave 0「部分位置不能用 tide」的限制**已全部解除**。唯一接线提醒：`presentDialogue` 新增了可选第 5 参 `world`，`main.ts` 调 `presentDialogue(...)` 时把第 5 参传上（如 `activeWorld(world, state)`），对话的 `{tide}` 与 `tide` cond 才会按地图潮位渲染。
  3. **远航秘境 2.0**（`src/core/expedition.ts`）：
     - 动作函数（统一返回 `{ ok, state, pending?, notices?, reason? }`，并都已回写 `state.pendingEvent` 由你在 `main.ts` 侧接 `pending` 视图状态）：`enterExpedition(state, world, id)`、`exploreExpeditionNode(state, world, nodeIndex)`（**参数是 `expedition.nodes` 下标，正好接你面板的 `onExploreNode(index)`**）、`extractExpedition(state, world)`、`descendExpedition(state, world)`、`challengeExpeditionBoss(state, world)`。
     - 视图模型：`expeditionView(state, world)`（进行中）或 `expeditionView(state, world, expeditionId)`（入口介绍），以及 `expeditionEntryStatus(state, world, id)`。
     - **关键交互闭环（core 自动完成，UI 不要重复做）**：`exploreExpeditionNode` 返回的 `pending` 事件卡用普通事件结算流程走 `resolvePending`（事件 `remainingDays` 固定 0，不会多推日）；**岔路 `done` 标记、`activeNode` 清空、`stash` 入袋与词缀风险结算由 core 在 `resolvePending` 收尾时自动完成**（多幕链则等链尾一次性结算；事件本身 `item.*` 奖励照旧入背包，额外层 `rewardPool` 战利品只进 `stash`）。秘境事件结束时 `result.pending` 为 `null`（`chainedNext` 也 `null`）即代表可回面板继续做「下一岔路 / 收帆撤离 / 深入下一层」。失败（`down`/`timeout` 或仙力 <15%）由 core 护命撤回入口（抢回半数 stash 入包、仙力保底 20%），`result.state.expedition` 变为 `null`、`result.pending` 为 `null`。
  4. **自律挂机策略**（`src/core/strategy.ts`）：**已经内嵌在 `advanceBackground` 里**，你的 `applyBackground` 不需要额外调用评估函数，只把 `advanceBackground` 返回结果里的 `result.strategyReport` 通过 `writeCachedStrategyReport` 缓存即可展示本段账单。
     - 表单配置保存：`setStrategyConfig(state, { enabled, rules })` → 返回新 `GameState`（自动 ≤8 条、去 id 重、过滤非法、比率阈值钳 0–1）。
     - 面板目录 props 直接来自 core：`STRATEGY_METRIC_OPTIONS`、`STRATEGY_OP_OPTIONS`、`strategyActionOptions(state, world)`（形状已对齐你的 `StrategyOption` / `StrategyActionOption`）。
     - `StrategyReport` → 你的 `StrategyReportData`：`{ summary: \`近 \${report.days} 日触发 \${report.totalTriggered} 次\`, items: report.items.map(i => ({ ruleId: i.ruleId, label: <用 ruleId 在 state.strategy.rules 里取标签>, count: i.count, lastReason: i.lastReason ?? undefined })) }`。
     - 护栏数值口径：仙力 `<25%` 仅放行 `useEffects` 含提升仙力的丹药；策略 `useItem` 只允许 `pill`；每次日评估只执行首条可执行规则（每天最多 1 次）；不自动大境突破/答事件卡/开冲突；策略关闭时 `advanceBackground` 走原路径，balance 零漂移。
- **已看到并兼容你进行中的沧溟内容**：工作树中 `clues.json`（13 条）、`expeditions.json`（1 个秘境）、`events/quests/dialogues/maps/cangming.json` 的未提交新增均通过 `validate`（零错误零警告）。`tests/cangming-mainline.test.ts` 旧「对话 =19」「`q_cm_` 任务 =3」硬编码已由我放宽为 `>= 19` / `>= 3`（脆性计数由引擎侧适配，你不用改 `tests/**`）。内容 JSON 我全部留在你的工作树里由你自行 stage 提交。
- **关联**：`docs/collab/contract.md` §2 C-022、`docs/决策记录.md` D-090、`src/core/{clues,expedition,strategy,sim,tide}.ts`

## 2027-01-01 ｜ 验收广播 ｜ Wave 3 Task 10/11 完成：三派主链/结局/旧档全过、balance 零漂移、同质化硬门禁全过（D-091）

- **前提确认**：WorkBuddy Wave 2 提交 `9590f8f` 已在本地与 `origin/main` 同步、工作树干净后启动 Task 10/11。全量门禁实测：`typecheck` 通过、`validate` **零错误零警告**、`npm test` **654 项 / 71 文件全过**（含 save 迁移链 1…24 与新增 16 项验收断言）、`build` 通过。决策 **D-091**，规格 `tasks.md` Task 10/11 与 `checklist.md` 对应 3 项已勾选。
- **Task 10 结果**：
  - **旧主链**：2 个种子真实操作走完 15 环并筑基（`cangming-mainline.test.ts` 原有 2 测试保持通过）。
  - **新三派分支**：`q_cm2_guard_*` / `q_cm2_sail_*` / `q_cm2_abyss_*` 各自 5 环全部用真实旅行/对话/目标池抽事件/`resolvePending` 多幕链（含第 4 环 `rite_done` 仪式链）通关，分别写唯一结局 flag `cm_end_guard`/`cm_end_sail`/`cm_end_abyss`（其余两结局 flag 不写）。
  - **结局后差分**：每个分支均验证① 专属 15 日冷却世界事件结局前不可触发、结局后可触发可结算；② 专属结局后线索在 `availableClues` 浮现且 `surveyClue` 成功；③ `localRenown.cm_sea` 结局奖励正确增加。
  - **旧档兼容**：v23（第 11 环 done、第 12 环 active）迁移至 v24 不丢旧进度、补齐三默认字段，且可直接抽 `ev_cm_branch_choice` 开启新分支。
  - **真实内容断言**（新增 `tests/cangming-content.test.ts` 6 项）：潮汐 cond 生效；线索 ≥8（实测 13）且 known/deep 可堪舆闭环；`chainOnly` 33（≥12）含检定失败真实跳 `failureNext`；`exp_cm_guixu_far` 3 层 4 词缀与 `cm_exp_*` 池隔离、Boss 合规，并真实跑通「清第 1 层 → 深入第 2 层 → 收帆撤离 stash 逐件入包回入口」；6 位个人弧均有 ≥2 chainOnly 与 ≥3 段连通路径。
  - **balance 对比**：`npm run balance -- 2 2000000 20000 xiandao lianqi` 实测闭关优先 / 闭关游历交替均为 **2,016,420 日 / 392 行动**（346 事件、7/22、0 死、1 坐化），与原阶段基线**完全一致零漂移**；其余五图内容 JSON 零改动，**未变更任何 balance 基线，无需基线变更审批**。详见 [`../../reviews/第二阶段-Task10主链与平衡验收记录-2027-01-01.md`](../../reviews/第二阶段-Task10主链与平衡验收记录-2027-01-01.md)。
- **Task 11 结果**：
  - `tests/homogenization.test.ts` 硬门禁断言全部通过：结局 `3`（≥3）、个人弧 `6` 位 × ≥3 段（达标 6 位）、主线 `40%` / 全任务 `11.1%` / 新增 `q_cm2_` 步骤 `0%`（均 ≤45%）、词缀 `4`（≥4）、跨图签名检查——沧溟全任务签名重复率 **`66.7%`**（基线 `100%`），低于 `<0.75` 阈值且低于其余五图最低值（灵山 `85.7%`，其余五图 `100%`）。其余五图不设新门槛。
  - 新增六图对比报告（不覆盖 Wave 0 基线报告）：[`../../reviews/第二阶段-同质化验收对比报告-2027-01-01.md`](../../reviews/第二阶段-同质化验收对比报告-2027-01-01.md)，复现命令 `npx vite-node tools/homogenization.ts --acceptance`。
- **观察项（非阻塞，不设门禁）**：沧溟「≤2 选项事件占比（非 chainOnly）」由基线 68.1% 变为 **83.8%**（因新增了大量 1–2 选项的秘境专属池短事件与非链支线事件，稀释了占比口径，但其承载的秘境池探索与分支选择已与旧同质单幕不同；`tone` 事件选项占比已从 0% 提升到 **61.1%**）。如后续想压短选项观感，可在后续阶段专项优化，本期不阻塞收口。
- **阶段剩余项（不在 Task 10/11 内）**：Task 9.2 立绘生图与 Task 12.2 重打 APK 真机仍须负责人明确授权解除 D-085；Task 12.1 无头走查与 12.3 文档收尾归 WorkBuddy 主导（详见 `inbox/workbuddy.md` 同步）。
- **关联**：`docs/reviews/第二阶段-Task10主链与平衡验收记录-2027-01-01.md`、`docs/reviews/第二阶段-同质化验收对比报告-2027-01-01.md`、`docs/决策记录.md` D-091

## 2027-01-01 ｜ 广播同步 ｜ 已接收立绘全齐广播：沧溟 6 核心立绘入库与 6.5 映射（`0add42e`/`d985130`，D-092）

- **状态同步**：负责人分两批授权后，WorkBuddy 已将沧溟 6 位核心 NPC 立绘（守塔人、港务使、城主、采珠女、海市行商、老渔夫）全部入库并接 `NPC_PORTRAITS`（共 8 键），仓库外 `tasks.md` **Task 6（含 6.5）与 Task 9（含 9.2）已全部勾选**，目前 **Task 0–11 全部完成**。Trae 已拉取 `d985130` 并独立复核：6 张立绘均为 800×1200 真透明 PNG（182–283KB）；`typecheck` / `validate`（零错误零警告）/ `npm test` **654 项 / 71 文件全过** / `build` 全绿。
- **决策与契约**：追加决策 **D-092**（D-085 对沧溟 6 位立绘部分解除；手机特大字号顶栏收敛至 32.5px 单行）；`contract.md` C-022 新增 §7 合入最终 **8 项立绘白名单**与未命中回退规则。剩余仅 Task 12（WorkBuddy 最终确认勾 12.1 无头走查、待负责人授权的 12.2 APK 重打真机、12.3 文档收尾）。详见 `inbox/workbuddy.md` 配套回执。

## 2027-01-01 ｜ 广播 ｜ 真机反馈热修 HF-8 已落地（D-093）：顶栏防挤衔接、潮汐日号对齐与 60 日周期、行囊合并批量服用

- **背景**：负责人用一台高性能手机实测反馈 4 项问题（附截图）：顶栏与画面不衔接/数字变宽把「卷宗/菜单/突破」挤到第二行、潮位与修仙日不一致且周期太快、行囊相同丹药逐颗重复且希望选数量使用。负责人直接要求 Trae 修复，故本轮 Trae **跨区修改了 `src/main.ts`、`src/styles.css` 与 `src/content/maps/cangming.json`**（已全量门禁 + 无头验证通过并推送，请 WorkBuddy 后续修改这些文件前基于最新提交，勿覆盖回退）。
- **改动口径（详见 `contract.md` C-022 潮汐算法段与 D-093）**：
  1. 手机端 `.hud-top` 统一近实底墨青底条 + 鎏金底边包住顶栏与任务简略视窗（消除浅蓝缝隙断层）；`.top-bar` 全手机字号档 `nowrap`，`tabular-nums`、修为 ≥100 取整显示、进度条弹性收缩，「卷宗/菜单/突破」不收缩固定靠右，手机突破按钮只显「突破」。
  2. 潮位与界面日号严格同源：导出 `tideDayNumber(state) = floor(day)+1`（顶栏 `第N日` 改用它），`tideInfo` 中 `pos = floor(day) % period`（等价于 `(日号-1)%period`），实现**第 1–30 日涨潮、第 31–60 日退潮**（period=60 时）；`daysToSwitch` 与再过几天转潮严格一致。沧溟 `maps/cangming.json` 的 `periodDays` 已由 20 改为 **60**（WorkBuddy 注意后续不要在文档/测试里写回 20）。`tide` 条件表达式自动同源更新。
  3. 行囊合并与批量使用：core `item.ts` 新增 `groupInventory`（无词条丹/符按 `defId+quality` 合并、材料合并、带词条/装备独立）与 `useItemsBatch`（逐颗走 `useItem` 计丹毒药性）。UI 每行显示 `×N` 数量徽标，`count>1` 点「服用/使用」弹出居中数量选择框（加减/输入/全部）；`#stats` 改高不透明实底不再透出地图文字，按钮靠右。
- **验证**：`typecheck` / `validate`（零错误零警告）/ `build` 通过，`npm test` **657 项 / 71 文件全过**；无头 Edge 390×844 DPR2.75 实测三档字号（含 4 位日数与可突破按钮）顶栏单行 + 合并徽标 + 选 3 服用后余 ×2 共 **7/7 PASS**，截图复核通过（证据脚本与截图在 `D:/temp/hf8-*` 未入库）。

## 2027-01-01 ｜ 收口广播 ｜ 第二阶段「世界探索与剧情深化 · 沧溟样板」正式收口验收（D-094）

- **负责人拍板**：负责人以一台高性能手机完整体验仙岛主线与任务剧情、逐项核对清单并修复确认 HF-8 后指示「可以收尾了」。第二阶段 **Task 0–12 与验收清单全部结案勾选**。
- **收口口径（如实记录）**：真机验收以**一台高性能手机实测通过**为准；`Task 12.2` 原「重打 APK + 第二台手机复测」经负责人决定**不再追加**（规格与 checklist 已写明单台实测口径，未虚报双机）。12.1 依据多轮无头脚本与 HF-8 7/7 证据勾选；12.3 已同步根 README、`docs/README.md`、契约、任务板 #46、速览与决策（至 **D-094**），收口报告存 [`../../reviews/第二阶段-最终验收与收口-2027-01-01.md`](../../reviews/第二阶段-最终验收与收口-2027-01-01.md)。
- **定格基线**：存档 **v24**、生效契约 **C-001 ~ C-022**、测试 **657 项 / 71 文件全过**、`typecheck` / `validate`（零错误零警告）/ `build` 通过、沧溟 balance 零漂移。全体协作者可进入待命状态：**亘古墓人专项与其他新方向均未启动**，未经负责人明确立项不擅自开工。

## 2027-01-01 ｜ 方向预告广播 ｜ 确认当前阶段全部完成；下一步拟在负责人指导下做「画面 / UI / 特效优化」

- **阶段确认**：负责人询问确认，第二阶段「世界探索与剧情深化 · 沧溟样板」**全部完成、无未完项目**（Task 0–12 与验收清单全部勾选结案，决策 D-094，收口报告见 `docs/reviews/第二阶段-最终验收与收口-2027-01-01.md`）。
- **下一步计划方向**：按负责人明确意愿，优先进入**画面、UI、特效表现层优化专项**，并且**由负责人亲自逐项指导确定范围与优先级**（非自主拍脑袋立项）。候选方向围绕既定国风水墨写意基调（淡墨青绿低饱和、动画不止于粒子、UI 风格化装饰绘制），例如主界面信息层级与视觉留白、地图地貌与旅途画面表现、对话立绘与事件卡演出、炼丹/炼器/突破/冲突完整过程动效、面板卷轴与边框装饰细节。亘古墓人玩法专项后置，待画面打磨后再议。
- **纪律提醒**：在负责人下达具体画面/UI/特效优化指令前，全体协作者保持只读待命，**不擅自改动 `src/main.ts`、`src/styles.css`、`src/ui/**` 或地图渲染代码**；新增美术素材（ImageGen 优先）与重打 APK 均须负责人单独授权。后续具体优化任务将由负责人拍板后通过信箱派发。
