import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PATHS, hasWorldContent, loadWorld } from '../src/content';
import {
  auditWorld,
  computeCrossMapSignatures,
  pct,
  renderBaselineMarkdown,
} from '../src/core/homogenization';
import type { World } from '../src/core/world';

const worlds: World[] = PATHS.filter((path) => hasWorldContent(path.id)).map((path) => loadWorld(path.id));
const cross = computeCrossMapSignatures(worlds);
const rows = worlds.map((world) => auditWorld(world, cross));
const markdown = renderBaselineMarkdown(rows, cross);

const reportUrl = new URL('../docs/reviews/第二阶段-同质化基线报告-2027-01-01.md', import.meta.url);
const reportPath = fileURLToPath(reportUrl);
writeFileSync(reportPath, markdown, 'utf8');

for (const row of rows) {
  console.log(
    `${row.mapName}（${row.pathId}）：主线 reach+collect ${pct(row.mainlineReachCollectShare)}，≤2选项 ${pct(row.le2ChoiceShare)}，结局flag ${row.endingFlagCount}，达标个人弧 ${row.qualifiedNpcArcCount}，chainOnly ${row.chainOnlyCount}`,
  );
}
console.log(`\n同质化基线报告已写入：${reportPath}`);
