export const PIECE_STYLE_DEFINITIONS = [
  {
    key: 'classic-wood',
    name: 'Classic Wood',
    subtitle: 'Staunton maple & dark walnut silhouettes',
  },
  {
    key: 'realistic-3d',
    name: 'Realistic 3D',
    subtitle: 'Sculpted beveled relief with specular lighting',
  },
  {
    key: 'modern-metallic',
    name: 'Modern Metallic',
    subtitle: 'Brushed titanium vs obsidian gunmetal alloy',
  },
  {
    key: 'futuristic-chrome',
    name: 'Futuristic Chrome',
    subtitle: 'Liquid silver chrome & crimson cybernetic core',
  },
  {
    key: 'cartoon',
    name: 'Cartoon',
    subtitle: 'Bold ink-outlined arcade tournament characters',
  },
  {
    key: 'cute-animated',
    name: 'Cute Animated',
    subtitle: 'Expressive kawaii companions with lively idle motion',
  },
  {
    key: 'pixel-art',
    name: 'Pixel Art',
    subtitle: 'Crisp retro 16x16 bitmap chessmen',
  },
  {
    key: 'minimalist',
    name: 'Minimalist',
    subtitle: 'Razor-clean geometric tournament emblems',
  },
];

export const ALL_PIECE_KEYS = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

export const PIECE_LABELS = {
  wK: 'White King',
  wQ: 'White Queen',
  wR: 'White Rook',
  wB: 'White Bishop',
  wN: 'White Knight',
  wP: 'White Pawn',
  bK: 'Black King',
  bQ: 'Black Queen',
  bR: 'Black Rook',
  bB: 'Black Bishop',
  bN: 'Black Knight',
  bP: 'Black Pawn',
};

function getPalette(styleKey, color) {
  const isW = color === 'w';
  switch (styleKey) {
    case 'classic-wood':
      return isW
        ? { top: '#f5dec0', mid: '#dbb182', bot: '#a67647', stroke: '#4a2e16', accent: '#fff4df', glow: 'rgba(245,222,192,0.22)' }
        : { top: '#6d4427', mid: '#4b2c17', bot: '#2b160a', stroke: '#130803', accent: '#c99363', glow: 'rgba(13,6,2,0.45)' };
    case 'realistic-3d':
      return isW
        ? { top: '#ffffff', mid: '#e2e6f0', bot: '#9da7bd', stroke: '#2c3345', accent: '#ff3654', glow: 'rgba(255,255,255,0.28)' }
        : { top: '#434a5d', mid: '#232836', bot: '#0d1017', stroke: '#050609', accent: '#ff2b4c', glow: 'rgba(255,34,68,0.25)' };
    case 'modern-metallic':
      return isW
        ? { top: '#f8fafc', mid: '#b6c0d1', bot: '#647084', stroke: '#1f2532', accent: '#ff2e4c', glow: 'rgba(220,232,255,0.24)' }
        : { top: '#525b70', mid: '#2b3242', bot: '#12151e', stroke: '#08090d', accent: '#e11d48', glow: 'rgba(225,29,72,0.25)' };
    case 'futuristic-chrome':
      return isW
        ? { top: '#ffffff', mid: '#cbd5e1', bot: '#64748b', stroke: '#0f172a', accent: '#ff1e3c', glow: 'rgba(255,30,60,0.42)' }
        : { top: '#313647', mid: '#141720', bot: '#05060a', stroke: '#ff2b4b', accent: '#ff1e3c', glow: 'rgba(255,30,60,0.52)' };
    case 'cartoon':
      return isW
        ? { top: '#fff8db', mid: '#ffd796', bot: '#f59e0b', stroke: '#18181b', accent: '#ef4444', glow: 'rgba(255,215,150,0.25)' }
        : { top: '#7f1d1d', mid: '#450a0a', bot: '#1c0508', stroke: '#fca5a5', accent: '#ff3050', glow: 'rgba(255,48,80,0.3)' };
    case 'cute-animated':
      return isW
        ? { top: '#fff5f7', mid: '#ffd6df', bot: '#fda4af', stroke: '#3f1d2b', accent: '#ff3355', glow: 'rgba(255,140,165,0.32)' }
        : { top: '#4c1d2b', mid: '#2d0f1a', bot: '#16060c', stroke: '#fda4af', accent: '#ff4764', glow: 'rgba(255,71,100,0.38)' };
    case 'minimalist':
      return isW
        ? { top: '#f8fafc', mid: '#e2e8f0', bot: '#cbd5e1', stroke: '#0f172a', accent: '#ff2446', glow: 'none' }
        : { top: '#272a34', mid: '#181a22', bot: '#0d0e13', stroke: '#e2e8f0', accent: '#ff2446', glow: 'none' };
    default:
      return isW
        ? { top: '#ffffff', mid: '#d1d5db', bot: '#6b7280', stroke: '#111827', accent: '#ff2446', glow: 'rgba(255,36,70,0.3)' }
        : { top: '#374151', mid: '#1f2937', bot: '#090b10', stroke: '#e5e7eb', accent: '#ff2446', glow: 'rgba(255,36,70,0.3)' };
  }
}

function renderPixelPieceSvg(pieceKey, color) {
  const fillMain = color === 'w' ? '#f4f6fb' : '#1b1d26';
  const fillShade = color === 'w' ? '#aeb8cc' : '#090a0f';
  const outline = color === 'w' ? '#141720' : '#ff3252';
  const eye = '#ff2446';

  // Crisp 16x16 grid coordinates per role
  const layouts = {
    P: [
      [6, 3, 4, 1, fillMain],
      [5, 4, 6, 3, fillMain],
      [6, 7, 4, 1, fillShade],
      [5, 8, 6, 3, fillMain],
      [4, 11, 8, 2, fillShade],
      [3, 13, 10, 2, fillMain],
    ],
    R: [
      [3, 2, 2, 2, fillMain],
      [7, 2, 2, 2, fillMain],
      [11, 2, 2, 2, fillMain],
      [3, 4, 10, 2, fillMain],
      [5, 6, 6, 5, fillMain],
      [6, 7, 4, 2, fillShade],
      [4, 11, 8, 2, fillShade],
      [3, 13, 10, 2, fillMain],
    ],
    N: [
      [6, 2, 5, 2, fillMain],
      [4, 4, 8, 3, fillMain],
      [3, 6, 4, 2, fillShade],
      [7, 5, 1, 1, eye],
      [6, 7, 6, 4, fillMain],
      [4, 11, 8, 2, fillShade],
      [3, 13, 10, 2, fillMain],
    ],
    B: [
      [7, 1, 2, 2, eye],
      [5, 3, 6, 3, fillMain],
      [4, 6, 8, 3, fillMain],
      [6, 5, 3, 1, fillShade],
      [5, 9, 6, 2, fillShade],
      [4, 11, 8, 2, fillShade],
      [3, 13, 10, 2, fillMain],
    ],
    Q: [
      [2, 3, 2, 2, eye],
      [7, 2, 2, 2, eye],
      [12, 3, 2, 2, eye],
      [3, 5, 10, 2, fillMain],
      [4, 7, 8, 4, fillMain],
      [6, 8, 4, 2, fillShade],
      [4, 11, 8, 2, fillShade],
      [3, 13, 10, 2, fillMain],
    ],
    K: [
      [7, 1, 2, 3, eye],
      [6, 2, 4, 1, eye],
      [4, 4, 8, 3, fillMain],
      [3, 7, 10, 4, fillMain],
      [6, 8, 4, 2, fillShade],
      [4, 11, 8, 2, fillShade],
      [3, 13, 10, 2, fillMain],
    ],
  };

  const role = pieceKey.charAt(1);
  const rects = (layouts[role] || layouts.P)
    .map(([x, y, w, h, f]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" stroke="${outline}" stroke-width="0.35" />`)
    .join('');

  return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" class="chess-piece-svg style-pixel-art" aria-hidden="true">${rects}</svg>`;
}

function renderMinimalistPieceSvg(pieceKey, pal) {
  const role = pieceKey.charAt(1);
  const fill = pal.mid;
  const stroke = pal.stroke;
  const accent = pal.accent;

  const shapes = {
    P: `<circle cx="32" cy="23" r="8" fill="${fill}" stroke="${stroke}" stroke-width="3"/><path d="M22 50 L27 33 H37 L42 50 Z" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/><rect x="18" y="50" width="28" height="5" rx="2" fill="${accent}" stroke="${stroke}" stroke-width="2.5"/>`,
    R: `<path d="M18 15 H24 V21 H29 V15 H35 V21 H40 V15 H46 V26 L41 31 V49 H23 V31 L18 26 Z" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/><rect x="16" y="49" width="32" height="6" rx="2" fill="${accent}" stroke="${stroke}" stroke-width="2.5"/>`,
    N: `<path d="M20 50 L23 33 L17 28 L24 14 L34 14 L44 24 L42 36 L34 38 L39 50 Z" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/><circle cx="27" cy="22" r="2.2" fill="${accent}"/><rect x="16" y="50" width="32" height="5" rx="2" fill="${accent}" stroke="${stroke}" stroke-width="2.5"/>`,
    B: `<path d="M32 11 L43 27 L37 48 H27 L21 27 Z" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/><line x1="27" y1="29" x2="37" y2="21" stroke="${accent}" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="10" r="3" fill="${accent}"/><rect x="17" y="49" width="30" height="6" rx="2" fill="${accent}" stroke="${stroke}" stroke-width="2.5"/>`,
    Q: `<path d="M14 19 L23 34 L32 15 L41 34 L50 19 L44 49 H20 Z" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/><circle cx="14" cy="18" r="2.6" fill="${accent}"/><circle cx="32" cy="13" r="3" fill="${accent}"/><circle cx="50" cy="18" r="2.6" fill="${accent}"/><rect x="16" y="49" width="32" height="6" rx="2" fill="${accent}" stroke="${stroke}" stroke-width="2.5"/>`,
    K: `<line x1="32" y1="8" x2="32" y2="20" stroke="${accent}" stroke-width="4" stroke-linecap="round"/><line x1="26" y1="13" x2="38" y2="13" stroke="${accent}" stroke-width="4" stroke-linecap="round"/><path d="M16 25 C16 19 26 19 32 25 C38 19 48 19 48 25 L43 49 H21 Z" fill="${fill}" stroke="${stroke}" stroke-width="3" stroke-linejoin="round"/><rect x="16" y="49" width="32" height="6" rx="2" fill="${accent}" stroke="${stroke}" stroke-width="2.5"/>`,
  };

  return `<svg viewBox="0 0 64 64" class="chess-piece-svg style-minimalist" aria-hidden="true">${shapes[role] || shapes.P}</svg>`;
}

function renderDetailedSvgPiece(pieceKey, styleKey) {
  const color = pieceKey.charAt(0);
  const role = pieceKey.charAt(1);
  const pal = getPalette(styleKey, color);
  const uid = `p_${styleKey}_${pieceKey}`.replace(/[^a-zA-Z0-9_]/g, '');
  const strokeW = styleKey === 'cartoon' ? 3.2 : styleKey === 'cute-animated' ? 2.6 : 2.1;
  const isCute = styleKey === 'cute-animated';
  const isCyber = styleKey === 'futuristic-chrome' || styleKey === 'modern-metallic';
  const is3D = styleKey === 'realistic-3d';

  const defs = `
    <defs>
      <linearGradient id="${uid}_grad" x1="12%" y1="6%" x2="88%" y2="95%">
        <stop offset="0%" stop-color="${pal.top}" />
        <stop offset="52%" stop-color="${pal.mid}" />
        <stop offset="100%" stop-color="${pal.bot}" />
      </linearGradient>
      <linearGradient id="${uid}_base" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${pal.bot}" />
        <stop offset="50%" stop-color="${pal.top}" />
        <stop offset="100%" stop-color="${pal.bot}" />
      </linearGradient>
    </defs>
  `;

  const shadowEl = is3D
    ? `<ellipse cx="32" cy="56.5" rx="18" ry="4" fill="rgba(0,0,0,0.45)" />`
    : `<ellipse cx="32" cy="56" rx="16" ry="3" fill="rgba(0,0,0,0.28)" />`;

  const cuteEyes = (cy = 28) =>
    isCute
      ? `<circle cx="28" cy="${cy}" r="2" fill="#18181b"/><circle cx="36" cy="${cy}" r="2" fill="#18181b"/><circle cx="28.6" cy="${cy - 0.6}" r="0.7" fill="#fff"/><circle cx="36.6" cy="${cy - 0.6}" r="0.7" fill="#fff"/><ellipse cx="25.5" cy="${cy + 2.5}" rx="2.1" ry="1.1" fill="#fb7185" opacity="0.65"/><ellipse cx="38.5" cy="${cy + 2.5}" rx="2.1" ry="1.1" fill="#fb7185" opacity="0.65"/>`
      : '';

  const cyberCore = (cy = 37) =>
    isCyber
      ? `<polygon points="32,${cy - 4} 35.5,${cy} 32,${cy + 4} 28.5,${cy}" fill="${pal.accent}" opacity="0.92"/>`
      : '';

  let body = '';
  if (role === 'P') {
    body = `
      <circle cx="32" cy="21" r="8.5" fill="url(#${uid}_grad)" stroke="${pal.stroke}" stroke-width="${strokeW}" />
      <path d="M22 31 C22 28.5 42 28.5 42 31 L39 33 H25 Z" fill="url(#${uid}_base)" stroke="${pal.stroke}" stroke-width="${strokeW * 0.85}" />
      <path d="M25 33 C25 40 21 46 19 49 H45 C43 46 39 40 39 33 Z" fill="url(#${uid}_grad)" stroke="${pal.stroke}" stroke-width="${strokeW}" stroke-linejoin="round" />
      <rect x="17" y="49" width="30" height="6.5" rx="3" fill="url(#${uid}_base)" stroke="${pal.stroke}" stroke-width="${strokeW}" />
      ${cuteEyes(21)}
      ${cyberCore(41)}
    `;
  } else if (role === 'R') {
    body = `
      <path d="M18 14 H24 V20 H29 V14 H35 V20 H40 V14 H46 V24 L42 28 V48 H22 V28 L18 24 Z" fill="url(#${uid}_grad)" stroke="${pal.stroke}" stroke-width="${strokeW}" stroke-linejoin="round" />
      <line x1="22" y1="28" x2="42" y2="28" stroke="${pal.accent}" stroke-width="2" opacity="0.85" />
      <rect x="16" y="48" width="32" height="7" rx="2.8" fill="url(#${uid}_base)" stroke="${pal.stroke}" stroke-width="${strokeW}" />
      ${cuteEyes(34)}
      ${cyberCore(38)}
    `;
  } else if (role === 'N') {
    body = `
      <path d="M20 49 C20 41 24 36 27 33 C22 33 17 31 16 26 C18 20 22 15 27 12 L29 8 L35 12 C44 15 47 26 44 49 Z" fill="url(#${uid}_grad)" stroke="${pal.stroke}" stroke-width="${strokeW}" stroke-linejoin="round" />
      <path d="M36 16 C40 23 41 34 39 45" fill="none" stroke="${pal.accent}" stroke-width="2.2" stroke-linecap="round" opacity="0.85" />
      <circle cx="24.5" cy="21.5" r="2.2" fill="${isCute ? '#18181b' : pal.accent}" />
      ${isCute ? '<ellipse cx="22.5" cy="25" rx="2" ry="1.1" fill="#fb7185" opacity="0.7"/>' : ''}
      <rect x="16" y="49" width="32" height="6.5" rx="2.8" fill="url(#${uid}_base)" stroke="${pal.stroke}" stroke-width="${strokeW}" />
    `;
  } else if (role === 'B') {
    body = `
      <circle cx="32" cy="11" r="3.4" fill="${pal.accent}" stroke="${pal.stroke}" stroke-width="${strokeW * 0.85}" />
      <path d="M32 14.5 C42 20 43 32 39 48 H25 C21 32 22 20 32 14.5 Z" fill="url(#${uid}_grad)" stroke="${pal.stroke}" stroke-width="${strokeW}" stroke-linejoin="round" />
      <line x1="27" y1="28" x2="36.5" y2="21.5" stroke="${pal.stroke}" stroke-width="2.4" stroke-linecap="round" />
      <ellipse cx="32" cy="36.5" rx="10" ry="2.2" fill="${pal.accent}" opacity="0.8" />
      <rect x="16" y="48.5" width="32" height="6.5" rx="2.8" fill="url(#${uid}_base)" stroke="${pal.stroke}" stroke-width="${strokeW}" />
      ${cuteEyes(26)}
    `;
  } else if (role === 'Q') {
    body = `
      <path d="M13 19 L22 33 L26 16 L32 31 L38 16 L42 33 L51 19 L44 48 H20 Z" fill="url(#${uid}_grad)" stroke="${pal.stroke}" stroke-width="${strokeW}" stroke-linejoin="round" />
      <circle cx="13" cy="18" r="2.7" fill="${pal.accent}" stroke="${pal.stroke}" stroke-width="1.5" />
      <circle cx="26" cy="14" r="2.7" fill="${pal.accent}" stroke="${pal.stroke}" stroke-width="1.5" />
      <circle cx="38" cy="14" r="2.7" fill="${pal.accent}" stroke="${pal.stroke}" stroke-width="1.5" />
      <circle cx="51" cy="18" r="2.7" fill="${pal.accent}" stroke="${pal.stroke}" stroke-width="1.5" />
      <rect x="16" y="48.5" width="32" height="6.5" rx="2.8" fill="url(#${uid}_base)" stroke="${pal.stroke}" stroke-width="${strokeW}" />
      ${cuteEyes(36)}
      ${cyberCore(41)}
    `;
  } else {
    body = `
      <rect x="30.2" y="7" width="3.6" height="11" rx="1.2" fill="${pal.accent}" stroke="${pal.stroke}" stroke-width="1.4" />
      <rect x="26.5" y="10.2" width="11" height="3.4" rx="1.2" fill="${pal.accent}" stroke="${pal.stroke}" stroke-width="1.4" />
      <path d="M16 25 C15 18 25 16 32 23 C39 16 49 18 48 25 L43 48 H21 Z" fill="url(#${uid}_grad)" stroke="${pal.stroke}" stroke-width="${strokeW}" stroke-linejoin="round" />
      <path d="M22 31 H42" stroke="${pal.accent}" stroke-width="2" opacity="0.85" />
      <rect x="16" y="48.5" width="32" height="6.5" rx="2.8" fill="url(#${uid}_base)" stroke="${pal.stroke}" stroke-width="${strokeW}" />
      ${cuteEyes(35)}
      ${cyberCore(40)}
    `;
  }

  return `<svg viewBox="0 0 64 64" class="chess-piece-svg style-${styleKey}" style="filter: drop-shadow(0 3px 5px ${pal.glow});" aria-hidden="true">${defs}${shadowEl}${body}</svg>`;
}

export function renderChessPieceHtml(pieceKey, styleKey = 'futuristic-chrome', customPieces = {}, escapeFn = (v) => String(v)) {
  const customUrl = customPieces && typeof customPieces === 'object' ? customPieces[pieceKey] : '';
  if (typeof customUrl === 'string' && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(customUrl)) {
    const color = pieceKey.charAt(0);
    const role = pieceKey.charAt(1);
    return `
      <div class="chess-piece-custom-wrap side-${color}">
        <img src="${escapeFn(customUrl)}" alt="${escapeFn(PIECE_LABELS[pieceKey] || pieceKey)}" class="chess-piece-custom-img" draggable="false" />
        <span class="chess-piece-role-badge side-${color}">${escapeFn(role)}</span>
      </div>
    `;
  }

  if (styleKey === 'pixel-art') {
    return renderPixelPieceSvg(pieceKey, pieceKey.charAt(0));
  }
  if (styleKey === 'minimalist') {
    return renderMinimalistPieceSvg(pieceKey, getPalette('minimalist', pieceKey.charAt(0)));
  }
  return renderDetailedSvgPiece(pieceKey, styleKey);
}
