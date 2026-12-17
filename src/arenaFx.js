const SVG_NS = 'http://www.w3.org/2000/svg';

function createEl(tag, className, html = '') {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (html) el.innerHTML = html;
  return el;
}

function buildArenaDefsSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'arena-defs-svg');
  svg.innerHTML = `
    <defs>
      <linearGradient id="ar-crimson-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffd9e0" />
        <stop offset="22%" stop-color="#ff2446" />
        <stop offset="52%" stop-color="#760616" />
        <stop offset="80%" stop-color="#ff1e3c" />
        <stop offset="100%" stop-color="#ffc2cc" />
      </linearGradient>

      <linearGradient id="ar-crimson-beam" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="rgba(255, 30, 60, 0)" />
        <stop offset="32%" stop-color="rgba(255, 30, 60, 0.88)" />
        <stop offset="52%" stop-color="rgba(255, 255, 255, 0.92)" />
        <stop offset="74%" stop-color="rgba(255, 48, 82, 0.85)" />
        <stop offset="100%" stop-color="rgba(255, 30, 60, 0)" />
      </linearGradient>

      <linearGradient id="ar-metal-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#525668" />
        <stop offset="28%" stop-color="#22242e" />
        <stop offset="68%" stop-color="#09090d" />
        <stop offset="100%" stop-color="#2e313e" />
      </linearGradient>

      <linearGradient id="ar-silver-edge" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="rgba(255, 255, 255, 0.14)" />
        <stop offset="38%" stop-color="rgba(255, 255, 255, 0.92)" />
        <stop offset="66%" stop-color="rgba(255, 38, 72, 0.58)" />
        <stop offset="100%" stop-color="rgba(255, 255, 255, 0.82)" />
      </linearGradient>

      <filter id="ar-neon-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.6" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>

      <pattern id="ar-hex-mesh" width="56" height="48" patternUnits="userSpaceOnUse">
        <path d="M14 0 L42 0 L56 24 L42 48 L14 48 L0 24 Z" fill="none" stroke="rgba(240, 242, 250, 0.055)" stroke-width="1" />
        <path d="M28 0 L28 48" stroke="rgba(255, 30, 60, 0.045)" stroke-width="0.65" />
      </pattern>
    </defs>
  `;
  return svg;
}

function cornerPlateSvg(mirrorX = false, mirrorY = false) {
  const sx = mirrorX ? -1 : 1;
  const sy = mirrorY ? -1 : 1;
  const tx = mirrorX ? 260 : 0;
  const ty = mirrorY ? 220 : 0;

  return `
    <svg viewBox="0 0 260 220" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g transform="translate(${tx} ${ty}) scale(${sx} ${sy})">
        <polygon points="0,0 240,0 198,28 44,28 24,52 24,180 0,210" fill="url(#ar-metal-grad)" stroke="url(#ar-silver-edge)" stroke-width="1.3" />
        <polyline points="8,194 8,10 222,10" stroke="url(#ar-silver-edge)" stroke-width="1.5" />
        <polyline points="16,158 16,18 192,18" stroke="url(#ar-crimson-grad)" stroke-width="2.4" filter="url(#ar-neon-glow)" />
        <polygon points="48,36 164,36 150,44 40,44" fill="rgba(255, 30, 60, 0.38)" />
        <polygon points="32,58 40,52 40,124 32,136" fill="rgba(255, 56, 88, 0.48)" />
        <rect x="26" y="22" width="14" height="4" fill="#ff3b5c" filter="url(#ar-neon-glow)" />
        <rect x="46" y="22" width="8" height="4" fill="#ffffff" fill-opacity="0.88" />
      </g>
    </svg>
  `;
}

function sideBladeSvg(mirror = false) {
  const flip = mirror ? 'transform="translate(140 0) scale(-1 1)"' : '';
  return `
    <svg viewBox="0 0 140 360" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g ${flip}>
        <polygon points="0,20 42,56 42,164 14,198 14,296 0,340" fill="url(#ar-metal-grad)" stroke="url(#ar-silver-edge)" stroke-width="1.2" />
        <polyline points="12,48 34,68 34,158 8,190" stroke="url(#ar-crimson-grad)" stroke-width="2.3" filter="url(#ar-neon-glow)" />
        <line x1="22" y1="88" x2="22" y2="144" stroke="rgba(255, 255, 255, 0.65)" stroke-width="1.6" />
        <polygon points="48,76 58,86 58,142 48,152" fill="rgba(255, 30, 60, 0.36)" />
      </g>
    </svg>
  `;
}

function chevronClusterSvg() {
  return `
    <svg viewBox="0 0 180 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <polyline points="12,34 32,14 52,34" stroke="#ff294b" stroke-width="2.8" stroke-linecap="square" filter="url(#ar-neon-glow)" />
      <polyline points="54,34 74,14 94,34" stroke="rgba(255,255,255,0.72)" stroke-width="2.1" stroke-linecap="square" />
      <polyline points="96,34 116,14 136,34" stroke="rgba(255,41,75,0.52)" stroke-width="1.8" stroke-linecap="square" />
    </svg>
  `;
}

function panelCornerBracketSvg(corner = 'tl') {
  const transforms = {
    tl: '',
    tr: 'transform="translate(64 0) scale(-1 1)"',
    bl: 'transform="translate(0 64) scale(1 -1)"',
    br: 'transform="translate(64 64) scale(-1 -1)"',
  };
  const tx = transforms[corner] || '';
  return `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g ${tx}>
        <polyline points="2,46 2,8 8,2 46,2" stroke="url(#ar-crimson-grad)" stroke-width="2.6" filter="url(#ar-neon-glow)" />
        <polyline points="8,30 8,11 11,8 30,8" stroke="rgba(255,255,255,0.82)" stroke-width="1.2" />
        <polygon points="2,18 6,14 6,28 2,32" fill="#ff3355" filter="url(#ar-neon-glow)" />
      </g>
    </svg>
  `;
}

function mountArenaLayers() {
  if (document.getElementById('arenaBackdropLayer')) return null;

  document.body.prepend(buildArenaDefsSvg());

  // 1. Tactical hex grid & metallic corner frames
  const backdrop = createEl('div', 'arena-layer arena-backdrop-layer');
  backdrop.id = 'arenaBackdropLayer';
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.dataset.parallaxSpeed = '0.05';

  backdrop.appendChild(createEl('div', 'ar-hex-overlay', '<svg width="100%" height="100%" aria-hidden="true"><rect width="100%" height="100%" fill="url(#ar-hex-mesh)" /></svg>'));
  backdrop.appendChild(createEl('div', 'ar-piece ar-corner-tl', cornerPlateSvg(false, false)));
  backdrop.appendChild(createEl('div', 'ar-piece ar-corner-tr', cornerPlateSvg(true, false)));
  backdrop.appendChild(createEl('div', 'ar-piece ar-corner-bl', cornerPlateSvg(false, true)));
  backdrop.appendChild(createEl('div', 'ar-piece ar-corner-br', cornerPlateSvg(true, true)));
  backdrop.appendChild(createEl('div', 'ar-piece ar-side-l', sideBladeSvg(false)));
  backdrop.appendChild(createEl('div', 'ar-piece ar-side-r', sideBladeSvg(true)));

  // 2. Animated chrome-neon red light streaks & angular accents
  const streaks = createEl('div', 'arena-layer arena-streaks-layer');
  streaks.id = 'arenaStreaksLayer';
  streaks.setAttribute('aria-hidden', 'true');
  streaks.dataset.parallaxSpeed = '-0.04';

  streaks.appendChild(createEl('div', 'ar-streak ar-streak-1'));
  streaks.appendChild(createEl('div', 'ar-streak ar-streak-2'));
  streaks.appendChild(createEl('div', 'ar-streak ar-streak-3'));
  streaks.appendChild(createEl('div', 'ar-streak ar-streak-4'));
  streaks.appendChild(createEl('div', 'ar-chevron-tl', chevronClusterSvg()));
  streaks.appendChild(createEl('div', 'ar-chevron-tr', chevronClusterSvg()));

  // 3. Glowing neon red & chrome silver ember sparks canvas
  const canvas = document.createElement('canvas');
  canvas.id = 'arenaSparksCanvas';
  canvas.className = 'arena-sparks-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const wallpaper = document.querySelector('.site-wallpaper');
  if (wallpaper && wallpaper.parentNode) {
    wallpaper.after(backdrop, streaks, canvas);
  } else {
    document.body.prepend(backdrop, streaks, canvas);
  }

  // 4. Precision angular corner brackets on major sections
  const bracketTargets = [
    { id: 'accountHero', corners: ['tl', 'tr', 'bl', 'br'] },
    { id: 'featuredSection', corners: ['tl', 'br'] },
    { id: 'curatedLanesSection', corners: ['tr', 'bl'] },
    { id: 'categoriesHubSection', corners: ['tl', 'br'] },
    { id: 'playerStage', corners: ['tl', 'tr', 'bl', 'br'] },
    { id: 'catalogSection', corners: ['tl', 'tr'] },
  ];

  for (const cfg of bracketTargets) {
    const el = document.getElementById(cfg.id);
    if (!el || el.querySelector('.panel-arena-accent')) continue;
    for (const c of cfg.corners) {
      el.appendChild(createEl('div', `panel-arena-accent panel-arena-${c}`, panelCornerBracketSvg(c)));
    }
  }

  return { canvas, layers: [backdrop, streaks] };
}

/**
 * Ambient glowing neon-red embers and mirror-silver sparks rising along perimeter margins.
 */
function startArenaSparks(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduceMotion.matches) {
    canvas.style.display = 'none';
    return;
  }

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = null;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });

  const palettes = [
    { core: '255, 224, 232', glow: '255, 30, 60' },
    { core: '255, 108, 134', glow: '255, 20, 56' },
    { core: '255, 255, 255', glow: '210, 218, 240' },
  ];

  function makeSpark(isSilver) {
    const edgeBand = Math.random() < 0.78;
    const x = edgeBand
      ? Math.random() < 0.5
        ? Math.random() * 0.24 * width
        : (0.76 + Math.random() * 0.24) * width
      : Math.random() * width;
    const y = Math.random() * height;
    const pal = isSilver ? palettes[2] : palettes[Math.floor(Math.random() * 2)];
    return {
      isSilver,
      x,
      y,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.18 - Math.random() * 0.34,
      radius: isSilver ? 1.1 + Math.random() * 1.15 : 1.6 + Math.random() * 2,
      phase: Math.random() * Math.PI * 2,
      pulseSpeed: 0.016 + Math.random() * 0.022,
      driftFreq: 0.003 + Math.random() * 0.006,
      pal,
    };
  }

  const sparks = [
    ...Array.from({ length: 26 }, () => makeSpark(false)),
    ...Array.from({ length: 14 }, () => makeSpark(true)),
  ];

  function frame(now) {
    if (document.hidden) {
      rafId = window.requestAnimationFrame(frame);
      return;
    }

    ctx.clearRect(0, 0, width, height);

    for (const p of sparks) {
      p.phase += p.pulseSpeed;
      p.x += p.vx + Math.sin(now * p.driftFreq + p.phase) * 0.14;
      p.y += p.vy;

      if (p.y < -18) {
        p.y = height + 18;
        p.x = Math.random() < 0.5 ? Math.random() * 0.24 * width : (0.76 + Math.random() * 0.24) * width;
      }
      if (p.x < -18) p.x = width + 18;
      if (p.x > width + 18) p.x = -18;

      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.phase));
      const haloR = p.isSilver ? p.radius * 3.4 : p.radius * 6;

      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloR);
      grad.addColorStop(0, `rgba(${p.pal.core}, ${(p.isSilver ? 0.58 : 0.92) * pulse})`);
      grad.addColorStop(0.35, `rgba(${p.pal.glow}, ${(p.isSilver ? 0.18 : 0.42) * pulse})`);
      grad.addColorStop(1, `rgba(${p.pal.glow}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    rafId = window.requestAnimationFrame(frame);
  }

  rafId = window.requestAnimationFrame(frame);

  return () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
  };
}

/**
 * Compositor-only scroll parallax across geometric grid & light streak layers.
 */
function initScrollParallax(layers) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduceMotion.matches) return;

  const wallpaperImg = document.querySelector('.site-wallpaper-img');
  let ticking = false;

  function applyParallax() {
    ticking = false;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const clamped = Math.min(scrollY, 1600);

    if (wallpaperImg) {
      wallpaperImg.style.transform = `translate3d(0, ${(clamped * 0.045).toFixed(1)}px, 0) scale(1.08)`;
    }

    for (const layer of layers) {
      if (!layer) continue;
      const speed = Number(layer.dataset.parallaxSpeed || 0);
      const offset = Math.max(-68, Math.min(68, clamped * speed));
      layer.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
    }
  }

  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(applyParallax);
      }
    },
    { passive: true }
  );
}

let revealObserver = null;

function ensureRevealObserver() {
  if (revealObserver) return revealObserver;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion || typeof IntersectionObserver === 'undefined') {
    revealObserver = {
      observe(el) {
        el.classList.add('is-revealed');
      },
    };
    return revealObserver;
  }

  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          revealObserver.unobserve(entry.target);
        }
      }
    },
    {
      threshold: 0.05,
      rootMargin: '0px 0px -24px 0px',
    }
  );

  return revealObserver;
}

export function observeReveals(root = document) {
  const observer = ensureRevealObserver();
  const targets = root.querySelectorAll('[data-reveal]:not(.is-revealed)');
  targets.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      el.classList.add('is-revealed');
    } else {
      observer.observe(el);
    }
  });
}

export function initArenaDecorations() {
  const mounted = mountArenaLayers();
  if (mounted) {
    startArenaSparks(mounted.canvas);
    initScrollParallax(mounted.layers);
  }
  observeReveals(document);
}
