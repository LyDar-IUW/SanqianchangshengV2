# AI 协作交接与任务板（现行）

> 2026-12-19 精简：长期有效协议、当前基线、活跃任务板与常见坑；历史任务明细与过程记录见 [`docs/archive/2026-12-19/`](./archive/2026-12-19/)。
> **2027-01-01 三方协作**：负责人新增 **WorkBuddy** 为第三个 agent（与 Trae、Qoder 并行）；最新业务基线 `55dc9fa`（Task 6 已视觉拍板通过 D-085、Phase 2 与 art.ts 收紧 D-086），计划 **Task 0–15 全部完成并勾选**，测试 **589 项 / 64 文件**、存档 v23、契约 C-001~C-021、决策至 D-086。当前口径：**暂不打包 APK、暂不生成素材**；新加入者请先读 [`当前上下文速览`](./当前上下文速览.md) 与 [`collab/inbox/workbuddy.md`](./collab/inbox/workbuddy.md) 进度同步，历史背景见 [`项目转接手册-2027-01-01.md`](./项目转接手册-2027-01-01.md)。
> 配套入口：[`当前上下文速览`](./当前上下文速览.md)、[`collab/README.md`](./collab/README.md)、[`collab/contract.md`](./collab/contract.md)、[`决策记录（现行索引）`](./决策记录.md)、活跃信箱 [`inbox/trae.md`](./collab/inbox/trae.md)（公共）/ [`inbox/qoder.md`](./collab/inbox/qoder.md) / [`inbox/workbuddy.md`](./collab/inbox/workbuddy.md)。

## 1. 场地与身份

| 项 | 值 |
|---|---|
| 工作区根 | `c:\Users\Administrator\Desktop\AI工作区\qoder项目（三千）` |
| 仓库 | 同目录下 `SanqianchangshengV2`（唯一代码与文档仓库） |
| 远端 | `https://github.com/LyDar-IUW/SanqianchangshengV2.git`（`main`） |
| 工具链 | Node：`C:\Users\Administrator\Desktop\AI工作区\.toolchain\node`；Git：`D:\Program Files\Git\cmd`（均未进系统 PATH，命令前自行前置） |
| 协作者 | **Trae**（引擎侧）、**Qoder**（内容侧）、**WorkBuddy**（第三个 agent）、负责人（拍板 / 真机 / 素材筛选） |
| 新阶段规格 | 工作区根 `.trae/specs/build-next-stage-sandbox-art/`（spec.md / tasks.md / checklist.md） |

## 2. 分工（按文件分区，同一文件不并行编辑）

| 区域 | 负责人 | 说明 |
|---|---|---|
| `src/core/**`、`src/main.ts`、`src/ui/**`、`tools/**`、`tests/**`、`src/content/schema.ts`、`src/content/index.ts` | **Trae** | 引擎、界面、校验、存档迁移、契约、测试 |
| `src/content/**`（地图 / 事件 / 任务 / 人物 / 对话 / 物品 / 配方 / 道途 / 词条 / 文案） | **Qoder** | 内容数据与文案，按 `collab/contract.md` 写 |
| `docs/**` | 各自按任务写 | 同一文件不并行编辑；新决策登记到 `决策记录.md`（简明），过程大记录阶段收尾归档 |
| `public/art/**`（新阶段） | Task 6 由 Qoder 生成/接入 + 负责人筛选；人物设定文案 Qoder 提供 | AI 统一风格素材管线见 `美术/` 与 `reviews/新阶段-Task6-首批AI素材生成与接入-2026-12-26.md`；26 项已入库并接入（D-084）；第二批需补额度 |

**当前协作状态（2027-01-01）**：负责人新增 **WorkBuddy** 作为第三个 agent 参与项目（WorkBuddy 已于此前完成 Task 6 视觉拍板补勾、Phase 2 与 art.ts 收紧，D-085 / D-086）；当前为 **Trae / Qoder / WorkBuddy 三方协作**。统一仓库 `SanqianchangshengV2`（前代 `sanqian-changsheng` 只读）；各成员具体本轮负责文件以负责人指派或任务板 / inbox 认领为准（上表为默认参考分区），「同一文件不并行编辑 / 只 stage 自己路径 / 先契约后内容」规则继续适用。

**交叉区规则**：同时涉及引擎与内容时，Trae 先完成 schema / 校验 / 契约并在 `inbox/trae.md` 广播，Qoder 再按新格式生产；不得一边改 schema 一边产内容。

## 3. 开工 / 收尾协议（每轮必走）

```powershell
# 开工（有本地改动先确认/收尾）
& "D:\Program Files\Git\cmd\git.exe" pull --ff-only origin main
$env:PATH = "C:\Users\Administrator\Desktop\AI工作区\.toolchain\node;$env:PATH"
npm run typecheck; npm test; npm run validate

# 收尾
npm run typecheck; npm test; npm run validate; npm run build
# 仅暂存自己负责的路径，禁止 git add -A
# 负责人授权提交推送后：commit → pull --ff-only → push（失败重试，不强推）
```

- 提交信息用 `feat:` / `fix:` / `docs:` / `test:` / `refactor:` / `chore:`，正文写清改了什么、为什么、验证结果。
- 每轮收尾：更新本文件任务板状态；向 `inbox/trae.md`（Trae→Qoder）或 `inbox/qoder.md`（Qoder→Trae）追加一条消息（完成/请求/验收）；涉及契约/决策同步更新。
- 推送失败不要强推：`pull --ff-only` 后再试；冲突则停下来记任务板等人工确认。

## 4. 变更纪律

1. **存档结构变更必须带迁移**：改 `GameState` 就升 `SCHEMA_VERSION`，`save.ts` 补迁移，`save.test.ts` 覆盖 1…当前版本全链。当前 **v23**（后续按 v24 升版）。
2. **先契约后内容**：改 schema / 引擎行为先更新 `collab/contract.md` 并广播；`npm run validate` 必须零错误零警告。
3. **不改已确认决策**：要改先在 `决策记录.md` 追加新条目说明取代关系。
4. **双线并行**：Trae 引擎/表现层/契约/测试；Qoder 内容；同一文件不并行。Qoder 新内容必须等对应契约广播后开工。
5. 一次性脚本、走查数据、截图放 `D:\temp\`，不入库；测试中禁用计时器/动画的临时脚本同样不进仓库。
6. 过程性大文件、旧 inbox、旧评审不再回流常驻入口；归档规则见 [`archive/README.md`](./archive/README.md)。

## 5. 任务板（活跃；已完成历史见归档）

### 上一阶段（已收尾）
| # | 任务 | 负责 | 状态 | 备注 |
|---|---|---|---|---|
| 7 | 其余五图按样板铺开（灵山·世家 / 人间 / 荒原 / 沧溟 / 星墟） | Qoder + Trae 验收 | 已完成（5/5） | 五张图全部联合走查通过；各图记录见 `archive/2026-12-19/reviews/五图铺开-*` |
| 30 | 五图铺开逐图联合走查与主链测试 | Trae | 已完成（5/5） | 新增五份主链测试（各 8–9 项）、修 `enterSubmap` 相邻揭示（D-059）与 `reach` 同点完成（D-067）；458 项测试 / 49 文件 |
| 14 | Task 14 真机试玩复测 | 负责人 + Trae | 已复测（2026-12-25，7/10），问题转入 #42 | 两机实测：高性能机（一加 Ace 5 至尊版）功能正常；低性能机（小米 MI 9 SE）地图仅顶部渲染、下方黑屏；重点优先反馈均正常；新反馈与热修分工见 #42 |

### 新阶段（Wave 0 → Wave A ∥ Wave B → Wave C，详见 `.trae/specs/build-next-stage-sandbox-art/tasks.md`）
| # | 任务 | 负责 | 状态 | 备注 |
|---|---|---|---|---|
| 31 | 新阶段 PLAN（规格与任务板） | 负责人 + Trae / Qoder | 已完成（计划已收口；Task 0–15 全部勾选） | 方向已批：AI 统一国风素材 / 双线并行 / 存档 v19+ / 先沙盒深度后世界内容量 |
| 32 | Wave 0 Task 0：文档提炼清理与索引重建 | Trae | 已完成 | 归档到 `archive/2026-12-19/`（43 文件 / 603KB）；重建 `README` / `当前上下文速览` / 决策索引（149→11KB） / 活跃 inbox（147→5KB）/ 美术规范入口；链接检查 0 断链；已广播 Qoder |
| 33 | Wave 0 Task 1：美术参考 + 国风风格圣经 + AI 提示词库 + 素材清单 | Trae（Qoder 协助人物设定） | 已完成 | `美术/国风美术风格与提示词库-v1.md`（8 条参考 + 色板 + 5 类提示词模板 + 负面词 + 筛选流程）、`美术/素材清单-v1.md`（目录/命名/规格/回退）、`美术规范.md` 更新 |
| 34 | Wave 0 Task 2：阶段 0 收尾（基线 / 小调评估 / 真机清单） | Trae + Qoder + 负责人 | 已完成 | `reviews/阶段0收尾与基线-2026-12-19.md`、`reviews/Task14真机复测清单-2026-12-19.md`；星墟节奏保留、旅行日触发规则保持；荒原赠草 Qoder `e0c2f9a` 已落、Trae 复验主链 8/8 + balance 一致 |
| 35 | Wave A：表现层（UI 风格化 / 动画 / 音频 / 首批 AI 素材） | Trae（+ 负责人筛选 + Qoder 设定） | 已完成（Task 3/4/5/6 全部完成；Task 6 见 #44，D-084 / 拍板 D-085） | Task 3：国风色板/角花/卷轴轴杆/竹简竖纹/传音符/石青印章按钮/书法字体栈 + 故人录默认折叠（D-070，Edge 7/7）；Task 4：动画队列/策略 + 旅途云海路线动画 + 炼丹丹炉动画 + 工艺最小反馈 + 设置「动效」开关（D-071，Edge 19/19，[记录](./reviews/新阶段-Task4-动画基础设施与旅途炼丹-2026-12-19.md)）；**Task 5：冲突/突破雷劫/重铸获得/章节钩子过场动效 + 动效强度（完整/简约）+ 分图 BGM/环境音/新音效 + 音量分组与静音持久化 + 设置页滑块（D-074，510 项测试 / 53 文件，Edge 39/39，[记录](./reviews/新阶段-Task5-关键动效扩展与音频层次-2026-12-19.md)）**；Task 6 首批 AI 素材已完成，见 #44（D-084） |
| 36 | Wave B1：道途框架 C-017 + 存档 v19 + 器魂 / 仙法无上限 | Trae 引擎 + Qoder 内容 | 已完成（Task 7 / Task 8 收口；486 项测试 / 51 文件） | Task 7：C-017 已广播、道途数据驱动 + 三 trait、存档 v19 `bonded`、Edge 7/7（D-072，[记录](./reviews/新阶段-Task7-道途扩展框架与存档v19-2026-12-19.md)）；Task 8：本命法器通道（`bonded-rules.ts` / `bonded.ts`，绑定 / 蕴养 / 改绑 / 收益 / 解除）+ `crossLifeInsight` 跨世功法 + balance 可选道途对比（qihun -0.45% / xianfa +0.59%）、Edge 9/9（D-073，[记录](./reviews/新阶段-Task8-器魂与仙法无上限-2026-12-19.md)）；Qoder `021d4d6` 落 `qihun` / `xianfa` 与灵山两条对话，`33395d6` 补 `xianfa.traits.crossLifeInsight = true` 并复验 |
| 37 | Wave B2：构筑与冲突联动（C-018，存档 v20） | Trae + Qoder | 已完成（Task 9 收口） | 引擎 `92bc654` + `7ee0595`；Qoder 内容 `067120a` / `6cd0086`（法宝 2 件与配方、词条 7→11、功法主动 3、符/阵/傀 `conflictAction` 4、灵山 `cf_ls_field_pest` / 世家 `cf_sj_garden_boar`）；测试夹具隔离适配后 524 项测试 / 54 文件全过、validate 零错误零警告（物品 23 / 词条 11 / 灵山 55 / 世家 43）、balance 基线一致；无头 Edge 冲突 UI 走查通过（阵法冷却隐藏与第 4 回合恢复、符箓消耗、功法冷却）；D-075 + [评审](./reviews/新阶段-Task9-构筑与冲突道具联动-2026-12-19.md) |
| 38 | Wave B3：轮回 meta + 成就/里程碑/目标阶梯（C-019，存档 v21） | Trae + Qoder | 已完成（Task 10 收口） | 契约 C-019 + 存档 v21（`legacy` / `legacyRanks` / `achievements`，20→21 全链）；引擎 `src/core/meta.ts`（道韵公式、传承购买与 `collectModifiers` 叠加、`startLingshi` 新世生效、九类目标进度与一次性/连锁奖励、下一步建议）；UI 侧栏「目标」默认折叠 + 属性面板「轮回传承」+ 终局道韵预告；Qoder 内容 `bf830f9` / `7d6cdf2`（5 传承 / 21 目标 / 5 说明）；524 项测试 / 54 文件、validate 零错误零警告、Edge 23/23（合并 Task 9 冲突走查）；D-076 + [评审](./reviews/新阶段-Task10-轮回meta与目标阶梯-2026-12-19.md) |
| 39 | Wave B4：本地沙盒循环框架 C-020 + 两图样板 | Trae + Qoder | 已完成（Task 11 收口） | 契约/引擎/UI `10da63e` + `25bc1a5`：存档 v22、`src/core/local-loop.ts`、侧栏「地方」面板、`renown.<faction>` 表达式/效果、validate 与文本巡检；Qoder 内容 `fb658e6` / `b7b2042`：世家 `sj_clan`（6 委托 / 3 事件）与人间 `rj_bounty` + `rj_guild`（7 委托 / 3 事件）及 6 个专用池事件；**540 项测试 / 56 文件**全过、validate 零错误零警告（世家 事件 46 / 人间 47，其余四图循环 0）、balance 基线一致；无头 Edge 夹具 19/19 + 真实内容 **20/20**（桌面 + 手机五块侧栏无溢出、委托交付与冷却、药谷晨务事件与 `renown.sj_clan` 选项、人间双阵营）；D-077 + [评审](./reviews/新阶段-Task11-本地沙盒循环与两图样板-2026-12-20.md) |
| 40 | Wave B5：六图平衡/经济回归 | Trae + Qoder | 已完成（Task 12 收口） | 六图循环内容 `cdd4720` + 预审 `b770824`；六图 lianqi 旧基线逐图与阶段 0 一致（2,022,030 / 2,016,450 / 2,014,710 / 2,016,510 / 2,016,420 / 2,022,555 日，0 死亡）；新道途 qihun/xianfa 六图均达渡劫、波动约 ±0.6%；`tools/economy.ts` 新增 `auditLocalLoops` / `auditArtifactMarket` / `auditLegacyCaps`，`tools/balance.ts` 新增 `audit`、`new` / `all` 道途参数、`economy` 覆盖四道途；`tests/local-loop-content.test.ts` 适配六图（8 项）+ 新增 `tests/new-systems.test.ts` 7 项（**549 项 / 57 文件**全过）；validate 零错误零警告、build 通过、六图主链全过；**不调整内容数值**（collect 委托保留 C-020 口径，上限 8.80–15.41 灵石/日，锻造全负利润，传承总修正 15% / 首世余荫 39）；D-078 + [评审](./reviews/新阶段-Task12-六图平衡与经济回归-2026-12-25.md) |
| 41 | Wave C：新系统百科/引导 + 存档导入导出/设置 + 最终验收 | Trae + Qoder | 已完成（Task 13/14 完成；**Task 15 最终验收与收口完成（D-083）**；Task 6 后续见 #44） | **Task 13（C-021，存档 v23）已完成**：`b71fd91` 引擎/界面（`src/core/help.ts`、v23 `tipsSeen`、百科面板、首次提示浮条）+ Qoder `help.json`（`2b48087` / `d44b5af`，6 分类 / 20 百科 / 12 提示）；validate 零错误零警告（六图 20/12）；Edge 夹具 28/28 + 真实内容 16/16；D-079 + [评审](./reviews/新阶段-Task13-新系统百科与首次引导-2026-12-25.md)。**Task 14（存档导入导出与设置扩展）已完成**：`save.ts` 导出/导入校验、存档管理导出源（当前/自动/槽位）+ 复制/下载 + 粘贴/文件导入 + 确认覆盖 + 跨仙途临时槽重载、非法不破坏旧档；`preferences.ts` 字号三档（16/17/18.5px）与静音/音量/动效设置独立持久化；Edge 21/21；D-080 + [评审](./reviews/新阶段-Task14-存档导入导出与设置扩展-2026-12-25.md)。**566 项 / 60 文件**全过，typecheck / validate / build 全过 |
| 42 | 真机复测反馈热修（低端机地图 / 主界面二级界面 / 确认弹窗 / 音量与后台停乐） | Trae + Qoder | 已完成（2026-12-26 高端机完整仙岛复测确认 HF-1~HF-4 已修复；Qoder Q-1/Q-2/Q-3 已交，`help.json` 侧栏措辞 `97ac68f` 已改卷宗；余两项转 #43） | 两机复测 7/10；**HF-1**：新增渲染档位（标准 DPR≤2、低端档 DPR≤1.5；主画布与世界底图/灯火离屏层像素预算；慢帧连续两帧自动降档）、window/orientation/visualViewport 监听与首屏延时校正、`.map` 去 dvh 改 fixed 100%、背景重绘节流且弹窗/卷宗/事件打开时暂停；**HF-2**：主界面仅单行顶栏（34px）+ 任务简略视窗（章环 + 当前步骤 + 定位），五块面板收进顶栏「卷宗」二级界面（任务/故人/地方/目标/图鉴页签 + 计数，按可用性隐藏；手机五页签单行），桌面保留全部信息 chip；**HF-3**：全局居中确认弹窗（读档/删档/覆盖/导入覆盖/另择仙途），移除页内 `.menu-confirm` 与页尾 `#path-confirm`；**HF-4**：音量设置升 v2 默认 0.8/0.75/1.0（旧记忆值按新旧默认比例迁移），曲目 gain ×2、主增益 1.0、环境音基准 ×2，`visibilitychange` hidden / `pagehide` / `beforeunload` 停配乐并 suspend，visible / `pageshow` 恢复；无头 Edge **30/30**、**571 项测试 / 61 文件**、validate/build 全过（D-081）；Qoder：Q-1 精简 4 条 tips、Q-2 短文案已收、Q-3 设定已落盘 `docs/设定/NPC立绘与对话升级设定-v1.md`；`help.json` 措辞已由 Qoder `97ac68f` 改为「卷宗」；详见 [反馈与分工](./reviews/真机复测反馈与热修分工-2026-12-25.md) |
| 43 | 真机复测第二轮（高端机完整仙岛）：双指松手跳动 / 秘境不合理随机事件 | Trae + Qoder | 已完成（第三轮真机复测通过；Q-4 内容审计 `7b47ef1` 已由 Trae 复验收口；D-083） | **R2-1**：`src/ui/map-view.ts` 双指 → 单指松手改用剩余指针坐标重置拖拽基准（并重置 `cameraX/Y` / `pinchStart` / `zoomStart`），三指 → 两指重算 pinch 基准；无头 Edge 双指回归 **6/6**（393×851 DPR2.75 + 1280×800，松手后 2px 移动相机位移 0.83–2.71 世界单位、不跳、不误触面板）。**R2-2**：`src/core/sim.ts` 新增 `travelEventPools(node, inSubmap)`，秘境节点间旅行不并入界域 `travel` 池（沧溟海眼不再出现渡口拖船 / 远航 / 海盗等），主图保留；新增 `tests/submap-events.test.ts` 9 项（六图秘境 + 沧溟探索 + 主图回归）；**580 项测试 / 62 文件**、typecheck / validate / build 全过（D-082）。**Qoder Q-4**：审计六图 `explore` 池地点性事件与秘境节点 `eventPools`，避免秘境出现地表场景（不改 id / 条件语义 / 奖励 / 数值）；详见 [二轮复测](./reviews/真机复测第二轮-高端机仙岛完整剧情-2026-12-26.md) |
| 44 | Task 6：首批 AI 素材生成与接入（26 项 + 展示层） | Qoder（负责人视觉拍板） | 已完成（2027-01-01 负责人视觉拍板通过、无需换图并补勾规格，D-084 / D-085） | Tool 链：MeituHub（场景 4 候选+主角 1，额度 0）→ 可灵（首批图标 24 候选 + 主角 3 + 苏药婆 + 妖兽冲突插画，116→0）→ Flova（16 枚图标统一重出 + 陈执事 2 候选，290→200 余量非会员不可用）→ 神火 `cutout`（去背去角标，余 170）→ 本地 sharp 去角标/透明/压缩/WebP/裁边 → 手写矢量 SVG 4 件。入库：`scenes/home-lingshan.webp`（2560×1440 202KB）、`portraits/protagonist-lianqi.png` / `npc_lingshan_chen.png` / `npc_yinshi_apothecary.png`（800×1200 透明 189–210KB）、`items/<defId>.png` ×16（256/512 ≤58KB）、`events/ch1-gate.webp` / `conflict-beast.webp`（1920×1080 98/297KB）、`ui/carrier-scroll.svg` / `carrier-bamboo.svg` / `carrier-note.svg` / `frame-cloud.svg`。新增 `src/ui/art.ts`（映射 + 缺图回退 + `artUrl` 基于 `document.baseURI` 修正构建后 CSS 变量路径）、`tests/art-ui.test.ts` 5 项；改 `src/main.ts`（场景背景图层/主界面对话头像/故人录与节点人物头像/行囊与货架配方图标/事件冲突插画/对话立绘）、`src/styles.css`。验证：**585 项测试 / 63 文件**、typecheck/validate/build 全过；无头 Edge **33/33**（1280×800、390×844 DPR2.75、拦截全部新美术的缺图回退，零 JS 异常）+ 构建预览 **7/7**；详见 [评审](./reviews/新阶段-Task6-首批AI素材生成与接入-2026-12-26.md)。默认口径：场景仅作标题/暂歇/择仙途/结局背景（不改 `terrain.ts`）；备选图在 `D:\temp\art-candidates\` 可原位替换；`npm run art` 勿直接运行（会转换全部 PNG） |
| 45 | 三方协作接入与进度同步（负责人新增 WorkBuddy 为第三个 agent） | Trae / Qoder / WorkBuddy | 已完成（本轮同步，纯文档） | 以最新业务基线 `55dc9fa` 现场复核 `typecheck`、`npm test` **589 项 / 64 文件**、`validate` 零错误零警告全过，工作树干净；建立面向 WorkBuddy 的进度同步信箱 [`collab/inbox/workbuddy.md`](./collab/inbox/workbuddy.md) 并在 `trae.md` / `qoder.md` 留公共指针；更新 `collab/README.md` 三方角色与信箱目录、本文件协作说明与基线；明确暂不打包 APK / 暂不生成素材（D-085）及第二批素材优先 ImageGen 口径；未改代码、内容与素材 |
| 46 | **第二阶段：世界探索与剧情深化 · 沧溟样板**（立项规划与双人分工，D-087） | **Trae + WorkBuddy** | **规划完成，待负责人开工令**（C-022 草案未生效；未改代码） | 负责人拍板：① 样板 **沧溟仙岛**；② 第一期重心 **探索剧情 + 基础增量**（潮汐与航线、传闻堪舆、多幕链与多结局分支主线、核心 NPC 个人弧与对话 2.0、远航秘境 2.0 分层词缀撤离/深入、自律挂机策略 v1、同质化审计门禁）；③ **亘古墓人**列为紧随其后的独立专项（另立规格，不进本期勾选）。规格在仓库外 `.trae/specs/build-world-exploration-story/`（`spec/tasks/checklist` 全 `[ ]` 待开工）；C-022 草案与 v24（新增 `clues`/`expedition`/`strategy`）见 [规划与分工](./reviews/第二阶段-世界探索与剧情深化-规划与分工-2027-01-01.md)。文件级分工：Trae 独占 `src/core/**`、`src/content/schema.ts|index.ts`、`tools/**`、`tests/**` 与契约；WorkBuddy 独占新 UI 模块、`src/main.ts`、`src/styles.css`、`src/ui/art.ts` 与沧溟 JSON/立绘素材/走查；Qoder 仅在负责人允许时认领互不重叠纯文案。生图（ImageGen 立绘）与重打 APK 须另行授权 |

## 6. 当前基线（收尾时更新）

- 里程碑：**五图铺开 5/5 完成**（2026-12-19）；六图均按灵山样板（4 区域 + 1 秘境、22 地点、15 主线 + 3 支线 + 5 钩子、6 once、8 NPC / 19 对话、1 场多回合冲突）；新阶段 Wave 0 全部完成，Wave A Task 3/4/5 完成，**Wave B Task 7–12 全部完成**，**Wave C Task 13（百科 / 首次提示）与 Task 14（存档导入导出 / 设置扩展）完成**，**真机热修 HF-1~HF-4（D-081）、第二轮 R2-1/R2-2（D-082）均已修复并经第三轮真机复测通过；Task 15 最终验收与收口完成（D-083）**；**Task 6 首批 AI 素材 26 项已入库接入并经负责人视觉拍板通过（D-084 / D-085，规格已补勾）**。计划 Task 0–15 全部完成并全部勾选。后续可选项已完成：主地图场景底层叠加 Phase 2 与 `tools/art.ts` 范围收紧（D-086）。
- 测试：**589 项通过（64 文件）**（含 Task 6 `art-ui.test.ts` 5 项与 D-086 新增 `art-pipeline.test.ts` 4 项）；`typecheck` / `validate`（零错误零警告）/ `build` 全过；balance 基线六图逐项与阶段 0 一致（荒原 `sanxiu` 2,016,510 / 395 / 364 / 7-22 / 0 死亡 / 坐化 2）；`balance audit` 覆盖本地循环上限 / 锻造无套利 / 传承上限。
- 存档版本：**23**（迁移链 1…23 全测；下一阶段规划目标 **v24 / C-022 未生效草案**，D-087）；契约 C-001 ~ C-021 生效；现行决策至 **D-087**。
- **接手与最新状态（2027-01-01）**：三方协作（Trae / Qoder / WorkBuddy）；统一在 `SanqianchangshengV2` 操作；最新业务基线 `55dc9fa`（已推送 `origin/main`，本轮同步后最新提交见 `git log`）；三方进度同步与回执入口见 [`collab/inbox/workbuddy.md`](./collab/inbox/workbuddy.md)。
- 最新业务提交：以 `git log` 为准（Task 13 `b71fd91` + Qoder `2b48087` / `d44b5af`；Task 14 存档导入导出 / 设置；Qoder 六图循环 `cdd4720` + 预审 `b770824`；真机热修 HF-1~HF-4 `ad89b4e`、Qoder Q-1/Q-3 `acf8bdf` / `help.json` 措辞 `97ac68f`；第二轮 R2-1/R2-2 `5203f42` + Qoder Q-4 `7b47ef1`；Task 15 收口 `5e14312`；Task 6 素材/接入 `210dd28`；转接文档 `ba95227`；本轮 D-085/D-086 以 `git log` 为准）。
- 已完成：M0–M3 全部计划项、Task 14 三轮修复与桌面五章截图、五图铺开内容与逐图验收、新阶段 Task 0–15 全部完成（含 Task 6 视觉拍板通过）、主地图场景底层叠加 Phase 2 与 `tools/art.ts` 范围收紧。
- 待办 / 待用户：**暂不打包 APK、暂不生成素材**（负责人 2027-01-01 口径）；后续若做**第二批素材**（其余 NPC 立绘/表情差分、青铜剑/玄铁重剑/镇岳钟/其余功法书图标），**生图渠道优先 ImageGen**，参考 `美术/国风美术风格与提示词库-v1.md` 与首批入库效果图（D-085）；重打 APK 与真机回归留待负责人启动（现有 0.3.2 包早于 Q-4 `7b47ef1`、Task 6 `210dd28` 及 Phase 2）。
- 已知观察（不阻塞）：荒原首炉闸门偏紧（已有补充来源）、星墟前期节奏偏慢、事件旅行日途中地点提前触发（人间/荒原/沧溟/星墟）、部分图横/竖屏节点间距接近 60；桌面故人录遮挡地图已由 HF-2 卷宗二级界面解决（D-081）；三条 `collect` 委托经 Task 12 审计保留 C-020 口径（不调整）；委托奖励气泡与 `diffState` 重复一次，留后续体验优化去重；`help.json` 措辞已由 `97ac68f` 改为「卷宗」；六图秘境 `explore` 池地点性事件已由 Q-4 `7b47ef1` 清理并复验（引擎已挡 `travel` 池，D-082）；Task 15 收口记录见 `docs/reviews/新阶段-Task15-最终验收与收口-2026-12-26.md`（D-083）；Task 6 记录见 `docs/reviews/新阶段-Task6-首批AI素材生成与接入-2026-12-26.md`（D-084）；`tools/art.ts`（`npm run art`）范围收紧与主地图场景底层叠加 Phase 2 已由 WorkBuddy 于 2027-01-01 完成（D-086，见 `reviews/新阶段-Task6拍板与Phase2场景叠加-2027-01-01.md`），`npm run art` 现在只处理 `public/art/nodes/` 下的 PNG；陈执事面相较「四十余岁」略年轻、守田傀偏机甲感（可选替换，待后续批次）。

## 7. 交接模板（一方停下时写给另一方）

```
【交接】<日期>
本次完成：<列表 + 提交号>
改了哪些文件：<按目录>
验证：typecheck / test / validate / build 结果
下一步建议：<具体到文件、函数或 task id>
风险与未决：<需要对方注意的坑>
```

## 8. 常见坑

1. `vitest` 必须在仓库目录内执行；`npm --prefix` 会导致测试文件收集失败。
2. `item.ts ↔ daotu.ts` 曾形成循环依赖，丹毒算法已拆 `core/dandu.ts`；新增模块注意 import 方向。
3. `danger` 只用于界面星级展示，不参与检定。
4. headless Edge 的 390px 截图会被裁切（Chromium 最小窗口约 500px），不是样式问题；用 1280×800 与 390×844 设备模拟。
5. 内容 JSON 效果目标必须存在于 `effects.ts` 白名单，否则 `validate` 拦截；`foo.json` 中事件目标 `pools` 必须覆盖任务地点/行动池。
6. 进入秘境子图会揭示起始点相邻节点（D-059）；`reach` 任务同步时已身处目标地点即完成（D-067）。
7. 事件任务目标事件在 `advance` 每日步进后优先触发；旅行日可能在中途节点池命中，若要求严格终点可收紧 `eventPools`。
8. 走查脚本禁用 `setInterval(fn, 250)` 冻结主循环，并用 `window.__sanqian` 调试入口；只放 `D:\temp\`。
9. 动画走查需显式传 `?anim=0` 走禁用路径（或 `?anim=1` + 点击/等待）；动画状态与队列在 `window.__sanqian.anim`（`isActive/currentKind/effectiveEnabled/isEnabled/getIntensity/setIntensity/skip`）。动画层 `#anim-layer` 默认 `z-index:8`（低于事件卡 10），但 `conflict` / `breakthrough` / `chapter` 过场提升到 `z-index:14` 盖住事件卡并铺不透明墨幕，点覆盖层可跳过、淡出后露出结算/钩子卡。音频调试在 `window.__sanqian.audio.debugState()`（`unlocked/contextState/muted/volumes/scene/mood/theme/musicRunning/played`）；无头 Edge 桌面端无音频设备时 `contextState` 可能仍为 `suspended`，手机触摸手势路径应实测到 `running`。
