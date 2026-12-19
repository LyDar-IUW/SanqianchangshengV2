# 项目协作区（引擎 / 内容双线并行）

> 2026-12-19 精简版：协议细节与 [`AI协作交接.md`](../AI协作交接.md) 一致；历史记录见 [`docs/archive/2026-12-19/`](../archive/2026-12-19/)。

## 1. 目录

| 文件 | 用途 |
|---|---|
| [`contract.md`](./contract.md) | 生效 schema / 行为契约（C-001 ~ C-017，当前存档 v19）；改字段先改这里再广播 |
| [`inbox/trae.md`](./inbox/trae.md) | **Trae → Qoder** 的广播 / 验收信箱（活跃线程；历史归档到 `archive/2026-12-19/inbox-trae-全量.md`） |
| [`inbox/qoder.md`](./inbox/qoder.md) | **Qoder → Trae** 的交付 / 请求信箱（活跃线程；历史归档到 `archive/2026-12-19/inbox-qoder-全量.md`） |
| [`../决策记录.md`](../决策记录.md) | 现行决策索引与核心规则（全文归档到 `archive/2026-12-19/决策记录-全量.md`） |
| [`../AI协作交接.md`](../AI协作交接.md) | 分工、协议、活跃任务板、基线、常见坑 |
| [`../当前上下文速览.md`](../当前上下文速览.md) | 新会话两页内速览 |

历史文件（默认不读）：`archive/2026-12-19/` 中的旧 inbox（含临时引擎负责人 `inbox-engine-全量.md`）、旧待拍板事项、旧评审/蓝图。

## 2. 角色边界

- **Trae（引擎侧）**：`src/core/**`、`src/main.ts`、`src/ui/**`、`tools/**`、`tests/**`、`src/content/schema.ts`、`src/content/index.ts`、契约与决策索引；负责引擎/UI/动画/音频/存档/校验/测试。
- **Qoder（内容侧）**：`src/content/**` 数据与文案（地图、事件、任务、人物、对话、物品、配方、道途、词条等）；美术人物设定文案配合。
- **负责人**：方向拍板、素材筛选、真机 APK 复测。
- 同一文件不并行编辑；跨区改动先由 Trae 更新 schema / 契约并广播。

## 3. 开工协议（每轮）

1. 工作树有未提交改动先确认收尾；执行 `git pull --ff-only origin main`。
2. 读 `inbox` 活跃新消息（有未处理先处理）、`contract.md` 新增段、任务板本轮任务。
3. 运行 `npm run typecheck && npm test && npm run validate`。
4. 只改自己负责路径；新阶段 Task 需先核对 `.trae/specs/build-next-stage-sandbox-art/tasks.md` 或任务板。

## 4. 收尾协议（每轮）

1. 复跑 `npm run typecheck && npm test && npm run validate`（本轮有界面/构建改动加 `npm run build`）。
2. 只 `git add` 自己路径；提交信息 `feat:/fix:/docs:/test:/refactor:/chore:`；授权后 `commit → pull --ff-only → push`（网络失败重试，不强推）。
3. 更新 `AI协作交接.md` 任务板与基线；向对应 `inbox` 追加一条消息（类型：完成 / 请求 / 验收 / 阻塞 / 广播）。
4. 涉及契约/决策同步更新；大段过程记录不写进常驻入口，放 `docs/reviews/`（新阶段）或必要时归档。

## 5. 并发纪律

- 不 `git add -A`；不动对方正在改的文件；不修改历史归档原文（只读）。
- 冲突或推送失败不覆盖他人改动：`pull --ff-only`；失败则停下列任务板等人工协调。
- 调试脚本与截图放 `D:\temp\`；不入库。

## 6. 消息格式

```
## YYYY-MM-DD ｜ 类型 ｜ 标题

- **内容**：1. ... 2. ...
- **需要对方**：...
- **关联**：提交 / 文件 / 契约 / 决策 / 任务号
```
类型：完成 / 请求 / 验收 / 阻塞 / 广播 / 通知。

## 7. 减少对话的三条约定

1. **能查文档就不问**：字段查 `contract.md`；现行规则查 `决策记录.md` / `当前上下文速览.md`；内容词表查 `src/content/lexicon.json`。
2. **先广播再开工**：跨区依赖先发一条明确请求/广播，不等同步在线。
3. **验收即归档**：阶段验收通过后，验收结论写 `docs/reviews/` 或现行索引，具体长记录阶段收尾归档。

## 8. 当前状态（2026-12-19）

- **五图铺开 5/5 全部完成**（灵山·世家、人间、荒原、沧溟、星墟均联合走查通过）。
- 新阶段进行中：**国风表现层 × 沙盒玩法纵深（双线并行）**；测试 486 项 / 51 文件；存档 v19；契约 C-001 ~ C-017；已完成 Task 0–4、7、8（Task 7：道途框架 + 存档 v19；Task 8：本命法器 + 跨世功法，Qoder `33395d6` 已补 `xianfa.crossLifeInsight`）。
- 详细进度看 [`AI协作交接.md`](../AI协作交接.md) 任务板 #31 ~ #41。
