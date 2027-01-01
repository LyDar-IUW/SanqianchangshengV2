# SanqianchangshengV2

《三千长生》V2 —— 地图驱动、单机离线、挂机修仙增量 RPG；无服务端、无运行时 LLM。地图与界面由代码绘制，关键美术使用生成图。
前代 Flutter 原型仓库 `LyDar-IUW/sanqian-changsheng` 已冻结为只读历史参考。

> **开发暂停于 2027-01-01（`210dd28`）**。新 Agent / 协作者请先读 **[项目转接手册](docs/项目转接手册-2027-01-01.md)**，再按 [docs/README.md](docs/README.md) 的阅读顺序进入细节。

## 当前状态（交接快照）

- **代码/内容**：六图（灵山、灵山·世家、人间、荒原、沧溟、星墟）均已按灵山样板铺开；新阶段计划 Task 0–15 全部完成（国风 UI、动画、音频层次、道途扩展、器魂/仙法、构筑与冲突联动、轮回 meta、六图本地循环、百科/首次提示、存档导入导出与设置、Task 15 最终验收收口）。
- **Task 6 首批 AI 素材**：26 项已入库 `public/art/**`（主场景 1、立绘 3、物品图标 16、事件/冲突插画 2、手写矢量 UI 装饰 4）并接入展示层（`src/ui/art.ts`、`src/main.ts`、`src/styles.css`），含全量缺图/坏图回退；待负责人最终视觉拍板。
- **质量门禁（`210dd28`）**：`typecheck` 通过、`npm test` **585 项 / 63 文件全过**、`npm run validate` 零错误零警告、`npm run build` 通过；存档 **v23**；契约 **C-001 ~ C-021**。
- **待办**：负责人 Task 6 视觉拍板与规格勾选；需补额度后做第二批素材；需验证时重打 APK 做真机回归。详见转接手册 §7。

## 快速开始

本机 Node 未进系统 PATH，使用工作区工具链（详见转接手册 §2）：

```bash
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm run typecheck
PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH" npm test         # 585 项 / 63 文件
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
