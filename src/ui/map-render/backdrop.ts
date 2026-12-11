let image: HTMLImageElement | null = null;
let requested = false;

/** 载入地图底图；载入完成前渲染器使用程序化天空作为回退 */
export function loadBackdrop(src: string): void {
  if (requested) return;
  requested = true;

  const element = new Image();
  element.addEventListener('load', () => {
    image = element;
  });
  element.addEventListener('error', () => {
    requested = false;
  });
  element.src = src;
}

export function backdrop(): HTMLImageElement | null {
  return image;
}
