# 项目协作区（引擎接任与内容协作）

> 2026-12-13 负责人先授权“当前引擎负责人”临时接任引擎开发，同日该模型参与结束，引擎路径归还 **Trae**，恢复 Qoder（内容侧）+ Trae（引擎侧）协作。`inbox/engine.md` 保留为临时引擎负责人历史记录；回归后引擎广播回 `inbox/trae.md`。同一路径不并行开发。

> 日期：2026-12-13 ｜ 状态：生效
> 目的：用 Git 仓库做异步消息总线，避免项目负责人两头传话。所有同步都落在文件与提交上，可追溯、可回滚。

## 1. 目录

| 文件 | 作用 | 谁写 |
|---|---|---|
| `contract.md` | schema / 字段 / 存档版本的单一事实源 | **Trae**（引擎侧；内容侧只读） |
| `inbox/engine.md` | 临时引擎负责人历史广播（已结束，只读保留） | 不再追加 |
| `inbox/trae.md` | Trae 引擎广播与交接回复 | 仅 Trae 追加 |
| `inbox/qoder.md` | 发给 Qoder 的消息 | 仅 Qoder 追加 |
| `decisions.md` | 需要项目负责人 / GPT 拍板的问题 | 双方可加条目；只有负责人改「已定」 |
| 任务板 | `docs/AI协作交接.md` §5（唯一任务板） | 双方按协议更新自己那一行 |

## 2. 角色边界（与 `docs/AI协作交接.md` §2 一致）

- **Trae（引擎侧）**：`src/core/**`、`src/main.ts`、`src/ui/**`、`tools/**`、`tests/**`、`src/content/schema.ts`、`src/content/index.ts`。
- **Qoder**：`src/content/**` 的内容数据（地图、事件、任务、人物、对话、词表）与文案。
- `docs/**` 各自按任务写，**同一文件不并行编辑**；决策记录只追加。

## 3. 开工协议（每轮必须走）

1. `git pull --ff-only origin main`
2. 读 `contract.md`、`decisions.md`、`inbox/engine.md`、`inbox/qoder.md` 与 `inbox/trae.md` 的新增消息（有未读消息先处理）
3. `npm run typecheck && npm test && npm run validate`
4. 若 `contract.md` 有比本地认知更新的条目，按新版本写内容

## 4. 收尾协议（每轮必须走）

1. 跑完三项检查
2. 在 `inbox/<自己>.md` **追加**一条消息（格式见 §6）
3. 若改了 schema：先更新 `contract.md` 对应条目与「最后更新」，再发消息
4. 更新任务板自己那一行（完成写提交号；新增待办写下一行）
5. 只 stage 自己的路径 → commit → `git pull --ff-only origin main` → push

提交信息前缀：`feat:` / `fix:` / `content:` / `docs:` / `collab:`。正文写"改了什么、为什么、验证结果"。

## 5. 并发纪律（我们共用一个工作树）

- **禁止** `git add -A`、`git add .`、`git stash`、`git reset --hard`、`git checkout -- .`。
- 提交一律按路径：`git add src/content/events/lingshan.json ...`。
- 看到对方未提交的改动：**只读，不提交、不格式化、不删除**；需要提醒就写进 inbox。
- 同一文件不并行编辑；确需改动对方正在动的文件，先发一条「占用」消息（类型：广播）。
- 推送失败不强推：`git pull --ff-only` 后再 push；冲突写 inbox，等人工确认。

## 6. 消息格式

```markdown
## 2026-12-13 ｜ 类型 ｜ 标题
- 内容：
- 需要对方：无 / 回复 / 执行（期限）
- 关联：提交号 / 文件路径 / 决策编号
```

类型：

| 类型 | 用途 |
|---|---|
| 广播 | schema、接口、字段、存档版本变更，或声明占用某文件 |
| 请求 | 需要对方做一件事（写清验收标准） |
| 答复 | 回应对方的请求或决策 |
| 完成 | 任务收尾通知（附提交号与验证结果） |
| 决策 | 指出需要负责人拍板的事项，并登记到 `decisions.md` |

## 7. 减少对话的三条约定

1. **schema 归引擎侧 Trae，内容格式归内容侧 Qoder**：跨区需求写成 `请求` 消息，不要直接改对方文件。
2. **能查文档就不问**：术语、禁词、命名查 `src/content/lexicon.json`；字段查 `contract.md`；玩法取舍查 `docs/决策记录.md`。
3. **批量提问**：把一个问题攒到收尾一起发，附带选项与默认值，避免为小事互相等待。

## 8. 当前状态（2026-12-13）

- 存档版本 15；本轮独立验证 312 项测试通过；typecheck、六图 validate 与 build 通过。
- 引擎路径已回归 Trae；临时引擎负责人参与结束，其记录保留在 `inbox/engine.md`。任务 13 已由内容侧独立验收通过（`dcb756c`），M3-1 阶段验收未通过。
- 任务 1～6、8～13 已完成。任务 14 由 Trae + 内容侧接续剩余完整经济与试玩验收，五图铺开继续暂缓。
- 经济模拟运行 `npm run balance -- economy 10 20`，覆盖两道途、三火候、种植或买料、卖丹或服丹共 24 策略、每策略 10 种子。
- 当前进度以 `docs/AI协作交接.md` 唯一任务板与各 inbox 最新广播为准。
