# schema 契约

> 维护人：**Trae**（引擎侧）。2026-12-13 曾由“当前引擎负责人”临时承接，同日该模型参与结束，维护权归还 Trae。改 schema 必须先更新契约，再通过 `inbox/trae.md` 广播。现有 C-001～C-022 保持有效（C-022 内容写入负责人：WorkBuddy）。
> 最后更新：2027-01-01 ｜ 存档版本：24 ｜ 依据：D-034、D-089~D-092、D-093（HF-8 潮汐 60 日口径）、D-094（第二阶段验收收口）；C-006 对话、C-007 任务链、C-009 内容载体、C-010 道途规则、C-011 百艺门槛、C-012 多回合冲突策略、C-013 炼器/通用工艺、C-014 词条构筑与重铸、C-015 符箓与阵法、C-016 傀儡、C-017 道途扩展框架、C-018 构筑与冲突道具联动、C-019 轮回 meta 与目标阶梯、C-020 本地沙盒循环、C-021 帮助 / 百科与首次提示、C-022 第二阶段探索线索/多幕链与口吻/远航秘境/自律策略/潮汐均已写入 schema 并生效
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
- 进度按节点 id 记；进入时自动把 `startNode` 记为已探索，并把其相邻节点标为已知（与抵达界域地点一致，便于在秘境里继续移动探寻）。
- 校验：入口引用的子图必须存在；子图 `startNode` 必须存在；`submapCond` 必须可解析且只能写在带 `submap` 的节点上。
- **节点 id 唯一**：界域与子图的节点 id 在同一地图文件内全局唯一，见 C-008。

### C-003 条件表达式新增前缀（`43079b2`）

| 前缀 | 语义 | 实现细节 |
|---|---|---|
| `quest.<id>` | 该任务已完成 | `status === 'done'` 时为 1，否则 null |
| `node.<id>` | 该地点已知 | `state.nodes` 中存在记录即为 1；**仅"传闻"（known）也算**，不要求实地到过 |
| `g.*` / `flag.*` / `art.*` | 原有前缀不变 | — |

区域解锁建议写法：`quest.q_main_sect_02`、`node.node_backhill`、`g.realm>=4`，可用 `&&` / `||` 组合。

### C-004 存档 v14 / v15 / v16 / v17 / v18 / v19 / v20 / v21 / v22 / v23

- v14：新增 `submapId: string | null`、`submapReturn: string | null`。
- v15：新增 `daotuSwitchRealm: number`（上次改修时的大境起点，`-1` 表示本世未改）。
- v16：`pendingEvent` 新增 `conflict: { round, enemyHp, intentIndex, used: number[] } | null`（多回合冲突进行中的回合状态；非冲突与旧档为 `null`）。
- v17：新增 `formations: Record<nodeId, { defId: string; expiresDay: number }>`（C-015 阵法；旧档 16→17 迁移补 `{}`；轮回重置为空）。
- v18：新增 `puppets: Record<nodeId, { item, sinceDay, workedDays, cycleProgress, buffer }>`（C-016 傀儡；旧档 17→18 迁移补 `{}`；轮回清空）。
- v19：新增 `bonded: { uid: string; nurture: number } | null`（C-017 本命法器；旧档 18→19 迁移补 `null`；轮回清空）。
- v20：`equipment` 扩为 `{ weapon: string | null; artifact: string | null }`（C-018 法宝槽；旧档 19→20 迁移补 `artifact: null`）；`pendingEvent.conflict` 允许 `cooldowns?: Record<string, number>`（C-018 冲突冷却，键 → 可再次使用的回合号；旧档补 `{}`）。
- v21：新增 `legacy: number`（轮回道韵，跨世保留）、`legacyRanks: Record<string, number>`（已购传承阶数，跨世保留）、`achievements: Record<string, number>`（已解锁目标 id → 解锁日，跨世保留）；旧档 20→21 迁移补 `0 / {} / {}`。
- v22：新增 `localRenown: Record<string, number>`（地方声望：阵营 id → 数值）、`commissions: Record<string, { status, progress, acceptedDay, readyDay?, completedCount }>`（地方委托记录）、`localIncidents: Record<string, number>`（地方事件循环 id → 最近触发日）；旧档 21→22 迁移补 `{} / {} / {}`；轮回转世后随新世清零。
- v23：新增 `tipsSeen: string[]`（已读首次提示 id，C-021）；旧档 22→23 迁移补 `[]`；轮回转世跨世保留（不重复打扰）。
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
- **兜底寒暄**：人物当前没有可用对话卡时（条件未满足、`once` 用尽或本来没有对话），`openDialogue` 会构造一张不写入世界对话表的寒暄卡（`dlg_fallback_<npcId>`，唯一选项「告辞」），保证 `talk` 类任务可完成、不会卡死；不影响 `availableDialogues` 抽取与图鉴分母。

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
- 同一批结算里刚完成的任务**不会**立刻解锁下一环，下一次同步（下一次行动 / 事件 / 背景日推进）生效；**界面**在任务完成时会立刻再做一次同步，让刚解锁的下一环即时显示（核心 `syncQuests` 单次语义不变）。
- **事件类任务优先触发**（`src/core/sim.ts` 的 `questEventTarget`）：活动任务有未完成的 `event` 步骤、目标事件在当前事件池（`pools` 交集）、且满足 `cond` / `once` / 冷却（`isEventAvailable`）时，`advance` 在每日步进后**直接触发该事件**，不耗随机、也不被 `minGap` 拦住（`eventChance = 0` 与离线补算 `allowEvents = false` 不触发）。内容侧注意：目标事件的 `pools` 必须覆盖任务目标地点（或该地点行动）的 `eventPools`，否则到点也触发不了；主线目标事件不要设 `cooldown` / `once` 把自己挡住（或保证任务达成前不会触发过）。
- **任务指引**：界面按步骤类型给出目标地点 / 人物（`src/core/guidance.ts` 的 `questTaskGuidance`，如 `reach` 指向节点、`talk` 指向人物所在地、`event` 按 `pools` 找触发地点（同时扫描秘境子图；玩家在秘境时指向当前秘境节点，目标只在秘境而玩家在主图时指向秘境入口）、`craft` 找设施地点、`collect` 找货架地点），地图用金环标出首个目标；任务文案里点到地点名（如「到杂役院领差事」「在后山遭遇试炼妖兽」）会优先匹配该地点；`event` 无专门行动池时以地点首个行动作示例（如「在此地执行『采集』触发」）。
- `reach` 抵达目标地点或同步时**已身处目标地点**都算完成（例如星墟 q06 在墟市炼丹后，q07「到墟市看行情」随同步自动完成，不必离开再回来）；`craft` 只认**成丹**：炼失败不计数，按产出物品 id 匹配；`talk` 只认对话卡结算（普通事件不算）；`collect` 看**当前持有量**，进度只增不减（卖了不会回退）。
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

**扩展点 `daotu.json` 的 `traits`**（数值加成仍走 `modifiers`，`traits` 只放必须改引擎行为的开关；C-017 另增 `forgeSuccess` / `reforgeDiscount` / `techniqueCap` / `spellCap` / `crossLifeInsight` / `bondedArtifact`，见 C-017）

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
- **炼器与其他工艺同理**（C-013）：地点 `facilities` 含该百艺 id，或行囊持有 `grants` 为该百艺 id 的工具；`craft` 已通用化，不再只认 `alchemy`。

### C-012 多回合冲突策略（**已生效**，存档 16）

仅用于 `kind: "conflict"` 的事件。**不带 `enemy` 的旧冲突（单次检定）完全保持原行为**，旧冲突可只补 `risk` 风险标签。

**事件级追加字段（可选，成组使用）**

| 字段 | 类型 | 说明 |
|---|---|---|
| `enemy` | `{ name, hp, intents[] }` | 多回合冲突的敌方；写了它即进入多回合模式 |
| `rounds` | 整数 1–5，缺省 3 | 最大回合数；只能与 `enemy` 同用 |
| `victory` | Effect[] | 敌方气血归零时额外结算的胜利效果（旗标 / 奖励写这里） |
| `timeout` | Effect[] | 回合用尽且未分胜负时额外结算的效果；只能与 `enemy` 同用 |

`enemy`：

- `name`：敌名（仅展示）；`hp`：1–99 初始气血，打空即胜利。
- `intents`：至少 1 条，按数组顺序**循环**；每回合一条：
  - `label`：意图名；`text`：展示给玩家的意图描述；
  - `threat`：`low` / `mid` / `high`（缺省 `mid`）；
  - `effects`：Effect[]（缺省 `[]`），意图结算时对玩家施加的效果；可为空（如蓄势）。
  - 需要「蓄势 → 下回合重击」时用至少 3 条意图循环，如 `[扑击, 蓄势, 重击]`；界面会显示当前意图与下一回合预告。

**策略（`EventChoice`）追加字段（均可选）**

| 字段 | 类型 | 说明 |
|---|---|---|
| `risk` | `low` / `mid` / `high` | 风险标签，任何事件可用，供事前预警与界面提示 |
| `retreat` | boolean | 主动撤退：结算完本选项后立即结束冲突（敌人不行动、不结算 `timeout`）；仅多回合冲突可用 |
| `once` | boolean | 整场冲突只能使用一次，用过即从选项里消失；仅多回合冲突可用 |
| `skipEnemy` | boolean | 本回合跳过敌方意图结算；回合仍推进、当前意图不轮换；仅多回合冲突可用 |
| `enemyDamage` | `{ success?: int, failure?: int }` | 本回合对敌伤害；有 `check` 时按成败取，无 `check` 时取 `success`（均为非负整数）；仅多回合冲突可用 |

**回合流程**（实现：`src/core/conflict.ts`）

1. 玩家选策略：依次结算 `cost` → 检定 / 效果（`check` 走 `success` / `failure`，否则走 `effects`）→ 按 `enemyDamage` 扣敌方气血。
2. 敌方气血 ≤ 0 → 结算 `victory`，冲突结束（`win`）。
3. 否则若 `retreat` → 冲突结束（`retreat`）。
4. 否则若未 `skipEnemy` → 结算当前意图 `effects`；若玩家仙力 ≤ 0，冲突结束（`down`，死亡流程接管）。
5. 若已到 `rounds` → 结算 `timeout`，冲突结束（`timeout`）。
6. 否则进入下一回合：回合 +1；未 `skipEnemy` 时意图下标 +1（循环）；`once` 选项记入已用。

**退出与信号**

- 只有**结束的那一回合**写入 `eventLog[eventId] = day`、推进事件原本的 `remainingDays`，并派发 `event` 任务信号（含 `win / retreat / timeout / down`）。中间回合不写 `eventLog`、不推进剩余天数、不派发 `event` 任务信号（避免主线提前完成）。
- 主线不可失败口径不变：撤退同样会完成 `event` 类任务；需要「仅胜利才给奖励 / 旗标」时把效果写进 `victory`。
- 冲突进行中存档会保存 `pendingEvent.conflict`（回合、敌方气血、意图下标、已用 `once` 下标），刷新或读档后从当前回合继续。

**事前预警**

- `EventView` 增加 `conflict`（`enemyName / hp / maxHp / round / rounds / intent { label, text, threat, lethal } / nextIntent`）；选项增加 `risk`、`retreat`、`lethal`、`enemyDamage`。
- 界面展示敌方名、气血、回合数、当前意图与下一回合预告、威胁标签；选项展示风险标签、伤敌数值与撤退标注。
- `lethal` 为 `none / possible / certain`：按 `scale: max` 与境界衰减估算某选项代价 + 失败分支、或当前意图的最坏仙力损失；可能把仙力打到 0 时显示「可能致命 / 致命」。引擎**不强制免死**；内容侧伤害仍控制在 `scale: max` 0.15–0.35。
- `resolvePending` 返回值增加 `conflict` 摘要（`outcome / round / rounds / enemyName / enemyHp / enemyMaxHp / damage / intentLabel / intentThreat`）。

**校验（`validate` 已接入）**

- `enemy` 只能写在 `kind: "conflict"`；`rounds / victory / timeout` 必须与 `enemy` 同用；`retreat / once / skipEnemy / enemyDamage` 不能写在无 `enemy` 的事件上。
- 多回合冲突必须至少有一个 `retreat: true` 选项，且其中至少一个**无 `cond`**（保证退路）；必须至少有一个选项的 `enemyDamage.success` 或 `.failure` > 0（保证可胜）。
- 意图效果、`victory`、`timeout` 走现有效果目标白名单，并计入 `collect` 任务的获取渠道。

**示例（灵山样板）**

```jsonc
{
  "id": "cf_ls_trial_beast",
  "kind": "conflict",
  "title": "后山妖兽",
  "pools": ["wild_encounter", "neimen_daily"],
  "weight": 6,
  "cooldown": 240,
  "text": "……",
  "enemy": {
    "name": "青背山魈",
    "hp": 6,
    "intents": [
      { "label": "扑击", "text": "它伏低身子扑来。", "threat": "mid", "effects": [{ "target": "g.attrs.xianli", "op": "sub", "scale": "max", "value": { "min": 0.12, "max": 0.2 } }] },
      { "label": "蓄势", "text": "它伏在原地，肩背鼓起。", "threat": "low", "effects": [] },
      { "label": "重击", "text": "它从石后猛地撞出。", "threat": "high", "effects": [{ "target": "g.attrs.xianli", "op": "sub", "scale": "max", "value": { "min": 0.2, "max": 0.3 } }] }
    ]
  },
  "rounds": 5,
  "victory": [{ "target": "flag.ls_beast_slain", "op": "set", "value": 1 }],
  "timeout": [{ "target": "g.attrs.xinjing", "op": "sub", "value": 1 }],
  "choices": [
    { "label": "提剑直取", "check": { "attr": "qili", "dc": 55 }, "risk": "mid", "enemyDamage": { "success": 2, "failure": 0 }, "failure": [{ "target": "g.attrs.xianli", "op": "sub", "scale": "max", "value": { "min": 0.25, "max": 0.35 } }] },
    { "label": "撒丹粉迷目", "cond": "g.daotu == \"dandu\" || art.alchemy >= 2", "risk": "low", "once": true, "skipEnemy": true, "enemyDamage": { "success": 3 } },
    { "label": "退到路口", "retreat": true, "risk": "low", "effects": [{ "target": "g.attrs.xinjing", "op": "sub", "value": 1 }] }
  ]
}
```

### C-013 炼器 / 通用工艺（**已生效**，存档仍为 16）

不新增存档结构；把既有「设施或工具 + 配方 + 火候 + 品质 / 词条」通道从炼丹扩展为任何百艺（首批落地对象：**炼器** `forging`）。

**新增 / 变化字段**

| 位置 | 字段 | 说明 |
|---|---|---|
| `items.json` | `grants: "forging"` | `ToolGrantSchema` 现允许 `alchemy` / `farming` / `forging`；持有 `grants:"forging"` 的工具可在任意地点锻造。`validate` 新增：`grants` 必须指向已存在的百艺 id |
| `arts.json` | `{ id: "forging", name: "炼器", description, maxLevel }` | 内容侧新增百艺定义（建议 id `forging`、`name`「炼器」；界面标题取 `name`） |
| `recipes.json` | `artId: "forging"` | 沿用现有 `RecipeDef`：`{ id, name, artId, output, inputs, days, qili, baseSuccess }`；`output` 可为仙器 `weapon`（推荐）、`tool`、`material` |
| 地图节点 | `facilities: ["forging", ...]` | 有该设施的地点可锻造；`validate` 继续要求设施 id 是已存在百艺 |

**引擎规则**

- 配方按 `artId` 归入 `arts` 中的百艺；节点面板按 `world.arts` 顺序为每个「有配方且已满足设施 / 工具门槛」的百艺渲染区块（标题 = 百艺 `name`），每个百艺独立记忆火候（界面状态，不入存档）。
- 成功率（`craftChance`）：`baseSuccess + (artLevel - 1) * 0.04 + collectModifiers.yield + HEAT_EFFECT[heat].success + craftSuccess`，夹在 5%–95%。**`craftSuccess` 道途专属加成只在 `artId === "alchemy"` 时生效**（炼丹道途不跨百艺加锻造成功率）；通用 `yield` 修正继续对所有工艺与灵植生效。
- 火候三档同样作用于炼器：文火成功率 +8% / 品质 -6%；中火持平；武火成功率 -8% / 品质 +12%。**武火丹毒只在 `artId === "alchemy"` 时累积**，炼器不积丹毒。
- 产出：成功按 `output` 物品生成实例并走现有品质 / 词条规则（武器品质受境界上限；中品起有词条；品质上限见 `qualityCap`）；失败消耗材料与气力、不产出；成功 +12 / 失败 +6 百艺经验，升级阈值同现有百艺。`craft` 任务按产出物品 id 计数（成器才推）。
- 锻造出的仙器可正常装备并计入 `equipModifiers` + 词条修正；同款物品可反复锻造，不存在单一实例绑定。

**内容侧（Qoder）落地清单（灵山样板）**

- `arts.json` 追加炼器定义；`items.json` 追加至少 1 个 `grants:"forging"` 工具（如百炼锤）、1–2 种锻造材料（如玄铁）、1–2 件可锻仙器（含 `equipModifiers`，与坊市既有仙器形成差异）；`recipes.json` 追加 2–3 条 `artId:"forging"` 配方（材料 × 数量、耗日、气力、成功率自定，建议与既有丹药节奏对齐）。
- 地图：至少 1 个地点 `facilities` 加 `"forging"`（设施名与位置由内容侧选，如坊市铁铺 / 丹房旁）；工具与材料在货架或采集 / 事件里有来源；产出仙器能通过装备形成成长收益。
- 需保证闭环：入口（设施或工具）/ 材料来源 / 行动消耗 / 产出装备路径 / 失败消耗 / 百艺成长；材料与工具价格不破坏既有防套利（买入再卖出必亏）。
- 暂不新增「炼器道途」（器魂 / 仙法无上限）与符箓、阵法；它们按 D-048 优先级排后续批次。

**示例**

```jsonc
// arts.json
{ "id": "forging", "name": "炼器", "description": "以灵矿入炉，火候与图纸决定器成。等级越高，成功率与品质越高。", "maxLevel": 10 }

// items.json
{ "id": "item_iron_ore", "name": "玄铁", "kind": "material", "description": "……", "useEffects": [], "equipModifiers": [] }
{ "id": "item_forging_hammer", "name": "百炼锤", "kind": "tool", "description": "……", "useEffects": [], "equipModifiers": [], "grants": "forging" }
{ "id": "item_iron_sword", "name": "青锋剑", "kind": "weapon", "description": "……", "useEffects": [], "equipModifiers": [{ "target": "cultivation", "value": 0.08 }] }

// recipes.json
{ "id": "rc_iron_sword", "name": "青锋剑", "artId": "forging", "output": "item_iron_sword", "inputs": [{ "itemId": "item_iron_ore", "count": 2 }], "days": 4, "qili": 3, "baseSuccess": 0.65 }
```

### C-014 词条构筑与重铸（**已生效**，存档仍为 16）

不新增内容字段 / 存档字段；在既有 `affixes.json` 与四类修正器（`cultivation` / `breakthrough` / `recovery` / `yield`）上补齐「构筑向词条 + 重铸」通道。

**内容侧可写规则**

- `affixes.json` 的 `modifiers` 允许**负值**，用于写取舍型词条（同一 tier 同时给正负修正，如 `cultivation +0.12 / breakthrough -0.03`）；引擎在 `collectModifiers` 中原样累加。
- 词条仍只作用于仙器（`only: ["weapon"]`）；工具 / 丹药 / 材料不带词条（D-017）。工具词条通道本轮不做，留待符箓 / 阵法批次评估。
- 前缀 / 后缀槽位与同组互斥规则不变（品质槽位 0-0 / 1-0 / 1-1 / 2-1 / 2-2）；建议同一流派组用同一 `group`（如聚灵与贪功同组 `cultivation`、稳固与守拙同组 `breakthrough`），由抽取权重与玩家重铸选择形成构筑取舍。
- 词条无需新字段、无需写重铸配置。

**重铸（引擎实现：`src/core/reforge.ts` + 炼器区块 UI）**

- 对象：行囊中的仙器（`kind: "weapon"`），且品质总槽位 > 0（**中品起**；下品无可重铸槽位）。
- 门槛：与 C-011 / C-013 一致——当前地点 `facilities` 含 `forging`，或行囊持有 `grants: "forging"` 的工具；否则返回 `missing-facility`。
- 方式：
  - **全部重铸**：按品质槽位上限重抽所有词条（同组互斥、前缀 / 后缀上限不变）。
  - **封印一条、重铸其余**：保留指定现有一条词条的 `id` 与 `tier`，其所属互斥组继续占用，其余槽位重抽；至少需 2 个槽位才可封印（仅 1 槽的中品只能全部重铸）。
- 费用（引擎常量，界面明示）：

| 品质 | 总槽位 | 全部重铸（灵石 / 气力 / 日） | 封印一条重铸其余 |
|---|---|---|---|
| 下品 | 0 | 不可重铸 | 不可重铸 |
| 中品 | 1 | 18 / 3 / 2 | 不可封印（无其余槽位） |
| 上品 | 2 | 26 / 4 / 3 | 18 / 3 / 2 |
| 极品 | 3 | 34 / 5 / 4 | 26 / 4 / 3 |
| 仙品 | 4 | 42 / 6 / 5 | 34 / 5 / 4 |

  公式：`重铸槽数 = 品质总槽位 - (封印 ? 1 : 0)`；`灵石 = 10 + 8 × 重铸槽数`、`气力 = 2 + 重铸槽数`、`日 = 1 + 重铸槽数`。
- 结算：校验失败（找不到 / 非仙器 / 无槽位 / 无设施 / 资源不足 / 非法封印）**不消耗任何资源**；成功必定重抽（无失败概率），扣除灵石与气力、推进对应修仙日、保留实例 `uid / defId / quality`，新出现的词条登记进图鉴。
- 界面：「行囊」每条仙器以 `词条名·N阶（修正明细）` 展示（负值显示为 `-X%`）；炼器区块下方出现「重铸」区，列出可重铸仙器、当前词条、全部重铸与逐条封印按钮及费用预览，资源不足时按钮禁用。

**校验 / 测试**：`validate` 无需新增字段；`tests/reforge.test.ts` 覆盖费用、门槛、非法输入、全部重铸、封印保留、组互斥、负修正累加、确定性与存档往返；`tests/affix-content.test.ts` 覆盖灵山 7 条词条的四类修正器、取舍与组互斥、随机抽取与重铸封印。

### C-015 符箓与阵法（**已生效**，存档 17）

**新增字段 / 类型**

| 位置 | 变化 | 说明 |
|---|---|---|
| `items.json` | `kind: "talisman"` | 符箓：一次性消耗品，`useEffects` 必填且非空；行囊按钮为「使用」，用后即焚 |
| `items.json` | `kind: "formation"` + `formation: { days, modifiers }` | 阵盘：`days` 正整数、`modifiers` 非空（复用四类修正器，允许负值）；仅阵盘可写 `formation`，其他 kind 写了会 validate 报错 |
| `items.json` | `grants: "talisman"` / `"formation"` | `ToolGrantSchema` 额外允许这两个值；工具 `grants` 仍须指向已存在百艺 |
| `arts.json` | `talisman`（符箓）/ `formation`（阵法） | 建议 id 用这两个；`name` 自定（界面分组标题取 `name`） |
| 效果目标 | `g.dandu` | 新目标：调整丹毒，范围 0–100（允许 `add / sub / set / mul`，`scale: "max"` 按 100 计）；`validate` 白名单与界面读取已同步 |
| 存档 | `formations` | 存档版本 17；旧档 16→17 迁移补 `{}`；轮回重置为空 |

**符箓规则**

- 制作：沿用 `recipes.json`，`artId: "talisman"`；设施门槛 / 工具门槛、火候、成功率、失败消耗、百艺经验与 C-011 / C-013 完全一致（`craftSuccess` 道途加成仍仅炼丹；武火丹毒仅炼丹）。
- 使用：在行囊点「使用」立即结算 `useEffects`，效果按品质倍率 `1–5` 放大；**不积丹毒、不推进药性递减、不写 `pillStreak`**；用后移除一张。`g.dandu` 可在符箓或丹药效果里清毒。
- 符箓与丹药的区别在于数据定位（符箓可清丹毒 / 改心境 / 做即时功能），引擎不限制其效果类型，但 `useEffects` 必须非空。

**阵法规则**

- 制作：沿用 `recipes.json`，`artId: "formation"`，产出 `kind: "formation"` 的阵盘；门槛同 C-011 / C-013。
- 布置（`src/core/formations.ts`）：在任意地点从节点面板「**布阵**」区选择阵盘布置（配方区块仍叫「阵法」，布置区改名「布阵」以免重名），消耗该阵盘；阵法从当日起持续 `formation.days` 天，写 `formations[所在地点] = { defId, expiresDay }`。同一地点只保留一座，后布置覆盖旧阵（提示被替换）。布置本身不耗灵石 / 气力 / 天数，也没有失败率。
- 生效：仅在**玩家所在地点**且 `day < expiresDay` 时把 `formation.modifiers` 计入 `collectModifiers`（影响修炼、突破、恢复、百艺产出）；离开该地点不生效，期限内回来仍生效；到期自动失效（允许旧记录留在 `formations` 里，界面与结算只认未到期的）。
- 界面：节点面板出现「布阵」区（有生效阵法或有可布置阵盘时），显示当前阵法与剩余天数、阵盘按钮（`布置` / `替换为`，示持续天数与修正明细）；属性面板有「阵法」行显示所在地点生效阵法。行囊阵盘不可「使用」，只能在节点面板布置。
- 出售基价：符箓 10、阵盘 20（按品质 × 50% 系数结算，见 `shop.ts`）；如需定价请写入货架，防套利规则不变。

**校验**：`validate` 新增 `g.dandu` 目标、阵盘必须有 `formation`（非阵盘不得有）、符箓 `useEffects` 非空、工具 `grants` 引用百艺（C-013 已有）。

**内容侧（Qoder）灵山样板清单**

1. `arts.json` 加 `{ "id": "talisman", "name": "符箓", ... }`、`{ "id": "formation", "name": "阵法", ... }`。
2. 符箓：1–2 张符（如净心符 `g.dandu sub` / 聚气符等），配 1–2 条 `artId: "talisman"` 配方与材料来源；至少一个 `talisman` 设施或 `grants:"talisman"` 工具。
3. 阵法：1–2 枚阵盘（如聚灵阵 cultivation、养灵阵 yield / 固本阵 recovery 等，带 `days` 与 1–2 条修正），配 `artId: "formation"` 配方与来源；至少一个 `formation` 设施或 `grants:"formation"` 工具。
4. 两者都要闭环：入口（设施 / 工具 / 配方）、材料来源、消耗、产出用途、失败消耗、成长收益；材料 / 工具上架后仍需满足买入再卖出必亏。
5. **傀儡不做**：待符箓 / 阵法联合验收后再单独广播傀儡字段。

**示例**

```jsonc
// items.json（符箓）
{
  "id": "item_clearmind_talisman", "name": "净心符", "kind": "talisman",
  "description": "……", "equipModifiers": [],
  "useEffects": [{ "target": "g.dandu", "op": "sub", "value": 8 }]
}
// items.json（阵盘）
{
  "id": "item_gather_array", "name": "聚灵阵盘", "kind": "formation",
  "description": "……", "useEffects": [], "equipModifiers": [],
  "formation": { "days": 30, "modifiers": [{ "target": "cultivation", "value": 0.15 }] }
}
// recipes.json
{ "id": "rc_clearmind_talisman", "name": "净心符", "artId": "talisman", "output": "item_clearmind_talisman",
  "inputs": [{ "itemId": "item_qi_grass", "count": 1 }], "days": 1, "qili": 1, "baseSuccess": 0.7 }
```

### C-016 傀儡（**已生效**，存档 18）

**物品定义（`items.json`）**

- `ItemKindSchema` 新增 `"puppet"`；`ItemDef` 新增可选 `puppet` 配置，**仅 `kind:"puppet"` 可写且必须有**（validate 强制），其他 kind 写了报错。
- 傀儡由**炼器**产出：`recipes.json` 配方 `artId:"forging"`、`output` 为傀儡 item（可把阵盘 / 符箓写进 `inputs` 作核心，如 `item_gather_array` / `item_clearmind_talisman`）；设施 / 工具门槛、火候、失败消耗、百艺经验沿用 C-011 / C-013。傀儡品质仅为炼器成色展示，**不影响产出速率 / 产量**；词条不作用于傀儡（D-017 只作用仙器）。

```jsonc
// items.json
{
  "id": "item_field_puppet",
  "name": "守田傀",
  "kind": "puppet",
  "description": "……",
  "useEffects": [],
  "equipModifiers": [],
  "puppet": {
    "allowedNodes": ["node_field"],          // 可派驻节点 id，至少 1 项；validate 检查节点存在于六图任一地图（items.json 共享）
    "cycleDays": 7,                          // 每轮工作天数，整数 1–60
    "maxDays": 60,                           // 单次派驻最多工作天数，整数 1–365，且 >= cycleDays
    "requiresFormation": true,               // 可选，缺省 false；为 true 时派驻节点必须有未到期阵法才工作
    "upkeep": {                              // 可选，缺省无消耗；每轮开始时扣
      "lingshi": 2,                          // 可选，非负整数
      "items": [{ "itemId": "item_calm_talisman", "count": 1 }] // 可选，物品与数量；用符箓 / 灵草等充能
    },
    "outputs": [{ "itemId": "item_qi_grass", "count": 2 }] // 至少 1 项；每完整轮次末进缓冲
  }
}
```

**派驻 / 召回规则（引擎：`src/core/puppets.ts`）**

- 常量：全局最多 **2** 只傀儡同时派驻（`MAX_PUPPETS = 2`）；同一节点最多 **1** 只。
- **派驻**：仅行囊中 `kind:"puppet"` 且带 `puppet` 的物品；玩家当前 `location` 必须在该傀儡 `allowedNodes` 内；该节点无派驻傀儡；全局派驻数 < 2。成功则把傀儡实例从行囊移入 `state.puppets[location]`（保留原 `uid / quality`），不耗灵石 / 气力 / 天数，无失败率。失败原因：找不到 / 非傀儡 / 定义缺失 / 不在允许节点 / 该地已有傀儡 / 已达派驻上限。
- **召回**：任意时间任意地点可召回任意节点上的傀儡；移出记录、**原样返还傀儡实例**、把缓冲产出按 `outputs` 发放为**下品（无词条）**实例入行囊；不耗资源。已停工（满期 / 缺阵 / 缺供养）的傀儡保留缓冲，直到召回。

**逐日结算（与在线 / 离线统一）**

- 存档新增 `state.puppets: Record<nodeId, PuppetRecord>`（**存档 18**；17→18 迁移补 `{}`；轮回清空）：
  `PuppetRecord = { item: ItemInstance, sinceDay: number, workedDays: number, cycleProgress: number, buffer: Record<itemId, number> }`。
- 每个修仙日推进时（`advance` 与 `advanceBackground` 共用同一逐日结算，日号 +1 后处理）对每只派驻傀儡按顺序判断：
  1. `workedDays >= maxDays`：**已满期停工**（不耗不出，保留记录与缓冲，等待召回）。
  2. `requiresFormation === true` 且该节点没有生效阵法（`formations[nodeId]?.expiresDay > day` 为假）：**缺阵停工**（不耗不出；补布阵后次日自动恢复）。
  3. 若 `cycleProgress === 0`：尝试扣除 `upkeep`（全局灵石与行囊物品）；不足则**给养不足停工**（不耗不出，补足后次日继续）；足够则先扣。
  4. 工作一天：`cycleProgress += 1`、`workedDays += 1`；若 `cycleProgress >= cycleDays`，把各 `outputs` 累加进 `buffer`（`buffer[itemId] += count`），`cycleProgress = 0`。
- 只结算**完整周期**；`maxDays` 到点后的未满周期进度不产出（内容侧建议 `maxDays` 取 `cycleDays` 的整数倍）。
- **无随机事件、无决策弹窗、不消耗 RNG**：首版傀儡不会触发事件 / 战斗 / 对话；在线与离线（后台补算）逐日结果完全一致，离线最多累计到 `maxDays` 个工作日的产出，不打断挂机。未来若加随机风险必须使用独立 RNG 流并复用同一逐日结算。

**界面**

- 节点面板「傀儡」区（当前节点在任一傀儡 `allowedNodes` 内，或该节点已有派驻时）：显示当前派驻状态（工作中 / 缺阵停工 / 给养不足 / 已满期待召回）、周期进度与缓冲；列出可派驻傀儡与「派驻」按钮（显示周期 / 上限 / 供养 / 产出 / 是否需阵法；不满足条件禁用）。
- 属性面板「傀儡」区（有派驻时）：列出全部派驻记录（节点名、状态、已工作 / 上限、周期进度、缓冲产出、「召回」按钮），任意地点可召回。
- 地图首版不加傀儡徽标。

**校验**：`kind:"puppet"` 必须带合法 `puppet`、非傀儡不得带；`allowedNodes` 非空、不重复且节点存在于**六图任一已实现地图**（items.json 六图共享，校验取全部地图节点并集；运行时仍只允许当前地点在 `allowedNodes` 内的派驻，其他图玩家不会越图派驻）；`cycleDays 1–60`、`maxDays 1–365` 且 `maxDays >= cycleDays`；`outputs` 非空且物品存在；`upkeep.items` 物品存在；`upkeep.lingshi >= 0`。出售基价补 `puppet: 30`；样板傀儡不上架。

**内容侧（Qoder）样板落地清单**

1. 不新增百艺；炼器配方 1–2 条（如「守田傀」「采药傀」），`inputs` 复用玄铁 / 凝气草，并至少一条把阵盘或符箓作为核心（体现炼器 + 阵法 + 符箓联动）。
2. 傀儡 1–2 只（仅灵山）：
   - 守田傀：`allowedNodes: ["node_field"]`、`requiresFormation: true`（必须先布阵才工作）、`cycleDays: 7`、`maxDays: 70`、`upkeep` 可耗灵石或符箓、`outputs` 凝气草（不超过手动一轮收益）。
   - 采药傀：`allowedNodes: ["node_herb"]`（或再加 `node_backhill`）、`cycleDays: 10`、`maxDays: 60`、`upkeep` 用符箓 / 灵石、`outputs` 凝气草 / 玄铁（周期产量低于手动采集）。
3. 产出与供养需形成取舍：离线挂机有上限、需补符 / 灵石、依赖阵法；不上架卖钱防套利；validate 零警告后回执。

**实现与验证**：`src/core/puppets.ts`（派驻 / 召回 / 状态 / 逐日结算）、`src/core/sim.ts`（`advance` 逐日接入，在线与离线共用）、存档 18 与 17→18 迁移、`tools/validate.ts`（kind 与配置双向约束 / 节点与物品引用 / `maxDays >= cycleDays`）、`src/main.ts`（节点面板「傀儡」区、属性面板「傀儡」区与召回）、`src/core/shop.ts`（基价 `puppet: 30`）；`tests/puppets.test.ts` 9 项 + `tests/save.test.ts` v17 迁移 1 项；全量 **400 项测试（41 文件）**、validate 零错误零警告、build 通过。

### C-017 道途扩展框架与两条新道途字段（**已生效**，存档 19）

**原则**：道途按 `daotu.json` 数据驱动，不硬编码 id；开局选择、改修条件与代价、轮回保留沿用 C-010。新增道途只需在 `daotu.json` 追加定义，引擎统一按 `modifiers` 与 `traits` 读取。存档 19 先冻结 `bonded` 字段；本命法器的完整引擎交互随 Task 8 落地（届时只补实现，不再改字段口径）。

**`traits` 扩展（均在 `daotu.json` 的 `traits` 内，缺省不变）**

| 字段 | 类型 | 说明 |
|---|---|---|
| `forgeSuccess` | number?（-0.5–0.5） | 炼器成功率加成；只在 `recipe.artId === "forging"` 时叠加（与只作用炼丹的 `craftSuccess` 分开） |
| `reforgeDiscount` | number?（0–0.5） | 重铸折扣：`灵石 = max(1, round(原值 × (1 - d)))`、`气力 = max(1, round(原值 × (1 - d)))`，`日` 不变 |
| `techniqueCap` | `1–20` 或 `"unlimited"`? | 同时修习功法上限；缺省 4 门；数字直接作为上限，`"unlimited"` 解除上限 |
| `spellCap` | `1–20` 或 `"unlimited"`? | 预留：仙法 / 法术槽上限（后续仙法系统启用；当前只入库校验，不改变行为） |
| `crossLifeInsight` | boolean? | 轮回时保留已学功法（`state.techniques` 原样带入新世）；仅当前道途带此字段时生效（Task 8 起） |
| `bondedArtifact` | boolean? | 开启「本命法器」通道（见下；Task 8 起已启用） |

**本命法器通道（`bondedArtifact: true` 的道途可用；存档 19 新增 `bonded`）**

- 存档：`bonded: { uid: string; nurture: number } | null`（18→19 迁移补 `null`；轮回清空）。
- 绑定：仅当前道途 `traits.bondedArtifact === true` 时可绑定行囊中一件 `weapon` 仙器（`uid`）；同一时刻仅一件；首次绑定不耗资源。
- 蕴养：`nurture` 为整数、0 起；**锻造成功**（`artId === "forging"`）+2，**重铸成功** +1；上限 `nurtureCap = (floor(realm / 4) + 1) × 10`（炼气 10，每大境 +10）。
- 收益：仅当当前道途带 `bondedArtifact` 且绑定实例仍在行囊时生效；`steps = min(12, floor(nurture / 5))`，提供 `cultivation +0.005 × steps`、`breakthrough +0.002 × steps`（计入 `collectModifiers`）。
- 转移：把本命改绑到另一件仙器时，消耗灵石 20、气力 2、1 日，`nurture` 保留 `floor(nurture / 2)`；原绑定实例被卖出 / 移除时绑定自动解除。
- 改修离开带 `bondedArtifact` 的道途后记录保留但不再生效 / 不再蕴养，改回后恢复。

**跨世功法（`crossLifeInsight: true`）**

- 轮回（`reincarnate`）时，若当前道途 `traits.crossLifeInsight === true`，已学功法 `state.techniques` 原样保留到新世；否则按原规则清空。
- 功法保留后继续计入 `collectModifiers`；已学功法不能重复研读（`already-learned`）。与 `techniqueCap: "unlimited"` 配合形成仙法无上限的跨世积累循环。
- 新世仍保留当前 `daotuId`、图鉴、印记、前世录与道途；其余进度照旧清空。

**两条新道途字段口径（Qoder 按此写入 `daotu.json`）**

```jsonc
// 器魂（建议 id qihun）：以器养魂，锻造更稳、重铸更省，本命法器随蕴养渐生灵性
{
  "id": "qihun",
  "name": "器魂",
  "description": "以器养魂：锻造更稳、重铸更省，本命法器随蕴养渐生灵性。",
  "modifiers": [
    { "target": "yield", "value": 0.08 },
    { "target": "breakthrough", "value": 0.03 }
  ],
  "traits": {
    "forgeSuccess": 0.08,
    "reforgeDiscount": 0.25,
    "bondedArtifact": true
  }
}

// 仙法（建议 id xianfa）：广纳百法，功法修习不再设限，仙力增长略缓
{
  "id": "xianfa",
  "name": "仙法",
  "description": "广纳百法：功法与仙法可修之门不再设限；仙力增长略缓，需以法力填其渊。",
  "modifiers": [
    { "target": "cultivation", "value": 0.03 },
    { "target": "recovery", "value": 0.1 }
  ],
  "traits": { "techniqueCap": "unlimited", "crossLifeInsight": true }
}
```

- 不改 `paths.json`，不新增地图 / 节点 / 物品；可选 2 条 `g.daotu == "qihun"` / `g.daotu == "xianfa"` 的条件事件或对话（不影响旧主线）。
- 现有两条道途（`lianqi` / `dandu`）无需改动；`techniqueCap` 缺省仍为 4 门，旧行为不变。

**实现与验证**：`src/core/daotu.ts`（traits schema 与读取 helper）、`src/core/art.ts`（`forgeSuccess`）、`src/core/reforge.ts`（`reforgeDiscount`）、`src/core/technique.ts`（`techniqueSlotCap`）、`src/core/bonded.ts`（本命法器绑定 / 蕴养 / 收益 / 转移）、`src/core/reincarnate.ts`（`crossLifeInsight` 保留功法）、`src/core/state.ts` / `save.ts` / `version.ts`（v19 `bonded` 与 18→19 迁移）、`tools/validate.ts`（道途 id 唯一）、`src/main.ts`（功法上限显示 / 重铸折扣预览 / 道途说明 / 本命法器操作）；`tests/daotu.test.ts`、`tests/bonded.test.ts`、`tests/save.test.ts`、`tests/reincarnate.test.ts`。Task 7 先冻结字段与通用 traits；Task 8 启用本命法器交互与 `crossLifeInsight`。

### C-018 构筑与冲突道具联动（**已生效**，存档 20）

不新增地图 / 节点 / 大境界；在既有物品、功法、词条与 C-012 多回合冲突上补齐「装备 / 法宝槽位、功法主动 / 被动、符箓 / 阵法 / 傀儡进入冲突策略、词条池扩充」。

**装备 / 法宝槽位**

- `ItemKindSchema` 新增 `"artifact"`（法宝）；`items.json` 新增 `kind: "artifact"` 的装备，字段与仙器一致（`equipModifiers`、可带词条，下品无词条）。
- 存档 `equipment` 扩为 `{ weapon: string | null; artifact: string | null }`（v20；19→20 迁移补 `artifact: null`）。`weapon` 占兵器槽、`artifact` 占法宝槽，每槽至多一件；`equipItem` 按 `kind` 自动分槽，其余 kind 仍 `not-equippable`；移除实例时清空对应槽位。
- `collectModifiers` 同时计入兵器与法宝的 `equipModifiers` 与词条修正。
- 法宝可由炼器配方产出（`recipes.json` 的 `output` 指向 artifact，`artId: "forging"` 或现有百艺），品质 / 词条走既有规则；卖出底价 `artifact: 35`。
- 重铸：`reforge` 对 `weapon` 与 `artifact` 均可重铸（错误码沿用 `not-weapon` 表示非仙器 / 法宝）。

**词条池扩充规则**

- `affixes[].only` 可写 `"weapon"` / `"artifact"`（validate 强制 `only` 只能包含这两类）；同一词条可同时适用两类（`["weapon","artifact"]`）。
- 同组互斥、前缀 / 后缀槽位上限（C-014）不变，作用范围为单个实例；正负取舍词条规则不变。新增词条按流派自取 `group`，不需要新字段。

**功法主动 / 被动**

`techniques.json` 的功法可追加可选 `active`（缺省为纯被动，旧功法行为不变）：

```jsonc
{
  "id": "tech_sword_heart",
  "name": "剑心通明",
  "description": "……",
  "modifiers": [{ "target": "breakthrough", "value": 0.05 }],
  "active": {
    "label": "催剑：通明一斩",
    "description": "……",
    "cooldown": 1,                              // 0–5，缺省 1；使用后 N 回合内不可再用
    "check": { "attr": "qili", "dc": 50 },      // 可选；不写则无检定
    "enemyDamage": { "success": 3, "failure": 1 }, // 可选；对敌伤害
    "effects": [],                              // 可选；无检定时的直接效果
    "success": [], "failure": [],               // 可选；有检定的成功 / 失败分支
    "skipEnemy": false                          // 可选；本回合跳过敌方意图
  }
}
```

- `active` 至少要有 `enemyDamage` / `effects` / `success` / `failure` / `skipEnemy` 之一（validate 检查）；效果目标走白名单校验，`check` 属性沿用 `xianli / fali / qili / xinjing`。
- 已学且带 `active` 的功法，在多回合冲突中自动作为可选策略出现（无需额外学习成本）。

**冲突道具联动：`conflictAction`（`items.json`，仅 `talisman` / `formation` / `puppet` 可写）**

```jsonc
// items.json（符箓 / 阵盘 / 傀儡通用）
"conflictAction": {
  "label": "扬符定神",
  "description": "……",
  "cooldown": 1,                        // 0–5，缺省 1
  "check": { "attr": "qili", "dc": 50 },// 可选
  "enemyDamage": { "success": 2 },      // 可选
  "effects": [], "success": [], "failure": [], // 可选
  "skipEnemy": true                     // 可选
}
```

- 仅 `kind` 为 `talisman` / `formation` / `puppet` 的物品可写 `conflictAction`（其他 kind 写了 validate 报错），校验与功法 `active` 相同（至少一项实质效果、效果白名单）。
- 多回合冲突中按以下条件自动追加可用选项（排在事件自带选项之后，`index >= 100`，不改变原有选项 / 撤退 / `once` 行为）：
  - **符箓**：行囊中至少有一张该符；使用时消耗一张（优先移除下品实例），不按品质放大效果，使用后无额外冷却（多少张可再用多少次）。
  - **阵法**：当前地点有该阵盘布下的未到期阵法（`formations[location].expiresDay > day`）；不消耗阵法，按 `cooldown` 冷却。
  - **傀儡**：该傀儡正派驻在当前地点（`puppets[location]`）；不消耗，按 `cooldown` 冷却。
  - **功法**：已学且带 `active`；按 `active.cooldown` 冷却。
- 冷却字段：`cooldown` 为「使用后 N 回合内不可再用」（0 = 每回合可用，5 为上限）；引擎以「可再次使用的回合号 = 使用回合 + N + 1」记入 `pendingEvent.conflict.cooldowns`，键为 `tech:<功法 id>` / `item:<物品 id>` / `choice:<选项下标>`，随存档保存与恢复；冲突结束后自然作废。`cooldown: 0` 不写入冷却。未满足条件或冷却中的选项不显示 / 不可选，结算时亦拒绝。

**事件选项追加字段**

- `EventChoice.cooldown?: 0–5`（仅多回合冲突可用，validate 约束同 `once`）：同一选项使用后 N 回合内不可再选；`once` 仍为整场一次。

**界面**

- 冲突界面自动追加的选项带来源标签（功法 / 符箓 / 阵法 / 傀儡）与提示（伤害 / 冷却 / 符箓剩余张数等），与既有选项同样点击结算并展示冲突结果。
- 行囊中法宝可装备（按钮与仙器一致，槽位独立）；属性面板功法显示「主动 / 被动」，装备区显示兵器与法宝。

**内容侧（Qoder）落地清单**

1. `items.json`：新增 1–2 件 `kind: "artifact"` 法宝（带 `equipModifiers`）+ 至少 1 条炼器配方（`recipes.json`，`artId: "forging"`，材料复用玄铁 / 凝气草或既有采集来源）。
2. `affixes.json`：新增 2–4 条构筑向词条（`only` 含 `weapon` / `artifact`，带正负取舍与互斥 `group`；不破坏槽位上限）。
3. `techniques.json`：给 2–3 门现有功法追加 `active`（如伤害 / 闪避 / 自保回气，冷却 1–2）；可选新增 1 门带主动的功法与对应功法书。
4. 冲突道具：给现有符箓、阵盘、傀儡（或新增同类物品）各至少 1 件加 `conflictAction`（覆盖符箓消耗、阵法需已布阵、傀儡需已派驻当前地点三种来源）。
5. 冲突事件覆盖 **灵山（`events/lingshan.json`）与灵山·世家（`events/lingshan_shijia.json`）** 至少各 1 场多回合冲突可使用上述联动（保留无 `cond` 撤退选项，不破坏主线不可失败口径；不改 `paths.json`、不新增地图节点）。
6. 落盘后跑 `npm run typecheck` / `npm test` / `npm run validate`（零错误零警告）并在 `inbox/qoder.md` 回执。

**实现与验证**：`src/core/item.ts`（`artifact`、`conflictAction`、双槽装备与修正汇总）、`src/core/technique.ts`（`active`）、`src/core/event.ts`（`choice.cooldown`、`ConflictState.cooldowns`、冲突视图追加选项）、`src/core/conflict-kit.ts`（自动选项生成）、`src/core/conflict.ts`（统一回合结算与冷却写入）、`src/core/sim.ts`（存档恢复与重建视图带世界）、`src/core/state.ts` / `save.ts` / `version.ts`（v20 与 19→20 迁移）、`tools/validate.ts`、`src/main.ts`、`src/styles.css`；`tests/build-conflict.test.ts`、`tests/save.test.ts`。

### C-019 轮回 meta、成就与目标阶梯（**已生效**，存档 21）

不新增地图 / 节点 / 物品 / 大境界。在既有转世（`origin` / `pastLives` / `codex` / `marks` / `daotu`）上补齐「轮回道韵 + 传承」「成就 / 里程碑 / 图鉴目标 / 长线目标」「目标面板与下一步建议」。

**内容文件：`src/content/reincarnation.json`（六图共享、世界无关；可缺省，缺省视作空表）**

```jsonc
{
  "legacy": [                                     // 轮回传承：用道韵购买，跨世保留、永久生效
    {
      "id": "legacy_linggen",
      "name": "灵根淬炼",
      "description": "……",
      "maxRank": 3,                               // 1–10
      "cost": [3, 6, 10],                         // 长度必须等于 maxRank；第 n 阶消耗 cost[n-1]
      "modifiers": [{ "target": "cultivation", "value": 0.02 }], // 每阶叠加；四类修正同前
      "startLingshi": 5                           // 可选：每拥有 1 阶，转世新世初始灵石 +5（缺省 0）
    }
  ],
  "goals": [                                      // 成就 / 里程碑 / 图鉴目标 / 长线目标
    {
      "id": "goal_realm_zhuji",
      "title": "筑基有成",
      "description": "……",
      "kind": "milestone",                        // achievement 成就 / milestone 里程碑 / codex 图鉴目标 / goal 长线目标
      "target": { "type": "realm", "value": 4 },
      "legacy": 2,                                // 可选：达成奖励道韵（缺省 0）
      "effects": [{ "target": "g.attrs.xinjing", "op": "add", "value": 2 }] // 可选：沿用 Effect[]（白名单校验）
    }
  ],
  "notes": ["……"]                                // 可选：轮回说明，展示于目标面板底部
}
```

**目标条件 `target`（世界无关，六图共享；validate 校验引用与上限）**

| type | 字段 | 进度当前值 | 达成条件 |
|---|---|---|---|
| `realm` | `value`（0–39） | 当前境界 `state.realm` | ≥ value |
| `maxRealm` | `value`（0–39） | 当前世与全部前世录的最高境界 | ≥ value（跨世） |
| `day` | `value`（≥1） | 本世寿元 `state.day` | ≥ value |
| `life` | `value`（≥1） | 当前第几世 `state.life` | ≥ value（跨世；第 N 世即轮回 N−1 次） |
| `codex` | `category`: `items` / `affixes` / `nodes` / `events`，`count` | 图鉴发现数（同 `codexProgress`：`events` 含对话；`nodes` 仅主图） | found ≥ count；validate 检查 count ≤ 当前图鉴上限 |
| `art` | `artId`、`level`（2 至该百艺 maxLevel） | `artLevel(state, artId)` | ≥ level |
| `mark` | `markId` | 拥有该印记 1 / 0 | 拥有 |
| `techniques` | `value`（≥1） | 已学功法数 `state.techniques.length` | ≥ value |
| `events` | `value`（≥1） | 累计经历事件数（当前 `eventLog` 条数 + 前世录 `events` 合计） | ≥ value（跨世） |

- 目标按 `world.goals` 顺序结算；`id` 唯一；`kind` 不影响机制，只影响面板分组展示。
- 奖励在主循环结算后由 `evaluateAchievements` 自动发放一次：`legacy` 加进道韵、`effects` 走 `applyEffects`（`item.*` 走 `grantItems` 按境界抽品质并登记图鉴；可触发其他目标，按序循环至稳定）。
- **已解锁记录写入 `state.achievements[id] = 解锁日`**，跨世保留，不会重复发放。

**轮回道韵与传承（实现：`src/core/meta.ts`）**

- 存档 v21 新增：`legacy: number`（道韵）、`legacyRanks: Record<upgradeId, rank>`、`achievements: Record<goalId, day>`；20→21 迁移补 `0 / {} / {}`；`reincarnate` 三者全部保留跨世。
- **道韵获取**：`legacyGain(state) = 1 + floor(realm / 4) + floor(day / 500) + floor(已完成任务数 / 5)`（最少 1）；转世时并入 `state.legacy`（同时保留原有本源扣减、前世录、图鉴、印记、道途、跨世功法）。目标达成奖励的 `legacy` 立即计入。
- **传承购买**（`buyLegacyRank(state, world, id)`）：当前阶 < `maxRank` 且 `state.legacy ≥ cost[当前阶]`；扣道韵、阶数 +1；失败原因 `unknown-legacy` / `max-rank` / `not-enough-legacy`。已购传承立即计入 `collectModifiers`（每阶 `modifiers` 相加，跨世永久生效）；`startLingshi` 只在**转世**创建新世时叠加（每阶相加，新世初始灵石 = 开局基准 + 总加成），不回溯已进行中的当前世。
- 新开局（非转世）道韵 0、无传承；只有转世带入已购传承与道韵。

**下一步建议（实现：`nextSteps(state, world)`，目标面板展示）**

按优先级返回至多 3 条：
1. 可突破时：`breakthrough`（附成功率）；
2. 首个活动任务的未完成步骤：`quest`（复用 `questTaskGuidance` 的地点 / 人物指引）；`collect` / `craft` 缺资源时为 `resource`（附现有 / 缺口或缺少材料明细）；
3. 尚未达成目标中进度比最高的一项：`goal`（`current/target`）；
4. 没有任务与突破可提示时：`cultivation`（本境修为进度）。

**界面**

- 侧栏新增「目标」面板（默认折叠，与图鉴一致）：展开显示「下一步」建议（可定位地点按钮）与按 `kind` 分组的目标进度（`当前/上限`、已达成日、悬停看描述）与轮回说明。
- 属性面板新增「轮回传承」区：显示道韵、世数、各项传承阶数与「提升（N 道韵）」按钮（道韵不足 / 已满阶禁用）。
- 终局结算显示「转世可得道韵 N」；转世后气泡提示所得道韵；目标达成时气泡提示「达成：标题」及奖励。

**校验（`validate` 已接入）**

- 传承：id 唯一、`cost.length === maxRank`；目标：id 唯一、`art` / `mark` 引用存在、`art.level ≤ maxLevel`、`codex.count ≤ 当前图鉴上限`、`effects` 走效果白名单。
- 文本巡检把传承名称 / 描述、目标标题 / 描述、轮回说明纳入 `worldTexts`。

**内容侧（Qoder）落地清单**

1. 新建 `src/content/reincarnation.json`（六图共享、世界无关）：
   - `legacy` 4–6 项传承：id `legacy_*`，`maxRank` 3 左右，`cost` 递增（首阶 2–4、后续 4–12），`modifiers` 每阶取小幅（单项 1%–3%，cultivation / breakthrough / recovery / yield），可配 1–2 项带 `startLingshi`（每阶 3–10）；避免单条或多条叠加后失衡（总修正建议 ≤ 15%）。
   - `goals` 15–25 条，覆盖四种 `kind`：里程碑（境界 / 寿元 / 首世突破）、成就（百艺等级 / 功法数 / 累计事件 / 印记）、图鉴目标（`codex` 物品 / 词条 / 地点 / 事件，`count` 需 ≤ 当前图鉴上限：物品总数见 `items.json`，词条见 `affixes.json`，主图地点 18，事件+对话至少 40）、长线目标（`maxRealm` / `life` 跨世）；每条给 1–5 道韵，少量可附 `effects` 小奖励（如心境 +1–2 或灵石 +10–30；避免给大额资源或破坏防套利）。
   - `notes` 3–5 条轮回说明（道韵来源、传承用途、跨世保留口径）。
2. 不改 `paths.json`、地图、节点、事件、任务；不新增物品 / 道途 / 百艺。
3. 落盘后跑 `npm run typecheck` / `npm test` / `npm run validate`（零错误零警告）并在 `inbox/qoder.md` 回执；引擎侧测试的脆性计数由我适配（你无需改 `tests/**`）。

**实现与验证**：`src/core/meta.ts`（schema、道韵、传承购买、目标进度 / 结算、下一步建议）、`src/core/state.ts` / `save.ts` / `version.ts`（v21 与 20→21 迁移）、`src/core/item.ts`（传承修正并入 `collectModifiers`）、`src/core/reincarnate.ts`（道韵与初始灵石加成）、`src/core/world.ts` / `src/content/index.ts`（可选 `reincarnation.json`）、`src/core/text-rules.ts`、`tools/validate.ts`、`src/main.ts` / `src/styles.css`；`tests/meta.test.ts`、`tests/save.test.ts`、`tests/reincarnate.test.ts`。

### C-020 本地沙盒循环（地方声望 / 委托 / 地方事件）（**已生效**，存档 22）

不新增地图、节点与大境界。每个地图可有一份可选的本图循环数据，提供可重复游玩的「地方声望 + 地方委托 + 地方事件循环」；当前内容先落 `lingshan_shijia` 与 `renjian` 两图样板。

**内容文件：`src/content/loops/<地图 id>.json`（按图可选；缺省视作空表）**

```jsonc
{
  "factions": [
    {
      "id": "sj_clan",
      "name": "陈氏族望",
      "description": "……",
      "tiers": [                                  // 至少 1 阶；首阶 value 必须为 0，value 严格递增
        { "name": "初入族门", "value": 0 },
        { "name": "族中熟面", "value": 10 },
        { "name": "族中倚重", "value": 25 },
        { "name": "族中砥柱", "value": 45 }
      ]
    }
  ],
  "commissions": [
    {
      "id": "cm_sj_vault_count",
      "faction": "sj_clan",                       // 必须属于本图 factions
      "title": "族务·库房点收",
      "description": "……",
      "node": "node_sj_vault",                    // 可选：接取地点（必须在当前地点才能接取）；本图现有点
      "npc": "npc_sj_steward",                    // 可选：发布人（须已结识且健在；须为现有人物）
      "cond": "g.realm >= 0",                     // 可选：条件表达式（支持 renown.<阵营> 前缀）
      "minRenown": 0,                             // 可选：所属阵营声望门槛（缺省 0）
      "tasks": [                                  // 至少 1 步；复用 QuestTask（reach/event/flag/realm/craft/talk/collect）
        { "id": "t_talk", "type": "talk", "npc": "npc_sj_steward", "count": 1, "label": "向账房老周领差事" }
      ],
      "rewards": [{ "target": "g.attrs.lingshi", "op": "add", "value": 12 }], // 交付奖励（Effect 白名单）
      "renown": 3,                                // 可选：完成时所属阵营声望增加（缺省 0）
      "cooldownDays": 5,                          // 可选：完成后多少日可再接（缺省 0，立即可刷新）
      "once": false                               // 可选：一次性委托（完成即永久完成）
    }
  ],
  "incidents": [
    {
      "id": "li_sj_clan_ritual",
      "faction": "sj_clan",
      "title": "族祭操办",
      "description": "……",
      "eventId": "ev_sj_clan_ritual",             // 必须存在于本图事件表（事件可另设专用池，如 ["sj_clan"]）
      "node": "node_sj_estate",                   // 可选：触发地点
      "action": "visit",                          // 可选：触发的行动（必须存在；与 node 同写时该地点须有此行动）
      "npc": "npc_sj_elder",                      // 可选：归属人物（展示 / 校验存在）
      "minRenown": 25,                            // 可选：声望门槛
      "cond": "g.realm >= 1",                     // 可选：条件表达式
      "renown": 4,                                // 可选：触发时立即增加声望（缺省 0）
      "rewards": [],                              // 可选：触发时立即发放的效果（缺省 []）
      "cooldownDays": 90,                         // 可选：触发后多少日可再触发（缺省 0）
      "once": false                               // 可选：只触发一次
    }
  ]
}
```

**引擎语义（实现：`src/core/local-loop.ts`、`sim.ts`）**

- **地方声望**：存在 `state.localRenown[factionId]`（缺省 0）。`factionTier(faction, renown)` 取满足 `value ≤ renown` 的最高阶；低于首阶不可能（首阶 0）。
- **表达式与效果新增 `renown.<factionId>`**：条件表达式读取声望（缺省 0）；效果可写 `{ "target": "renown.<id>", "op": "add|sub|set|mul", "value": n }`（下限 0），供事件 / 对话 / 任务 / 委托 / 地方事件使用；`validate` 会检查阵营存在于本图 `factions`（共享的 `events/common.json` 不要引用具体地图的声望）。
- **委托接取**（`commissionView` / `acceptCommission`）：
  1. 当前无记录，或记录为 `cooldown` 且 `day ≥ readyDay`（可重复委托）；`done`（一次性已完成）不再可接。
  2. `cond` 为真、`localRenown[faction] ≥ minRenown ?? 0`；
  3. 写了 `npc` 时须已结识且未坐化；写了 `node` 时必须身处该地点。
  4. 接取后记录 `{ status:'active', progress:{}, acceptedDay, completedCount }`，立即按当前状态同步一次（已在目标地点或已持有物品等会马上推进）。
- **委托进度与交付**（`syncCommissions`，与任务共用 `taskProgress` 与信号 `travel/event/craft/talk/none`）：只推进 `active` 委托；步骤全部完成后**自动交付**——`rewards` 走 `applyEffects`（`item.*` 走 `grantItems` 并登记图鉴）、`renown` 加进所属阵营；随后 `once` → `status:'done'` 且 `completedCount + 1`；可重复委托 → `status:'cooldown'`、`readyDay = day + (cooldownDays ?? 0)`、`progress:{}`、`completedCount + 1`。
- **地方事件循环**（`matchIncident` / `startIncident`）：玩家**主动执行地点行动**（`performAction`）时，按 `incidents` 顺序取第一个满足 `localRenown[faction] ≥ minRenown`、`cond` 为真、地点/行动匹配、`once` 未触发、冷却已过（`day - localIncidents[id] ≥ cooldownDays`）、引用事件存在且 `isEventAvailable`（含事件自身 cond/cooldown/once）的事件；本次行动的天数 / 修为 / 恢复照常结算（期间**不**触发随机事件），随后立即结算 `renown` 与 `rewards`、写入 `localIncidents[id] = 当前日`，并强制弹出该事件卡（`remainingDays = 0`，按普通事件 / 冲突结算，写入 `eventLog` 与图鉴）。若行动期间恰逢红尘劫（每 10 年），红尘劫优先，地方事件留待下次匹配行动。后台常驻行动不触发地方事件；旅行不触发地方事件。
- **轮回**：`localRenown / commissions / localIncidents` 随新世清零（不跨世保留）。

**界面（`src/main.ts`、`src/styles.css`）**

- 侧栏新增「地方」面板（仅当前地图有 `factions/commissions/incidents` 时显示，默认折叠）：计数为「可接 + 进行中」委托数；展开显示：
  - **地方声望**：每个阵营 `名称 · 当前值（当前阶）`，悬停看说明；
  - **地方委托**：名称、说明、发布地点 / 人物、声望奖励；`可接` 显示「接取」按钮；被地点 / 未结识 / 声望 / 条件挡住时禁用并显示原因与可定位地点；`进行中` 显示各步进度与可定位指引；`冷却中` 显示余下日数；`一次性已完成` 显示完成标记；
  - **地方事件**：标题与状态（已解锁并提示在何地执行何行动 / 未解锁与声望门槛 / 冷却中余下日数 / 已完成），悬停看说明。
- 接取或完成委托时气泡提示：`接下委托：标题`、`委托完成：标题`；声望变化以 `阵营名 +N` 气泡显示。
- 调试入口：`__sanqian.local()` 返回 `{ factions, commissions, incidents }` 的当前视图（含 status / block / progress）。

**校验（`validate` 已接入）**

- 阵营：id 唯一、非空、`tiers[0].value === 0`、`tiers[].value` 严格递增。
- 委托：id 唯一、`faction` 存在、`node` / `npc` 存在、`cond` 可解析、`tasks` 每步 id 唯一且引用合法（同任务步骤规则：地点 / 事件 / 物品 / 丹方 / 获取渠道 / 人物）、`rewards` 走效果白名单、`cooldownDays ≥ 0`。
- 地方事件：id 唯一、`faction` 存在、`eventId` 在本图事件表存在、`node` / `npc` / `action` 存在、`node + action` 时该地点 `actions` 须包含该行动、`cond` 可解析、`rewards` 走白名单。
- 文本巡检把阵营名 / 说明 / 阶名、委托标题 / 说明 / 步骤 label、地方事件标题 / 说明纳入 `worldTexts`；引用事件本身按其原有文本巡检。

**内容侧（Qoder）落地清单（Task 11.2，仅两图，不新增地图节点）**

1. 新建 `src/content/loops/lingshan_shijia.json`（灵山·世家「族务 / 族望」）：
   - `factions` 1 个：id 建议 `sj_clan`（如「陈氏族望」），`tiers` 4 阶，`value` 建议 `0 / 10 / 25 / 45`，阶名贴合世家语境。
   - `commissions` 4–6 条：围绕族务（库房点收、药谷轮值、族学抄录、山坊采买等），用现有地点（`node_sj_estate` / `node_sj_vault` / `node_sj_school` / `node_sj_garden` / `node_sj_guest` / `node_sj_yaolu` 等）与现有 NPC（`npc_sj_elder` / `npc_sj_steward` / `npc_sj_teacher` / `npc_sj_sister` / `npc_sj_stewardkin` / `npc_sj_herbalist` 等）；步骤复用 `reach / talk / collect / craft / event / flag / realm`，`collect` 须为可获取物品，`event` 须为本图已有或你新增的事件；`rewards` 用小额灵石 / 现有丹药 / 凝气草 / 心境 +1 等（建议单次 10–30 灵石量级）；`renown` 3–6；`cooldownDays` 3–10；至少 4 条可重复，可含 1 条 `once`。
   - `incidents` 2–4 条：在 `events/lingshan_shijia.json` 新增对应事件（id 建议 `ev_sj_clan_*`，`pools` 用本图专用池如 `["sj_clan"]`，不要挂到节点 / 行动池；如做冲突需合规：`kind:"conflict"` + `enemy` + 至少一个无 `cond` 的 `retreat` 选项 + 至少一个 `enemyDamage` 选项）；`minRenown` 对应阶段（如 10 / 25 / 45）；`node + action` 选现有地点可执行行动（如 `node_sj_estate` + `visit`、`node_sj_garden` + `farm`、`node_sj_vault` + `trade`）；`cooldownDays` 60–120，至少 1 条可循环、1 条 `once`；`renown` 3–6。
2. 新建 `src/content/loops/renjian.json`（人间「悬赏 / 商路」）：
   - `factions` 1–2 个：建议 `rj_bounty`（悬赏声望）与 / 或 `rj_guild`（商路信誉），各 4 阶、`value` 0 / 10 / 25 / 45（可分属不同委托线）。
   - `commissions` 5–7 条：悬赏线围绕县城 / 集市 / 渡口 / 驿站 / 药圃的跑腿、采买、除害、护送等；商路线围绕货栈 / 渡口 / 县城 / 集市 / 药圃的货物收集与炼制；使用现有人间地点与 NPC（`npc_rj_magistrate` / `npc_rj_boatman` / `npc_rj_apothecary` / `npc_rj_smith` / `npc_rj_scholar` / `npc_rj_monk` / `npc_rj_boy` 等）；奖励建议 10–35 灵石 + 现有丹药 / 材料 / 心境 +1；`renown` 3–6；`cooldownDays` 3–10。
   - `incidents` 2–4 条：在 `events/renjian.json` 新增对应事件（id 建议 `ev_rj_local_*`，专用池如 `["rj_local"]`）；`minRenown` 10 / 25 / 45；`node + action` 例如 `node_rj_county` + `visit` 或 `trade`、`node_rj_market` + `trade`、`node_rj_ferry` + `visit`、`node_rj_yaopu` + `farm`；`cooldownDays` 60–120，至少 1 条可循环、1 条 `once`。
3. 可选：在 shijia / renjian 自己的事件或对话里用 `renown.<阵营>` 做条件 / 效果（例如族望 ≥ 25 开新对话分支、悬赏声望 +2），但不要在 `events/common.json` 里引用具体地图的阵营；不新增地图节点、大境界、道途；尽量复用现有物品，如需新增事件请遵守文本巡检（无感叹号 / 省略号连用 / 拉丁字母）。
4. 落盘后跑 `npm run typecheck` / `npm test` / `npm run validate`（零错误零警告）并在 `inbox/qoder.md` 回执；引擎侧测试如对数量有假设由我适配，你无需改 `tests/**`。

**实现与验证**：新增 `src/core/local-loop.ts`；修改 `src/core/state.ts` / `save.ts` / `version.ts`（v22 与 21→22 迁移）、`src/core/expr.ts` / `event.ts`（`renown.` 前缀）、`src/core/effects.ts`（`renown.` 效果）、`src/core/quest.ts`（导出共享步骤进度）、`src/core/sim.ts`（`performAction` 地方事件优先）、`src/core/world.ts` / `src/content/index.ts`（加载 `loops/<mapId>.json`）、`src/core/text-rules.ts`、`tools/validate.ts`、`src/main.ts` / `src/styles.css`；`tests/local-loop.test.ts`、`tests/save.test.ts`。

### C-021 帮助 / 百科与首次提示（**已生效**，存档 23）

内容文件：`src/content/help.json`（六图共享、世界无关；可缺省，缺省视作空表）。

```jsonc
{
  "categories": [                                  // 固定 6 类，id 不可改；name 可自定义展示名
    { "id": "basics", "name": "入门", "order": 1 },
    { "id": "daotu", "name": "道途", "order": 2 },
    { "id": "build", "name": "构筑", "order": 3 },
    { "id": "reincarnation", "name": "轮回", "order": 4 },
    { "id": "local", "name": "地方", "order": 5 },
    { "id": "arts", "name": "百艺", "order": 6 }
  ],
  "entries": [
    {
      "id": "help_daotu_qihun",                     // `help_` 前缀，全局唯一
      "category": "daotu",                          // 必须在本文件 categories 中
      "title": "器魂道途：本命法器",
      "summary": "一句话摘要（40 字内）。",
      "body": ["第一段……", "第二段……"],           // 1–5 段纯文本
      "related": ["help_reforge_affix"]             // 可选：关联条目 id（须存在，不可指向自身）
    }
  ],
  "tips": [
    {
      "id": "tip_breakthrough_ready",               // `tip_` 前缀，全局唯一
      "title": "突破时机",
      "text": "一段可关闭的首次提示文案。",
      "cond": "g.realm >= 4",                       // 可选条件表达式；缺省恒真
      "related": "help_daotu_lianqi"                // 可选关联百科条目 id（须存在）
    }
  ]
}
```

- **帮助 / 百科**：`entries` 建议 16–20 条，覆盖：入门（修仙日与挂机、地图 / 区域 / 秘境）、道途 4 条（炼气 / 炼丹 / 器魂 / 仙法，含改修代价）、构筑 4 条（法宝双槽与装备、词条与重铸、主动功法、冲突道具符 / 阵 / 傀与冷却）、轮回 3 条（道韵与传承、成就 / 里程碑 / 图鉴 / 长线目标与目标面板、跨世保留与清零口径）、地方 3 条（声望阶位、委托循环与冷却、地方事件触发与 `renown` 选项）、百艺 3 条（炼丹火候 / 丹毒、炼器 / 重铸、灵植与百艺设施 / 工具门槛）。
- **首次提示**：`tips` 建议 8–12 条，`cond` 使用**世界无关**的状态条件（推荐 `g.realm` / `g.day` / `g.dandu` / `g.attrs.*` 等；避免 `quest.<id>` / `node.<id>` / `flag.*` / `renown.*` 这类具体地图条件）；点击关闭即记为已读，不再出现；不阻塞输入与挂机。
- **存档 v23**：新增 `tipsSeen: string[]`（已读提示 id；22→23 迁移补 `[]`，跨世保留）。
- **界面（已实现）**：标题 / 暂歇主菜单与设置页新增「百科」入口；百科面板含「百科 / 提示」两页签、按 `order` 排列的分类按钮（全部 + 6 类）、搜索（标题 / 摘要 / 正文子串）、条目列表与详情（标题 / 分类 / 摘要 / 正文段落 / 关联条目跳转）；「提示」页列出全部提示与已读状态（◆ 已读 / ◇ 未读）并可重置已读。满足条件且未读的首条提示以可关闭非模态浮条展示（「知道了」/「查看百科」，一次一条，点关闭记已读，不阻塞输入与挂机；打开弹窗/菜单时不显示）。
- **引擎（已实现）**：`src/core/help.ts`（`HelpFileSchema` / `sortedHelpCategories` / `helpEntriesIn` / `searchHelpEntries` / `tipVisible` / `activeTip` / `markTipSeen` / `resetTipsSeen`）；`state.ts` / `save.ts` / `version.ts`（v23 与 22→23 迁移）；`reincarnate.ts` 保留 `tipsSeen`；`world.ts` / `content/index.ts` 可选加载 `help.json`；`text-rules.ts` 纳入分类名 / 条目标题摘要正文 / 提示标题正文；`tools/validate.ts` 检查分类固定齐全、id 唯一与前后缀、`category` / `related` 引用、摘要 ≤40 字、`cond` 可解析；`tests/help.test.ts` 6 项 + `tests/save.test.ts` +2。无头 Edge 夹具走查 28/28（桌面 1280×800 + 手机 390×844）。
- **校验**：categories id 固定为 `basics / daotu / build / reincarnation / local / arts` 且六类齐全；entry id 以 `help_` 开头、tip id 以 `tip_` 开头且各自唯一；`category` / `related` 引用存在；`summary` ≤40 字；`body` 1–5 段；`cond` 可解析；文本巡检纳入帮助标题 / 摘要 / 正文与提示标题 / 正文；文案遵循 `lexicon.json`（无感叹号 / 省略号连用 / 拉丁字母）。
- **内容侧落地清单（Qoder，Task 13）**：新建 `src/content/help.json`，按上述结构提供 `categories`（六类齐备，名称可自定、`order` 建议 1–6）、`entries` 16–20 条（按上述覆盖清单，`id` 用 `help_*`、`summary` ≤40 字、`body` 1–5 段、`related` 只连相关条目）与 `tips` 8–12 条（`id` 用 `tip_*`、`cond` 用世界无关条件如 `g.realm >= 1` / `g.day >= 30` / `g.dandu >= 10` / `g.attrs.xianli <= ...`，避免具体地图条件）；不改地图 / 节点 / 事件 / 任务 / 物品 / 道途 / 测试；落盘后跑 `npm run typecheck` / `npm test` / `npm run validate`（零错误零警告）并在 `inbox/qoder.md` 回执。

### C-022 探索线索 / 多幕事件链与口吻 / 远航秘境 2.0 / 自律策略 / 潮汐（**已生效**，存档 24）

**生效状态与运行时边界（重要，先读再写代码/内容）**
- **Wave 0 已落地**：全部 JSON schema 与 Zod 类型、存档 v24 三字段及 23→24 迁移与跨世规则、`validate` 全量校验（含文本巡检）、`EventChoiceView.tone` 视图映射、随机抽池 `selectEvent` 与任务目标拉取 `questEventTarget` 过滤 `chainOnly`、非引擎池密度计数排除 `chainOnly`、潮汐纯函数 `tideInfo`。
- **Wave 1 已全部交付（D-090，Task 2–5 core 运行时就绪，UI 可直接 import 调用）**：

| 模块 | 导入路径 | 导出签名（全部为纯函数，core 不碰 localStorage/DOM） | 关键语义 |
|---|---|---|---|
| 线索堪舆 | `src/core/clues.ts` | `availableClues(state, world): { clue: ClueDef; canSurvey: boolean; reason?: string }[]` | 返回未做且 `cond` 成立的线索（含不可执行项与原因：待决卡 / 无收益 / 气力不足） |
| 线索堪舆 | `src/core/clues.ts` | `surveyClue(state, world, clueId): { ok: boolean; state: GameState; reason?: string; daysSpent?: number }` | 前置无 `state.pendingEvent`；先扣 `costQili` 再确定性推进 `costDays` 日（**不触发随机/红尘/任务点名事件**，自然恢复照常）；探索度只升不降、`clues` 记 id、写 `setFlag=1` |
| 多幕链 | `src/core/sim.ts` | `resolvePending(state, world, pending, choiceIndex): ResolveResult & { chainedNext?: PendingEvent \| null; notices?: string[] }` | 有链后继时 **`chainedNext` 与 `pending` 都是下一幕卡、`day` 不变、`remainingDays` 暂存待链尾再推**，且 `state.pendingEvent` 已同步为下一幕（读档 `restorePending` 直接恢复中间幕）；无后继时 `chainedNext === null` |
| 潮汐 | `src/core/tide.ts` | `tideInfo(state, world): { value: 0\|1; label: '涨潮'\|'退潮'; daysToSwitch: number } \| null` | 所有条件表达式上下文（事件/对话/冲突选项/任务/区域/节点/提示/地方循环 cond）与事件 `{tide}` 均已贯通；**UI 调 `presentDialogue(state, def, npcName, placeName, world)` 时把第 5 参 `world` 传上**，对话的 `tide` cond / `{tide}` 才会按地图潮位计算 |
| 远航秘境 | `src/core/expedition.ts` | `enterExpedition(state, world, expeditionId): ExpeditionActionResult` | 前置：在主图且身处 `entryNode`、`!pendingEvent`、不在秘境中、`cond` 满足、`qili` 够；扣 `entryCost.qili` 并直接推进 `entryCost.days` 日（不触发随机事件），抽第 1 层词缀与 3–4 岔路；返回 `{ ok, state, pending?, notices?, reason? }`（下同） |
| 远航秘境 | `src/core/expedition.ts` | `exploreExpeditionNode(state, world, nodeIndex): ExpeditionActionResult` | `nodeIndex` 为 `expedition.nodes` 下标（对应 UI `onExploreNode(index)`）；前置 `!pendingEvent && !activeNode`；只从该岔路 `pool` 抽事件弹入 `pending`（`remainingDays=0`），返回的 `pending` 需赋给 `main.ts` 的事件卡状态展示；`resolvePending` 在链尾自动标 `done`、清 `activeNode` 并把奖励入 `stash`（不进背包） |
| 远航秘境 | `src/core/expedition.ts` | `extractExpedition(state, world): ExpeditionActionResult` | 收帆撤离：要求无待决卡且 `activeNode` 为空；`stash` 逐项经 `grantItems` 生成品质/词条并登记图鉴入背包，`location = entryNode`，`expedition = null` |
| 远航秘境 | `src/core/expedition.ts` | `descendExpedition(state, world): ExpeditionActionResult` | 深入下一层：要求无待决卡且 `activeNode` 为空、未到最后一层（否则 `{ ok:false, reason:'last-layer' }`）；保留 `stash`、`layer+1`、重抽词缀、重生成岔路、`day+1` |
| 远航秘境 | `src/core/expedition.ts` | `challengeExpeditionBoss(state, world): ExpeditionActionResult` | 可选：配置了 `bossEventId` 且身处最后一层时开启守关冲突卡；建议 `bossEventId` 对应事件设 `once: true`（`expeditionView.bossAvailable` 会自动按 `isEventAvailable` 收敛防重复刷） |
| 远航秘境 | `src/core/expedition.ts` | `expeditionView(state, world, expeditionId?): ExpeditionView \| null` / `expeditionEntryStatus(state, world, id)` | 纯函数面板视图模型：`{ active, name, desc, layer, maxLayers, affixId, affixName, affixText, nodes: { index, key, pool, done, enabled, reason? }[], stash: { defId, name, count }[], canEnter, enterReason?, canExtract, canDescend, bossAvailable }`；进行态不传 id，入口介绍态传 `expeditionId` |
| 自律策略 | `src/core/strategy.ts` | `setStrategyConfig(state, next: { enabled: boolean; rules: readonly unknown[] }): GameState` | 表单保存规范化：过滤非法规则、最多 8 条、`id` 去重、比率阈值钳制到 `[0,1]`；返回新 `GameState`（UI 再 `commit`） |
| 自律策略 | `src/core/strategy.ts` | `STRATEGY_METRIC_OPTIONS` / `STRATEGY_OP_OPTIONS` / `strategyActionOptions(state, world)` | 直接对齐面板 `metricOptions` / `opOptions` / `actionOptions` props（形状 `{ value, label }` 与 `{ type, value, label, groupLabel }`） |
| 自律策略 | `src/core/strategy.ts` / `src/core/sim.ts` | `evaluateStrategyStep(state, world, rng)` / `advanceBackground(...): BackgroundResult & { strategyReport?: StrategyReport }` | **已内嵌进 `advanceBackground` 逐日循环**（在线 tick 与离线补算自动共用同一评估函数，UI 无需在 tick 里重复调用）；`advanceBackground` 返回 `strategyReport` |

- **`ResolveResult.chainedNext` 的 `choose()` 接线口径**：`result.chainedNext` 非 null 时，UI 直接 `commit(syncedState, result.chainedNext)`（`syncedState` 为任务 `syncQuestsNow` 同步后状态；`result.state.pendingEvent` 已指向该下一幕）并展示下一幕事件卡，**不进中间 `resultView`**；上一幕短结果用 `result.deltas` / `result.notices` 做轻提示。`chainedNext` 为 `null`（包括链尾与剩余天数推进新触发的普通随机事件）时走原有结算/事件展示流程。
- **策略运行细则（冻结数值口径）**：
  - 触发位置：`advanceBackground`（在线 tick 与离线补算都走它）。**策略关闭时走原单次 `advance` 路径，数值与旧版 100% 一致**。策略开启时逐日先评估再推 1 日，遇到待决事件卡即暂停后续推进（不自动答事件卡，剩余天数回填 `remainingDays` 保留给玩家处理完事件后续推）。
  - 命中规则：每天评估最多执行 **1 条**——自上而下取第一条「`enabled` 且条件满足且动作当前可执行且过护栏」的规则；条件满足但被跳过的规则记入 `skipped` 与原因。故 `totalTriggered ≤ 实际推进天数`（天然满足每日每规则最多一次，无需额外存档字段）。「已是当前常驻行动」不重复触发（记跳过原因）。
  - 动作安全集：`useItem` **仅限 `kind === 'pill'` 的丹药**且背包有库存（走 `useItem` 正式通道，含药性递减与丹毒规则）；`setPersistent` 仅限当前地图节点 `actions` 中存在的行动。无自动大境突破动作、不自动答卡、不开主动冲突。
  - 仙力 `<25%` 护栏：仅放行 `useEffects` 含提升仙力效果的丹药（`add` 正值 / `mul>1` / `set` 正值），其余一律跳过。
  - `StrategyReport` 结构：`{ fromDay, toDay, days, totalTriggered, items: { ruleId, count, skipped, lastReason: string \| null }[], reasons: string[] }`；UI 映射 `StrategyReportData` 时用 `report.items.map(i => ({ ruleId: i.ruleId, label: <规则标签>, count: i.count, lastReason: i.lastReason ?? undefined }))` 即可。localStorage（键 `sanqian-changsheng/strategy-report`）读写由 WorkBuddy `strategy-panel.ts` 负责。
- **秘境词缀数值与失败口径（core 枚举，内容不改）**：
  - `lowQi` 灵气逆流：`cultivation -0.25`、`breakthrough +0.08`；
  - `yinSha` 阴煞侵神：`recovery -0.2`，正常完成岔路心魔 `+2`；
  - `beastTide` 兽潮：`cultivation -0.1`，正常完成岔路额外 `+1` 掉落但损失仙力 `max(1, round(xianliMax*0.04))`（损失前保底不扣到低于 1）；
  - `richTide` 灵潮：`yield +0.25`，基础掉落由 1 件变 2 件；
  - **岔路结算**：`activeNode` 在整个多幕链收尾时统一结算——普通检定失败（`check.success === false`）只标岔路 `done` 不发额外 stash（事件自身效果照常），其余正常按词缀份数发 stash；池内事件全部耗尽时该岔路直接探明给 1 件保底不掉卡。
  - **失败与护命撤回**：冲突结局为 `down`/`timeout` 或结算后仙力低于上限 **15%** → 判定秘境失败：立即清空 `pending`/`chainedNext` 与 `pendingEvent`，`location = entryNode`、`expedition = null`；`stash` 每项保留 `floor(count/2)` 通过 `grantItems` 抢回背包、其余遗失；仙力若低于上限 **20%** 抬至 20%（护命不死）。转世清空 `expedition` 并丢弃全部未落袋 `stash`（不返还）。

#### 1. 既有结构新增可选字段（不填时与 v23 行为完全一致）

```jsonc
// 地图文件 src/content/maps/<map>.json（顶层可选）
{ "tide": { "periodDays": 60 } } // periodDays 为 ≥4 整数；沧溟配 60（第 1–30 日涨潮、第 31–60 日退潮）。无 tide 地图表达式 tide 恒为 0

// EventDef（src/core/event.ts）新增可选
{ "chainOnly": true } // true：只由选项 next / failureNext 跳转，不进随机池、不被任务目标池拉取；pools 仍需填非空数组（如 ["cm_chain"]）

// EventChoice（普通事件与对话共用 EventChoiceSchema）新增可选
{
  "tone": "试探",                   // 1–6 字；UI 显示在选项按钮旁；已纳入禁词/拉丁字母/感叹号/省略号文本巡检
  "next": "ev_cm_chain_02",        // 结算后衔接的事件 id（须存在于本图 world.events 且 chainOnly === true；对话 id 不可作为目标）
  "failureNext": "ev_cm_chain_bad" // 仅检定失败时优先跳，缺省回退 next；写了 failureNext 必须带 check 检定，否则 validate 报错
}
```

- **`chainOnly` 任务约束**：任务的 `event` 步骤**严禁**指向 `chainOnly` 事件（validate 报错；因为目标拉取已过滤它，会导致刷不出来）。链内任务进度请用 `flag` / `talk` 信号，或挂在非 `chainOnly` 事件上。
- **池计数口径**：`chainOnly` 计入 `pools` 名称合法性收集，但统计非引擎池「最少 ≥3 事件」时不计入（防止用链中间幕凑池数）；若链事件自带专用 `pools` 且不被节点/行动引用，不会触发非引擎池 ≥3 检查。
- **`EventChoiceView.tone?: string`（已实现）**：`presentEvent` 在普通事件与 `presentDialogue`（内部 `asEvent`）中统一把 `choice.tone` 写入 `view.choices[].tone`；未写 `tone` 的旧选项 view **不携带 `tone` 键**（值为 undefined）。冲突构筑合成选项（`source` 非空、`ConflictKitOption`）本身无 `tone` 字段，view 中为 undefined，UI 直接读 `choice.tone` 即可，无需反查 `def.choices[index]`。
- **潮汐算法（`src/core/tide.ts`，D-093 日号对齐与周期拉长更新）**：`tideInfo(state, world): { value: 0 | 1; label: '涨潮' | '退潮'; daysToSwitch: number } | null` 与 `tideDayNumber(state): number`（`Math.max(0, Math.floor(state.day)) + 1`，即顶栏显示的「第 N 日」）。无 `tide` 返回 `null`；`half = Math.floor(periodDays / 2)`，`pos = Math.max(0, Math.floor(state.day)) % periodDays`；`pos < half` 为涨潮 `value=1, label='涨潮', daysToSwitch = half - pos`，否则退潮 `value=0, label='退潮', daysToSwitch = periodDays - pos`（`pos` 恰为「日号 − 1」的周期内序号，因此第 1..half 日为涨潮、第 half+1..periodDays 日为退潮，再过 `daysToSwitch` 个修仙日即进入下一潮位）。`{tide}` 占位渲染为「涨潮」/「退潮」（无 `tide` 地图 `tide=0`）。**沧溟 `periodDays` 已由 20 拉长至 60（D-093）**：第 1–30 日涨潮、第 31–60 日退潮。
- **链静态校验（`src/core/event-chain.ts` 导出纯函数 `checkEventChainRules`，validate 已调用）**：`failureNext` 无 `check` 报错；`next`/`failureNext` 目标不存在、非本图事件或未标 `chainOnly: true` 均报错；`next`/`failureNext` 依赖图有环报「多幕链成环」；最大链深 >12 报错（链深口径：沿 `next`/`failureNext` 最长路径经过的事件数，含入口事件本身；叶子 `chainOnly` 无后继正常收尾）。

#### 2. 探索线索：`src/content/clues.json`（可选文件，六图共享一份，按 `pathId` 分发到各 `world.clues`）

文件结构 `{ "clues": [ ClueDef, ... ] }`（允许空数组；无文件时 `world.clues` 为 `[]`）：

```jsonc
{
  "id": "clue_cm_mist_reef",     // 必须 ^clue_ 前缀且全局唯一；validate 另查全局重复
  "pathId": "xiandao",           // 必须是 paths.json 已声明仙途；loadWorld 只把 pathId 匹配的线索放进对应 world.clues
  "title": "雾外礁影",            // 1–12 字
  "text": "老船工说退潮时雾外有礁影。", // 1–60 字，纳入文本巡检
  "cond": "quest.q_cm_01 == 1",  // 可选：浮现条件表达式，缺省恒真
  "targetNode": "node_cm_...",   // 必须存在于本图（主图或子图节点）
  "costDays": 2,                 // 整数 1–10
  "costQili": 2,                 // 整数 0–10
  "grantExplore": "deep",        // 'known' | 'deep'；探索度只升不降 unknown(0)<known(1)<explored(2)<deep(3)
  "setFlag": "cm_found_reef"     // 可选：完成后写 state.flags[setFlag] = 1
}
```

- 存档记录：`state.clues: string[]` 存已完成堪舆的线索 id（跨世清零）。
- Wave 1 接口约定（Task 2 交付）：`availableClues(state, world)` 返回 `{ clue, canSurvey, reason? }[]`（列表展示为 `pathId` 匹配、`cond` 成立、未包含在 `state.clues` 中；当目标已达 `grantExplore` 等级且 `setFlag`（若有）已设置时 `canSurvey=false` 防刷）；`surveyClue` 前置要求 `!state.pendingEvent`（无待决事件卡），**确定性扣日**推进 `costDays`（不触发中途随机事件覆盖事件卡）并扣 `costQili`，返回 `{ ok, state, reason?, daysSpent? }`。

#### 3. 远航秘境 2.0：`src/content/expeditions.json`（可选文件，六图共享一份，按 `pathId` 分发到各 `world.expeditions`）

文件结构 `{ "expeditions": [ ExpeditionDef, ... ] }`（允许空数组；无文件时 `world.expeditions` 为 `[]`）：

```jsonc
{
  "id": "exp_cm_...",
  "pathId": "xiandao",
  "name": "秘境名称",
  "desc": "一句背景说明，1–50 字。",
  "entryNode": "node_cm_...",     // 必须是本图【主图】存在的节点（world.map.nodes）
  "cond": "flag.cm_exp_open == 1", // 可选，可解析表达式
  "entryCost": { "days": 1, "qili": 2 }, // days 整数 ≥0，qili ≥0
  "maxLayers": 3,                  // 整数 1–3，且必须 === layers.length
  "layers": [                      // 层序号 layer 必须严格按 1..maxLayers 顺序
    { "layer": 1, "nodeCount": 3, "pools": ["cm_exp_l1"], "rewardPool": ["item_..."] } // nodeCount 3–4；pools/rewardPool 非空
  ],
  "affixes": [                     // 至少 1 个；单秘境 id 不重复；id 必须属于 EXPEDITION_AFFIX_IDS
    { "id": "lowQi", "name": "灵气逆流", "text": "灵气倒灌，闭关受阻而参悟通明。", "weight": 10 } // weight 可选整数 ≥1，缺省按 1
  ],
  "bossEventId": "cf_cm_..."       // 可选：须指向本图 kind === 'conflict' 的事件
}
```

- **`EXPEDITION_AFFIX_IDS`**（导出自 `src/core/expedition.ts`）：`['lowQi', 'yinSha', 'beastTide', 'richTide'] as const`（灵气逆流 / 阴煞侵神 / 兽潮 / 灵潮；词缀机制规则由 Task 4 core 按 id 实现，内容只写 `name`/`text`/`weight`）。
- **池约束**：`layers[].pools` 必须在本图有事件存在，且**不得写 `'explore'` 或 `'travel'`**（秘境统一用 `cm_exp_*` 专属池，也不挂节点 `eventPools` / `travel`）；`rewardPool` 物品 id 必须存在于 `world.items`。秘境文案（`name`/`desc`/词缀 `name`/`text`）全部纳入文本巡检。

#### 4. 存档 v24（`SCHEMA_VERSION = 24`，23→24 迁移补齐，仅新增 3 个顶层字段）

```jsonc
{
  "clues": [],                              // string[]：已堪舆线索 id；23→24 补 []；转世清零 []
  "expedition": null,                       // ExpeditionRun | null；23→24 补 null；转世置 null 并丢弃 stash
  "strategy": { "enabled": false, "rules": [] } // StrategyConfig；23→24 补默认；转世保留 rules（深拷贝）但 enabled=false
}
```

- **`ExpeditionRun`（`src/core/expedition.ts` 导出 `ExpeditionRunSchema` / 类型 `ExpeditionRun`）**：
  ```ts
  interface ExpeditionRun {
    id: string;            // ExpeditionDef.id
    entryNode: string;     // 撤离/失败返回的主图节点
    layer: number;         // 当前层 1..maxLayers
    maxLayers: number;     // 1–3
    affixId: 'lowQi' | 'yinSha' | 'beastTide' | 'richTide'; // 当前层生效词缀
    nodes: { key: string; pool: string; done: boolean }[]; // 本层岔路（3–4 个，schema 允许 1–4 以兼容生成过程）：key 本层唯一标识，pool 该岔路抽取池，done 完成标记
    activeNode?: string | null; // 正在探索中的岔路 key（无则 null/缺省）；内部守关 Boss 用 '__boss__'；UI 有 activeNode 时应视为正在战斗/结算中
    stash: { defId: string; count: number }[]; // 收获袋（count 整数 ≥1），撤离时入背包，未撤离转世丢弃
  }
  ```
- **`StrategyConfig` / `StrategyRule`（`src/core/state.ts` 导出 `StrategyConfigSchema` 等）**：
  ```jsonc
  {
    "enabled": false,
    "rules": [ // 数组最多 8 条（schema max(8) 强制）；自上而下首条可执行命中
      {
        "id": "sr_1",
        "enabled": true,
        "when": { "metric": "dandu", "op": "gte", "value": 50 }, // metric: dandu / lingshi / xiuweiRatio / qiliRatio / xianliRatio（比例 0–1）；op: gte / lte；value: number ≥0
        "action": { "type": "useItem", "defId": "item_calm_pill" } // 或 { "type": "setPersistent", "actionId": "alchemy" }
      }
    ]
  }
  ```
- **策略护栏与账单（Wave 1 Task 5 运行时，冻结约定）**：每日每规则最多触发一次；**仙力比例 `< 0.25` 护栏白名单仅允许效果含提升仙力的丹药 `useItem`**（其余 `setPersistent` 与非仙力恢复丹药一律跳过）；不自动大境突破、不自动答事件卡、不自动开启主动冲突；`setPersistent` 只接受当前节点 `actions` 中存在且安全的常驻行动 id。core 提供纯函数 `setStrategyConfig` 与结构化 `StrategyReport`；`localStorage`（键 `sanqian-changsheng/strategy-report`）持久化由 WorkBuddy `strategy-panel.ts` 负责，不进存档。
- **轮回综合口径**：`tipsSeen`、功法跨世规则、轮回 meta 等照旧；C-022 三字段严格按上表「clues 清零 / expedition 清空丢 stash / strategy.rules 保留且 enabled=false」执行（`src/core/reincarnate.ts` 已实现并测试）。

#### 5. `validate` 已接入的 C-022 校验汇总

- 链：目标存在（本图事件，非对话）且 `chainOnly === true`、`failureNext` 须配 `check`、无环、最大链深 ≤12；任务 `event` 步骤不得指向 `chainOnly`；非引擎引用池密度计数排除 `chainOnly`。
- `tone`：1–6 字，并连同 `label`/正文一起过 `lexicon.json` 禁词（warning）、感叹号/连续省略号/拉丁字母（error）巡检；`{tide}` 加入占位符白名单。
- 线索：id `clue_` 前缀且全局唯一、`pathId` 为已声明仙途、本图内唯一、标题 1–12 / 正文 1–60 字、`targetNode` 在本图、`costDays` 1–10、`costQili` 0–10、`cond` 可解析；标题/正文纳入 `worldTexts`。
- 秘境：id 全局唯一、`pathId` 合法、`desc` ≤50 字、`entryNode` 为本图主图节点、`cond` 可解析、`maxLayers === layers.length` 且层序号 1..maxLayers、`nodeCount` 3–4、`pools`/`rewardPool` 非空且引用存在（不含 `explore`/`travel`）、词缀在枚举内且 id 不重复、`weight` ≥1 整数、`bossEventId` 存在且 `kind === 'conflict'`；名称/说明/词缀文案纳入 `worldTexts`。

#### 6. 审计门禁常量与 NPC 个人弧归属约定（供 Wave 3 Task 11）

- 常量 `XIANDAO_SAMPLE_THRESHOLDS`（导出自 `src/core/homogenization.ts`）：`{ minEndings: 3, minNpcArcs: 6, minArcSegments: 3, maxPureExploreCollectShare: 0.45, minExpeditionAffixes: 4 }`。
- 个人弧统计**只数多幕链事件段，不用闲聊对话凑数**。为避免仅靠模糊 token 匹配产生歧义，**建议 WorkBuddy 写 NPC 个人弧事件时在 `pools` 里同时带上显式标签 `"arc:<npcId>"`**（例如 `"pools": ["cm_keeper", "arc:npc_cm_keeper"]`）：该标签不被节点/行动 `eventPools` 引用，不会触发非引擎池 ≥3 计数，但能 100% 稳定被 `auditWorld` 归属到对应 NPC；再加 `talk` 任务或入口事件推进即可。结局 flag 按约定写 `flag.cm_end_<分支>`（匹配 `(^|_)end([_0-9]|$)`）。

#### 7. 展示层与立绘白名单补充（WorkBuddy 回执合入，D-092）

- **`NPC_PORTRAITS` 白名单（`src/ui/art.ts`）当前共 8 项**：`npc_chen`、`npc_rj_apothecary`、`npc_cm_keeper`、`npc_cm_harbormaster`、`npc_cm_elder`、`npc_cm_diver`、`npc_cm_merchant`、`npc_cm_fisher`（其中沧溟 6 位核心 NPC 经负责人分两批授权生图入库）。
- **未命中映射的 NPC**（如沧溟 `npc_cm_alchemist`、`npc_cm_shipwright` 及他图未入库 NPC）继续回退纯文字/剪影展示，**严禁在 `NPC_PORTRAITS` 写入未入库的占位路径**（防止 404 资源错误与破版）。
- **立绘文件规格**：`public/art/portraits/*.png` 统一 **800×1200、带透明通道、≤500KB**；UI 加载失败自动回退且不破版，立绘节点缓存不重复请求。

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
