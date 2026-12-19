import { Chess } from '../vendor/chess.js';

export const MOVE_CLASSIFICATIONS = {
  BRILLIANT: { key: 'BRILLIANT', label: 'BRILLIANT', badge: '!!', color: '#22d3ee' },
  GREAT: { key: 'GREAT', label: 'GREAT', badge: '!', color: '#3b82f6' },
  BEST: { key: 'BEST', label: 'BEST', badge: '★', color: '#22c55e' },
  EXCELLENT: { key: 'EXCELLENT', label: 'EXCELLENT', badge: '✓', color: '#4ade80' },
  GOOD: { key: 'GOOD', label: 'GOOD', badge: '•', color: '#86efac' },
  INACCURACY: { key: 'INACCURACY', label: 'INACCURACY', badge: '?!', color: '#facc15' },
  MISTAKE: { key: 'MISTAKE', label: 'MISTAKE', badge: '?', color: '#fb923c' },
  BLUNDER: { key: 'BLUNDER', label: 'BLUNDER', badge: '??', color: '#ff2e4c' },
};

export function cpToWhiteWinPct(whiteCp, whiteMate = null) {
  if (typeof whiteMate === 'number' && whiteMate !== 0) {
    return whiteMate > 0 ? 99.6 : 0.4;
  }
  const clamped = Math.max(-1500, Math.min(1500, Number(whiteCp) || 0));
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
  return Math.max(0.5, Math.min(99.5, Math.round(raw * 10) / 10));
}

export function formatEvalDisplay(whiteCp, whiteMate = null) {
  if (typeof whiteMate === 'number' && whiteMate !== 0) {
    return whiteMate > 0 ? `M${whiteMate}` : `-M${Math.abs(whiteMate)}`;
  }
  const pawns = (Number(whiteCp) || 0) / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

function uciToSan(fen, uciMove) {
  if (!uciMove || uciMove.length < 4) return uciMove || '';
  try {
    const c = new Chess(fen);
    const from = uciMove.slice(0, 2);
    const to = uciMove.slice(2, 4);
    const promotion = uciMove.length > 4 ? uciMove.slice(4, 5) : undefined;
    const mv = c.move({ from, to, promotion });
    return mv ? mv.san : uciMove;
  } catch {
    return uciMove;
  }
}

function materialBalanceWhite(fen) {
  const vals = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0, p: -1, n: -3, b: -3, r: -5, q: -9, k: 0 };
  const boardPart = String(fen || '').split(' ')[0] || '';
  let sum = 0;
  for (const ch of boardPart) {
    if (ch in vals) sum += vals[ch];
  }
  return sum;
}

class StockfishWorkerClient {
  constructor() {
    this.worker = null;
    this.readyPromise = null;
    this.waiters = [];
  }

  ensureReady() {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise((resolve, reject) => {
      try {
        this.worker = new Worker('./vendor/stockfish/stockfish-19-lite-single.js');
      } catch (err) {
        reject(err);
        return;
      }

      let resolved = false;
      this.worker.onmessage = (event) => {
        const line = typeof event.data === 'string' ? event.data : String(event.data || '');
        if (!resolved && (line === 'uciok' || line === 'readyok')) {
          if (line === 'uciok') {
            this.worker.postMessage('isready');
            return;
          }
          resolved = true;
          resolve(this);
          return;
        }
        for (const fn of [...this.waiters]) {
          fn(line);
        }
      };

      this.worker.onerror = (err) => {
        if (!resolved) {
          resolved = true;
          reject(err);
        }
      };

      this.worker.postMessage('uci');
    });
    return this.readyPromise;
  }

  async evaluateFen(fen, { depth = 10, multiPv = 3, skillLevel = 20, moveTimeMs = 0 } = {}) {
    await this.ensureReady();
    const turn = (fen.split(' ')[1] || 'w') === 'b' ? 'b' : 'w';
    const sign = turn === 'w' ? 1 : -1;

    return new Promise((resolve) => {
      const pvMap = new Map();
      let timeoutId = null;

      const finish = (bestMoveUci) => {
        this.waiters = this.waiters.filter((fn) => fn !== onLine);
        if (timeoutId) clearTimeout(timeoutId);

        const candidates = Array.from(pvMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, item]) => ({
            uci: item.uci,
            san: uciToSan(fen, item.uci),
            whiteCp: item.whiteCp,
            whiteMate: item.whiteMate,
            whiteWinPct: cpToWhiteWinPct(item.whiteCp, item.whiteMate),
            evalLabel: formatEvalDisplay(item.whiteCp, item.whiteMate),
            pv: item.pv,
          }));

        if (candidates.length === 0 && bestMoveUci && bestMoveUci !== '(none)') {
          candidates.push({
            uci: bestMoveUci,
            san: uciToSan(fen, bestMoveUci),
            whiteCp: 0,
            whiteMate: null,
            whiteWinPct: 50,
            evalLabel: '0.0',
            pv: bestMoveUci,
          });
        }

        const top = candidates[0] || {
          uci: bestMoveUci || '',
          san: '',
          whiteCp: 0,
          whiteMate: null,
          whiteWinPct: 50,
          evalLabel: '0.0',
          pv: '',
        };

        resolve({
          bestMoveUci: bestMoveUci || top.uci || '',
          bestMoveSan: uciToSan(fen, bestMoveUci || top.uci || ''),
          whiteCp: top.whiteCp,
          whiteMate: top.whiteMate,
          whiteWinPct: top.whiteWinPct,
          evalLabel: top.evalLabel,
          candidates,
        });
      };

      const onLine = (line) => {
        if (line.startsWith('info ') && line.includes(' pv ')) {
          const depthMatch = line.match(/\bdepth (\d+)/);
          const pvIdxMatch = line.match(/\bmultipv (\d+)/);
          const cpMatch = line.match(/\bscore cp (-?\d+)/);
          const mateMatch = line.match(/\bscore mate (-?\d+)/);
          const pvMatch = line.match(/\bpv (.+)$/);

          if (pvMatch) {
            const idx = pvIdxMatch ? Number(pvIdxMatch[1]) : 1;
            const d = depthMatch ? Number(depthMatch[1]) : 0;
            const rawCp = cpMatch ? Number(cpMatch[1]) : mateMatch ? (Number(mateMatch[1]) > 0 ? 1500 : -1500) : 0;
            const whiteCp = rawCp * sign;
            const whiteMate = mateMatch ? Number(mateMatch[1]) * sign : null;
            const pvTokens = pvMatch[1].trim().split(/\s+/);
            const firstUci = pvTokens[0] || '';

            const existing = pvMap.get(idx);
            if (!existing || d >= existing.depth) {
              pvMap.set(idx, {
                depth: d,
                uci: firstUci,
                whiteCp,
                whiteMate,
                pv: pvTokens.slice(0, 6).join(' '),
              });
            }
          }
        } else if (line.startsWith('bestmove ')) {
          const bm = line.split(/\s+/)[1] || '';
          finish(bm);
        }
      };

      this.waiters.push(onLine);
      timeoutId = window.setTimeout(() => finish(''), 9000);

      this.worker.postMessage(`setoption name Skill Level value ${Math.max(0, Math.min(20, skillLevel))}`);
      this.worker.postMessage(`setoption name MultiPV value ${Math.max(1, Math.min(4, multiPv))}`);
      this.worker.postMessage(`position fen ${fen}`);
      if (moveTimeMs > 0) {
        this.worker.postMessage(`go movetime ${moveTimeMs}`);
      } else {
        this.worker.postMessage(`go depth ${depth}`);
      }
    });
  }

  terminate() {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore
      }
      this.worker = null;
      this.readyPromise = null;
    }
  }
}

let sharedAnalyzerWorker = null;
let sharedBotWorker = null;

function getAnalyzerWorker() {
  if (!sharedAnalyzerWorker) sharedAnalyzerWorker = new StockfishWorkerClient();
  return sharedAnalyzerWorker;
}

function getBotWorker() {
  if (!sharedBotWorker) sharedBotWorker = new StockfishWorkerClient();
  return sharedBotWorker;
}

// Serializes engine evaluations to avoid overlapping UCI commands on one worker
let analyzerChain = Promise.resolve();

export function analyzePositionWithStockfish(fen, opts = {}) {
  const job = analyzerChain.then(() => getAnalyzerWorker().evaluateFen(fen, opts));
  analyzerChain = job.catch(() => {});
  return job;
}

export async function getAiBotMove(fen, difficulty = 'medium') {
  const presets = {
    beginner: { skillLevel: 2, depth: 3, moveTimeMs: 140 },
    casual: { skillLevel: 6, depth: 5, moveTimeMs: 220 },
    medium: { skillLevel: 11, depth: 8, moveTimeMs: 360 },
    hard: { skillLevel: 16, depth: 11, moveTimeMs: 550 },
    master: { skillLevel: 20, depth: 14, moveTimeMs: 850 },
  };
  const cfg = presets[difficulty] || presets.medium;
  const res = await getBotWorker().evaluateFen(fen, { ...cfg, multiPv: 1 });
  return res.bestMoveUci;
}

function classifyAndExplainMove({ move, evalBefore, evalAfter, isGameMate }) {
  const isWhite = move.color === 'w';
  const playedUci = `${move.from}${move.to}${move.promotion || ''}`;
  const topCand = evalBefore.candidates[0];
  const secondCand = evalBefore.candidates[1];

  const winBeforeWhite = evalBefore.whiteWinPct;
  const winAfterWhite = isGameMate ? (isWhite ? 100 : 0) : evalAfter.whiteWinPct;

  const sideWinBefore = isWhite ? winBeforeWhite : 100 - winBeforeWhite;
  const sideWinAfter = isWhite ? winAfterWhite : 100 - winAfterWhite;
  const winLoss = Math.max(0, sideWinBefore - sideWinAfter);

  const accuracy = Math.max(0, Math.min(100, Math.round((103.1668 * Math.exp(-0.04354 * winLoss) - 3.1669) * 10) / 10));

  const matBefore = materialBalanceWhite(move.fenBefore) * (isWhite ? 1 : -1);
  const matAfter = materialBalanceWhite(move.fenAfter) * (isWhite ? 1 : -1);
  const sacrificedMaterial = matAfter < matBefore - 0.5;

  const isTopMove = Boolean(topCand && topCand.uci === playedUci) || playedUci === evalBefore.bestMoveUci;
  const secondGap = topCand && secondCand
    ? Math.max(0, (isWhite ? topCand.whiteWinPct - secondCand.whiteWinPct : secondCand.whiteWinPct - topCand.whiteWinPct))
    : 0;

  let classification = 'GOOD';
  if (isGameMate) {
    classification = sacrificedMaterial ? 'BRILLIANT' : 'BEST';
  } else if (isTopMove || winLoss <= 0.7) {
    if (sacrificedMaterial && sideWinAfter >= 54) {
      classification = 'BRILLIANT';
    } else if (secondGap >= 11 && winLoss <= 0.8) {
      classification = 'GREAT';
    } else {
      classification = 'BEST';
    }
  } else if (winLoss <= 2.4) {
    classification = 'EXCELLENT';
  } else if (winLoss <= 5.8) {
    classification = 'GOOD';
  } else if (winLoss <= 11.8) {
    classification = 'INACCURACY';
  } else if (winLoss <= 22.0) {
    classification = 'MISTAKE';
  } else {
    classification = 'BLUNDER';
  }

  const bestSan = evalBefore.bestMoveSan || topCand?.san || move.san;
  const sideLabel = isWhite ? 'White' : 'Black';
  const afterLabel = isGameMate ? (isWhite ? '#M1' : '-#M1') : evalAfter.evalLabel;
  let explanation = '';

  if (classification === 'BRILLIANT') {
    explanation = `${move.san} is a brilliant sacrifice for ${sideLabel}, giving up material to seize a decisive initiative (${afterLabel}).`;
  } else if (classification === 'GREAT') {
    explanation = `${move.san} finds the only critical continuation (${afterLabel}) — every alternative lets substantial advantage slip away.`;
  } else if (classification === 'BEST') {
    explanation = isGameMate
      ? `${move.san} delivers forced checkmate to close out the game.`
      : `${move.san} matches Stockfish's #1 choice, maintaining optimal piece pressure and king safety (${afterLabel}).`;
  } else if (classification === 'EXCELLENT') {
    explanation = `${move.san} is very accurate (${afterLabel}), staying nearly level with the engine's top suggestion ${bestSan}.`;
  } else if (classification === 'GOOD') {
    explanation = `${move.san} keeps a playable structure (${afterLabel}). Engine slightly preferred ${bestSan} for extra precision.`;
  } else if (classification === 'INACCURACY') {
    explanation = `${move.san} concedes a minor initiative (${Math.round(winLoss)}% win chance drop). Playing ${bestSan} kept tighter control.`;
  } else if (classification === 'MISTAKE') {
    explanation = `${move.san} is a mistake allowing counterplay (${Math.round(winLoss)}% win chance lost). Best was ${bestSan} (${evalBefore.evalLabel}).`;
  } else {
    explanation = `${move.san} is a critical blunder, swinging the evaluation to ${afterLabel} (${Math.round(winLoss)}% win drop). ${bestSan} was required instead.`;
  }

  return {
    ply: move.ply,
    color: move.color,
    san: move.san,
    from: move.from,
    to: move.to,
    playedUci,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    classification,
    badge: MOVE_CLASSIFICATIONS[classification].badge,
    colorHex: MOVE_CLASSIFICATIONS[classification].color,
    winLoss: Math.round(winLoss * 10) / 10,
    accuracy,
    whiteCpBefore: evalBefore.whiteCp,
    whiteCpAfter: isGameMate ? (isWhite ? 1500 : -1500) : evalAfter.whiteCp,
    whiteWinPctBefore: winBeforeWhite,
    whiteWinPctAfter: winAfterWhite,
    evalBeforeLabel: evalBefore.evalLabel,
    evalAfterLabel: afterLabel,
    bestMoveUci: evalBefore.bestMoveUci,
    bestMoveSan: bestSan,
    candidates: evalBefore.candidates,
    explanation,
  };
}

export async function analyzeFullGameWithStockfish(movesInput, { depth = 9, onProgress = null } = {}) {
  // Ensure normalized fenBefore / fenAfter using chess.js
  const replay = new Chess();
  const normalizedMoves = [];
  for (let i = 0; i < (movesInput || []).length; i++) {
    const raw = movesInput[i];
    const san = typeof raw === 'string' ? raw : raw?.san;
    if (!san) break;
    try {
      const mv = replay.move(san);
      normalizedMoves.push({
        ply: i + 1,
        color: mv.color,
        san: mv.san,
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion || null,
        fenBefore: mv.before,
        fenAfter: mv.after,
        isCheckmateAfter: replay.isCheckmate(),
      });
    } catch {
      break;
    }
  }

  if (normalizedMoves.length === 0) {
    return null;
  }

  // Evaluate starting position + every resulting FEN sequentially
  const fens = [normalizedMoves[0].fenBefore, ...normalizedMoves.map((m) => m.fenAfter)];
  const evals = [];

  for (let i = 0; i < fens.length; i++) {
    if (i > 0 && normalizedMoves[i - 1].isCheckmateAfter) {
      const winnerW = normalizedMoves[i - 1].color === 'w';
      evals.push({
        bestMoveUci: '',
        bestMoveSan: '',
        whiteCp: winnerW ? 1500 : -1500,
        whiteMate: winnerW ? 1 : -1,
        whiteWinPct: winnerW ? 100 : 0,
        evalLabel: winnerW ? '#M1' : '-#M1',
        candidates: [],
      });
    } else {
      const ev = await analyzePositionWithStockfish(fens[i], { depth, multiPv: 3 });
      evals.push(ev);
    }
    if (typeof onProgress === 'function') {
      onProgress(Math.round(((i + 1) / fens.length) * 100), i + 1, fens.length);
    }
  }

  const reviewedMoves = normalizedMoves.map((move, idx) =>
    classifyAndExplainMove({
      move,
      evalBefore: evals[idx],
      evalAfter: evals[idx + 1],
      isGameMate: move.isCheckmateAfter,
    })
  );

  const countTemplate = () => ({
    BRILLIANT: 0,
    GREAT: 0,
    BEST: 0,
    EXCELLENT: 0,
    GOOD: 0,
    INACCURACY: 0,
    MISTAKE: 0,
    BLUNDER: 0,
  });

  const counts = { w: countTemplate(), b: countTemplate() };
  const accList = { w: [], b: [] };

  for (const rm of reviewedMoves) {
    counts[rm.color][rm.classification] += 1;
    accList[rm.color].push(rm.accuracy);
  }

  const avg = (arr) => (arr.length ? Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 10) / 10 : 100);

  const turningPoints = [...reviewedMoves]
    .filter((m) => m.winLoss >= 10)
    .sort((a, b) => b.winLoss - a.winLoss)
    .slice(0, 4)
    .map((m) => ({
      ply: m.ply,
      san: m.san,
      color: m.color,
      classification: m.classification,
      bestMoveSan: m.bestMoveSan,
      winLoss: m.winLoss,
      explanation: m.explanation,
    }));

  return {
    analyzedAt: Date.now(),
    engine: 'Stockfish 19 WASM',
    depth,
    whiteAccuracy: avg(accList.w),
    blackAccuracy: avg(accList.b),
    counts,
    turningPoints,
    moves: reviewedMoves,
  };
}
