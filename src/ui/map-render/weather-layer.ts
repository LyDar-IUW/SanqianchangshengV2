/**
 * 天气覆盖画布控制器：独立于世界底图 110ms/170ms 环境重绘，按 30fps（低端档 24fps）绘制透明天气层。
 * 只画轻量路径，不重算地貌/云海离屏层；弹窗/菜单/切后台时停止粒子绘制，节省低端机算力。
 */

import { fitCanvas } from '../canvas';
import { qualityTier } from '../render-quality';
import { drawMapWeather, type WeatherCamera } from './weather-render';
import {
  soundMixForSnapshot,
  strikeTimingForWindow,
  weatherAt,
  type WeatherKind,
  type WeatherSnapshot,
} from '../weather-core';
import type { WeatherSoundMix } from '../weather-core';

export interface WeatherLayerOptions {
  canvas: HTMLCanvasElement;
  getMapInfo: () => { mapId: string; inSubmap: boolean };
  getCamera: () => WeatherCamera;
  isPaused: () => boolean;
  onAudioSync: (mix: WeatherSoundMix) => void;
  onThunder: (strength: number, rumbleDelaySeconds: number) => void;
  onWeatherNotice?: (label: string) => void;
  initialOverride?: WeatherKind | null;
}

export const WEATHER_TIMELINE_SEED = 2027;

export class MapWeatherLayer {
  private readonly canvas: HTMLCanvasElement;
  private readonly options: WeatherLayerOptions;
  private override: WeatherKind | null;
  private rafId = 0;
  private running = false;
  private lastDrawAt = 0;
  private lastAudioAt = 0;
  private viewWidth = 1;
  private viewHeight = 1;
  private current: WeatherSnapshot | null = null;
  private lastSceneKey = '';
  private lastNoticeLabel = '';
  private lastThunderStrike: number | null = null;
  private started = false;
  private lastVisualDrawAt = 0;
  private lastCamX = Number.NaN;
  private lastCamY = Number.NaN;
  private lastCamZoom = Number.NaN;

  constructor(options: WeatherLayerOptions) {
    this.canvas = options.canvas;
    this.options = options;
    this.override = options.initialOverride ?? null;
    const onResize = (): void => this.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    this.resize();
  }

  resize(): void {
    const fit = fitCanvas(this.canvas);
    this.viewWidth = fit.cssWidth;
    this.viewHeight = fit.cssHeight;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const tick = (now: number): void => {
      if (!this.running) return;
      this.step(now);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    window.cancelAnimationFrame(this.rafId);
  }

  setOverride(kind: WeatherKind | null): void {
    this.override = kind;
  }

  getOverride(): WeatherKind | null {
    return this.override;
  }

  snapshot(): WeatherSnapshot {
    if (this.current) return this.current;
    const { mapId, inSubmap } = this.options.getMapInfo();
    return weatherAt(mapId, performance.now() / 1000, WEATHER_TIMELINE_SEED, this.override, inSubmap);
  }

  /** 立即重绘一帧并同步音效（供测试脚本设置 override 后同步取画布像素，避免等待后台帧） */
  renderNow(nowMs = performance.now()): WeatherSnapshot {
    this.drawFrame(nowMs);
    this.lastVisualDrawAt = performance.now();
    this.lastAudioAt = performance.now();
    this.syncAudio();
    return this.current ?? this.snapshot();
  }

  /** 由 MapView.onRender 同步调用：地图拖动/缩放每画完一帧就用同一相机重画天气层，消除跟随滞后 */
  renderVisual(nowMs = performance.now()): void {
    const cam = this.options.getCamera();
    const sameCam = this.lastCamX === cam.x && this.lastCamY === cam.y && this.lastCamZoom === cam.zoom;
    if (sameCam && nowMs - this.lastVisualDrawAt < 5) return;
    this.lastVisualDrawAt = nowMs;
    this.drawFrame(nowMs, true);
  }

  private step(now: number): void {
    const tier = qualityTier().id;
    const minInterval = tier === 'low' ? 1000 / 24 : 1000 / 30;
    const paused = this.options.isPaused() || document.visibilityState !== 'visible';
    const sceneKey = this.sceneKey();

    const sceneChanged = sceneKey !== this.lastSceneKey;
    if (!paused && (now - this.lastDrawAt >= minInterval || sceneChanged)) {
      this.lastDrawAt = now;
      this.drawFrame(now);
    } else if (paused && sceneChanged) {
      // 切秘境/换地图时即使处于弹窗暂停也清空或重绘一次，避免残留上一张地图的天气
      this.lastDrawAt = now;
      this.drawFrame(now);
    }

    if (now - this.lastAudioAt >= 200 || sceneKey !== this.lastSceneKey) {
      this.lastAudioAt = now;
      this.syncAudio();
    }
  }

  private sceneKey(): string {
    const info = this.options.getMapInfo();
    return `${info.mapId}:${info.inSubmap}:${String(this.override)}`;
  }

  private drawFrame(now: number, fromMapRender = false): void {
    const { mapId, inSubmap } = this.options.getMapInfo();
    const nowSec = now / 1000;
    const sceneKey = this.sceneKey();
    this.lastSceneKey = sceneKey;

    const snap = weatherAt(mapId, nowSec, WEATHER_TIMELINE_SEED, this.override, inSubmap);
    this.current = snap;
    const cam = this.options.getCamera();
    this.lastCamX = cam.x;
    this.lastCamY = cam.y;
    this.lastCamZoom = cam.zoom;

    const ctx = this.canvas.getContext('2d');
    if (ctx) {
      if (this.canvas.clientWidth !== this.viewWidth || this.canvas.clientHeight !== this.viewHeight) {
        this.resize();
      }
      drawMapWeather(ctx, this.viewWidth, this.viewHeight, snap, qualityTier().id, cam);
    }

    // 自然天气主导标签变化时给一条轻提示（初次挂载或切秘境不刷屏）
    if (snap.enabled && snap.label !== this.lastNoticeLabel) {
      const isInitial = !this.started || this.lastNoticeLabel === '';
      this.lastNoticeLabel = snap.label;
      if (!isInitial && !fromMapRender && !this.options.isPaused()) {
        this.options.onWeatherNotice?.(snap.label);
      }
    }
    this.started = true;
  }

  private syncAudio(): void {
    const snap = this.current ?? this.snapshot();
    this.options.onAudioSync(soundMixForSnapshot(snap));

    // 闪电出现瞬间调度雷声（延迟到达由 Web Audio 时钟精确控制）；同一闪电只触发一次
    if (snap.strikeId !== null && snap.strikeId !== this.lastThunderStrike) {
      this.lastThunderStrike = snap.strikeId;
      const timing = strikeTimingForWindow(snap.strikeId, WEATHER_TIMELINE_SEED);
      this.options.onThunder(Math.max(0.2, snap.thunder), timing.soundDelaySeconds);
    } else if (snap.strikeId === null && this.lastThunderStrike !== null) {
      // 两次闪电间隔至少 6.78 秒，闪烁尾 0.72s，置空不会影响下一次唯一 id 去重
      this.lastThunderStrike = null;
    }
  }
}
