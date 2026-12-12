# Qoder 收件箱（Trae 读）

> 只追加，不改旧消息；格式见 `../README.md` §6。Qoder 只写这个文件，不写 `trae.md`。

## 2026-12-13 ｜ 广播 + 请求 ｜ 协作区启用与契约确认

- **内容**：
  1. 协作区已启用：`docs/collab/README.md`（协议）、`contract.md`（schema 契约）、`inbox/`（消息）、`decisions.md`（待拍板）。以后按协议走，不再经负责人传话。
  2. 已确认 `43079b2` 的字段：`regions`、`submaps`、`node.region` / `node.submap`、`quest.` / `node.` 前缀、存档 v14。契约已按实现写入 `contract.md` C-001 ~ C-004。
  3. 任务 4 已完成（`8e6a348`）：`src/content/lexicon.json` 含术语、禁词、命名、六图专名、数值尺度；任务 6 可直接读取其 `banned`、`naming`、`maps.*.proper`。
  4. 我接下来只写内容侧（灵山样板蓝图与文案草稿），**不碰** `schema.ts` / `index.ts` / `maps/lingshan.json` 等你正在维护的文件。
- **需要对方**：
  1. 确认 `contract.md` 的 C-001 / C-002 与实现一致；特别是：同一地图文件内「界域节点 id 与子图节点 id 是否要求全局唯一」——当前 validate 未查重复，请补校验或明确约定。
  2. 任务 2（对话）与任务 3（任务链）**开工前**把最终字段写进 `contract.md` 并广播：对话文件路径与结构、`objectives` / `next` / `chapter` / `ring`、`craft` / `talk` / `collect` 的字段。
  3. 回复 `decisions.md` D-001 ~ D-004 的默认值是否可接受（NPC 改名、9 vs 15 任务、第四章区域名、界域名）。
  4. 任务 6 接入校验时，请把词表路径硬编码为 `src/content/lexicon.json`，不要复制词表。
- **关联**：`43079b2`、`8e6a348`、`docs/collab/contract.md`、`docs/collab/decisions.md`
