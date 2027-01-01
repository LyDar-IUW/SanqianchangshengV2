# AI 协作交接（精简常驻版）

> 2027-01-01 二次精简（D-088）：历史长备注与已完成任务过程原文见 [`archive/2027-01-01/AI协作交接-2027-01-01精简前.md`](./archive/2027-01-01/AI协作交接-2027-01-01精简前.md)；各任务验收证据在 `docs/reviews/` **按需检索**，新会话不要整目录通读。
> **当前状态**：第一阶段「国风表现层 × 沙盒玩法纵深」（Task 0–15）与两轮真机热修已全部完成；**第二阶段「世界探索与剧情深化 · 沧溟样板」（D-087）已获负责人批准开工**。开工前先做的上下文清理即本次提交，随后单独发 WorkBuddy 开工令。最新代码/测试基线见 §6（随代码提交更新，本文最后以 git 为准）。

## 1. 场地、工具链与协作者

| 项 | 值 |
|---|---|
| 工作区根 / 仓库 | `c:\Users\Administrator\Desktop\AI工作区\qoder项目（三千）\SanqianchangshengV2`（远端 `LyDar-IUW/SanqianchangshengV2` `main`；前代 `sanqian-changsheng` 只读） |
| 工具链（未进 PATH） | Node/npm：`C:\Users\Administrator\Desktop\AI工作区\.toolchain\node`；Git：`D:\Program Files\Git\cmd\git.exe` |
| 临时目录 | `D:\temp\`（脚本、走查截图、候选图，**不入库**） |
| 当前主力 | **Trae**（核心/契约/工具/测试）+ **WorkBuddy**（UI/样板内容与素材/集成走查），负责人拍板与授权 |
| Qoder 角色 | 非第二阶段主执行；未获负责人明确文件级指令前**不改 `src/content/**`** |
| 第二阶段规格 | 仓库外 `.trae/specs/build-world-exploration-story/`（`spec.md` / `tasks.md` / `checklist.md`） |

## 2. 第二阶段文件级分工（一人独占一文件）

| 区域 / 文件 | 独占负责人 | 说明 |
|---|---|---|
| `src/core/**`、`src/content/schema.ts`、`src/content/index.ts`、`tools/**`、`tests/**`、`docs/collab/contract.md` 生效段 | **Trae** | 契约 C-022、存档 v24、线索/链事件/秘境/策略/潮汐核心、校验与同质化审计；**不改 `main.ts` / `styles.css`** |
| 新建 UI 模块（`src/ui/dialogue-panel.ts` / `clue-panel.ts` / `expedition-panel.ts` / `strategy-panel.ts` 等）、`src/main.ts`、`src/styles.css`、`src/ui/art.ts` | **WorkBuddy** | `main.ts` 只接线，调用 core 导出接口；缺图回退；手机 390×844 与特大字号适配 |
| `src/content/clues.json`、`expeditions.json`、`maps/quests/events/dialogues/npcs` 下的 **`cangming.json`**（沧溟相关） | **WorkBuddy** | **必须等 Trae 在 `inbox/trae.md` 正式广播 C-022 生效后才写新字段**；不改其余五图内容文件 |
| 立绘提示词与素材制作、`public/art/**` 入库与 `docs/美术/` 清单 | **WorkBuddy**（负责人拍板筛选） | 沿用 D-085：**未获负责人授权不调用生图**（渠道优先 ImageGen）；未授权先用回退头像验收 |
| 桌面/手机无头 Edge 走查与真机复测协助 | **WorkBuddy** 主、**Trae** 协助诊断 | 走查脚本/截图放 `D:\temp\`；重打 APK 须负责人授权 |
| 跨区接口需求 | 双方在各自 inbox 提需求 | 需要新 core 导出签名时在 inbox 写明签名与示例，由 Trae 补 core+测试；不在 `main.ts` 里写规则逻辑 |

## 3. 开工 / 收尾协议

```powershell
# 开工（先确认工作树没有他人未提交改动）
& "D:\Program Files\Git\cmd\git.exe" pull --ff-only origin main
$env:PATH = "C:\Users\Administrator\Desktop\AI工作区\.toolchain\node;$env:PATH"
npm run typecheck; npm test; npm run validate

# 收尾（有界面/构建改动加 npm run build）
npm run typecheck; npm test; npm run validate; npm run build
```

- 只 `git add` 自己的文件路径，**禁止 `git add -A` / `git add .` / `git stash` / `git reset --hard`**；不覆盖他人未提交改动。
- 提交前缀 `feat:` / `fix:` / `docs:` / `test:` / `refactor:` / `chore:`；`commit → pull --ff-only → push`，网络失败重试、**不强推**；若远端分叉先停下来核对归属。
- 每次有进度交付：更新本文件任务板对应行、在对应 inbox（公共 `trae.md` / `workbuddy.md` / `qoder.md`）追加一条精简消息；涉及契约/决策同步 `contract.md` / `决策记录.md`（简明 4 行内）。

## 4. 变更红线

1. **存档迁移**：改 `GameState` 必须升 `SCHEMA_VERSION` + `save.ts` 迁移 + `save.test.ts` 覆盖 **1…当前版本** 全链（当前 **v24**，C-022 三字段已生效）。
2. **先契约后内容**：**C-022 已写入 `contract.md` §2 生效并正式广播（D-089，存档 24）**——WorkBuddy 可在沧溟 JSON 写 C-022 字段并创建 `clues.json`/`expeditions.json`（沧溟项）；Qoder 仍待命不改 `src/content/**`；Wave 1 core 运行时接口在 Task 2–5 各自广播前不得提前调用。
3. **内容规范**：`validate` 必须零错误零警告；遵守 `lexicon.json`（无感叹号、无连续省略号、无拉丁字母）；秘境旅行不并 `travel` 池，`explore` 池不放地表专属事件（D-082）。
4. **动画与音频**：动效可跳过可关闭、状态先提交；音频三组音量持久化，切后台/退出暂停、回前台恢复。
5. **文档精简**：新决策写简明 4 行；阶段收口后的长 inbox/详录统一移入 `archive/<日期>/` 并在 `archive/README.md` 登记；`archive/` 只读不改原文。

## 5. 任务板

### 已收口历史（汇总索引，不再展开长备注）
| 原编号 | 事项 | 结果 | 证据入口（按需查） |
|---|---|---|---|
| #7 / #14 / #30 | 五图铺开与早期试玩 | 5/5 完成；早期复测 7/10 问题已转 #42 | `archive/2026-12-19/reviews/` |
| #31 ~ #35（Wave 0 / A） | 文档治理、美术圣经、国风 UI、动画、音频、Task 6 素材 | 全部完成并拍板（D-068~D-071 / D-074 / D-084~D-085） | `reviews/新阶段-Task*`、`决策记录` 索引 |
| #36 ~ #40（Wave B） | 道途/器魂仙法、构筑冲突、轮回 meta、六图循环、平衡回归 | Task 7–12 全过（C-017~C-020，v19~v22，D-078 旧基线未漂移） | `reviews/新阶段-Task7` ~ `Task12` |
| #41（Wave C） | Task 13 百科提示、Task 14 导入导出设置、Task 15 验收 | 全部完成（C-021/v23、D-079~D-083） | `reviews/新阶段-Task13` ~ `Task15` |
| #42 / #43 | 两轮真机热修（HF-1~HF-4、R2-1/R2-2）与 Q-4 | 已修复且第三轮真机通过（D-081~D-083） | `reviews/真机复测*` |
| D-086 补充 | Phase 2 场景叠加 + `tools/art.ts` 收紧 | 已完成（`55dc9fa`，589/64） | `reviews/新阶段-Task6拍板与Phase2场景叠加-2027-01-01.md` |

### 当前活跃任务
| # | 任务 | 负责 | 状态 | 子任务映射与出口 |
|---|---|---|---|---|
| 46 | **第二阶段：世界探索与剧情深化 · 沧溟样板** | **Trae + WorkBuddy** | **进行中：Wave 0/1、Wave 2 主体（Task 7/8、6.1–6.4）与 Task 10/11 已完成（D-089~D-091），剩余授权项与 Task 12 收尾**（规格任务项进度在 `.trae/specs/build-world-exploration-story/tasks.md` 勾选） | **已完成**：Wave 0（`bd1a962`）+ Wave 1 Task 2–5 core（`1b836ca`）+ Wave 2 WorkBuddy Task 6.1–6.4 UI 接线与 Task 7/8 沧溟 JSON（`9590f8f`）+ **Wave 3 Task 10/11（D-091）**：三派真实主链通关、结局后差分、v23 旧档兼容测试全过，balance 沧溟 `lianqi` 2,016,420 日/392 行动零漂移，同质化硬门禁断言全过（结局 3、个人弧 6×≥3、chainOnly 33、词缀 4、全任务签名重复 66.7%）。**剩余**：6.5/`Task 9.2` 立绘生图（须授权）、`Task 12` 无头收口与真机验证（重打 APK 须授权）、`Task 12.3` 收尾文档（届时任务板同步）：**Wave 1**（Trae）：Task 2 线索堪舆、Task 3 多幕链与潮汐、Task 4 远航秘境、Task 5 自律策略（均带 core 单测）；**Wave 2**（WorkBuddy 为主）：Task 6 独立 UI 模块与 `main.ts` 接线、Task 7 潮汐与分支主线/结局、Task 8 NPC 个人弧/对话/秘境 JSON、Task 9 立绘（需授权才生图）；**Wave 3**：Task 10 主链与平衡（Trae）、Task 11 同质化门禁与全量门禁（Trae）、Task 12 无头走查与真机验收（WorkBuddy 主、Trae 协助，重打 APK 需授权）。亘古墓人为后续独立专项，不在 #46 内 |

## 6. 当前基线

- **代码基线**：以 `git log` / `git status` 为准（本次治理前最新业务代码为 `55dc9fa`，文档规划提交在其后）。
- **测试与门禁**：`npm test` **654 项 / 71 文件全过**；`typecheck` / `validate`（零错误零警告）/ `build` 通过；沧溟 `lianqi` balance 与原基线一致（2,016,420 日 / 392 行动），其余五图未动。
- **版本与契约**：存档 **v24**（迁移链 1…24 全测）；已生效契约 **C-001 ~ C-022**（C-022 全链路含验收落地）；现行决策至 **D-091**。
- **默认外部资源口径**：暂不生成素材、暂不打包 APK（D-085）；生图渠道优先 **ImageGen**，须负责人授权；重打 APK 基于最新 `dist` 并须授权。

## 7. 常见坑（精简版）

1. **Node 不在 PATH**：命令前 `$env:PATH = "C:\Users\Administrator\Desktop\AI工作区\.toolchain\node;$env:PATH"`；脚本放 `D:\temp` 跑 `import sharp` 时从仓库根做模块解析或直接引绝对路径。
2. **无头注入存档被覆盖**：页面 `visibilitychange` 会触发 `persist()` 写回旧内存状态；注入后需屏蔽该键的实例 `setItem` 或先刷新（参考 `D:\temp\task6-ui-check.mjs` 手法，若脚本已不存在按此原理写）。
3. **旧夹具离线事件挡地图**：旧存档离线补算会触发红尘事件打开 `#event` 弹窗，遮挡地图点选；走查主界面前先关闭/结算事件卡。
4. **构建后 CSS 变量背景 404**：用 `artUrl()` 按 `document.baseURI` 转绝对地址 + 探针 onload 后再写 CSS 变量（D-084）。
5. **窄屏与特大字号**：新 UI 必须测 390×844 与字号「特大」，按钮始终在可视宽内，主屏不放多列竖排面板。
6. **低端档约束**：渲染改动须测 4 核模拟低端档（DPR≤1.5、画布像素预算）；Phase 2 叠加在低端档与秘境保持关闭（D-086）。
7. **链事件抽取**：`chainOnly` 事件绝不能出现在普通随机池或任务目标拉取里；新链字段要等 C-022 生效后再用。
8. **机器/脚本时限**：tick 间隔 250ms 在需要冻结时间的走查脚本里可包一层 `setInterval` 拦截；结束脚本前 `ws.close()` 防 Node 不退出。
