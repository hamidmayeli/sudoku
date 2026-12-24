/**
 * End-of-game animation: the last digit is fired from its number-pad key into
 * the last empty cell, blows every digit off the board, and after a pause they
 * all fly back home.
 *
 * It only draws on a temporary canvas and sets inline styles on elements React
 * renders, so React's own output is never changed; `cleanUp` removes it all.
 */

/** How long the scattered digits lie still before flying home */
const PAUSE_BEFORE_HOME = 1.5;

const CHARGE_TIME = 0.26; // the key pulls back
const FLIGHT_TIME = 0.72;
const HIT_FREEZE = 0.07; // a held beat right at impact
const MIN_SCATTER = 2; // seconds after the hit before the pile may count as settled
const MAX_SCATTER = 3.5;
const HOME_TIME = 0.6;
const GRAVITY = 2300; // px/s²

const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** A digit knocked off the board */
interface Body {
  cell: HTMLElement;
  value: HTMLElement;
  img: HTMLCanvasElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  r: number; // collision radius
  px: number; // font size
  wait: number; // seconds until the shockwave (or the trip home) reaches it
  near: number; // > 0: tumbles towards the viewer
  age: number;
  fromX: number;
  fromY: number;
  home: boolean;
}

interface Particle {
  smoke: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
  rot: number;
  vr: number;
  color: string;
}

interface Shot {
  from: { x: number; y: number };
  to: { x: number; y: number; w: number };
  vy: number;
  g: number;
  t: number;
  img: HTMLCanvasElement;
  px: number;
  spin: number;
}

interface BlastOptions {
  /** Element holding the board and the number pad; it shakes on impact */
  game: HTMLElement;
  last: { row: number; col: number };
  onDone: () => void;
}

const centre = (el: HTMLElement): { x: number; y: number; w: number } => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
};

/** Plays the animation. Returns a function that stops it and restores the page. */
export const playVictoryBlast = ({ game, last, onDone }: BlastOptions): (() => void) => {
  const target = game.querySelector<HTMLElement>(`[data-cell="${last.row}-${last.col}"]`);
  const targetValue = target?.querySelector<HTMLElement>('.cell-value');
  const digit = targetValue?.textContent ?? '';
  const key = game.querySelector<HTMLElement>(`[data-key="${digit}"]`);
  const keyDigit = key?.querySelector<HTMLElement>('.keypad-digit');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!target || !targetValue || !key || !keyDigit || !ctx) {
    onDone();
    return () => {};
  }

  const css = getComputedStyle(document.documentElement);
  const token = (name: string): string => css.getPropertyValue(name).trim();
  const color = { ink: token('--ink'), user: token('--user'), accent: token('--accent'), muted: token('--muted') };
  const font = token('--font-digit');

  const styled = new Set<HTMLElement>();
  const style = (el: HTMLElement, props: Record<string, string>): void => {
    styled.add(el);
    for (const [name, value] of Object.entries(props)) el.style.setProperty(name, value);
  };
  const animations: Animation[] = [];
  const animate = (el: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions): void => {
    animations.push(el.animate(frames, options));
  };

  let W = 0;
  let H = 0;
  const resize = (): void => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * ratio;
    canvas.height = H * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  };

  // Each glyph is drawn once, large, then reused as an image
  const sprites = new Map<string, HTMLCanvasElement>();
  const sprite = (text: string, fill: string, weight: number): HTMLCanvasElement => {
    const id = `${text}|${fill}|${weight}`;
    const known = sprites.get(id);
    if (known) return known;
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d')!;
    g.font = `${weight} 120px ${font}`;
    g.textAlign = 'center';
    g.fillStyle = fill;
    const m = g.measureText(text);
    g.fillText(text, 80, 80 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    sprites.set(id, c);
    return c;
  };
  const drawDigit = (img: HTMLCanvasElement, x: number, y: number, px: number, rot: number): void => {
    const size = (px * 160) / 120;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.drawImage(img, -size / 2, -size / 2, size, size);
    ctx.restore();
  };

  // Soft-edged smoke puff
  const puff = document.createElement('canvas');
  puff.width = puff.height = 64;
  const puffCtx = puff.getContext('2d')!;
  puffCtx.fillStyle = color.muted;
  puffCtx.globalAlpha = 0.1;
  for (let i = 0; i < 16; i++) {
    puffCtx.beginPath();
    puffCtx.arc(32, 32, 32 * (1 - i / 18), 0, TAU);
    puffCtx.fill();
  }

  let phase: 'charge' | 'flight' | 'scatter' | 'pause' | 'home' = 'charge';
  let clock = 0; // seconds in the current phase
  let freeze = 0;
  let flash = 0;
  let shot: Shot | null = null;
  let ring: { x: number; y: number; t: number } | null = null;
  let bodies: Body[] = [];
  let particles: Particle[] = [];
  let previous = performance.now();
  let frame = 0;

  const enter = (next: typeof phase): void => {
    phase = next;
    clock = 0;
  };

  const onResize = (): void => {
    resize();
    // The floor moved (a phone was turned, say): let the pile fall and settle again
    if (phase === 'pause') {
      phase = 'scatter';
      clock = MIN_SCATTER;
    }
  };

  const addSmoke = (x: number, y: number, angle: number, speed: number, r: number, max: number): void => {
    particles.push({
      smoke: true, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      r, life: 0, max, rot: 0, vr: 0, color: '',
    });
  };
  const addSpark = (x: number, y: number, angle: number, speed: number): void => {
    particles.push({
      smoke: false, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      r: rnd(2, 5), life: 0, max: rnd(0.35, 0.9), rot: rnd(0, TAU), vr: rnd(-14, 14),
      color: Math.random() < 0.6 ? color.accent : color.ink,
    });
  };

  const launch = (): void => {
    enter('flight');
    const from = centre(key);
    const to = centre(target);
    // Solve the throw for a chosen top of the arc and a fixed flight time
    const top = Math.min(from.y, to.y) - clamp(to.y * 0.55, 70, 190);
    const g = 2 * ((Math.sqrt(from.y - top) + Math.sqrt(to.y - top)) / FLIGHT_TIME) ** 2;
    const vy = -Math.sqrt(2 * g * (from.y - top));
    shot = {
      from, to, vy, g, t: 0,
      img: sprite(digit, color.accent, 800),
      px: to.w * 0.62,
      spin: TAU * (to.x < from.x ? -2 : 2),
    };
    style(keyDigit, { visibility: 'hidden' });
    animations.forEach(a => a.cancel()); // let go of the pulled-back key
    animate(
      key,
      [
        { transform: 'translateY(16px) scale(0.92)' },
        { transform: 'translateY(-3px)', offset: 0.6 },
        { transform: 'none' },
      ],
      { duration: 420, easing: 'ease-out' }
    );
    const aim = Math.atan2(vy, (to.x - from.x) / FLIGHT_TIME);
    for (let i = 0; i < 16; i++) {
      addSmoke(from.x, from.y - 8, aim + rnd(-0.5, 0.5), rnd(80, 420), rnd(7, 15), rnd(0.4, 0.8));
    }
    for (let i = 0; i < 14; i++) addSpark(from.x, from.y - 10, aim + rnd(-0.4, 0.4), rnd(300, 800));
  };

  const impact = (at: Shot['to']): void => {
    enter('scatter');
    shot = null;
    freeze = HIT_FREEZE;
    flash = 1;
    ring = { x: at.x, y: at.y, t: 0 };

    for (const cell of game.querySelectorAll<HTMLElement>('[data-cell]')) {
      const value = cell.querySelector<HTMLElement>('.cell-value');
      if (cell === target || !value) continue;
      const { x, y } = centre(cell);
      const dx = x - at.x;
      const dy = y - at.y;
      const dist = Math.hypot(dx, dy) || 1;
      const angle = Math.atan2(dy, dx) + rnd(-0.28, 0.28);
      const speed = (430 + 1250 * Math.exp(-dist / (at.w * 3.2))) * rnd(0.75, 1.3);
      const given = cell.classList.contains('initial');
      bodies.push({
        cell, value, x, y,
        img: sprite(value.textContent ?? '', given ? color.ink : color.user, given ? 700 : 500),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rnd(260, 620),
        rot: 0,
        vr: rnd(-13, 13),
        r: at.w * 0.29,
        px: at.w * 0.54,
        wait: dist / 2600,
        near: Math.random() < 0.2 ? rnd(1.1, 2.2) : 0,
        age: 0,
        fromX: 0,
        fromY: 0,
        home: false,
      });
      style(value, { visibility: 'hidden' });
      const push = (at.w * 0.22) / dist;
      animate(
        cell,
        [
          { transform: 'none' },
          { transform: `translate(${dx * push}px, ${dy * push}px) scale(0.82)`, offset: 0.3 },
          { transform: 'none' },
        ],
        { duration: 460, delay: dist / 2.6, easing: 'ease-out' }
      );
    }

    style(targetValue, { visibility: 'visible' });
    style(target, { background: 'var(--accent)', color: 'var(--accent-ink)', 'box-shadow': 'none' });
    animate(
      target,
      [{ transform: 'scale(1.9)' }, { transform: 'scale(0.85)', offset: 0.45 }, { transform: 'none' }],
      { duration: 520, easing: 'ease-out' }
    );

    const shake: Keyframe[] = [];
    for (let i = 0; i < 12; i++) {
      const f = (1 - i / 12) ** 2 * 13;
      shake.push({ transform: `translate(${rnd(-f, f)}px, ${rnd(-f, f)}px) rotate(${rnd(-f, f) / 14}deg)` });
    }
    // Keep the shake from making the page scrollable for a moment
    if (game.parentElement) style(game.parentElement, { overflow: 'clip' });
    animate(game, [...shake, { transform: 'none' }], { duration: 560 });

    for (let i = 0; i < 46; i++) addSpark(at.x, at.y, rnd(0, TAU), rnd(200, 1150));
    for (let i = 0; i < 20; i++) addSmoke(at.x, at.y, rnd(0, TAU), rnd(40, 330), rnd(12, 26), rnd(0.6, 1.2));
  };

  // The cells nearest the hit are filled first
  const flyHome = (): void => {
    enter('home');
    const hit = centre(target);
    for (const b of bodies) {
      const to = centre(b.cell);
      b.fromX = b.x;
      b.fromY = b.y;
      b.rot %= TAU;
      b.wait = (Math.hypot(to.x - hit.x, to.y - hit.y) / hit.w) * 0.055 + rnd(0, 0.08);
    }
  };

  const moveBodies = (dt: number): void => {
    for (const b of bodies) {
      if (b.wait > 0) {
        b.wait -= dt;
        continue;
      }
      b.age += dt;
      b.vy += GRAVITY * dt;
      b.vx *= 1 - 0.35 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.vr * dt;
      if (b.x < b.r || b.x > W - b.r) {
        b.vx = Math.abs(b.vx) * (b.x < b.r ? 0.6 : -0.6);
        b.vr *= -0.7;
      }
      if (b.y > H - b.r) {
        b.vy = b.vy > 90 ? -b.vy * 0.46 : 0;
        b.vx *= 0.86;
        b.vr = b.vr * 0.6 + (b.vx / b.r) * 0.25;
      }
    }
    // Push overlapping digits apart so they pile up; not while they are still flying out
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        if (a.age < 0.5) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          if (b.age < 0.5) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const overlap = a.r + b.r - d;
          if (overlap <= 0 || d === 0) continue;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * overlap * 0.42;
          a.y -= ny * overlap * 0.42;
          b.x += nx * overlap * 0.42;
          b.y += ny * overlap * 0.42;
          const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (closing < 0) {
            const k = closing * (closing < -120 ? 0.62 : 0.5);
            a.vx += k * nx;
            a.vy += k * ny;
            b.vx -= k * nx;
            b.vy -= k * ny;
          }
          for (const c of [a, b]) {
            c.vx *= 0.992;
            c.vr *= 0.97;
          }
        }
      }
    }
    for (const b of bodies) {
      b.x = clamp(b.x, b.r, W - b.r);
      b.y = Math.min(b.y, H - b.r);
    }
  };

  const drawSmoke = (): void => {
    for (const p of particles) {
      if (!p.smoke) continue;
      const q = p.life / p.max;
      const r = p.r * (1.5 + q * 2.4);
      ctx.globalAlpha = 0.55 * (1 - q);
      ctx.drawImage(puff, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  };
  const drawSparks = (): void => {
    for (const p of particles) {
      if (p.smoke) continue;
      ctx.save();
      ctx.globalAlpha = 1 - (p.life / p.max) ** 2;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      ctx.restore();
    }
  };
  const drawRing = (dt: number): void => {
    if (!ring) return;
    ring.t += dt;
    const q = ring.t / 0.55;
    if (q >= 1) {
      ring = null;
      return;
    }
    ctx.globalAlpha = (1 - q) * 0.9;
    ctx.strokeStyle = color.accent;
    ctx.lineWidth = 14 * (1 - q) + 1;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, 20 + (1 - (1 - q) ** 3) * Math.max(W, H) * 0.6, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const drawFlash = (dt: number): void => {
    if (flash <= 0 || !ring) return;
    const glow = ctx.createRadialGradient(ring.x, ring.y, 0, ring.x, ring.y, Math.max(W, H) * 0.5);
    glow.addColorStop(0, 'rgba(255, 246, 224, 1)');
    glow.addColorStop(0.35, 'rgba(255, 214, 150, 0.55)');
    glow.addColorStop(1, 'rgba(255, 214, 150, 0)');
    ctx.globalAlpha = flash;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    flash -= dt / 0.3;
  };

  const tick = (now: number): void => {
    let dt = Math.min((now - previous) / 1000, 0.034);
    previous = now;
    if (freeze > 0) {
      freeze -= dt;
      dt = 0;
    }
    clock += dt;
    ctx.clearRect(0, 0, W, H);

    if (phase === 'charge' && clock >= CHARGE_TIME) launch();

    for (const p of particles) {
      const drag = Math.exp(-(p.smoke ? 3.5 : 1.6) * dt);
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy = p.vy * drag + (p.smoke ? -40 : 900) * dt;
      p.rot += p.vr * dt;
    }
    particles = particles.filter(p => p.life < p.max);
    drawSmoke();
    drawRing(dt);

    if (phase === 'home') {
      for (const b of bodies) {
        const q = clamp((clock - b.wait) / HOME_TIME, 0, 1);
        const eased = 1 - (1 - q) ** 3;
        const to = centre(b.cell);
        if (q === 1) {
          b.home = true;
          style(b.value, { visibility: 'visible' });
          animate(b.cell, [{ transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 220 });
        } else {
          drawDigit(
            b.img,
            b.fromX + (to.x - b.fromX) * eased,
            b.fromY + (to.y - b.fromY) * eased - Math.sin(q * Math.PI) * 60,
            b.px,
            b.rot * (1 - eased)
          );
        }
      }
      bodies = bodies.filter(b => !b.home);
      if (bodies.length === 0) {
        cleanUp();
        onDone();
        return;
      }
    } else {
      if (phase === 'scatter' && dt > 0) {
        moveBodies(dt / 2);
        moveBodies(dt / 2);
      }
      for (const b of bodies) {
        const zoom = b.near > 0 && b.age < 1 ? 1 + Math.sin(b.age * Math.PI) * b.near : 1;
        drawDigit(b.img, b.x, b.y, b.px * zoom, b.rot);
      }
      const settled = clock > MIN_SCATTER && bodies.every(b => Math.hypot(b.vx, b.vy) < 45);
      if (phase === 'scatter' && (settled || clock > MAX_SCATTER)) enter('pause');
      else if (phase === 'pause' && clock > PAUSE_BEFORE_HOME) flyHome();
    }

    drawSparks();
    if (shot) {
      shot.t = Math.min(shot.t + dt, FLIGHT_TIME);
      const { from, to, t } = shot;
      const q = t / FLIGHT_TIME;
      const x = from.x + (to.x - from.x) * q;
      const y = from.y + shot.vy * t + (shot.g * t * t) / 2;
      addSmoke(x + rnd(-4, 4), y + rnd(-4, 4), rnd(0, TAU), rnd(0, 20), rnd(5, 10), rnd(0.3, 0.6));
      drawDigit(shot.img, x, y, shot.px * (1 + Math.sin(q * Math.PI) * 1.9), shot.spin * q);
      if (q === 1) impact(to);
    }
    drawFlash(dt);
    frame = requestAnimationFrame(tick);
  };

  const cleanUp = (): void => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', onResize);
    canvas.remove();
    animations.forEach(a => a.cancel());
    styled.forEach(el => el.removeAttribute('style'));
  };

  canvas.className = 'victory-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  resize();
  window.addEventListener('resize', onResize);

  // The digit is still on its key: keep it off the board until it lands there
  style(targetValue, { visibility: 'hidden' });
  style(key, { opacity: '1', background: 'var(--btn-on)', color: 'var(--btn-on-ink)' });
  animate(
    key,
    [
      { transform: 'none' },
      { transform: 'translate(-2px, 5px) scale(0.9)' },
      { transform: 'translate(2px, 7px) scale(0.86)' },
      { transform: 'translate(-1px, 8px) scale(0.84)' },
    ],
    { duration: CHARGE_TIME * 1000, easing: 'ease-in', fill: 'forwards' }
  );
  frame = requestAnimationFrame(tick);

  return cleanUp;
};
