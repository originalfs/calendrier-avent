// Effets visuels : neige, particules dorées, cœurs, pluie d'étoiles.
// Tous désactivés si l'utilisateur préfère réduire les animations.

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const dpr = () => Math.min(window.devicePixelRatio || 1, 1.5);

function fitCanvas(canvas) {
  const r = dpr();
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * r);
  canvas.height = Math.round(h * r);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(r, 0, 0, r, 0, 0);
  return { ctx, w, h };
}

/** Neige légère en arrière-plan. Se met en pause quand l'onglet est caché. */
export function startSnow(canvas) {
  if (reducedMotion()) return;
  let { ctx, w, h } = fitCanvas(canvas);
  const count = () => Math.min(70, Math.round((w * h) / 9000));
  const make = (top) => ({
    x: Math.random() * w,
    y: top ? -10 : Math.random() * h,
    r: 0.8 + Math.random() * 2.2,
    vy: 0.25 + Math.random() * 0.6,
    sway: Math.random() * Math.PI * 2,
    a: 0.35 + Math.random() * 0.5,
  });
  let flakes = Array.from({ length: count() }, () => make(false));
  let last = performance.now();
  let raf = 0;

  function frame(t) {
    const dt = Math.min(50, t - last) / 16.7;
    last = t;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fffaf1';
    for (const f of flakes) {
      f.sway += 0.012 * dt;
      f.y += f.vy * dt;
      f.x += Math.sin(f.sway) * 0.35 * dt;
      if (f.y > h + 8) Object.assign(f, make(true));
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      ({ ctx, w, h } = fitCanvas(canvas));
      flakes = Array.from({ length: count() }, () => make(false));
    }, 200);
  });
}

const GOLDS = ['#f8eac0', '#f1d993', '#e2bd65', '#c99a3f', '#fffaf1'];
const FESTIVE = [...GOLDS, '#d9576f', '#86203a', '#2b5e46'];

/** Système de particules sur un canvas plein écran (gerbes et pluie d'étoiles). */
export function createFx(canvas) {
  let particles = [];
  let raf = 0;
  let ctx;
  let w;
  let h;

  function ensureRunning() {
    if (raf) return;
    ({ ctx, w, h } = fitCanvas(canvas));
    let last = performance.now();
    const frame = (t) => {
      const dt = Math.min(50, t - last) / 16.7;
      last = t;
      ctx.clearRect(0, 0, w, h);
      particles = particles.filter((p) => p.life > 0);
      for (const p of particles) {
        p.vy += p.g * dt;
        p.vx *= 0.985;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.life -= dt;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 30));
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.shape === 0) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill(); }
        else if (p.shape === 1) { ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); }
        else { star(ctx, p.size); }
        ctx.restore();
      }
      if (particles.length) raf = requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, w, h); raf = 0; }
    };
    raf = requestAnimationFrame(frame);
  }

  return {
    /** Gerbe de particules depuis (x, y). */
    burst({ x = window.innerWidth / 2, y = window.innerHeight * 0.4, count = 70, festive = false, power = 1 } = {}) {
      if (reducedMotion()) return;
      const colors = festive ? FESTIVE : GOLDS;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (2 + Math.random() * 6) * power;
        particles.push({
          x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 3 * power,
          g: 0.12, size: 4 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
          life: 60 + Math.random() * 60, color: colors[(Math.random() * colors.length) | 0],
          shape: (Math.random() * 3) | 0,
        });
      }
      ensureRunning();
    },
    /** Pluie d'étoiles dorées (24 décembre). */
    starRain(durationMs = 4500) {
      if (reducedMotion()) return;
      const end = performance.now() + durationMs;
      const tick = () => {
        for (let i = 0; i < 3; i++) {
          particles.push({
            x: Math.random() * window.innerWidth, y: -12, vx: (Math.random() - 0.5) * 0.6, vy: 1.5 + Math.random() * 2.5,
            g: 0.01, size: 6 + Math.random() * 8, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.08,
            life: 220, color: GOLDS[(Math.random() * GOLDS.length) | 0], shape: 2,
          });
        }
        ensureRunning();
        if (performance.now() < end) setTimeout(tick, 70);
      };
      tick();
    },
    clear() { particles = []; },
  };
}

function star(ctx, size) {
  const r = size / 2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.45 : r;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
}

/** Petits cœurs qui montent (petits mots). */
export function floatHearts(container, count = 14) {
  if (reducedMotion()) return;
  const colors = ['#d9576f', '#e98a9b', '#f1d993', '#b13a57'];
  for (let i = 0; i < count; i++) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'floating-heart');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#i-heart');
    svg.append(use);
    svg.style.setProperty('--x', `${5 + Math.random() * 90}%`);
    svg.style.setProperty('--s', `${14 + Math.random() * 18}px`);
    svg.style.setProperty('--d', `${4 + Math.random() * 3}s`);
    svg.style.setProperty('--delay', `${1.2 + Math.random() * 2.5}s`);
    svg.style.setProperty('--drift', `${(Math.random() - 0.5) * 80}px`);
    svg.style.setProperty('--c', colors[i % colors.length]);
    svg.addEventListener('animationend', () => svg.remove());
    container.append(svg);
  }
}

/** Guirlande lumineuse en haut de page. */
export function buildGarland(el) {
  const colors = ['#f1d993', '#d9576f', '#9fd3a8', '#f8eac0', '#e2bd65'];
  const n = Math.max(9, Math.min(18, Math.round(window.innerWidth / 34)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const b = document.createElement('span');
    b.className = 'bulb';
    b.style.setProperty('--x', `${t * 100}%`);
    // Suit l'arc de la guirlande (bord inférieur d'une demi-ellipse).
    b.style.setProperty('--y', `${8 + Math.sin(t * Math.PI) * 24}px`);
    b.style.setProperty('--c', colors[i % colors.length]);
    b.style.setProperty('--d', `${2 + (i % 4) * 0.7}s`);
    b.style.setProperty('--delay', `${(i % 5) * 0.4}s`);
    el.append(b);
  }
}
