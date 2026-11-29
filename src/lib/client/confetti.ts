// The confetti itself (Part 26): about 90 pieces in the brand's gold, warm rose, teal and black, thrown up from a
// point, falling and turning for 1.6 s on a canvas over the page. It never takes clicks and removes itself.
const COLOURS = ["#0a7066", "#7fe0d2", "#14a394", "#ffb547", "#ffd28a", "#d64545", "#ffffff"]; // teal, mint, marigold, a rose and white (Part 34)
const LIFE = 1600;

type Piece = { x: number; y: number; vx: number; vy: number; w: number; h: number; spin: number; angle: number; colour: string; round: boolean };

export function burst(x: number, y: number, count = 90): void {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", pointerEvents: "none", zIndex: "200" });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);
  const pieces: Piece[] = Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9; // mostly upwards, fanned out
    const speed = 6 + Math.random() * 9;
    return {
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      w: 5 + Math.random() * 6, h: 8 + Math.random() * 8, spin: (Math.random() - 0.5) * 0.4, angle: Math.random() * Math.PI,
      colour: COLOURS[Math.floor(Math.random() * COLOURS.length)], round: Math.random() < 0.25,
    };
  });
  const start = performance.now();
  let last = start;
  const frame = (now: number) => {
    const t = now - start;
    const step = Math.min(2, (now - last) / 16.7); // keep the same speed on slow phones
    last = now;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.globalAlpha = t > LIFE - 400 ? Math.max(0, (LIFE - t) / 400) : 1;
    for (const p of pieces) {
      p.vy += 0.32 * step; // gravity
      p.vx *= 0.985;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.angle += p.spin * step;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.colour;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.angle * 2))); // flips as it turns
      ctx.restore();
    }
    if (t < LIFE) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
  // If the tab is hidden mid-burst (no frames), still clean up.
  window.setTimeout(() => { canvas.remove(); }, LIFE + 1000);
}
