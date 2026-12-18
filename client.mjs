// mods/molten iron fireworks/client.mjs
// Molten Iron Fireworks: a pure DOM + CSS lyric animation with particle bursts.
//
// The current line appears centered, and each character lights up with a
// ripple effect that spreads outward from the character boundaries. When a
// character lights up, a burst of gold particles explodes outward from it,
// rising and fading as they fly. The ripple color follows the theme
// accent/primary colors, and the animation is driven by the lyric clock so
// pausing freezes the effect and seeking resets it.
//
// Exercises in Folium: a visualizer with mount/ctx, lyric clock rendering
// (ctx.onLyricTime), per-frame particle animation (requestAnimationFrame),
// theme-aware colors, and font resolution through folium.theme — all using
// plain DOM + CSS, no canvas or WebGL.

const MOUNT_DURATION = 0.35;
const CHARACTER_DURATION = 0.25;
const RIPPLE_RADIUS = 24;
const FADE_DURATION = 0.6;

const settings = [
  {
    key: 'particleCount',
    type: 'number',
    label: { 'zh-CN': '粒子数量', en: 'Particles per burst' },
    description: {
      'zh-CN': '每个字符点亮时炸出的粒子数；设为 0 关掉粒子',
      en: 'How many particles burst from each lit character; 0 disables particles',
    },
    min: 0,
    max: 1024,
    step: 1,
    defaultValue: 192,
  },
  {
    key: 'particleGravity',
    type: 'number',
    label: { 'zh-CN': '粒子重力', en: 'Particle gravity' },
    description: { 'zh-CN': '越大粒子下落越快', en: 'Higher makes particles fall faster' },
    min: 0,
    max: 1200,
    step: 10,
    defaultValue: 260,
  },
  {
    key: 'particleLife',
    type: 'number',
    label: { 'zh-CN': '粒子寿命', en: 'Particle life (s)' },
    description: { 'zh-CN': '粒子消失前飞行多久', en: 'How long particles fly before fading away' },
    min: 0.3,
    max: 4,
    step: 0.1,
    defaultValue: 1.5,
  },
];

/**
 * Build per-character timing from the line's words.
 * If word-level timing is available, distribute evenly within each word.
 * Otherwise distribute evenly across all characters.
 */
const buildCharTimings = (line) => {
  const timings = [];
  if (line.words && line.words.length > 0) {
    line.words.forEach((word) => {
      const chars = Array.from(word.text);
      const duration = Math.max(0.001, word.endTime - word.startTime);
      chars.forEach((char, index) => {
        timings.push({
          char,
          start: word.startTime + (duration * index) / chars.length,
          end: word.startTime + (duration * (index + 1)) / chars.length,
        });
      });
    });
    return timings;
  }
  const chars = Array.from(line.fullText);
  const duration = Math.max(0.001, line.endTime - line.startTime);
  return chars.map((char, index) => ({
    char,
    start: line.startTime + (duration * index) / chars.length,
    end: line.startTime + (duration * (index + 1)) / chars.length,
  }));
};

/**
 * Mount the ripple lyric visualizer inside `container`, reading time from
 * `ctx.lyricTime.get()` and repainting on every lyric-clock tick plus theme
 * changes. Particles are animated on their own frame loop.
 */
const mountLyricRipple = (folium, container, ctx) => {
  const shell = document.createElement('div');
  shell.style.cssText = [
    'position:absolute', 'inset:0',
    'display:flex', 'align-items:center', 'justify-content:center',
    'padding:0 8%', 'box-sizing:border-box', 'overflow:hidden',
    'pointer-events:none',
  ].join(';');

  const lineBox = document.createElement('div');
  lineBox.style.cssText = [
    'max-width:100%', 'text-align:center', 'line-height:1.4',
    'letter-spacing:0.06em', 'white-space:pre-wrap',
  ].join(';');
  shell.appendChild(lineBox);

  // Particles fly inside the full-screen shell so they can spread past the
  // text box to ~2/3 of the screen without being clipped by overflow:hidden.
  const particleContainer = document.createElement('div');
  particleContainer.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  shell.appendChild(particleContainer);

  container.appendChild(shell);

  let spans = [];
  let renderedIndex = -2;
  let lastLit = [];
  let rafId = null;
  let lastFrameTime = null;
  // Top-source timer: fire a burst from the screen top every so often.
  let lastTopSource = 0;

  const particles = [];

  const values = () => ctx.getSettings();

  const spawnParticles = (x, y, { topSource = false } = {}) => {
    const count = Number(values().particleCount ?? 192);
    if (count <= 0) return;
    const lifeBase = Number(values().particleLife ?? 1.5);
    const gravity = Number(values().particleGravity ?? 260);

    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      // Speed tuned so particles reach roughly 2/3 of the screen before fading.
      const speed = 260 + Math.random() * 420;
      const size = 2 + Math.random() * 6;
      const el = document.createElement('div');
      el.style.cssText = [
        'position:absolute',
        `left:${x}px`, `top:${y}px`,
        `width:${size}px`, `height:${size}px`,
        'border-radius:50%',
        // Particles are gold regardless of the theme; ripple glow stays theme-tinted.
        'background:#FFD700',
        'pointer-events:none',
        'transform:translate(0,0) scale(1)',
        'opacity:1',
      ].join(';');
      particleContainer.appendChild(el);
      // Top-source bursts are mirrored horizontally and shoot downward
      // (the source sits at the screen top, so upward bias would fly off-screen).
      let vx = Math.cos(angle) * speed;
      let vy = Math.sin(angle) * speed - 60;
      if (topSource) {
        vx = -vx;
        vy = Math.sin(angle) * speed + 60;
      }
      particles.push({
        el,
        x,
        y,
        vx,
        vy,
        life: 0,
        lifeTime: lifeBase * (0.7 + Math.random() * 0.8),
        gravity,
      });
    }
  };

  const updateParticles = (dt) => {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life += dt;
      const progress = p.life / p.lifeTime;
      if (progress >= 1) {
        p.el.remove();
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      const opacity = 1 - progress;
      const scale = 1 - progress * 0.7;
      p.el.style.transform = `translate(${p.x}px,${p.y}px) scale(${scale})`;
      p.el.style.opacity = String(opacity);
    }
  };

  const frame = () => {
    const now = performance.now();
    const dt = lastFrameTime === null ? 0 : (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    if (dt > 0 && dt < 0.5) updateParticles(dt);

    // Top source: burst particles from the screen top at a steady cadence,
    // independent of the lyric clock, so there is always ambient motion.
    const topSourceMs = 400;
    if (lastTopSource === 0) lastTopSource = now;
    if (now - lastTopSource >= topSourceMs && values().particleCount > 0) {
      const shellWidth = shell.clientWidth;
      const x = (Math.random() * 0.6 + 0.2) * shellWidth;
      spawnParticles(x, 0, { topSource: true });
      lastTopSource = now;
    }

    rafId = requestAnimationFrame(frame);
  };

  const applyTheme = () => {
    const theme = ctx.getTheme();
    lineBox.style.fontFamily = folium.theme.resolveFontStack(theme);
    lineBox.style.fontWeight = String(folium.theme.resolveFontWeight(theme, 500));
    lineBox.style.fontSize = `${56 * ctx.getDisplay().lyricsFontScale}px`;
    lineBox.style.color = theme.primaryColor || '#ffffff';
    shell.style.setProperty('--ripple-color', theme.accentColor || '#ff6b6b');
    shell.style.setProperty('--ripple-dim', theme.isDaylight ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.3)');
  };

  const renderLine = (index) => {
    renderedIndex = index;
    lineBox.replaceChildren();
    spans = [];
    lastLit = [];
    const line = index >= 0 ? ctx.lines[index] : null;
    if (!line || !line.fullText.trim()) return;
    buildCharTimings(line).forEach(({ char, start, end }) => {
      const span = document.createElement('span');
      span.textContent = char;
      span.style.cssText = 'display:inline-block;white-space:pre;transition:none;';
      lineBox.appendChild(span);
      spans.push({ el: span, start, end });
    });
  };

  const paint = (timeSec) => {
    const index = ctx.staticMode && ctx.staticLineIndex !== null
      ? ctx.staticLineIndex
      : ctx.getLineIndex();
    if (index !== renderedIndex) renderLine(index);
    if (!spans.length) return;

    const lineBoxRect = lineBox.getBoundingClientRect();
    const shellRect = shell.getBoundingClientRect();
    const newLit = [];
    spans.forEach(({ el, start, end }, i) => {
      const t = (timeSec - start) / Math.max(0.001, end - start);
      const clamped = Math.min(1, Math.max(0, t));
      const wasLit = lastLit[i] ?? false;
      const nowLit = clamped > 0.05;
      if (!wasLit && nowLit) {
        const rect = el.getBoundingClientRect();
        spawnParticles(
          rect.left - shellRect.left + rect.width / 2,
          rect.top - shellRect.top + rect.height / 2,
        );
      }
      newLit[i] = nowLit;

      if (clamped <= 0) {
        el.style.color = 'var(--ripple-dim)';
        el.style.textShadow = 'none';
        el.style.transform = 'none';
      } else if (clamped >= 1) {
        el.style.color = 'var(--ripple-color)';
        el.style.textShadow = `0 0 ${RIPPLE_RADIUS / 4}px var(--ripple-color)`;
        el.style.transform = 'none';
      } else {
        const glow = clamped * RIPPLE_RADIUS;
        el.style.color = 'var(--ripple-color)';
        el.style.textShadow = `0 0 ${glow}px var(--ripple-color)`;
        el.style.transform = 'translateY(-1px)';
      }
    });
    lastLit = newLit;
  };

  applyTheme();
  paint(ctx.lyricTime.get());
  ctx.onLyricTime(paint);
  ctx.onChange(() => {
    applyTheme();
    paint(ctx.lyricTime.get());
  });
  rafId = requestAnimationFrame(frame);

  return () => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    shell.remove();
    spans = [];
    lastLit = [];
    particles.forEach((p) => p.el.remove());
    particles.length = 0;
  };
};

export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'molten-iron-fireworks',
    label: { 'zh-CN': 'molten iron fireworks', en: 'molten iron fireworks' },
    order: 410,
    mount: (container, ctx) => mountLyricRipple(folium, container, ctx),
    settings,
  });
}
