export interface CanvasFit {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
}

/**
 * 按当前 CSS 尺寸与设备像素比重设画布后备分辨率。
 * 尺寸本身交给 CSS 控制：若在此写死内联宽高，画布会与容器尺寸互相锁定，视口变化后无法恢复。
 */
export function fitCanvas(canvas: HTMLCanvasElement): CanvasFit {
  const cssWidth = Math.max(1, canvas.clientWidth);
  const cssHeight = Math.max(1, canvas.clientHeight);
  const dpr = Math.max(1, window.devicePixelRatio || 1);

  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D 画布上下文不可用');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  return { cssWidth, cssHeight, dpr };
}
