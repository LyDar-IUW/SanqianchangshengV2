# SanqianchangshengV2

《三千长生》V2 —— 地图驱动、单机离线、挂机修仙增量 RPG；无服务端、无运行时 LLM。地图与界面由代码绘制，关键美术使用生成图。
前代 Flutter 原型仓库 `LyDar-IUW/sanqian-changsheng` 已冻结为只读历史参考。

> **2027-01-01 协作与阶段状态（Trae / WorkBuddy / Qoder）**：第一阶段（Task 0–15）与**第二阶段「世界探索与剧情深化 · 沧溟样板」（D-087~D-094）均已正式收口验收**。协作者请先读 **[当前上下文速览](docs/当前上下文速览.md)**、**[AI协作交接](docs/AI协作交接.md)** 与 **[文档索引](docs/README.md)**；历史背景按需查 `docs/reviews/`（按文件名检索）与 `docs/archive/`（默认不读归档）。

## 当前状态（收口快照）

- **基础六图与第一阶段**：六图（灵山、灵山·世家、人间、荒原、沧溟、星墟）已铺开并完成国风 UI/动画/音频、道途扩展、器魂/仙法、构筑冲突、轮回 meta、地方循环、百科提示、导入导出与设置，Task 0–15 全收口。
- **第二阶段（沧溟样板，已收口）**：存档 **v24** 与契约 **C-022**；沧溟 **60 日潮汐**（日号对齐）与航线、**13 条线索堪舆**、多幕事件链与**三派分歧 3 结局主线**（旧主线保留、旧档兼容）、6 位 NPC 个人弧与对话 2.0（`tone` 标签与 6 张授权立绘入库）、**3 层远航秘境 2.0**（4 词缀 + `stash` 撤离/深入）、**自律挂机策略**（安全护栏与账单）、同质化硬门禁（全任务跨图签名重复率 100%→66.7%、balance 零漂移）；含真机 HF-8 热修（顶栏防挤衔接、行囊合并数量选择与批量服用）。
- **质量门禁**：`typecheck` 通过、`npm test` **657 项 / 71 文件全过**、`npm run validate` 零错误零警告、`npm run build` 通过；存档 **v24**；契约 **C-001 ~ C-022**；决策至 **D-094**。
- **后续待办（均未启动，须负责人指令）**：亘古墓人 · 岁月轮回独立专项；或重打发布用新 APK 做双机回归 / 深化其他五图。其余新批次素材默认暂不生成。

## 快速开始

本机 Node 未进系统 PATH，使用工作区工具链（详见转接手册 §2）：

```bash
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm run typecheck
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm test         # 657 项 / 71 文件
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm run validate # 六图内容校验
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm run build
```

- 技术栈：TypeScript strict + Vite + Canvas 2D + DOM/CSS + Zod + Vitest。
- 目录：`src/core/**` 纯逻辑 · `src/content/**` 内容 JSON 与 schema · `src/ui/**` + `src/main.ts` 界面与展示层 · `public/art/**` 节点图与 Task 6 素材 · `tools/**` 校验/平衡 · `tests/**` 回归测试 · `docs/**` 文档。

## 主要文档

- [项目转接手册（2027-01-01）](docs/项目转接手册-2027-01-01.md)：接手第一入口（环境、基线、素材、待办、红线、常见坑）
- [文档索引（唯一入口）](docs/README.md)：现行权威文档清单与阅读顺序
- [当前上下文速览](docs/当前上下文速览.md)：两页内掌握项目、基线、命令、代码地图与高频规则
- [AI 协作交接与任务板](docs/AI协作交接.md)：分工协议、任务板 #46（已收口）、基线、常见坑
- [第二阶段收口报告](docs/reviews/第二阶段-最终验收与收口-2027-01-01.md)：交付清单、验收指标、HF-8 热修与收口口径
- [决策记录](docs/决策记录.md)：现行核心规则与 D-087~D-094 决策简录
- [生效契约](docs/collab/contract.md)：C-001 ~ C-022 字段与行为契约（存档 v24）
- [美术素材清单](docs/美术/素材清单-v1.md) / [国风风格与提示词库](docs/美术/国风美术风格与提示词库-v1.md) / [Task 6 规划](docs/美术/Task6-首批AI素材执行规划-v1.md)
- [Task 6 评审记录](docs/reviews/新阶段-Task6-首批AI素材生成与接入-2026-12-26.md) / [Task 15 最终验收收口](docs/reviews/新阶段-Task15-最终验收与收口-2026-12-26.md)
- 历史归档：`docs/archive/2026-12-19/`（默认不读）
