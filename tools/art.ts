import { existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { isNodeArtPng } from './art-scope';

/** 只处理 public/art/nodes/：立绘、图标、事件插画、主场景等 PNG 不在转换范围内 */
const ART_ROOT = fileURLToPath(new URL('../public/art/', import.meta.url));
const NODES_ROOT = join(ART_ROOT, 'nodes');
/** 地点立绘在菜单里显示，可以缩得较小 */
const MAX_WIDTH = 720;
const QUALITY = 82;

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

const sources = (existsSync(NODES_ROOT) ? walk(NODES_ROOT) : []).filter((file) =>
  isNodeArtPng(relative(ART_ROOT, file)),
);
if (sources.length === 0) {
  console.log('没有需要压缩的 PNG（仅扫描 public/art/nodes/）。');
} else {
  let before = 0;
  let after = 0;

  for (const file of sources) {
    const target = file.replace(/\.png$/i, '.webp');
    const info = await sharp(file)
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toFile(target);

    before += statSync(file).size;
    after += info.size;
    unlinkSync(file);
    const label = relative(ART_ROOT, file).replace(/\\/g, '/');
    console.log(`public/art/${label} → webp  ${(info.size / 1024).toFixed(0)} KB`);
  }

  console.log(`\n共 ${sources.length} 张（仅 public/art/nodes/）：${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(2)} MB`);
}
