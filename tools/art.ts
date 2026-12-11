import { readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = 'public/art';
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

const sources = walk(ROOT).filter((file) => file.endsWith('.png'));
if (sources.length === 0) {
  console.log('没有需要压缩的 PNG。');
} else {
  let before = 0;
  let after = 0;

  for (const file of sources) {
    const target = file.replace(/\.png$/, '.webp');
    const info = await sharp(file)
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toFile(target);

    before += statSync(file).size;
    after += info.size;
    unlinkSync(file);
    console.log(`${file} → ${target}  ${(info.size / 1024).toFixed(0)} KB`);
  }

  console.log(`\n共 ${sources.length} 张：${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(2)} MB`);
}
