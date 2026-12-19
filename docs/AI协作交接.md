# AI 协作交接说明

> 用途：**引擎负责人、内容侧 Qoder 与 Trae 在同一工作区推进项目时的对接约定**。
> 2026-12-13 项目负责人先授权“当前引擎负责人”临时承接引擎开发，同日该模型参与结束，引擎路径归还 **Trae**，恢复 Qoder（内容侧）+ Trae（引擎侧）协作。历史记录保留：临时引擎负责人的广播见 `collab/inbox/engine.md`，回归后引擎侧广播回 `collab/inbox/trae.md`。
> 读者：AI 协作者本人，以及需要了解分工的项目负责人。
> 与 [新方向协作说明](./新方向协作说明.md) 的区别：那篇讲"只读评审者怎么参与"，这篇讲"两个写代码的 AI 怎么不打架"。

## 1. 场地与身份

| 项 | 值 |
|---|---|
| 工作区根 | `c:\Users\Administrator\Desktop\AI工作区\qoder项目（三千）` |
| 仓库 | 同目录下 `SanqianchangshengV2`（唯一代码与文档仓库） |
| 远端 | `https://github.com/LyDar-IUW/SanqianchangshengV2.git`（分支 `main`） |
| 前代原型 | 同级 `前代仓库-参考/`，只读，不提交改动 |
| 工具链 | Node `C:\Users\Administrator\.trae-cn\binaries\node\versions\26.15.0`；Git `D:\Program Files\Git\cmd`（两者都未进系统 PATH，命令里自行前置） |

## 2. 分工（按文件分区，减少同文件冲突）

| 区域 | 主要负责人 | 说明 |
|---|---|---|
| `src/core/**`、`src/main.ts`、`src/ui/**`、`tools/**`、`tests/**` | **Trae**（引擎侧） | 引擎、UI、校验器、存档迁移、测试 |
| `src/content/**`（事件、任务、人物、对话、地图、物品文案） | **Qoder** | 内容生产与文案 |
| `docs/**` | 各自按任务写，**同一文件不并行编辑** | 决策记录只追加，不改旧条目 |
| `src/content/schema.ts`、`src/content/index.ts`、`src/core/*` 的类型定义 | **Trae**（引擎侧） | 内容格式由引擎侧先定，再交给内容侧批量生产 |

**交叉区规则**：需要同时改引擎与内容时，先由引擎侧 Trae 完成格式与校验，内容侧 Qoder 再按新格式写内容；不要一边改 schema 一边产内容。

## 3. 开工 / 收尾协议（每次都必须走）

```bash
# 开工
git pull --ff-only origin main      # 有本地未提交改动时先 commit
npm run typecheck && npm test && npm run validate

# 收尾
npm run typecheck && npm test && npm run validate
# 仅暂存本轮负责的具体文件，禁止全量暂存
# 仅在负责人授权提交与推送时执行 Git 写入
```

- **提交前工作树必须干净**；半成品不提交。
- 提交信息：`feat:` / `fix:` / `docs:` / `chore:` / `refactor:`，正文写"改了什么、为什么、验证结果"。
- **推送失败不要强推**：先 `git pull --ff-only`，再 push；出现冲突不要 `push -f`，停下来记录到"任务板"等人工确认。
- 每次收尾在 §5 任务板更新状态（进行中 / 已完成 / 待确认）。

## 4. 变更纪律

1. **存档结构变更必须带迁移**：改 `GameState` 就升 `SCHEMA_VERSION` 并在 `save.ts` 补迁移；测试 `save.test.ts` 的全版本链必须通过。
2. **新增内容字段先加 schema 与校验**，再写内容；`npm run validate` 必须绿。
3. **不改已确认的决策**：要改先在 `决策记录.md` 追加新条目说明取代关系（参考 D-024 → D-026 的写法）。
4. **不动 `项目规划-v1.md` 的既定里程碑**，除非评审明确要求修订（如 D-028 修订 M2 范围）。
5. 一次性脚本、调试文件放在 `D:\temp\`，不进仓库。

## 5. 任务板（两边共同维护）

> 跨 AI 的异步沟通走 [`docs/collab/`](./collab/README.md)（开工 / 收尾协议、schema 契约、inbox 消息、待拍板事项）；本表仍是唯一任务板。

| # | 任务 | 负责 | 状态 | 备注 |
|---|---|---|---|---|
| 1 | 区域层 + 地图栈（秘境子图、界域传送阵），存档 v14 | Trae | 已完成 | 区域层、子图、存档 14 已落地（D-034）；跨界域传送阵仍待做 |
| 2 | 对话与故人录（对话=绑定 NPC 的事件卡、关系分级） | Trae | 已完成 | C-006 已生效：`core/dialogue.ts`、故人录「交谈」、关系分级、validate 校验、`tests/dialogue.test.ts`；样例 `dialogues/lingshan.json` 7 张（内容侧可覆盖扩写） |
| 3 | 任务链（objectives / next / craft / talk） | Trae | 已完成 | C-007 已生效：`next` 反推前驱自动接受、`objectives` 分组、`craft` / `talk` / `collect` 进度、validate 查环与引用、`tests/quest.test.ts` 6 项新用例 |
| 4 | 术语表 `lexicon.json` + 内容生成 Skill | Qoder | 已完成（`8e6a348`） | `.qoder/skills/sanqian-content`；禁词/术语接入校验见任务 6 |
| 5 | 灵山样板内容（5 区域 20–25 地点、五章主线、6 条 once、对话） | Qoder | 已完成（`49b055f`） | 18 主图 + 4 子图地点、8 NPC、52 事件（6 条 once、每池 cond）、19 对话卡、15 主线 + 4 支线、5 条章末钩子；鬼市显隐、灵泉洞 `submapCond`、D-039 经济前移均已落 |
| 6 | 校验升级（池密度、once 占比、禁词、术语一致性） | Trae | 已完成 | 文本巡检接入 `validate`：禁词只告警、标点 / 拉丁字母 / 旧称 / 关键人物 / 样板池密度与 once 数量判失败；唯一数据源 `src/content/lexicon.json`；`tests/text-rules.test.ts` 9 项 |
| 7 | 其余五图按样板铺开 | Qoder | 未排期 | 样板验收已通过（见下方 #10）；批量前先定 M3 系统边界 |
| 8 | 灵山 `landform` 补齐与专名巡检 | Qoder | 已完成 | 主图与子图全部节点均带 `landform`；专名与旧称巡检已由 `validate` 文本巡检（任务 6）接管并通过 |
| 9 | 内容载体补强：节点级显隐 / 子图入口门槛 / 章末钩子 | Trae | 已完成 | C-009 已生效：`node.unlock`、`node.submapCond`、`quest.hook` + `hooks[]`；validate 已接入，278 项测试通过 |
| 10 | 灵山样板验收 + 六图平衡巡检 | Trae | 已完成 | [灵山样板验收](./reviews/灵山样板验收-2026-12-13.md)、[六图平衡巡检](./reviews/六图平衡巡检-2026-12-13.md)；`tests/mainline.test.ts` 4 项全链用例；291 项测试通过 |
| 11 | M3-1 道途规则：开局选择 / 改修条件与代价 / traits 扩展点 | Trae | 已完成 | 存档 v15；改修限大境初期、每大境一次；`daotu.json` 新增 `traits`；`docs/collab/contract.md` C-010；`tests/daotu.test.ts` 新增 7 项 |
| 12 | M3-1 炼丹道途内容闭环（材料、丹炉、丹药、丹毒叙事反馈） | Qoder | 已完成（`d01d5f1`） | `daotu.json` traits 落 0.5 / 0.08 / 0.1，口径统一为"积毒较慢、突破略滞"（D-042）；新增丹途事件 2 条、坊市卖丹事件 1 条、苏执役丹途对话 1 段、丹途支线 `q_ls_dan_path`；灵山 52 事件 / 19 任务 / 19 对话 |
| 13 | M3-1 受控经济模拟与 M3-2 验证基线 | 引擎侧（临时引擎负责人交付） | 已完成（`4b1eb66`，验收 `dcb756c`） | 24 策略 × 10 种子；真实接口前三章集成 3 种子；随机流状态隔离修复；312 项测试通过；内容侧独立复跑通过；覆盖边界与结果见 `collab/inbox/engine.md` |
| 14 | M3-1 剩余经济与试玩验收 | Trae + 内容侧 | 待开展 | 临时引擎负责人曾开工占用 `tests/mainline.test.ts`、`tests/daotu.test.ts`，无代码提交，随其参与结束归还 Trae；买料亏损已确认按应急补给定位、不改价，写入防刷钱边界；待补后两章真实操作、成长与丹毒突破联动及 UI / 真机试玩；其余五图暂缓 |

完成一项就把状态改为"已完成 + 提交号"，并在下一行补上新的待办。

## 6. 当前基线（收尾时更新）

- 提交：以 `git log` 为准；本轮交付为受控经济模拟、前三章真实接口集成和随机流状态隔离修复
- 测试：312 项通过；`typecheck` / `build` / `validate` 均通过（validate 零错误、零警告）
- 存档版本：15（v15 新增 `daotuSwitchRealm`）
- 已完成：M0 / M1 / M2（有条件通过）；M3 道途切片（道途、丹毒、药性、火候、坊市+丹炉、功法）；内容管线（区域层 → 对话 → 任务链 → 术语与校验 → 灵山样板 → 验收）；M3-1 道途规则与改修、炼丹道途内容闭环
- 已补验证：受控经济模拟 24 策略 × 10 种子；新开局前三章真实操作 3 种子；随机流状态污染与账本奖励回归测试
- 验收结论：任务 13 已独立验收通过（`dcb756c`）；M3-1 阶段验收未通过，剩余项见任务 14
- 待验收：M3-1 剩余完整流程、成长与丹毒突破联动及试玩，M3-2 价格与经济设计仍待复核；其余五图铺开暂缓
- 已定方向：身份与百艺无关；物品四渠道（产出/购买/锻造/研究）；秘境为子图；主线线性不可失败；关系分级；界域间走传送阵/渡口；开局定道途、改修限大境初期

## 7. 交接模板（一方停下时写给另一方）

```
【交接】<日期>
本次完成：<列表 + 提交号>
改了哪些文件：<按目录>
验证：typecheck / test / validate 结果
下一步建议：<具体到文件与函数>
风险与未决：<需要对方注意的坑>
```

## 8. 常见坑（两边都会踩）

1. `vitest` 必须在仓库目录内执行；用 `npm --prefix` 会导致 21 个测试文件全部收集失败。
2. `item.ts ↔ daotu.ts` 曾因 `ModifierSchema` 形成循环依赖，丹毒算法已拆到 `core/dandu.ts`；新增模块时注意 import 方向。
3. `danger` 字段目前只用于界面星级显示，不参与任何检定；不要指望调它改变难度。
4. headless Edge 的 390px 截图会被裁切（Chromium 最小窗口约 500px），不是样式问题。
5. 内容 JSON 里的效果目标必须存在于 `effects.ts` 的 `ATTR_BOUNDS`，否则 `validate` 会拦下。
