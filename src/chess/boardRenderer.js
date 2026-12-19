import { Chess } from '../vendor/chess.js';
import { renderChessPieceHtml } from './pieceStyles.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export function createDefaultBoardTheme() {
  return {
    lightSquare: '#343a49',
    darkSquare: '#13161f',
    borderColor: '#ff1e3c',
    frameBg: '#08090e',
    highlightLastMove: '#ff2446',
    highlightSelected: '#f59e0b',
    highlightCheck: '#ef4444',
    legalDotColor: '#ff3554',
    boardTexturePreset: 'carbon-chrome',
    showCoords: true,
    boardImageDataUrl: '',
    lightSquareImageDataUrl: '',
    darkSquareImageDataUrl: '',
    boardCrop: {
      zoom: 1,
      panX: 0,
      panY: 0,
      cropTop: 0,
      cropRight: 0,
      cropBottom: 0,
      cropLeft: 0,
      skewX: 0,
      skewY: 0,
      brightness: 100,
      contrast: 100,
      saturate: 100,
      opacity: 85,
      fitMode: 'cover',
      target: 'board',
    },
    lightCrop: {
      zoom: 1,
      panX: 0,
      panY: 0,
      cropTop: 0,
      cropRight: 0,
      cropBottom: 0,
      cropLeft: 0,
      skewX: 0,
      skewY: 0,
      brightness: 100,
      contrast: 100,
      saturate: 100,
      opacity: 90,
      fitMode: 'cover',
      target: 'light',
    },
    darkCrop: {
      zoom: 1,
      panX: 0,
      panY: 0,
      cropTop: 0,
      cropRight: 0,
      cropBottom: 0,
      cropLeft: 0,
      skewX: 0,
      skewY: 0,
      brightness: 100,
      contrast: 100,
      saturate: 100,
      opacity: 90,
      fitMode: 'cover',
      target: 'dark',
    },
  };
}

let audioCtx = null;
let soundEnabled = true;

export function setChessSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
}

export function isChessSoundEnabled() {
  return soundEnabled;
}

export function playChessSound(kind = 'move') {
  if (!soundEnabled) return;
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!audioCtx) audioCtx = new AudioContextCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (kind === 'capture') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === 'check') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.16);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.18);
    } else if (kind === 'gameover') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(330, now);
      osc.frequency.setValueAtTime(440, now + 0.1);
      osc.frequency.setValueAtTime(660, now + 0.2);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.start(now);
      osc.stop(now + 0.42);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.065);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.start(now);
      osc.stop(now + 0.08);
    }
  } catch {
    // Ignore audio context block
  }
}

function buildTextureLayerStyle(dataUrl, crop) {
  if (!dataUrl || !/^data:image\/(png|jpeg|jpg|webp);base64,/.test(dataUrl)) return '';
  const c = crop || {};
  const zoom = Number(c.zoom) || 1;
  const panX = Number(c.panX) || 0;
  const panY = Number(c.panY) || 0;
  const skewX = Number(c.skewX) || 0;
  const skewY = Number(c.skewY) || 0;
  const top = Math.max(0, Math.min(45, Number(c.cropTop) || 0));
  const right = Math.max(0, Math.min(45, Number(c.cropRight) || 0));
  const bottom = Math.max(0, Math.min(45, Number(c.cropBottom) || 0));
  const left = Math.max(0, Math.min(45, Number(c.cropLeft) || 0));
  const brightness = Number(c.brightness) || 100;
  const contrast = Number(c.contrast) || 100;
  const saturate = Number(c.saturate) || 100;
  const opacity = (Number(c.opacity) ?? 88) / 100;
  const fit = c.fitMode === 'tile' ? 'repeat' : 'no-repeat';
  const size = c.fitMode === 'contain' ? 'contain' : c.fitMode === 'tile' ? '50% 50%' : 'cover';

  return `
    background-image: url('${dataUrl}');
    background-repeat: ${fit};
    background-size: ${size};
    background-position: center;
    opacity: ${opacity};
    filter: brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%);
    clip-path: inset(${top}% ${right}% ${bottom}% ${left}%);
    transform: translate(${panX * 0.4}%, ${panY * 0.4}%) scale(${zoom}) skew(${skewX}deg, ${skewY}deg);
  `;
}

export class ChessBoardController {
  constructor(containerEl, opts = {}) {
    this.containerEl = containerEl;
    this.fen = opts.fen || new Chess().fen();
    this.orientation = opts.orientation === 'b' ? 'b' : 'w';
    this.interactive = opts.interactive !== false;
    this.allowedColors = opts.allowedColors || ['w', 'b'];
    this.theme = { ...createDefaultBoardTheme(), ...(opts.theme || {}) };
    this.pieceStyle = opts.pieceStyle || 'futuristic-chrome';
    this.customPieces = opts.customPieces || {};
    this.lastMove = opts.lastMove || null;
    this.arrows = opts.arrows || [];
    this.onMoveAttempt = typeof opts.onMoveAttempt === 'function' ? opts.onMoveAttempt : null;
    this.escapeFn = typeof opts.escapeFn === 'function' ? opts.escapeFn : (s) => String(s);

    this.selectedSquare = null;
    this.legalTargets = [];
    this.pendingPromotion = null;
    this.captureSquare = null;
    this.checkmateAnim = false;
    this.dragState = null;

    this.render();
  }

  setState({ fen, orientation, interactive, allowedColors, lastMove, arrows, checkmateAnim, theme, pieceStyle, customPieces }) {
    if (fen !== undefined) this.fen = fen;
    if (orientation !== undefined) this.orientation = orientation === 'b' ? 'b' : 'w';
    if (interactive !== undefined) this.interactive = Boolean(interactive);
    if (allowedColors !== undefined) this.allowedColors = allowedColors;
    if (lastMove !== undefined) this.lastMove = lastMove;
    if (arrows !== undefined) this.arrows = arrows;
    if (checkmateAnim !== undefined) this.checkmateAnim = Boolean(checkmateAnim);
    if (theme !== undefined) this.theme = { ...createDefaultBoardTheme(), ...theme };
    if (pieceStyle !== undefined) this.pieceStyle = pieceStyle;
    if (customPieces !== undefined) this.customPieces = customPieces || {};
    this.selectedSquare = null;
    this.legalTargets = [];
    this.pendingPromotion = null;
    this.render();
  }

  setArrows(arrows) {
    this.arrows = Array.isArray(arrows) ? arrows : [];
    this.renderArrowsOverlay();
  }

  flashCapture(square) {
    this.captureSquare = square;
    this.render();
    window.setTimeout(() => {
      this.captureSquare = null;
    }, 380);
  }

  squareToCoords(sq) {
    const file = FILES.indexOf(sq.charAt(0));
    const rank = RANKS.indexOf(sq.charAt(1));
    const col = this.orientation === 'w' ? file : 7 - file;
    const row = this.orientation === 'w' ? rank : 7 - rank;
    return { x: col * 12.5 + 6.25, y: row * 12.5 + 6.25 };
  }

  getCheckedKingSquare(chess) {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece && piece.type === 'k' && piece.color === turn) {
          return `${FILES[c]}${8 - r}`;
        }
      }
    }
    return null;
  }

  selectSquare(sq) {
    if (!this.interactive || this.pendingPromotion) return;
    const chess = new Chess(this.fen);
    const turn = chess.turn();

    // If clicking a legal target from selected square, execute move
    if (this.selectedSquare) {
      const targetMoves = chess.moves({ square: this.selectedSquare, verbose: true }).filter((m) => m.to === sq);
      if (targetMoves.length > 0) {
        const promoMoves = targetMoves.filter((m) => m.promotion);
        if (promoMoves.length > 0) {
          this.pendingPromotion = { from: this.selectedSquare, to: sq, color: turn };
          this.render();
          return;
        }
        this.emitMove(this.selectedSquare, sq, undefined);
        return;
      }
    }

    const piece = chess.get(sq);
    if (piece && piece.color === turn && this.allowedColors.includes(piece.color)) {
      if (this.selectedSquare === sq) {
        this.selectedSquare = null;
        this.legalTargets = [];
      } else {
        this.selectedSquare = sq;
        this.legalTargets = chess.moves({ square: sq, verbose: true }).map((m) => m.to);
      }
      this.render();
    } else if (this.selectedSquare) {
      this.selectedSquare = null;
      this.legalTargets = [];
      this.render();
    }
  }

  emitMove(from, to, promotion) {
    this.selectedSquare = null;
    this.legalTargets = [];
    this.pendingPromotion = null;
    if (this.onMoveAttempt) {
      this.onMoveAttempt({ from, to, promotion });
    }
  }

  renderArrowsOverlay() {
    const svg = this.containerEl.querySelector('.chess-arrows-svg');
    if (!svg) return;
    if (!this.arrows || this.arrows.length === 0) {
      svg.innerHTML = '';
      return;
    }

    const defs = [];
    const lines = [];
    this.arrows.forEach((arr, idx) => {
      if (!arr || !arr.from || !arr.to) return;
      const p1 = this.squareToCoords(arr.from);
      const p2 = this.squareToCoords(arr.to);
      const color = arr.color || '#38bdf8';
      const markerId = `chess_arr_${idx}_${color.replace(/[^a-zA-Z0-9]/g, '')}`;

      // Shorten endpoint slightly so arrowhead sits cleanly inside target square
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const tx = p2.x - (dx / len) * 2.4;
      const ty = p2.y - (dy / len) * 2.4;
      const sx = p1.x + (dx / len) * 1.4;
      const sy = p1.y + (dy / len) * 1.4;

      defs.push(
        `<marker id="${markerId}" markerWidth="3.8" markerHeight="3.8" refX="2.4" refY="1.9" orient="auto">
          <polygon points="0 0, 3.8 1.9, 0 3.8" fill="${color}" />
        </marker>`
      );
      lines.push(
        `<line x1="${sx}" y1="${sy}" x2="${tx}" y2="${ty}" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-opacity="0.88" marker-end="url(#${markerId})" />`
      );
    });

    svg.innerHTML = `<defs>${defs.join('')}</defs>${lines.join('')}`;
  }

  render() {
    if (!this.containerEl) return;
    const chess = new Chess(this.fen);
    const checkedSq = this.getCheckedKingSquare(chess);
    const boardRows = this.orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
    const boardCols = this.orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

    const t = this.theme;
    const boardTexStyle = buildTextureLayerStyle(t.boardImageDataUrl, t.boardCrop);
    const lightTexStyle = buildTextureLayerStyle(t.lightSquareImageDataUrl, t.lightCrop);
    const darkTexStyle = buildTextureLayerStyle(t.darkSquareImageDataUrl, t.darkCrop);

    const frameVars = [
      `--cb-light: ${t.lightSquare}`,
      `--cb-dark: ${t.darkSquare}`,
      `--cb-border: ${t.borderColor}`,
      `--cb-frame: ${t.frameBg}`,
      `--cb-last: ${t.highlightLastMove}`,
      `--cb-select: ${t.highlightSelected}`,
      `--cb-check: ${t.highlightCheck}`,
      `--cb-dot: ${t.legalDotColor}`,
    ].join(';');

    const squaresHtml = [];
    const boardMatrix = chess.board();

    for (let rIdx = 0; rIdx < 8; rIdx++) {
      const r = boardRows[rIdx];
      for (let cIdx = 0; cIdx < 8; cIdx++) {
        const c = boardCols[cIdx];
        const sq = `${FILES[c]}${8 - r}`;
        const isLight = (r + c) % 2 === 0;
        const piece = boardMatrix[r][c];
        const isSelected = this.selectedSquare === sq;
        const isLast = this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq);
        const isLegal = this.legalTargets.includes(sq);
        const isCheck = checkedSq === sq;
        const isCaptured = this.captureSquare === sq;

        const coordRank = t.showCoords && cIdx === 0 ? `<span class="cb-coord-rank">${8 - r}</span>` : '';
        const coordFile = t.showCoords && rIdx === 7 ? `<span class="cb-coord-file">${FILES[c]}</span>` : '';

        let texLayer = '';
        if (isLight && lightTexStyle) {
          texLayer = `<span class="cb-sq-texture" style="${lightTexStyle}" aria-hidden="true"></span>`;
        } else if (!isLight && darkTexStyle) {
          texLayer = `<span class="cb-sq-texture" style="${darkTexStyle}" aria-hidden="true"></span>`;
        }

        const pieceHtml = piece
          ? `<div class="cb-piece ${piece.color === 'w' ? 'is-white' : 'is-black'} ${this.pieceStyle === 'cute-animated' ? 'is-cute-anim' : ''}" data-piece="${piece.color}${piece.type.toUpperCase()}">${renderChessPieceHtml(
              `${piece.color}${piece.type.toUpperCase()}`,
              this.pieceStyle,
              this.customPieces,
              this.escapeFn
            )}</div>`
          : '';

        const legalEl = isLegal
          ? `<span class="cb-legal-marker ${piece ? 'is-capture' : 'is-dot'}" aria-hidden="true"></span>`
          : '';

        squaresHtml.push(`
          <div
            class="cb-square ${isLight ? 'is-light' : 'is-dark'} ${isSelected ? 'is-selected' : ''} ${isLast ? 'is-last-move' : ''} ${isCheck ? 'is-in-check' : ''} ${isCaptured ? 'is-capture-flash' : ''}"
            data-square="${sq}"
            role="gridcell"
            aria-label="${sq}${piece ? ` ${piece.color}${piece.type}` : ''}"
          >
            ${texLayer}
            ${coordRank}
            ${coordFile}
            ${pieceHtml}
            ${legalEl}
          </div>
        `);
      }
    }

    let promoModalHtml = '';
    if (this.pendingPromotion) {
      const col = this.pendingPromotion.color;
      promoModalHtml = `
        <div class="cb-promo-overlay" role="dialog" aria-label="Choose promotion piece">
          <div class="cb-promo-card">
            <span class="cb-promo-label">Promote Pawn</span>
            <div class="cb-promo-choices">
              ${['q', 'r', 'b', 'n']
                .map(
                  (role) => `
                  <button type="button" class="cb-promo-btn" data-promo="${role}" aria-label="Promote to ${role}">
                    ${renderChessPieceHtml(`${col}${role.toUpperCase()}`, this.pieceStyle, this.customPieces, this.escapeFn)}
                  </button>`
                )
                .join('')}
            </div>
          </div>
        </div>
      `;
    }

    const mateFxHtml = this.checkmateAnim
      ? `<div class="cb-mate-fx" aria-hidden="true"><div class="cb-mate-ring"></div><span class="cb-mate-banner">CHECKMATE</span></div>`
      : '';

    this.containerEl.innerHTML = `
      <div class="cb-board-frame tex-${this.escapeFn(t.boardTexturePreset || 'carbon-chrome')}" style="${frameVars}">
        <div class="cb-board-grid" role="grid" aria-label="Chessboard">
          ${boardTexStyle ? `<div class="cb-board-bg-texture" style="${boardTexStyle}" aria-hidden="true"></div>` : ''}
          ${squaresHtml.join('')}
          <svg class="chess-arrows-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
          ${promoModalHtml}
          ${mateFxHtml}
        </div>
      </div>
    `;

    this.renderArrowsOverlay();
    this.bindInteractions(chess);
  }

  bindInteractions(chess) {
    const grid = this.containerEl.querySelector('.cb-board-grid');
    if (!grid) return;

    this.containerEl.querySelectorAll('.cb-promo-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.pendingPromotion) return;
        const promo = btn.dataset.promo;
        const { from, to } = this.pendingPromotion;
        this.emitMove(from, to, promo);
      });
    });

    if (!this.interactive || this.pendingPromotion) return;

    let pointerStartSq = null;
    let pointerDragged = false;
    let dragGhost = null;
    let startX = 0;
    let startY = 0;

    const cleanupDrag = () => {
      if (dragGhost) {
        dragGhost.remove();
        dragGhost = null;
      }
      pointerStartSq = null;
      pointerDragged = false;
    };

    const getSquareAtPoint = (clientX, clientY) => {
      const el = document.elementFromPoint(clientX, clientY);
      const sqEl = el?.closest?.('.cb-square');
      return sqEl?.dataset?.square || null;
    };

    grid.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const sqEl = e.target.closest('.cb-square');
      if (!sqEl) return;
      const sq = sqEl.dataset.square;
      const piece = chess.get(sq);

      // Start pointer tracking even if clicking empty square (for completing click-to-move)
      pointerStartSq = sq;
      pointerDragged = false;
      startX = e.clientX;
      startY = e.clientY;

      if (!piece || piece.color !== chess.turn() || !this.allowedColors.includes(piece.color)) {
        return;
      }

      const pieceEl = sqEl.querySelector('.cb-piece');
      if (!pieceEl) return;

      const onMove = (ev) => {
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (!pointerDragged && dist > 6) {
          pointerDragged = true;
          this.selectedSquare = sq;
          this.legalTargets = chess.moves({ square: sq, verbose: true }).map((m) => m.to);
          dragGhost = pieceEl.cloneNode(true);
          dragGhost.className = 'cb-drag-ghost';
          const rect = sqEl.getBoundingClientRect();
          dragGhost.style.width = `${rect.width}px`;
          dragGhost.style.height = `${rect.height}px`;
          document.body.appendChild(dragGhost);
          pieceEl.style.opacity = '0.25';
        }
        if (dragGhost) {
          dragGhost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -50%) scale(1.12)`;
        }
      };

      const onUp = (ev) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (pieceEl) pieceEl.style.opacity = '';
        if (pointerDragged) {
          const dropSq = getSquareAtPoint(ev.clientX, ev.clientY);
          const legal = dropSq && this.legalTargets.includes(dropSq);
          cleanupDrag();
          if (legal) {
            const targetMoves = chess.moves({ square: sq, verbose: true }).filter((m) => m.to === dropSq);
            if (targetMoves.some((m) => m.promotion)) {
              this.pendingPromotion = { from: sq, to: dropSq, color: chess.turn() };
              this.render();
            } else {
              this.emitMove(sq, dropSq, undefined);
            }
          } else {
            this.selectedSquare = null;
            this.legalTargets = [];
            this.render();
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp, { once: true });
    });

    grid.addEventListener('click', (e) => {
      if (e.target.closest('.cb-promo-overlay')) return;
      const sqEl = e.target.closest('.cb-square');
      if (!sqEl) return;
      this.selectSquare(sqEl.dataset.square);
    });
  }
}
