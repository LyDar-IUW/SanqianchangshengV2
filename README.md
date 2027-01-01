# SanqianchangshengV2

《三千长生》V2 —— 地图驱动、单机离线、挂机修仙增量 RPG；无服务端、无运行时 LLM。地图与界面由代码绘制，关键美术使用生成图。
前代 Flutter 原型仓库 `LyDar-IUW/sanqian-changsheng` 已冻结为只读历史参考。

> **2027-01-01 三方协作（Trae / Qoder / WorkBuddy）**：WorkBuddy 已作为第三个 agent 加入；Task 6 已视觉拍板通过（D-085），主地图场景底层叠加 Phase 2 与 `tools/art.ts` 范围收紧已完成（D-086，最新业务基线 `55dc9fa`）。协作者请先读 **[当前上下文速览](docs/当前上下文速览.md)**、**[AI协作交接](docs/AI协作交接.md)** 与 **[WorkBuddy 信箱](docs/collab/inbox/workbuddy.md)**；历史背景按需查 [docs/README.md](docs/README.md) 与 `docs/archive/`（默认不读归档）。

## 当前状态（交接快照）

- **代码/内容**：六图（灵山、灵山·世家、人间、荒原、沧溟、星墟）均已按灵山样板铺开；新阶段计划 Task 0–15 全部完成（国风 UI、动画、音频层次、道途扩展、器魂/仙法、构筑与冲突联动、轮回 meta、六图本地循环、百科/首次提示、存档导入导出与设置、Task 15 最终验收收口）。
- **Task 6 首批 AI 素材**：26 项已入库 `public/art/**` 并接入展示层（`src/ui/art.ts`、`src/main.ts`、`src/styles.css`），含全量缺图/坏图回退；2027-01-01 经负责人视觉拍板通过、无需换图，规格 Task 6 已全部勾选（D-085）。
- **表现与工具补充（D-086）**：主地图场景底层叠加 Phase 2（`src/ui/map-render/scene-backdrop.ts`：离屏缓存 + 半透明墨色蒙版，标准档开启、低端档与秘境关闭、缺图回退）；`tools/art.ts` 仅处理 `public/art/nodes/` 下 PNG。
- **质量门禁**：`typecheck` 通过、`npm test` **589 项 / 64 文件全过**、`npm run validate` 零错误零警告、`npm run build` 通过；存档 **v23**；契约 **C-001 ~ C-021**；决策至 **D-086**。
- **待办**：暂不打包 APK、暂不生成素材（负责人 2027-01-01 口径）；后续第二批素材优先生图渠道 ImageGen，参考提示词库 v1 与首批效果图；需验证时再在新 `dist` 上重打 APK 做真机回归。

## 快速开始

本机 Node 未进系统 PATH，使用工作区工具链（详见转接手册 §2）：

```bash
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm run typecheck
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm test         # 589 项 / 64 文件
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm run validate # 六图内容校验
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm run build
```

- 技术栈：TypeScript strict + Vite + Canvas 2D + DOM/CSS + Zod + Vitest。
- 目录：`src/core/**` 纯逻辑 · `src/content/**` 内容 JSON 与 schema · `src/ui/**` + `src/main.ts` 界面与展示层 · `public/art/**` 节点图与 Task 6 素材 · `tools/**` 校验/平衡 · `tests/**` 回归测试 · `docs/**` 文档。

## 主要文档

- [项目转接手册（2027-01-01）](docs/项目转接手册-2027-01-01.md)：接手第一入口（环境、基线、素材、待办、红线、常见坑）
- [文档索引（唯一入口）](docs/README.md)：现行权威文档清单与阅读顺序
- [当前上下文速览](docs/当前上下文速览.md)：两页内掌握项目、基线、命令、代码地图与高频规则
- [AI 协作交接与任务板](docs/AI协作交接.md)：分工协议、任务板 #31–#44、基线、常见坑
- [决策记录](docs/决策记录.md)：现行核心规则与 D-068~D-084 简录
- [生效契约](docs/collab/contract.md)：C-001 ~ C-021 字段与行为契约
- [美术素材清单](docs/美术/素材清单-v1.md) / [国风风格与提示词库](docs/美术/国风美术风格与提示词库-v1.md) / [Task 6 规划](docs/美术/Task6-首批AI素材执行规划-v1.md)
- [Task 6 评审记录](docs/reviews/新阶段-Task6-首批AI素材生成与接入-2026-12-26.md) / [Task 15 最终验收收口](docs/reviews/新阶段-Task15-最终验收与收口-2026-12-26.md)
- 历史归档：`docs/archive/2026-12-19/`（默认不读）
