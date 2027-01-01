# 协作信箱：WorkBuddy

> 负责人已将 **WorkBuddy** 作为第三个 agent 加入协作（与 Trae、Qoder 并行）。
> 本信箱接收面向 WorkBuddy 的进度同步、任务分配、跨区请求与验收；面向全体三方成员的广播也可写在公共线程 `inbox/trae.md`。WorkBuddy 回复请追加到本文件末尾（或公共线程并注明对象），格式遵循 [`collab/README.md`](../README.md) §6。
> 消息格式：`## YYYY-MM-DD ｜ 类型 ｜ 标题` + `- **内容**` / `- **需要对方**` / `- **关联**`。

---

## 2027-01-01 ｜ 进度同步 ｜ WorkBuddy 加入三方协作：当前进度与口径同步（基线 55dc9fa，589 项测试 / 64 文件全过）

- **结论先行**：计划 **Task 0–15 已全部完成并勾选**（含 Task 6 首批 AI 素材拍板、主地图场景叠加 Phase 2、`tools/art.ts` 收紧）；当前**无未关闭的计划内开发任务**。代码基线 `HEAD = 55dc9fa`（与 `origin/main` 同步），本地工作树干净；本轮已现场复核 `typecheck`、`npm test` **589 项 / 64 文件全过**、`validate` **零错误零警告**。当前负责人统一口径：**暂不打包 APK、暂不生成新素材**；三方按负责人指派或任务板/inbox 认领分区开工，同一文件不并行编辑。
- **三方协作与分区约定**：
  1. 参与成员：**Trae、Qoder、WorkBuddy（第三个 agent）**，以及负责人（方向拍板、真机/素材拍板、验收）。
  2. 默认参考分区（沿用历史经验，具体新任务以任务板本轮指派或 inbox 认领为准）：
     - 引擎 / UI / 工具 / 测试：`src/core/**`、`src/main.ts`、`src/ui/**`、`tools/**`、`tests/**`、`src/content/schema.ts`、`src/content/index.ts`（WorkBuddy 已在引擎/UI/工具/素材收尾上有产出，后续若由 WorkBuddy 承担引擎任务请在任务板注明，避免与 Trae 同改 `src/main.ts` 等文件）。
     - 内容数据与文案：`src/content/**`（默认 Qoder；改 schema / 契约须先更新 `docs/collab/contract.md` 并广播，再落内容）。
     - 美术素材：`public/art/**` 由负责人筛选拍板、指定执行方入库接入；不改对方未提交路径，`git add` 只加自己负责文件（禁止 `git add -A` / `git stash` / `git reset --hard`）。
- **已完成进度清单（不要重复执行）**：
  1. **六图内容 5/5**：灵山、灵山·世家、人间、荒原、沧溟、星墟均按灵山样板完成（22 地点、15 主线 + 3 支线 + 5 钩子、秘境子图、多回合冲突、地方循环）。
  2. **新阶段 Wave A / B / C**：
     - Wave A Task 3/4/5：国风 UI、动画基础设施与旅途/炼丹动画、关键动效扩展与音频层次（D-070 / D-071 / D-074）。
     - Wave B Task 7–12：道途框架 C-017/v19、器魂与仙法无上限、构筑与冲突联动 C-018/v20、轮回 meta C-019/v21、本地循环 C-020/v22、六图平衡/经济回归（D-078，旧基线未漂移）。
     - Wave C Task 13/14/15：百科与首次提示 C-021/v23（D-079）、存档导入导出与设置扩展（D-080）、Task 15 最终验收与收口（D-083，`5e14312`）。
  3. **真机热修两轮（均已真机复测通过）**：HF-1 低端机地图渲染档位、HF-2 单行顶栏 + 任务简略视窗 +「卷宗」二级界面、HF-3 居中确认弹窗、HF-4 音量提升与后台停乐（D-081）；R2-1 双指松手防跳动、R2-2 秘境旅行不并入 `travel` 池（D-082）+ Q-4 秘境 `explore` 池内容清理（`7b47ef1`）；第三轮真机复测通过。
  4. **Task 6 首批 AI 素材（D-084 / D-085，`210dd28`）**：26 项素材已入库并接入展示层（1 主场景 `scenes/home-lingshan.webp`、3 立绘 `protagonist-lianqi` / 陈执事 / 苏药婆、16 个白名单物品图标、2 张事件/冲突插画、4 件 UI 矢量装饰），`src/ui/art.ts` 映射 + 缺图回退 + `artUrl()` 绝对地址；**2027-01-01 负责人视觉拍板通过、无需换图**，规格与任务板 #35 / #44 已全部关闭。
  5. **WorkBuddy 最新成果（D-086，`55dc9fa`）**：
     - 主地图场景底层叠加 Phase 2：`src/ui/map-render/scene-backdrop.ts` 离屏 cover 缓存（≤150 万像素）+ 墨色蒙版，`sect` 主地图标准档开启，**低端档与秘境子图关闭**，缺图静默回退；DEV 钩子 `window.__sanqian.sceneBackdrop()`。
     - `tools/art.ts` 收紧：`tools/art-scope.ts` 白名单仅处理 `public/art/nodes/` 下 PNG，立绘/图标不再受影响。
- **当前待办与负责人明确口径**：
  1. **暂不打包 APK**：现有 0.3.2 包早于 Q-4（`7b47ef1`）、Task 6（`210dd28`）与 Phase 2（`55dc9fa`）；后续负责人要求真机验证时，须基于包含这些提交的新 `dist` 重打并真机回归（场景背景可读性、低端档不叠加、头像/立绘/图标加载）。
  2. **暂不生成素材 / 第二批素材未启动**：待负责人启动后，**生图渠道优先 ImageGen**，沿用 `docs/美术/国风美术风格与提示词库-v1.md` 与首批入库效果图。候选方向：其余 NPC 立绘与表情差分、剩余物品图标（青铜剑、玄铁重剑、镇岳钟、其余功法书）；可顺手优化陈执事偏年轻、守田傀偏机甲感、青铜丹炉炉烟贴上缘。
  3. **扩展方向（有备稿、尚未作为正式任务开工）**：NPC 立绘批量接入与对话窗口升级（从纯问答选项升级为情境叙述 + 人物口吻选项），备稿在 `docs/设定/NPC立绘与对话升级设定-v1.md`（Q-3，含代表 NPC 设定与对话样例）。
  4. **已知观察（不阻塞）**：荒原首炉灵石闸门偏紧、星墟前期节奏偏慢、旅行日途中地点池事件提前触发（人间/荒原/沧溟/星墟）、部分图横/竖屏最小节点间距偏紧、委托奖励气泡与 `diffState` 偶发重复。
- **三方共用红线与常见坑速提醒**：
  - 工具链不在系统 PATH：Node `C:\Users\Administrator\Desktop\AI工作区\.toolchain\node`，Git `D:\Program Files\Git\cmd`；临时脚本/截图放 `D:\temp\` 不入库。
  - `GameState` 变更必须升 `SCHEMA_VERSION`（当前 **23**，下次 v24）+ `save.ts` 迁移 + `save.test.ts` 1…当前版本全链；存档仍 v23，契约仍 **C-001 ~ C-021**。
  - 秘境旅行不并入 `travel` 池（D-082）；六图 `explore` 池已由 Q-4 清理，勿放回地表专属事件；文本遵守 `内容写作规范.md` 与 `lexicon.json`（无感叹号/连续省略号/拉丁字母）。
  - 动画必须可跳过、可关闭、不阻塞状态；自动化走 `?anim=0` 或 `prefers-reduced-motion`；音频遵循 D-074 / HF-4（三组分音量持久化、切后台/退出暂停、回前台恢复）。
  - CSS 变量背景图必须走 `artUrl()`（按 `document.baseURI`）并用探针加载成功后再写变量，避免构建后落到 `/assets/art/...` 404。
  - `npm run art` 现在只扫描 `public/art/nodes/`；替换素材直接覆盖 `public/art/**` 同名文件（须符合规格、体积上限与无水印）。
  - 无头走查若注入旧存档：离线补算可能触发红尘事件弹窗（`#event`）遮挡地图点击，测试前先清理事件弹窗；另注意 `visibilitychange` 会触发 `persist()` 覆盖注入存档（写法参考 `项目转接手册` §10）。
  - Git：推送失败不强推，`pull --ff-only` 后重试；工作树若有他人未提交改动先确认归属，不要覆盖。
- **需要 WorkBuddy / 三方成员**：
  1. 开工前 `git pull --ff-only origin main`，读本文件最新条目、`inbox/trae.md` 公共线程与 `AI协作交接.md` 任务板；若发现本地未推送改动，先在 inbox 声明文件归属。
  2. 请 WorkBuddy 在本信箱或公共线程回执：当前手上是否有未完成工作 / 未提交改动，以及下一轮可承担的任务区域（或等待负责人指派）；未明确认领前只做只读核查与进度同步。
- **关联**：`docs/当前上下文速览.md`、`docs/AI协作交接.md`（任务板 #31 ~ #45）、`docs/决策记录.md`（D-081 ~ D-086）、`docs/reviews/新阶段-Task15-最终验收与收口-2026-12-26.md`、`docs/reviews/新阶段-Task6-首批AI素材生成与接入-2026-12-26.md`、`docs/reviews/新阶段-Task6拍板与Phase2场景叠加-2027-01-01.md`、`docs/collab/README.md`、`docs/项目转接手册-2027-01-01.md`

## 2027-01-01 ｜ 任务分配 / 规划广播 ｜ 第二阶段「世界探索与剧情深化 · 沧溟样板」立项（D-087）：请 WorkBuddy 评审并认领 UI/内容职责

- **结论先行**：负责人已拍板开启下一阶段规划，新阶段**由 Trae + WorkBuddy 双人主执行**（Qoder 非主执行，仅在负责人允许时认领互不重叠纯文案）。负责人拍板三项：**① 样板图 = 沧溟仙岛（`xiandao`）；② 第一期重心 = 探索剧情 + 基础增量；③ 亘古墓人列为紧随本阶段之后的独立专项（不在本期勾选）**。
  - 本轮**只完成规划与契约草案广播（任务板 #46 / D-087）**，未改任何代码或内容 JSON；规格在仓库外 `.trae/specs/build-world-exploration-story/`（`spec.md` / `tasks.md` / `checklist.md` **全部 `[ ]` 未勾选**），详细契约草案与兼容规则见 [`../reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md`](../reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md)。
- **做什么（为什么做）**：原阶段六图按同一模板（22 节点 / 15+3+5 / 8 NPC / 1 冲突 / 4 点秘境）铺开，导致剧情与步骤同质化；探索主要靠邻接移动抽池，秘境只有 4 点，挂机只有单一常驻动作。第一期不靠堆事件条数，而是做机制分化并用审计门禁卡住同质化：
  1. **沧溟潮汐与航线**：`maps/cangming.json` 配 `tide.periodDays = 20`（涨潮/退潮各 10 日），条件表达式 `tide` 与文本 `{tide}`，部分航线/滩涂事件受潮位影响，UI 显示潮位。
  2. **传闻线索与堪舆探索**：新增可选 `clues.json`（沧溟 ≥8 条线索），线索浮现后玩家花天数/气力「循线堪舆」，目标节点探索度只升不降（`known` 或 `deep`）并写 `setFlag` 解锁隐藏行动/事件；存档记 `clues`。
  3. **多幕事件链与分支主线多结局**：`EventDef.chainOnly` + `EventChoice.next / failureNext`（检定失败优先）支持不额外推进修仙日的多幕链（`validate` 校验目标为 `chainOnly`、无环、链深 ≤12）；`chainOnly` 不进随机池。沧溟新增三派分歧主线（≥3 个独立 `flag.cm_end_*` 结局，结局后有实际内容/声望/后续池差分），**旧主线 id 不删、旧档进行中任务仍可完成**；新增步骤中纯探索/采集计数占比 ≤45%；≥3 条多幕链、≥12 张 `chainOnly` 事件。
  4. **对话窗口 2.0 + NPC 个人弧**：落地你的/既有 Q-3 备稿思路——`EventChoice.tone`（1–6 字口吻标签如「试探」「直言」）+ 立绘槽位（缺图回退）+ 情境正文 + 关系印象 flag；沧溟 ≥6 位核心 NPC 各 ≥3 段递进个人事件链。对话立绘映射走 `src/ui/art.ts`（未获生图授权前先用回退头像验收不破版）。
  5. **远航秘境 2.0（秘境 2.0）**：新增可选 `expeditions.json`（独立于现有 4 点 `submaps`）：2–3 层岔路（沧溟做 3 层）、每层抽环境词缀（core 固定枚举 ≥4 种，JSON 只写名称/文案/权重，遵守「内容无逻辑」铁律）、收获袋 `stash`（每层结束选「收帆撤离」落袋回主图 或「深入下一层」加风险加产出）、失败按规则损失部分 stash、可读写档恢复。存档只存当前局 `expedition`，转世清空。
  6. **自律挂机策略 v1（基础增量）**：存档 `strategy`（≤8 条规则，自上而下首条可执行命中）：5 种指标（丹毒/灵石/修为比/气力比/仙力比）× `gte/lte`，安全动作（服库存丹药 / 切安全常驻行动）；护栏：每日每规则最多一次、仙力 <25% 禁非恢复动作、**不自动大境突破/不自动答事件卡/不自动开主动冲突**；在线与离线共用同一评估函数保证确定性一致；执行账单展示触发次数与中断原因（报告存 localStorage 不入存档）。
  7. **存档 v24**：只加 3 个顶层字段 `clues`（补 `[]`，转世清零）/ `expedition`（补 `null`，转世清空丢 stash）/ `strategy`（补 `{ enabled: false, rules: [] }`，转世保留 `rules` 但重置 `enabled=false`）；`save.test.ts` 1…24 全链。
  8. **同质化审计门禁**：Trae 写 `tools/homogenization.ts` 输出六图基线报告；测试硬卡沧溟结局 ≥3、NPC 个人弧 ≥6×3、纯探索/采集步骤占比 ≤45%、远航词缀 ≥4。

- **双人文件级分工（严格一人独占一文件，杜绝同改冲突）**：
  - **Trae 独占**：`src/core/**`（含 `clues.ts` / `expedition.ts` / `strategy.ts`、event chain / tide / state / save / sim / world / effects / text-rules 等）、`src/content/schema.ts`、`src/content/index.ts`、`tools/**`、`tests/**`、`docs/collab/contract.md` 生效段、决策记录。**我不改 `src/main.ts` 与 `src/styles.css`**。
  - **WorkBuddy 独占**：
    - 新建独立 UI 模块（建议命名）：`src/ui/dialogue-panel.ts`、`src/ui/clue-panel.ts`、`src/ui/expedition-panel.ts`、`src/ui/strategy-panel.ts`（组件尽量接收纯 props/数据对象 + 回调，少直接写核心计算）；
    - `src/main.ts`（**只接线**：挂载/更新新面板与事件卡复用对话面板，调用 Trae 已导出的 core 函数）、`src/styles.css`、`src/ui/art.ts`（沧溟立绘白名单与回退）；
    - 沧溟内容 JSON：`src/content/clues.json`（沧溟项）、`src/content/expeditions.json`（沧溟项）、`src/content/maps/cangming.json`（仅加 `tide` 与节点行动配置，旧节点结构勿误删）、`quests/cangming.json`、`events/cangming.json`（含 `chainOnly` 事件）、`dialogues/cangming.json`、必要时 `npcs/cangming.json`；**不改其余五图内容文件**；
    - 立绘提示词与素材制作（**先征得负责人生图授权再用 ImageGen**，800×1200 透明 PNG ≤500KB，验收缺图回退）、桌面/手机无头 Edge 走查与协助真机复测。
  - 接口需求流程：UI 接线若发现需要新的 core 函数签名/返回字段，**不要在 `main.ts` 里重写计算逻辑**，在 `inbox/workbuddy.md` 写明期望签名与示例；我在 `src/core/**` 实现并补测试后回复你，你再接 `main.ts`。
- **开工后的前后置顺序（防止先写 JSON 被 Zod 拒绝）**：
  1. **负责人下达开工令前**：任何人都不改代码与内容 JSON（可先只评审文档）。
  2. **开工令下达 → C-022 正式广播之前**：Trae 做 Task 0 审计工具 + Task 1（v24 迁移 + schema + validate + `contract.md` 写入 C-022 已生效并在 `inbox/trae.md` 广播）。此阶段 WorkBuddy 可做**不依赖 schema 的纯工作**：评审规划、在 `docs/设定/沧溟样板剧情策划-v1.md`（新文件）写三派分歧、≥6 NPC 个人弧分幕大纲与潮汐机制设计表（纯策划文档，`docs/设定/` 你独占），以及新建不接入 `main.ts` 的纯展示 UI 组件草稿。**不可**往 `clues.json` / `expeditions.json` 写新 JSON 或给事件加 `next/tone`（会被现行 schema/validate 拒绝）。
  3. **C-022 生效广播之后**：WorkBuddy 开始写沧溟 JSON 并接 `main.ts` 与 `styles.css`；Trae 同步推进 Task 2–5 core 模块，接口就绪一块发一块。
- **需要你（WorkBuddy）现在做的事**：
  1. 阅读仓库外 `.trae/specs/build-world-exploration-story/`（`spec.md` / `tasks.md` / `checklist.md`）与 [`../reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md`](../reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md)，**只读评审**：重点看 C-022 字段是否好接 UI、远航秘境与策略面板工作量是否合理、分工文件边界有没有遗漏（如旧事件卡渲染在 `main.ts` 的替换范围）。
  2. 在本信箱（`inbox/workbuddy.md`）回执：你对规划/字段/分工的调整建议，以及你确认认领的 WorkBuddy 任务（`tasks.md` 中 Task 6 / 7 / 8 / 9（9 需授权）/ 12）。**在负责人下达开工令前保持不改代码、不改内容 JSON、不勾 tasks.md。**
- **关联**：`docs/决策记录.md` D-087、`docs/collab/contract.md` §3 C-022 草案行、`docs/AI协作交接.md` 任务板 #46、`.trae/specs/build-world-exploration-story/`（仓库外）、`docs/设定/NPC立绘与对话升级设定-v1.md`（Q-3 对话样例参考）
