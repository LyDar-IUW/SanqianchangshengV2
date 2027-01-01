import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PATHS, hasWorldContent, loadWorld } from '../src/content';
import {
  auditWorld,
  computeCrossMapSignatures,
  pct,
  renderAcceptanceMarkdown,
  renderBaselineMarkdown,
} from '../src/core/homogenization';
import type { World } from '../src/core/world';

const worlds: World[] = PATHS.filter((path) => hasWorldContent(path.id)).map((path) => loadWorld(path.id));
const cross = computeCrossMapSignatures(worlds);
const rows = worlds.map((world) => auditWorld(world, cross));

const acceptanceMode = process.argv.includes('--acceptance');
const markdown = acceptanceMode ? renderAcceptanceMarkdown(rows, cross) : renderBaselineMarkdown(rows, cross);
const fileName = acceptanceMode
  ? '第二阶段-同质化验收对比报告-2027-01-01.md'
  : '第二阶段-同质化基线报告-2027-01-01.md';
const reportUrl = new URL(`../docs/reviews/${fileName}`, import.meta.url);
const reportPath = fileURLToPath(reportUrl);
writeFileSync(reportPath, markdown, 'utf8');

for (const row of rows) {
  console.log(
    `${row.mapName}（${row.pathId}）：主线 reach+collect ${pct(row.mainlineReachCollectShare)}，≤2选项 ${pct(row.le2ChoiceShare)}，结局flag ${row.endingFlagCount}，达标个人弧 ${row.qualifiedNpcArcCount}，chainOnly ${row.chainOnlyCount}，全任务签名重复 ${pct(row.allQuestSignatureRepeatRate)}`,
  );
}
console.log(`\n同质化报告已写入：${reportPath}`);
