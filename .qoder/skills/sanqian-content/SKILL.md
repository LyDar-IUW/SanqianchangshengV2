---
name: sanqian-content
description: 三千长生（SanqianchangshengV2）内容生产 Skill。写或改 src/content 下的事件、任务、人物、地图、对话、词条与文案时使用；负责术语与禁词校对、命名与 id 约定、数值尺度、一次性剧情与任务链模板、validate 校验。不用于引擎、界面与工具链代码。
---

# 三千长生 · 内容作者

## 适用边界

- 只改 `src/content/**`（`maps/`、`events/`、`quests/`、`npcs/`、`dialogues/` 及全局 JSON）。
- 不改 `src/core/**`、`src/main.ts`、`src/ui/**`、`tools/**`、`tests/**`、`src/content/schema.ts`。
- 内容层不写逻辑，逻辑层不写叙事；叙事不承担数值结算。
- 运行时不使用 LLM：所有文本都是写死的，写完即最终文本。

## 开工前必读（按顺序）

1. `docs/内容写作规范.md` —— 文风、数据格式、硬性规则、数值尺度。
2. `src/content/lexicon.json` —— 术语、禁词、命名后缀、地图专名、id 规则（机器可读的单一事实源）。
3. `docs/世界与剧情架构-v1.md` —— 区域层、主线五章、对话复用事件卡、任务链、内容配额。
4. `docs/灵山主线骨架-v1.md` —— 主角约束、五位关键 NPC 的语言指纹、六条 once、三条支线。
5. 目标地图现有的 `maps/`、`events/`、`quests/`、`npcs/` 文件，保持既有语气与前缀。

## 工作流

1. **定图定区**：确认目标地图 id、缩写（`ls`/`sj`/`rj`/`hy`/`cm`/`xx`）、区域与 NPC。跨图专名不得混用。
2. **列清单**：本次新增的事件池、事件、任务、NPC、对话、flag 各几个，对照配额（`lexicon.json` 的 `targets`）。
3. **写 JSON**：按现有 schema 写；新字段（`regions`、`objectives`、`next`、`craft/talk/collect`、对话文件）在 Trae 合入 schema 与校验之前不要写进提交。
4. **自检**（见下节清单）。
5. **跑校验**：
   ```bash
   export PATH="/c/Users/Administrator/Desktop/AI工作区/.toolchain/node:$PATH"
   npm run validate -- <仙途 id>   # 例：npm run validate -- yinshi
   ```
6. **交付说明**：改了什么、为什么、校验结果、遗留问题；按 `docs/AI协作交接.md` §7 模板写。

## 文本纪律

- 事件正文 60–160 字；标题 4–8 字；选项标签 2–8 字，是动作不是描述。
- 句子短，少形容词；用动作与器物说话，不写"暖流涌上心头"式抒情。
- 占位符只用 `{place}` 与 `{npc}`，其余花括号不写。
- 正文、标题、选项里不出现拉丁字母；不用感叹号；省略号不连用。
- 主角长生而不老：遇强先退、不炫耀、不说满话；"可以试试"多于"我一定能"。
- 每个 NPC 首次出场只给一个动作 + 一句话，不介绍生平。

## 禁词自检

人工先过一遍，再用命令兜底：

```bash
cd src/content
grep -rn "城市\|分钟\|系统\|面板\|副本\|经验值\|升级\|打怪\|刷怪\|玩家\|角色\|NPC\|Boss\|攻略" maps events quests npcs dialogues 2>/dev/null
```

子串匹配会误报（如"刷"命中"洗刷"），命中后人工确认。完整词表见 `lexicon.json` 的 `banned`。

## 命名与 id

| 对象 | 规则 | 例 |
|---|---|---|
| 地点 | `node_<abbr>_<拼音>` | `node_rj_county` |
| 事件 | `ev_<abbr>_<拼音>` / 冲突 `cf_` | `cf_hy_beast` |
| 任务 | `q_<abbr>_<拼音>`；主线 `q_main_<abbr>_0X` | `q_main_sect_03` |
| 人物 | `npc_<abbr>_<拼音>` | `npc_cm_keeper` |
| 对话 | `dlg_<abbr>_<拼音>` | `dlg_ls_chen_first` |
| flag | `flag.<abbr>_<名字>` | `flag.rj_ferry_done` |
| 事件池 | `<abbr>_<场景>` | `sj_ruin` |

例外：灵山（`lingshan`）是历史数据，地点用 `node_gate` 这类无前缀 id、事件池用 `sect_daily`；新增内容按规则加 `ls` 前缀。

## 数值尺度（练气—筑基）

| 项 | 量级 |
|---|---|
| 灵石 | ±5–30 |
| 修为 | ±15–120 |
| 气力 | 1–6 |
| 仙力伤害 | 上限的 8%–40%，必须 `scale: "max"` |
| 法力 | ±5–30 |
| 心境 / 心魔 | ±1–8 |
| 灵草 / 丹药 | 1–4 株 / 1–2 枚 |
| 检定 dc | 寻常 40–55，凶险 56–70，九死一生 71–85 |

大道印记只在一次性剧情或冲突成功分支给。

## 结构模板

### 事件（当前 schema）

```json
{
  "id": "ev_rj_xxx",
  "title": "四字标题",
  "pools": ["rj_market"],
  "weight": 10,
  "cooldown": 120,
  "text": "六十到一百六十字，只写发生了什么。",
  "choices": [
    { "label": "应下此事", "effects": [{ "target": "g.attrs.lingshi", "op": "add", "value": { "min": 6, "max": 14 } }] },
    { "label": "敛息退走", "effects": [{ "target": "g.attrs.xinjing", "op": "sub", "value": 1 }] }
  ]
}
```

- 冲突加 `"kind": "conflict"`，检定选项用 `check` + `cost` + `success` / `failure`。
- 一次性剧情写 `"once": true`，不写 `cooldown`，用 `cond` 绑定前置 flag 或境界。

### 人物（当前 schema）

```json
{
  "id": "npc_rj_xxx",
  "name": "周县令",
  "role": "县令",
  "realm": 3,
  "lifespan": 70,
  "node": "node_rj_county",
  "relation": 0,
  "note": "一句话性格与来历，20–50 字。"
}
```

人物境界与玩家差距不要过大：主角开局 0 小境，本地图常驻 NPC 建议 0–8，边地头目可到 12。

### 样板阶段新结构（等 schema 就绪再写）

- **区域**：地图顶层 `regions`，节点加 `region`；`unlock` 用 `quest.<id>` / `node.<id>` / `g.realm>=N`，`null` 表示开局开放。
- **主线链**：`objectives` 三环（去 / 见 / 做）+ `next` 串联，无 `deadline`；每章结束用 flag 解锁下一片区域。
- **对话**：`src/content/dialogues/<地图 id>.json`，结构同事件卡，按 `npc` 组织，入口在故人录。
- **once**：每图 6 条，绑定节点事件池；章末钩子单独一条，只有一句、无选项。

样板配额：5 区域、20–25 地点、每池 ≥3 条事件、9 个主线任务、每位主要 NPC ≥3 段对话。

## 自检清单

- [ ] 引用的行动、事件池、物品、印记、地点、事件都存在；每池至少一条事件。
- [ ] 新地点从起点可达；起始点有 `seclude` 四档 + `visit`，危险度 0。
- [ ] 冲突 2–3 条；至少一个 `safe` 与一个 `danger >= 2` 的地点。
- [ ] `travel` 池有本地图事件；池名、flag、id 都带地图前缀。
- [ ] 数值在尺度内；伤害写 `scale: "max"`。
- [ ] 无禁词、无现代计量、无拉丁字母、无感叹号。
- [ ] 文案与地图专名一致（NPC 所在节点、地点描述与地貌相符）。
- [ ] `npm run validate -- <仙途 id>` 通过。

## 常见错误

1. 效果目标不在白名单 —— 只能是 `g.attrs.*`、`g.day`、`g.xiuwei`、`flag.*`、`mark.*`、`item.*`。
2. 事件池没有任何事件仍被地点引用 —— 校验会拦。
3. 任务引用不存在的地点或事件 —— 先写地点与事件，再写任务。
4. 灵山新旧命名混用 —— 新内容用 `ls` 前缀，旧 id 不动。
5. 未经 schema 就写 `regions` / `objectives` / `dialogue` —— 等 Trae 合入格式与校验后再写，否则校验失败。

## 交付

- 一次提交只做一类改动（地图 / 事件 / 任务 / 人物 / 词表）。
- 提交信息用 `content:` 前缀，例如 `content: 灵山样板第二章事件与对话`。
- 收尾按 `docs/AI协作交接.md` §3：typecheck → test → validate → commit → push（推送前先 `git pull --ff-only`）。
