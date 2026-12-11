import './styles.css';
import { fitCanvas } from './ui/canvas';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('找不到 #app 容器');

app.innerHTML = `
  <main class="page">
    <h1 class="title">三千长生</h1>
    <p class="subtitle">M0-A 项目基线</p>
    <canvas class="stage" id="stage"></canvas>
    <p class="note">零位图验证：上方墨环由 Canvas 2D 实时绘制，未加载任何图片资源。</p>
  </main>
`;

const stage = document.querySelector<HTMLCanvasElement>('#stage');
if (!stage) throw new Error('找不到 #stage 画布');
const canvas: HTMLCanvasElement = stage;

function render(): void {
  const { cssWidth, cssHeight } = fitCanvas(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const cx = cssWidth / 2;
  const cy = cssHeight / 2;
  const radius = Math.min(cssWidth, cssHeight) * 0.32;

  ctx.strokeStyle = '#1c1a17';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI * 0.6, Math.PI * 1.25);
  ctx.stroke();
}

render();
new ResizeObserver(render).observe(canvas);
window.addEventListener('resize', render);
