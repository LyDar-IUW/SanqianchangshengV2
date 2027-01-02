import { fitCanvas } from './canvas';
import { hitTestNode } from './map-render/hit';
import type { Point } from './map-render/layout';
import { drawMap, project, type Camera, type MapScene } from './map-render/render';
import { degradeQuality, qualityTier } from './render-quality';

const MIN_ZOOM = 0.18;
const MAX_ZOOM = 2.4;
const MAX_FRAME_ZOOM = 1.2;
const FRAME_PADDING = 90;
const TAP_SLOP = 8;
const TAP_MS = 500;
interface Gesture {
  startX: number;
  startY: number;
  startTime: number;
  moved: boolean;
  cameraX: number;
  cameraY: number;
  pinchStart: number;
  zoomStart: number;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export class MapView {
  private readonly canvas: HTMLCanvasElement;
  private scene: MapScene;
  private readonly onSelect: (nodeId: string | null) => void;
  private readonly onViewChange: () => void;
  /** 地图每次绘制结束后的同步钩子（供天气等覆盖画布与当前相机同帧对齐，拖动无滞后） */
  onRender: (() => void) | null = null;
  private readonly camera: Camera = { x: 0, y: 0, zoom: 1 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private gesture: Gesture | null = null;
  private viewWidth = 1;
  private viewHeight = 1;
  private pendingFrame: readonly string[] | null = null;
  /** 顶栏与底部浮层占掉的屏幕区域：框选地点时避开它们 */
  private insets = { top: 0, bottom: 0 };
  /** 连续慢帧计数：低端机上画布或离屏层过重时自动降级并重设画布 */
  private slowFrames = 0;

  constructor(
    canvas: HTMLCanvasElement,
    scene: MapScene,
    onSelect: (nodeId: string | null) => void,
    onViewChange: () => void = () => {},
  ) {
    this.canvas = canvas;
    this.scene = scene;
    this.onSelect = onSelect;
    this.onViewChange = onViewChange;

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('contextlost', this.handleContextLost);
    canvas.addEventListener('contextrestored', this.handleContextRestored);
    new ResizeObserver(() => this.resize()).observe(canvas);
    /** 窗口 / 软键盘 / 地址栏 / 旋转都可能改变可视区域；画布尺寸变化后重设后备分辨率 */
    window.addEventListener('resize', this.handleViewport);
    window.addEventListener('orientationchange', this.handleViewport);
    window.visualViewport?.addEventListener('resize', this.handleViewport);

    this.resize();
    /** 慢机首屏布局可能尚未稳定：补几次校正，确保画布按最终视口重设 */
    requestAnimationFrame(() => this.resize());
    window.setTimeout(() => this.resize(), 250);
    window.setTimeout(() => this.resize(), 900);
  }

  setScene(scene: MapScene): void {
    this.scene = scene;
    this.render();
  }

  /** 设置框选时要避让的上下留白（像素）；只影响下一次 frame，不打断当前视角 */
  setInsets(top: number, bottom: number): void {
    this.insets = { top: Math.max(0, top), bottom: Math.max(0, bottom) };
  }

  /** 把给定地点全部框进视野；若视口尚未就绪，会在第一次真实尺寸到来时应用 */
  frame(nodeIds: readonly string[]): void {
    this.pendingFrame = nodeIds;
    if (this.viewWidth > 1) this.applyFrame();
  }

  /** 把镜头移到某个地点上（任务指引 / 寻访人物），保留当前缩放但不低于可读倍率 */
  focus(nodeId: string): void {
    const point = this.scene.layout.positions[nodeId];
    if (!point) return;

    const bounds = this.zoomBounds();
    const zoom = clamp(Math.max(this.camera.zoom, 0.9), bounds.min, bounds.max);
    this.camera.zoom = zoom;
    this.camera.x = point.x;
    const offsetY = (this.insets.top - this.insets.bottom) / 2;
    this.camera.y = point.y - offsetY / zoom;
    this.clampCamera();
    this.render();
  }

  /** 地点在画布内的像素坐标；用于定位与自动化验证 */
  screenPosition(nodeId: string): Point | null {
    const point = this.scene.layout.positions[nodeId];
    if (!point) return null;
    return project(point, this.camera, this.viewWidth, this.viewHeight);
  }

  resize(): void {
    const fit = fitCanvas(this.canvas);
    this.viewWidth = fit.cssWidth;
    this.viewHeight = fit.cssHeight;

    if (this.viewWidth > 1 && this.pendingFrame) this.applyFrame();
    else if (this.viewWidth > 1) this.clampCamera();
    this.render();
  }

  render(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const started = performance.now();
    drawMap(ctx, this.scene, this.camera, this.viewWidth, this.viewHeight);
    const elapsed = performance.now() - started;

    /** 慢帧自检：连续两帧绘制过慢时自动降到低端档并重设画布，避免卡死或半屏黑屏 */
    if (this.viewWidth > 1 && this.viewHeight > 1 && qualityTier().id !== 'low') {
      if (elapsed > qualityTier().slowFrameMs) {
        this.slowFrames += 1;
        if (this.slowFrames >= 2) {
          this.slowFrames = 0;
          if (degradeQuality()) {
            this.resize();
            return;
          }
        }
      } else {
        this.slowFrames = 0;
      }
    }

    this.onViewChange();
    this.onRender?.();
  }

  /** 只读相机快照：供世界坐标天气层按同一相机投影 */
  getCamera(): Camera {
    return { x: this.camera.x, y: this.camera.y, zoom: this.camera.zoom };
  }

  /**
   * 缩放范围。下限固定为 MIN_ZOOM，允许缩到世界小于视口（四周留白），
   * 这样玩家可以把整张地图缩到很小，避开界面遮挡；上限随视口放大以免世界填不满视口。
   */
  private zoomBounds(): { min: number; max: number } {
    const { width, height } = this.scene.layout;
    const cover = Math.max(this.viewWidth / width, this.viewHeight / height);
    return { min: MIN_ZOOM, max: Math.max(MAX_ZOOM, cover) };
  }

  private applyFrame(): void {
    const ids = this.pendingFrame;
    this.pendingFrame = null;
    if (!ids) return;

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const id of ids) {
      const point = this.scene.layout.positions[id];
      if (!point) continue;
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }

    if (!Number.isFinite(minX)) return;

    const boxWidth = maxX - minX + FRAME_PADDING * 2;
    const boxHeight = maxY - minY + FRAME_PADDING * 2;
    const availableHeight = Math.max(1, this.viewHeight - this.insets.top - this.insets.bottom);
    const zoom = Math.min(this.viewWidth / boxWidth, availableHeight / boxHeight);

    const bounds = this.zoomBounds();
    this.camera.zoom = clamp(Math.min(zoom, MAX_FRAME_ZOOM), bounds.min, bounds.max);
    this.camera.x = (minX + maxX) / 2;
    const offsetY = (this.insets.top - this.insets.bottom) / 2;
    this.camera.y = (minY + maxY) / 2 - offsetY / this.camera.zoom;
    this.clampCamera();
    this.render();
  }

  private clampCamera(): void {
    const { width, height } = this.scene.layout;
    const { min, max } = this.zoomBounds();
    this.camera.zoom = clamp(this.camera.zoom, min, max);

    const halfWidth = this.viewWidth / (2 * this.camera.zoom);
    const halfHeight = this.viewHeight / (2 * this.camera.zoom);

    this.camera.x =
      halfWidth * 2 >= width ? width / 2 : clamp(this.camera.x, halfWidth, width - halfWidth);
    this.camera.y =
      halfHeight * 2 >= height ? height / 2 : clamp(this.camera.y, halfHeight, height - halfHeight);
  }

  private readonly handleViewport = (): void => {
    this.resize();
  };

  private readonly handleContextLost = (event: Event): void => {
    /** 阻止浏览器默认的永久丢失；恢复后按当前尺寸重建画布并重绘 */
    event.preventDefault();
  };

  private readonly handleContextRestored = (): void => {
    this.resize();
  };

  private pinchDistance(): number {
    const points = [...this.pointers.values()];
    const a = points[0];
    const b = points[1];
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private pick(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    return hitTestNode(
      this.scene,
      this.camera,
      this.viewWidth,
      this.viewHeight,
      clientX - rect.left,
      clientY - rect.top,
    );
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // 自动化验证用的合成事件没有活动指针，捕获会抛错，忽略即可
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (this.pointers.size === 1) {
      this.gesture = {
        startX: event.clientX,
        startY: event.clientY,
        startTime: performance.now(),
        moved: false,
        cameraX: this.camera.x,
        cameraY: this.camera.y,
        pinchStart: 0,
        zoomStart: this.camera.zoom,
      };
      return;
    }

    if (this.pointers.size === 2 && this.gesture) {
      this.gesture.moved = true;
      this.gesture.pinchStart = this.pinchDistance();
      this.gesture.zoomStart = this.camera.zoom;
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const gesture = this.gesture;
    if (!gesture) return;

    if (this.pointers.size === 1) {
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      if (!gesture.moved && Math.abs(dx) + Math.abs(dy) > TAP_SLOP) gesture.moved = true;
      if (!gesture.moved) return;

      this.camera.x = gesture.cameraX - dx / this.camera.zoom;
      this.camera.y = gesture.cameraY - dy / this.camera.zoom;
      this.clampCamera();
      this.render();
      return;
    }

    if (this.pointers.size === 2 && gesture.pinchStart > 0) {
      const distance = this.pinchDistance();
      if (distance <= 0) return;
      this.camera.zoom = clamp(
        (gesture.zoomStart * distance) / gesture.pinchStart,
        MIN_ZOOM,
        MAX_ZOOM,
      );
      this.clampCamera();
      this.render();
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const hadPointer = this.pointers.delete(event.pointerId);
    const gesture = this.gesture;

    /** 三指变两指：重新记录双指基准，避免沿用旧间距造成缩放突跳 */
    if (this.pointers.size === 2 && gesture) {
      gesture.moved = true;
      gesture.pinchStart = this.pinchDistance();
      gesture.zoomStart = this.camera.zoom;
      return;
    }

    /**
     * 双指缩合松手后只剩一指：拖拽基准必须取「仍在屏幕上的那根手指」的位置。
     * 若用刚抬起手指的坐标重置基准，剩余手指稍一移动就会被算成两指间距的位移，地图瞬间跳动。
     */
    if (this.pointers.size === 1 && gesture) {
      const remaining = this.pointers.values().next().value;
      gesture.startX = remaining?.x ?? event.clientX;
      gesture.startY = remaining?.y ?? event.clientY;
      gesture.cameraX = this.camera.x;
      gesture.cameraY = this.camera.y;
      gesture.moved = true;
      gesture.pinchStart = 0;
      gesture.zoomStart = this.camera.zoom;
      return;
    }

    if (this.pointers.size > 0 || !gesture || !hadPointer) return;

    const elapsed = performance.now() - gesture.startTime;
    if (!gesture.moved && elapsed < TAP_MS) {
      this.onSelect(this.pick(event.clientX, event.clientY));
    }
    this.gesture = null;
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();

    const rect = this.canvas.getBoundingClientRect();
    const px = event.clientX - rect.left - this.viewWidth / 2;
    const py = event.clientY - rect.top - this.viewHeight / 2;

    const worldX = this.camera.x + px / this.camera.zoom;
    const worldY = this.camera.y + py / this.camera.zoom;

    const nextZoom = clamp(
      this.camera.zoom * Math.exp(-event.deltaY * 0.0015),
      MIN_ZOOM,
      MAX_ZOOM,
    );

    this.camera.zoom = nextZoom;
    this.camera.x = worldX - px / nextZoom;
    this.camera.y = worldY - py / nextZoom;
    this.clampCamera();
    this.render();
  };
}
