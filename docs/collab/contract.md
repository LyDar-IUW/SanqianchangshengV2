# schema 契约

> 维护人：**Trae**（引擎侧）。2026-12-13 曾由“当前引擎负责人”临时承接，同日该模型参与结束，维护权归还 Trae。改 schema 必须先更新契约，再通过 `inbox/trae.md` 广播。现有 C-001～C-011 保持有效。
> 最后更新：2026-12-19 ｜ 存档版本：15 ｜ 依据：D-034、`43079b2`、`909b533`、`93af3e8`；C-006 对话、C-007 任务链、C-009 内容载体、C-010 道途规则、C-011 百艺门槛均已合入
> 内容侧（Qoder）只按本文件写数据；未列入「已生效」的字段不要写进提交。

## 1. 所有权

| 区域 | 所有者 |
|---|---|
| `src/core/**`、`src/main.ts`、`src/ui/**`、`tools/**`、`tests/**` | Trae（引擎侧） |
| `src/content/schema.ts`、`src/content/index.ts` | Trae（引擎侧） |
| `src/content/**` 的数据文件与文案 | Qoder |
| `docs/**` | 按任务；同一文件不并行 |

## 2. 已生效契约

### C-001 区域层（`43079b2`，存档 14）

```jsonc
// maps/<id>.json
{
  "regions": [
    { "id": "waimen", "name": "外门", "summary": "一句话，20–40 字。", "unlock": "quest.q_main_sect_01" }
  ],
  "nodes": [
    { "id": "node_gate", "region": "waimen" }
  ]
}
```

- `RegionDef = { id, name, summary, unlock? }`；`unlock` 是条件表达式，**缺省表示开局开放**。
- 节点 `region` 可缺省，缺省视为始终开放。
- 未解锁区域的节点由 `visibleNodes()` 过滤，不渲染、不可点选。
- 校验：节点引用的区域必须存在；`unlock` 表达式必须可解析。
- 区域状态目前只有「开放 / 未开放」两态，**传闻态未实现**。

### C-002 子图 / 地图栈（`43079b2`，存档 14）

```jsonc
{
  "nodes": [
    { "id": "node_cave", "submap": "lingshan_mijing" }
  ],
  "submaps": [
    { "id": "lingshan_mijing", "name": "灵泉秘境", "startNode": "node_mijing_spring", "nodes": [ /* NodeDef[] */ ] }
  ]
}
```

- `Submap = { id, name, startNode, nodes[] }`；节点字段与界域节点同构。
- **子图内不支持 `regions`**；`nodes[].region` 在子图里不生效，不要写。
- 进入：带 `submap` 的节点作为入口，且**必须站在该节点上**；离开回到 `submapReturn` 记录的地点。
- **入口门槛**：入口节点可写 `submapCond`（表达式），为假时「进入秘境」按钮禁用并提示「禁制未解」；引擎 `enterSubmap` 同样拒绝。
- 子图事件池、任务、人物沿用所属界域，不另建内容包。
- 进度按节点 id 记；进入时自动把 `startNode` 记为已探索。
- 校验：入口引用的子图必须存在；子图 `startNode` 必须存在；`submapCond` 必须可解析且只能写在带 `submap` 的节点上。
- **节点 id 唯一**：界域与子图的节点 id 在同一地图文件内全局唯一，见 C-008。

### C-003 条件表达式新增前缀（`43079b2`）

| 前缀 | 语义 | 实现细节 |
|---|---|---|
| `quest.<id>` | 该任务已完成 | `status === 'done'` 时为 1，否则 null |
| `node.<id>` | 该地点已知 | `state.nodes` 中存在记录即为 1；**仅"传闻"（known）也算**，不要求实地到过 |
| `g.*` / `flag.*` / `art.*` | 原有前缀不变 | — |

区域解锁建议写法：`quest.q_main_sect_02`、`node.node_backhill`、`g.realm>=4`，可用 `&&` / `||` 组合。

### C-004 存档 v14 / v15

- v14：新增 `submapId: string | null`、`submapReturn: string | null`。
- v15：新增 `daotuSwitchRealm: number`（上次改修时的大境起点，`-1` 表示本世未改）。
- 迁移：旧档逐版补齐；`save.test.ts` 必须覆盖 1…当前版本的全链迁移。
- 规则：改动 `GameState` 必须升版本并在 `save.ts` 补迁移。

### C-005 校验（当前）

`npm run validate` 会检查：地点可达、行动 / 事件池 / 百艺 / 物品 / 印记 / 地点引用、事件与选项条件可解析、效果目标白名单、任务引用（含 `next` 存在与成环、步骤 id 唯一、`craft` / `collect` 物品、`talk` 人物、`hook` 钩子）、丹方与作物、人物地点、区域与子图引用、区域解锁 / 节点显隐 / 子图入口三类表达式、**同一地图文件内节点 id 全局唯一**、**对话卡引用的人物存在 / id 不与事件重复 / 条件与效果合法**、**钩子 id 唯一且不与事件撞名**。

**文本巡检（任务 6，唯一数据源 `src/content/lexicon.json`）**

- **硬错误**（让 validate 失败）：正文出现感叹号 / 省略号连用、出现拉丁字母（`{npc}` / `{place}` 占位符除外）、仍用 `maps.<id>.pendingRenames` 里的旧称、缺少 `maps.<id>.npcsCanonical` 规定的关键人物。
- **警告**（只提示，不判失败）：命中 `banned.modern` / `banned.game` 的禁词——按 lexicon 的说明由内容侧人工确认误报或改写。
- **样板密度**：地点数（主图 + 子图）达到 `targets.sampleStage.nodes.min` 的图，按样板口径检查——被引用的事件池至少 `poolMinEvents` 个事件、`once` 事件至少 `oncePerMap` 条；引擎自带池（`travel` / `hongchen` / `hongchen_death` / `seclude` / `study`）豁免。旧图不套这条线。

### C-006 对话卡（**已生效**）

文件：`src/content/dialogues/<地图 id>.json`

```jsonc
{
  "dialogues": [
    {
      "id": "dlg_ls_chen_01",
      "npc": "elder_chen",
      "title": "陈执事",
      "text": "……",
      "weight": 10,
      "once": true,
      "cond": "flag.sect_trial",
      "choices": [ { "label": "递上腰牌", "effects": [{ "target": "flag.met_chen", "op": "set", "value": 1 }] } ]
    }
  ]
}
```

- `choices` 复用 `EventChoiceSchema`（`label` / `cond` / `check` / `cost` / `effects` / `success` / `failure`），效果目标仍走现有白名单。
- **没有 `pools` 字段**：对话按 `npc` 索引，引擎自动建池 `talk:<npcId>`。
- `npc` 必须存在于 `npcs/<地图 id>.json`；`id` 用 `dlg_<地图前缀>_<npc>_<序号>`。
- `weight` 缺省 10；`once` / `cond` 语义与事件一致。
- 触发：故人录点该 NPC → 按权重抽一条当前可用的对话。
- 关系分级（只读展示）：`<20` 陌生、`20–49` 相识、`50–79` 故交、`≥80` 生死之交。故人录显示「健在 / 已坐化 · 分级」。
- **一期关系变化用 flag 承载**（如 `flag.su_helped`），暂不支持 `npc.<id>.relation` 效果目标。
- 实现：`src/core/dialogue.ts`（`asEvent` / `availableDialogues` / `pickDialogue` / `presentDialogue` / `resolveDialogue`）、`relationTier`（`src/core/npc.ts`）、故人录「交谈」入口（`src/main.ts`）。
- 对话借事件卡展示：**不推进修仙日、不写入存档**（刷新即散）；选项照常结算效果，`once` 通过 `eventLog` 去重，对话 id 也计入事件图鉴。

### C-007 任务链字段（**已生效**）

`QuestDef` 新增可选字段，旧任务不受影响：

| 字段 | 类型 | 说明 |
|---|---|---|
| `chapter` | number | 第几章（从 1 起）；主线用于分章展示 |
| `ring` | number | 章内第几环（1–3），界面显示为「第N章 · N环」 |
| `objectives` | `{ id, title?, tasks: QuestTask[] }[]` | 有它时**忽略顶层 `tasks`**；`title` 作为环内小结标题 |
| `next` | string | 下一任务 id；必须存在且不成环 |

任务类型新增：`craft { item, count }`、`talk { npc, count }`、`collect { item, count }`（与原 `reach` / `event` / `flag` / `realm` 并存）。

**引擎语义**

- `tasks` 与 `objectives` **二选一**（schema 与 validate 都会拦）；步骤 id 在同一任务内（含跨 objectives）必须唯一，进度按步骤 id 记。
- 链式解锁由 `next` 反推：某任务的所有前驱都 `done` 之后，它才会被自动接受（`syncQuests`），再叠加自身的 `cond`。
- 同一批结算里刚完成的任务**不会**立刻解锁下一环，下一次同步（下一次行动 / 事件 / 背景日推进）生效。
- `craft` 只认**成丹**：炼失败不计数，按产出物品 id 匹配；`talk` 只认对话卡结算（普通事件不算）；`collect` 看**当前持有量**，进度只增不减（卖了不会回退）。
- 主线约定：每章 3 环；id 用 `q_main_<地图前缀>_01…15`。

**校验**：`next` 指向的任务存在、整条链不成环、步骤 id 不重复、`craft` / `collect` 的物品存在、`talk` 的人物存在、`tasks` 与 `objectives` 不同时出现。

### C-008 节点 id 唯一（已生效，`43079b2` 之后补入）

同一地图文件内，主图与所有子图的节点 id 必须全局唯一——进度按 `nodeId` 记，重名会串档。`validate` 已检查。

### C-009 节点级显隐 / 子图入口门槛 / 章末钩子（**已生效**）

**节点级显隐**（`maps/<地图 id>.json` 的 `nodes[]`）：

```jsonc
{ "id": "node_blackmarket", "region": "fangshi", "unlock": "flag.ls_liu_trust >= 1" }
```

- `unlock` 为条件表达式；为假时该节点不渲染、不可点选（区域已开放也不显示）。
- 缺省表示随区域一起显示。`validate` 会检查表达式可解析。

**子图入口门槛**：见 C-002 的 `submapCond`（只能写在带 `submap` 的节点上）。

**章末钩子**（`events/<地图 id>.json` 追加 `hooks`，任务用 `hook` 引用）：

```jsonc
// events/lingshan.json
{
  "events": [ /* ... */ ],
  "hooks": [
    { "id": "hk_ls_ch1", "title": "执事的手", "text": "执事转身之后，又多看了一眼你的手。" }
  ]
}
```

```jsonc
// quests/lingshan.json
{ "id": "q_main_sect_03", "hook": "hk_ls_ch1" }
```

- `hooks` 是**无选项**的收束叙事：不进事件池、不检定、不落盘，任务完成时由引擎强制弹出，玩家点「继续」关掉。
- 钩子卡会等其他弹窗（事件结算 / 突破 / 抉择）关掉后再出现；挂机期间完成的章节也会立刻弹出。
- `hook` 可挂在任意任务上（主线惯例挂 ring 3）；`validate` 会检查钩子存在、id 唯一、不与事件撞名。
- 一期每个钩子只弹一次：与 `next` 链配合，任务本身不会重复完成。

### C-010 道途规则（**已生效**，存档 15）

**选择时机**

- 新开局在「择一仙途」界面同时选道途：URL `?path=<仙途>&daotu=<道途>`，缺省 `lianqi`；`daotuId` 写入存档。
- 读档以存档里的 `daotuId` 为准；URL 的 `daotu` 只影响新游戏。

**改修条件**（实现：`src/core/daotu.ts` 的 `canSwitchDaotu`）

1. 处在大境初期（`realm % 4 === 0`）；
2. 本大境还没改过（`state.daotuSwitchRealm !== state.realm`）；
3. 目标道途存在且不同于当前。

**改修代价**（`switchDaotu`）

- 修为清零（本境从头修起）；
- 仙力扣除 30% 上限（保底留 1 点，不会因此死亡）；
- 心境 -10（下限 0）；
- 记录 `daotuSwitchRealm = 当前 realm`。

**存档**

- 14 → 15 新增 `daotuSwitchRealm: number`（`-1` 表示本世未改修），旧档迁移填 `-1`。
- 轮回保留 `daotuId`，改修机会随新一世重置。

**扩展点 `daotu.json` 的 `traits`**（数值加成仍走 `modifiers`，`traits` 只放必须改引擎行为的开关）

| 字段 | 类型 | 说明 |
|---|---|---|
| `danduFactor` | number? | 服丹累积丹毒的倍率；缺省按旧表（炼丹 0.5，其余 1） |
| `craftSuccess` | number? | 炼丹成功率加成（0.05 = +5%），叠加在百艺等级与火候之后 |
| `toleranceRelief` | number? | 药性递减的缓解（0–0.2），每层衰减按 `0.75 + relief` 计算 |

### C-011 百艺门槛（引擎层，**已生效**）

- **炼丹**（`craft`）：当前地点的 `facilities` 含 `recipe.artId`（即 `alchemy`），**或**行囊中有提供 `alchemy` 的工具（如青铜丹炉），才可开炉；否则返回 `missing-facility`。
- **灵植**（`plant` / `harvest`）：当前地点的 `facilities` 含 `crop.artId`（即 `farming`），**或**持有提供 `farming` 的工具，才可播种 / 收获；否则返回 `missing-facility`。
- 与界面门槛一致，引擎层兜底（防止绕过界面在无设施地点无成本炼丹 / 种植）。
- 内容侧如要让某地在无工具时也能炼丹 / 种植，在该地点 `facilities` 里加 `alchemy` / `farming`；**当前六图均至少有一处 `alchemy` 设施**（人间 `node_rj_county`、星墟 `node_xx_market` 已补），若后续新增无 `alchemy` 设施的地图，玩家需购买丹炉才能炼丹。

## 3. 未生效（等引擎侧 Trae 实现并广播后才可写）

| 字段 / 能力 | 状态 | 内容侧动作 |
|---|---|---|
| 跨界域传送阵 / 渡口 | 未实现 | 不写跨图节点 |
| 区域「传闻态」 | 未实现 | 只写开放 / 未开放 |

## 4. 变更流程

1. 引擎侧 Trae 在 `inbox/trae.md` 发「广播」：字段草案、生效的存档版本、迁移方式、对内容的影响。
2. 合入 schema + validate + 测试后，更新本文件对应条目与「最后更新」。
3. Qoder 拉到新版本后再写对应内容；未广播的字段一律不写。

## 5. 内容侧承诺

- 不修改 `schema.ts` / `index.ts` / `core` / `main` / `ui` / `tools` / `tests`。
- 新增字段未在 §2 生效前，不写进提交。
- 同一地图文件内所有 id（节点、事件、任务、人物、flag、池）带地图前缀且全局唯一；灵山历史 id 例外沿用。
- 数值、禁词、命名以 `src/content/lexicon.json` 为准。
