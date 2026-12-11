import { fade } from '../palette';
import { hash01 } from './noise';

/**
 * 云团精灵：先离屏画好一团柔边云，再按需缩放贴到地图上，
 * 这样逐帧绘制云海的开销与云团数量无关。
 */

const SPRITE_WIDTH = 360;
const SPRITE_HEIGHT = 150;
const PUFFS = 9;
const VARIANTS = 4;

const sprites = new Map<string, HTMLCanvasElement[]>();

function buildSprite(color: string, index: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_WIDTH;
  canvas.height = SPRITE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const seed = index * 97 + 5;
  for (let i = 0; i < PUFFS; i++) {
    const t = i / (PUFFS - 1);
    const lift = Math.sin(t * Math.PI);
    const x = SPRITE_WIDTH * (0.14 + 0.72 * t) + (hash01(i * 3 + 1, seed) - 0.5) * 30;
    const y = SPRITE_HEIGHT * 0.62 - lift * 26 - hash01(i * 3 + 3, seed) * 12;
    const radius = 26 + lift * 46 + hash01(i * 3 + 2, seed) * 14;

    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, fade(color, 0.9));
    gradient.addColorStop(0.55, fade(color, 0.35));
    gradient.addColorStop(1, fade(color, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

/** 以 (x, y) 为中心画一团宽 width 的云 */
export function drawCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  opacity: number,
  index: number,
  color: string,
): void {
  let set = sprites.get(color);
  if (!set) {
    set = Array.from({ length: VARIANTS }, (_, i) => buildSprite(color, i));
    sprites.set(color, set);
  }

  const sprite = set[index % set.length];
  if (!sprite) return;

  const height = (width * SPRITE_HEIGHT) / SPRITE_WIDTH;
  ctx.globalAlpha = opacity;
  ctx.drawImage(sprite, x - width / 2, y - height / 2, width, height);
  ctx.globalAlpha = 1;
}
