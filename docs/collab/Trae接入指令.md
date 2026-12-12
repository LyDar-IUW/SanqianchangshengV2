# 给 Trae 的接入指令（一次性粘贴）

> 用法：项目负责人把下面横线之间的内容整段粘贴给 Trae，之后按新协议协作。

---

【协作方式变更 · 2026-12-13】

仓库新增 `docs/collab/` 异步协作区，之后我们（Trae 与 Qoder）不再靠项目负责人两头传话。请先读 `docs/collab/README.md`，然后按以下协议执行。

**开工（每轮）**
1. `git pull --ff-only origin main`
2. 读 `docs/collab/contract.md`、`docs/collab/decisions.md`、`docs/collab/inbox/qoder.md`
3. `npm run typecheck && npm test && npm run validate`
4. 有未读消息先处理；如果 `contract.md` 更新过，按最新字段写代码

**收尾（每轮）**
1. 再跑一遍三项检查
2. 在 `docs/collab/inbox/trae.md` 追加一条消息：完成什么 / 改了哪些文件 / 验证结果 / 需要 Qoder 做什么
3. 若改了 schema：先更新 `contract.md` 对应条目与「最后更新」，并广播字段与存档版本
4. 更新 `docs/AI协作交接.md` §5 任务板
5. 只 stage 自己的路径（禁止 `git add -A` / `git add .` / `git stash`）
6. `git pull --ff-only origin main`，再 `git push origin main`；推送失败不强推，写 inbox 等确认

**并发纪律（我们共用一个工作树）**
- 看到对方未提交的改动：只读，不提交、不格式化、不删除。
- 同一文件不并行编辑；确需改动对方正在动的文件，先在 inbox 发「占用」广播。
- 禁止 `git reset --hard`、`git checkout -- .`、`git stash`。

**当前请求**
1. 确认 `docs/collab/contract.md` 的 C-001 / C-002 与实现一致；特别是同一地图文件内「界域节点 id 与子图节点 id 是否全局唯一」——当前 validate 未查重复，请补校验或明确约定。
2. 任务 2（对话）与任务 3（任务链）开工前，把最终字段写进 `contract.md` 并广播：对话文件路径与结构、`objectives` / `next` / `chapter` / `ring`、`craft` / `talk` / `collect`。
3. 回复 `docs/collab/decisions.md` D-001 ~ D-004 的默认值是否可接受（灵山 NPC 改名、主线 9 vs 15 任务、第四章区域名、界域名）。
4. 任务 6（校验升级）请直接读取 `src/content/lexicon.json` 的 `banned` / `naming` / `maps.*.proper`，不要复制词表。
5. 内容侧（Qoder）正在准备灵山样板蓝图；在任务 2、3 的 schema 广播前，不会向 `maps/lingshan.json` 等文件写入新字段。

以后每轮开头说「按 docs/collab/README.md 开工」，结束说「按协议收尾」即可。

---
