import { Chess } from '../vendor/chess.js';
import {
  BOARD_THEME_PRESETS,
  CHESS_OPENINGS,
  CHESS_PUZZLES,
  CHESS_TIME_CONTROLS,
  getDailyPuzzle,
} from './chessData.js';
import {
  ChessBoardController,
  createDefaultBoardTheme,
  isChessSoundEnabled,
  playChessSound,
  setChessSoundEnabled,
} from './boardRenderer.js';
import { renderStudioWorkspace } from './boardDesigner.js';
import {
  MOVE_CLASSIFICATIONS,
  analyzeFullGameWithStockfish,
  analyzePositionWithStockfish,
  getAiBotMove,
} from './stockfishAnalyzer.js';

const STORAGE_CHESS_THEME = 'cd_chess_active_theme';
const STORAGE_CHESS_PIECE_STYLE = 'cd_chess_piece_style';
const STORAGE_CHESS_CUSTOM_PIECES = 'cd_chess_custom_pieces';
const STORAGE_CHESS_GUEST = 'cd_chess_guest_handle';
const STORAGE_CHESS_COUNTRY = 'cd_chess_country';

const COUNTRY_OPTIONS = [
  { code: 'GLOBAL', flag: '🌐', name: 'Global' },
  { code: 'US', flag: '🇺🇸', name: 'United States' },
  { code: 'CA', flag: '🇨🇦', name: 'Canada' },
  { code: 'GB', flag: '🇬🇧', name: 'United Kingdom' },
  { code: 'DE', flag: '🇩🇪', name: 'Germany' },
  { code: 'FR', flag: '🇫🇷', name: 'France' },
  { code: 'ES', flag: '🇪🇸', name: 'Spain' },
  { code: 'BR', flag: '🇧🇷', name: 'Brazil' },
  { code: 'IN', flag: '🇮🇳', name: 'India' },
  { code: 'JP', flag: '🇯🇵', name: 'Japan' },
  { code: 'KR', flag: '🇰🇷', name: 'South Korea' },
  { code: 'AU', flag: '🇦🇺', name: 'Australia' },
];

function countryFlag(code) {
  const found = COUNTRY_OPTIONS.find((c) => c.code === String(code || 'GLOBAL').toUpperCase());
  return found ? found.flag : '🌐';
}

function formatClock(ms) {
  const totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeCapturedAndDiff(fen) {
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1, P: 8, N: 2, B: 2, R: 2, Q: 1 };
  const val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const counts = {};
  const placement = String(fen || '').split(' ')[0] || '';
  for (const ch of placement) {
    if (ch in start) counts[ch] = (counts[ch] || 0) + 1;
  }
  const capturedByWhite = [];
  const capturedByBlack = [];
  let wMat = 0;
  let bMat = 0;
  for (const k of ['q', 'r', 'b', 'n', 'p']) {
    const missB = Math.max(0, start[k] - (counts[k] || 0));
    for (let i = 0; i < missB; i++) capturedByWhite.push(k);
    bMat += (counts[k] || 0) * val[k];

    const uk = k.toUpperCase();
    const missW = Math.max(0, start[uk] - (counts[uk] || 0));
    for (let i = 0; i < missW; i++) capturedByBlack.push(k);
    wMat += (counts[uk] || 0) * val[k];
  }
  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: wMat - bMat,
  };
}

export function createChessArenaModule(deps) {
  const {
    containerEl,
    escapeHtml,
    defaultAvatar,
    getCurrentUser,
    getCurrentAccount,
    getAccounts,
    openAuthModal,
    getChatRestrictionReason,
    onBackToLibrary,
  } = deps;

  let activeTab = 'hub'; // 'hub' | 'live' | 'review' | 'bot' | 'puzzles' | 'openings' | 'tournaments' | 'studio'
  let isOpen = false;
  let ws = null;
  let wsReconnectTimer = null;
  let clockTickerId = null;

  const loadJson = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  let guestHandle = localStorage.getItem(STORAGE_CHESS_GUEST) || '';
  if (!guestHandle) {
    guestHandle = `Guest-${Math.floor(1000 + Math.random() * 8999)}`;
    localStorage.setItem(STORAGE_CHESS_GUEST, guestHandle);
  }

  const state = {
    bannerNotice: null, // { type: 'info' | 'error' | 'success', text }
    incomingChallenge: null,
    selectedTimeControl: CHESS_TIME_CONTROLS[3], // 3+2 Blitz default
    searchingQueue: false,
    player: null,
    savedThemes: [],
    savedPieceSets: [],
    onlinePlayers: [],
    activeMatches: [],
    openRooms: [],
    recentMatches: [],
    leaderboard: [],
    tournaments: [],
    pendingChallenges: [],

    activeTheme: loadJson(STORAGE_CHESS_THEME, createDefaultBoardTheme()),
    activePieceStyle: localStorage.getItem(STORAGE_CHESS_PIECE_STYLE) || 'futuristic-chrome',
    activeCustomPieces: loadJson(STORAGE_CHESS_CUSTOM_PIECES, {}),
    country: localStorage.getItem(STORAGE_CHESS_COUNTRY) || 'GLOBAL',

    // Live multiplayer match state
    liveMatch: null,
    liveOrientation: 'w',
    liveMatchClockBaseAt: Date.now(),

    // Bot practice state
    botDifficulty: 'medium',
    botColor: 'w',
    botChess: new Chess(),
    botMoves: [],
    botStatus: 'active', // 'active' | 'ended'
    botResult: '*',
    botResultReason: '',
    botLastMove: null,
    botThinking: false,
    botHintArrow: null,
    botSavedMatchId: null,

    // Review & Analysis state
    reviewMatch: null,
    reviewAnalysis: null,
    reviewPly: 0, // 0 = start position, 1..N = after ply
    reviewOrientation: 'w',
    reviewDepth: 9,
    reviewProgress: null,
    reviewLiveEval: null,
    reviewExplorationChess: null,
    reviewExplorationMoves: [],
    reviewShowBestArrow: true,
    reviewLeaderboardCat: 'BLITZ',

    // Puzzles state
    puzzleIndex: 0,
    puzzleMode: 'daily', // 'daily' | 'training'
    puzzleChess: null,
    puzzleStep: 0,
    puzzleStatus: 'playing', // 'playing' | 'wrong' | 'solved'
    puzzleHintShown: false,

    // Openings state
    openingIndex: 0,
    openingStep: 0,
  };

  let liveBoardCtrl = null;
  let botBoardCtrl = null;
  let reviewBoardCtrl = null;
  let puzzleBoardCtrl = null;
  let openingBoardCtrl = null;

  function activeHandle() {
    const signed = getCurrentUser?.();
    if (signed) return signed;
    return guestHandle;
  }

  function activeDisplayMeta() {
    const acc = getCurrentAccount?.();
    const u = activeHandle();
    return {
      username: u,
      displayName: acc?.displayName || u,
      avatar: acc?.avatar || defaultAvatar,
      country: state.country || 'GLOBAL',
    };
  }

  function setNotice(text, type = 'info') {
    state.bannerNotice = text ? { type, text } : null;
    renderNoticeBannerOnly();
  }

  function renderNoticeBannerOnly() {
    const slot = containerEl?.querySelector('#chessNoticeSlot');
    if (!slot) return;
    if (!state.bannerNotice) {
      slot.innerHTML = '';
      return;
    }
    slot.innerHTML = `
      <div class="chess-notice-bar type-${escapeHtml(state.bannerNotice.type)}">
        <span>${escapeHtml(state.bannerNotice.text)}</span>
        <button type="button" class="btn-ghost chess-mini-close" id="chessDismissNoticeBtn">Dismiss</button>
      </div>
    `;
    slot.querySelector('#chessDismissNoticeBtn')?.addEventListener('click', () => {
      state.bannerNotice = null;
      slot.innerHTML = '';
    });
  }

  function connectWebSocket() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/chess`;
    try {
      ws = new WebSocket(url);
    } catch {
      return;
    }

    ws.addEventListener('open', () => {
      sendWsAuth();
      if (state.liveMatch?.id) {
        sendWs({ type: 'room:subscribe', matchId: state.liveMatch.id });
      }
    });

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'presence:update') {
        state.onlinePlayers = Array.isArray(msg.players) ? msg.players : [];
        if (isOpen && activeTab === 'hub') render();
      } else if (msg.type === 'queue:status') {
        state.searchingQueue = Boolean(msg.searching);
        if (isOpen && activeTab === 'hub') render();
      } else if (msg.type === 'challenge:incoming' && msg.challenge) {
        state.incomingChallenge = msg.challenge;
        playChessSound('check');
        if (isOpen) render();
      } else if (msg.type === 'challenge:declined') {
        setNotice(`${msg.by || 'Opponent'} declined your challenge.`, 'info');
      } else if (msg.type === 'match:started' && msg.match) {
        state.searchingQueue = false;
        state.incomingChallenge = null;
        openLiveMatchSnapshot(msg.match);
        playChessSound('gameover');
      } else if (msg.type === 'match:rematch_started' && msg.match) {
        openLiveMatchSnapshot(msg.match);
        playChessSound('gameover');
      } else if ((msg.type === 'match:state' || msg.type === 'match:over') && msg.match) {
        if (state.liveMatch && state.liveMatch.id === msg.match.id) {
          const prevLen = state.liveMatch.moves?.length || 0;
          state.liveMatch = msg.match;
          state.liveMatchClockBaseAt = Date.now();
          const newLen = msg.match.moves?.length || 0;
          if (msg.type === 'match:over') {
            playChessSound('gameover');
            bootstrapChess(); // refresh Elo & match history
          } else if (newLen > prevLen) {
            const last = msg.match.moves[newLen - 1];
            const c = new Chess(msg.match.fen);
            if (c.inCheck()) playChessSound('check');
            else if (last?.captured) playChessSound('capture');
            else playChessSound('move');
          }
          if (isOpen && activeTab === 'live') render();
        }
      } else if (msg.type === 'match:chat' && msg.chatMessage) {
        if (state.liveMatch && state.liveMatch.id === msg.chatMessage.match_id) {
          state.liveMatch.chat = [...(state.liveMatch.chat || []), msg.chatMessage];
          if (isOpen && activeTab === 'live') {
            const list = containerEl.querySelector('#chessLiveChatList');
            if (list) {
              const row = document.createElement('div');
              row.className = 'chess-chat-msg';
              row.innerHTML = `<strong>${escapeHtml(msg.chatMessage.sender_username)}:</strong> <span>${escapeHtml(msg.chatMessage.message)}</span>`;
              list.appendChild(row);
              list.scrollTop = list.scrollHeight;
            }
          }
        }
      } else if (msg.type === 'error' && msg.error) {
        setNotice(msg.error, 'error');
      }
    });

    ws.addEventListener('close', () => {
      ws = null;
      if (isOpen) {
        window.clearTimeout(wsReconnectTimer);
        wsReconnectTimer = window.setTimeout(connectWebSocket, 2500);
      }
    });
  }

  function sendWs(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  function sendWsAuth() {
    const meta = activeDisplayMeta();
    sendWs({
      type: 'auth',
      username: meta.username,
      displayName: meta.displayName,
      avatar: meta.avatar,
      country: meta.country,
    });
  }

  async function bootstrapChess() {
    const meta = activeDisplayMeta();
    const q = new URLSearchParams({
      username: meta.username,
      displayName: meta.displayName,
      avatar: meta.avatar.startsWith('data:image/svg') ? '' : meta.avatar,
    });
    try {
      const res = await fetch(`/api/chess/bootstrap?${q.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.ok) return;
      state.player = data.player || null;
      if (Array.isArray(data.themes)) state.savedThemes = data.themes;
      if (Array.isArray(data.pieceSets)) state.savedPieceSets = data.pieceSets;
      if (Array.isArray(data.onlinePlayers)) state.onlinePlayers = data.onlinePlayers;
      if (Array.isArray(data.activeMatches)) state.activeMatches = data.activeMatches;
      if (Array.isArray(data.openRooms)) state.openRooms = data.openRooms;
      if (Array.isArray(data.recentMatches)) state.recentMatches = data.recentMatches;
      if (Array.isArray(data.leaderboard)) state.leaderboard = data.leaderboard;
      if (Array.isArray(data.tournaments)) state.tournaments = data.tournaments;
      if (Array.isArray(data.pendingChallenges)) {
        state.pendingChallenges = data.pendingChallenges;
        const incoming = data.pendingChallenges.find(
          (c) => String(c.target_username).toLowerCase() === meta.username.toLowerCase()
        );
        if (incoming) state.incomingChallenge = incoming;
      }

      // Sync preferences if stored on account
      if (data.player?.preferences_json) {
        try {
          const prefs = JSON.parse(data.player.preferences_json);
          if (prefs.activePieceStyle) state.activePieceStyle = prefs.activePieceStyle;
          if (prefs.activeTheme && typeof prefs.activeTheme === 'object') {
            state.activeTheme = { ...createDefaultBoardTheme(), ...prefs.activeTheme };
          }
          if (prefs.country) state.country = prefs.country;
        } catch {
          // ignore
        }
      }
      if (isOpen) render();
    } catch {
      // ignore transient network failure
    }
  }

  function openLiveMatchSnapshot(match) {
    state.liveMatch = match;
    state.liveMatchClockBaseAt = Date.now();
    const handle = activeHandle().toLowerCase();
    const isBlack = String(match.blackUsername || '').toLowerCase() === handle;
    state.liveOrientation = isBlack ? 'b' : 'w';
    activeTab = 'live';
    connectWebSocket();
    sendWs({ type: 'room:subscribe', matchId: match.id });
    startLiveClockTicker();
    if (isOpen) render();
  }

  function startLiveClockTicker() {
    window.clearInterval(clockTickerId);
    clockTickerId = window.setInterval(() => {
      if (!isOpen || activeTab !== 'live' || !state.liveMatch || state.liveMatch.status !== 'ACTIVE') return;
      const m = state.liveMatch;
      const moveCount = m.moves?.length || 0;
      const elapsed = moveCount > 0 ? Math.max(0, Date.now() - state.liveMatchClockBaseAt) : 0;
      const wMs = m.turn === 'w' ? Math.max(0, Number(m.whiteClockMs) - elapsed) : Number(m.whiteClockMs);
      const bMs = m.turn === 'b' ? Math.max(0, Number(m.blackClockMs) - elapsed) : Number(m.blackClockMs);
      const wEl = containerEl.querySelector('#chessClockWhite');
      const bEl = containerEl.querySelector('#chessClockBlack');
      if (wEl) wEl.textContent = formatClock(wMs);
      if (bEl) bEl.textContent = formatClock(bMs);
    }, 250);
  }

  async function savePreferencesToServer() {
    localStorage.setItem(STORAGE_CHESS_THEME, JSON.stringify(state.activeTheme));
    localStorage.setItem(STORAGE_CHESS_PIECE_STYLE, state.activePieceStyle);
    localStorage.setItem(STORAGE_CHESS_CUSTOM_PIECES, JSON.stringify(state.activeCustomPieces));
    localStorage.setItem(STORAGE_CHESS_COUNTRY, state.country);

    const meta = activeDisplayMeta();
    try {
      await fetch('/api/chess/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: meta.username,
          displayName: meta.displayName,
          country: state.country,
          preferences: {
            activePieceStyle: state.activePieceStyle,
            activeTheme: state.activeTheme,
            country: state.country,
          },
        }),
      });
    } catch {
      // Ignore
    }
  }

  function initPuzzleState(index, mode = state.puzzleMode) {
    state.puzzleMode = mode;
    const puz = mode === 'daily' ? getDailyPuzzle() : CHESS_PUZZLES[index % CHESS_PUZZLES.length];
    state.puzzleChess = new Chess(puz.fen);
    state.puzzleStep = 0;
    state.puzzleStatus = 'playing';
    state.puzzleHintShown = false;
  }

  function currentPuzzle() {
    return state.puzzleMode === 'daily'
      ? getDailyPuzzle()
      : CHESS_PUZZLES[state.puzzleIndex % CHESS_PUZZLES.length];
  }

  async function openReviewForMatch(matchObj) {
    state.reviewMatch = matchObj;
    state.reviewAnalysis = matchObj.analysis || null;
    state.reviewPly = (matchObj.moves || []).length;
    state.reviewOrientation =
      String(matchObj.blackUsername || '').toLowerCase() === activeHandle().toLowerCase() ? 'b' : 'w';
    state.reviewProgress = null;
    state.reviewExplorationChess = null;
    state.reviewExplorationMoves = [];
    state.reviewLiveEval = null;
    activeTab = 'review';
    render();
    if (!state.reviewAnalysis && (matchObj.moves || []).length > 0) {
      await runFreeStockfishReview();
    } else if (state.reviewAnalysis) {
      const m = state.reviewAnalysis.moves?.[Math.max(0, state.reviewPly - 1)];
      if (m) {
        state.reviewLiveEval = {
          whiteWinPct: m.whiteWinPctAfter,
          evalLabel: m.evalAfterLabel,
          candidates: m.candidates || [],
        };
      }
      render();
    }
  }

  async function runFreeStockfishReview() {
    if (!state.reviewMatch || !(state.reviewMatch.moves || []).length) {
      setNotice('Load or complete a game with moves first to analyze.', 'error');
      return;
    }
    state.reviewProgress = 5;
    render();
    try {
      const result = await analyzeFullGameWithStockfish(state.reviewMatch.moves, {
        depth: state.reviewDepth,
        onProgress: (pct) => {
          state.reviewProgress = pct;
          const bar = containerEl.querySelector('#reviewProgressFill');
          const lbl = containerEl.querySelector('#reviewProgressLabel');
          if (bar) bar.style.width = `${pct}%`;
          if (lbl) lbl.textContent = `Analyzing with Stockfish 19... ${pct}%`;
        },
      });
      state.reviewProgress = null;
      if (!result) return;
      state.reviewAnalysis = result;
      if (state.reviewMatch.id) {
        fetch(`/api/chess/matches/${encodeURIComponent(state.reviewMatch.id)}/analysis`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ analysis: result }),
        }).catch(() => {});
      }
      render();
    } catch (err) {
      state.reviewProgress = null;
      setNotice(`Analysis paused: ${err.message || 'Stockfish worker unavailable'}`, 'error');
      render();
    }
  }

  function buildReviewPositionData() {
    if (state.reviewExplorationChess) {
      const fen = state.reviewExplorationChess.fen();
      const last = state.reviewExplorationMoves[state.reviewExplorationMoves.length - 1] || null;
      return { fen, lastMove: last ? { from: last.from, to: last.to } : null, isExploring: true };
    }
    const moves = state.reviewMatch?.moves || [];
    if (state.reviewPly <= 0 || moves.length === 0) {
      return { fen: new Chess().fen(), lastMove: null, isExploring: false };
    }
    const idx = Math.min(state.reviewPly - 1, moves.length - 1);
    const mv = moves[idx];
    return {
      fen: mv.fenAfter || new Chess().fen(),
      lastMove: mv.from && mv.to ? { from: mv.from, to: mv.to } : null,
      isExploring: false,
    };
  }

  function renderHeaderBar() {
    const p = state.player;
    const blitz = p?.rating_blitz || 1200;
    const rapid = p?.rating_rapid || 1200;
    const bullet = p?.rating_bullet || 1200;
    const isSignedIn = Boolean(getCurrentUser?.());

    return `
      <header class="chess-arena-header">
        <div class="chess-brand-left">
          <button type="button" class="btn-ghost" id="chessBackLibraryBtn">← Back to Games</button>
          <div>
            <p class="chess-kicker">ChickenDuck Ranked Circuit</p>
            <h1 class="chess-arena-title">CHESS ARENA</h1>
          </div>
        </div>

        <div class="chess-player-pill-group">
          <div class="chess-player-summary">
            <img src="${escapeHtml(activeDisplayMeta().avatar)}" alt="" class="chess-mini-avatar" referrerpolicy="no-referrer" />
            <div>
              <div class="chess-player-name-row">
                <strong>${escapeHtml(activeDisplayMeta().displayName)}</strong>
                <span>${countryFlag(state.country)}</span>
              </div>
              <div class="chess-player-elos">
                <span>Bullet <b>${bullet}</b></span>
                <span>Blitz <b>${blitz}</b></span>
                <span>Rapid <b>${rapid}</b></span>
                ${p ? `<span>W/L/D <b>${p.wins || 0}/${p.losses || 0}/${p.draws || 0}</b></span>` : ''}
              </div>
            </div>
          </div>

          <select id="chessCountrySelect" class="chess-country-select" aria-label="Country flag">
            ${COUNTRY_OPTIONS.map(
              (c) => `<option value="${c.code}" ${state.country === c.code ? 'selected' : ''}>${c.flag} ${c.code}</option>`
            ).join('')}
          </select>

          <button type="button" class="btn-secondary" id="chessSoundToggleBtn">
            ${isChessSoundEnabled() ? 'Sound: On' : 'Sound: Off'}
          </button>

          ${
            !isSignedIn
              ? `<button type="button" class="btn-primary" id="chessSignInPromptBtn">Sign In to Save Elo</button>`
              : ''
          }
        </div>
      </header>

      <nav class="chess-subnav" aria-label="Chess Arena Sections">
        <button type="button" class="chess-nav-btn ${activeTab === 'hub' ? 'is-active' : ''}" data-chess-tab="hub">Play Online</button>
        ${
          state.liveMatch
            ? `<button type="button" class="chess-nav-btn ${activeTab === 'live' ? 'is-active' : ''}" data-chess-tab="live">Live Match (${escapeHtml(state.liveMatch.roomCode || '')})</button>`
            : ''
        }
        <button type="button" class="chess-nav-btn ${activeTab === 'review' ? 'is-active' : ''}" data-chess-tab="review">Free AI Review</button>
        <button type="button" class="chess-nav-btn ${activeTab === 'bot' ? 'is-active' : ''}" data-chess-tab="bot">Play AI Bot</button>
        <button type="button" class="chess-nav-btn ${activeTab === 'puzzles' ? 'is-active' : ''}" data-chess-tab="puzzles">Puzzles &amp; Daily</button>
        <button type="button" class="chess-nav-btn ${activeTab === 'openings' ? 'is-active' : ''}" data-chess-tab="openings">Openings</button>
        <button type="button" class="chess-nav-btn ${activeTab === 'tournaments' ? 'is-active' : ''}" data-chess-tab="tournaments">Tournaments &amp; Leaders</button>
        <button type="button" class="chess-nav-btn ${activeTab === 'studio' ? 'is-active' : ''}" data-chess-tab="studio">Board &amp; Piece Studio</button>
      </nav>

      ${
        state.incomingChallenge
          ? `
        <div class="chess-challenge-banner">
          <div>
            <strong>Incoming Chess Challenge:</strong>
            <span>${escapeHtml(state.incomingChallenge.challenger_username)} challenges you to ${escapeHtml(state.incomingChallenge.time_control_category)} (${Math.round((state.incomingChallenge.initial_ms || 180000) / 60000)}+${Math.round((state.incomingChallenge.increment_ms || 0) / 1000)})</span>
          </div>
          <div class="chess-challenge-actions">
            <button type="button" class="btn-primary" id="chessAcceptChallengeBtn">Accept Match</button>
            <button type="button" class="btn-ghost" id="chessDeclineChallengeBtn">Decline</button>
          </div>
        </div>
      `
          : ''
      }

      <div id="chessNoticeSlot"></div>
    `;
  }

  function renderHubTab() {
    const accounts = getAccounts ? Object.values(getAccounts()) : [];
    const curLower = activeHandle().toLowerCase();
    const myFriends = getCurrentAccount?.()?.friends || [];
    const onlineFiltered = (state.onlinePlayers || []).filter((p) => p.username.toLowerCase() !== curLower);

    return `
      <div class="chess-hub-grid">
        <section class="chess-panel chess-matchmaking-panel">
          <div class="chess-panel-head">
            <div>
              <p class="chess-kicker">Global Matchmaking</p>
              <h2>Find Live Opponent</h2>
            </div>
            <span class="chess-online-count">${state.onlinePlayers.length} Online Now</span>
          </div>

          <div class="chess-tc-grid">
            ${CHESS_TIME_CONTROLS.map(
              (tc) => `
              <button type="button" class="chess-tc-btn ${state.selectedTimeControl.id === tc.id ? 'is-selected' : ''}" data-tc-id="${tc.id}">
                <strong>${escapeHtml(tc.label)}</strong>
                <span>${escapeHtml(tc.desc)}</span>
              </button>`
            ).join('')}
          </div>

          <div class="chess-play-actions">
            ${
              state.searchingQueue
                ? `
              <div class="chess-searching-box">
                <span class="chess-pulse-dot"></span>
                <span>Searching for ${escapeHtml(state.selectedTimeControl.label)} opponent...</span>
                <button type="button" class="btn-secondary" id="chessCancelQueueBtn">Cancel</button>
              </div>
            `
                : `
              <button type="button" class="btn-primary btn-cta-crimson chess-big-play-btn" id="chessFindMatchBtn">
                Play ${escapeHtml(state.selectedTimeControl.label)} ${escapeHtml(state.selectedTimeControl.desc)} Now
              </button>
            `
            }
          </div>

          <div class="chess-room-creator">
            <h3>Custom Match Room &amp; Invite Link</h3>
            <div class="chess-room-controls">
              <select id="chessRoomColorSelect" aria-label="Preferred color">
                <option value="random">Random Color</option>
                <option value="white">Play White</option>
                <option value="black">Play Black</option>
              </select>
              <select id="chessRoomVisibilitySelect" aria-label="Room visibility">
                <option value="PUBLIC">Public Lobby</option>
                <option value="PRIVATE">Private Invite Link</option>
              </select>
              <button type="button" class="btn-secondary" id="chessCreateRoomBtn">Create Room</button>
            </div>

            <div class="inline-field-row chess-join-code-row">
              <input id="chessJoinCodeInput" type="text" maxlength="20" placeholder="Enter Room Code (e.g. CD-A1B2C3)" />
              <button type="button" class="btn-secondary" id="chessJoinCodeBtn">Join Room</button>
            </div>
          </div>
        </section>

        <section class="chess-panel chess-lobby-lists">
          <div class="chess-lobby-block">
            <div class="chess-panel-head">
              <h3>Online Players &amp; Friends</h3>
              <button type="button" class="footer-link-btn" id="chessRefreshLobbyBtn">Refresh</button>
            </div>
            <div class="inline-field-row">
              <input id="chessChallengeUserInput" type="text" maxlength="32" placeholder="Challenge any username directly..." />
              <button type="button" class="btn-primary" id="chessSendDirectChallengeBtn">Challenge</button>
            </div>
            <div class="chess-list-scroll">
              ${
                onlineFiltered.length === 0 && myFriends.length === 0
                  ? '<p class="chess-muted">Share an invite link or open a room below while waiting for challengers.</p>'
                  : ''
              }
              ${onlineFiltered
                .map(
                  (op) => `
                <div class="chess-list-row">
                  <div>
                    <strong>${escapeHtml(op.displayName || op.username)}</strong>
                    <span class="chess-sub-meta">${countryFlag(op.country)} · Blitz ${op.ratingBlitz || 1200}</span>
                  </div>
                  <button type="button" class="btn-secondary chess-mini-btn" data-challenge-user="${escapeHtml(op.username)}">Challenge</button>
                </div>`
                )
                .join('')}
              ${myFriends
                .filter((fr) => !onlineFiltered.some((op) => op.username.toLowerCase() === fr.toLowerCase()))
                .map((fr) => {
                  const fAcc = accounts.find((a) => a.username.toLowerCase() === fr.toLowerCase());
                  return `
                  <div class="chess-list-row">
                    <div>
                      <strong>${escapeHtml(fAcc?.displayName || fr)}</strong>
                      <span class="chess-sub-meta">Friend</span>
                    </div>
                    <button type="button" class="btn-secondary chess-mini-btn" data-challenge-user="${escapeHtml(fr)}">Invite</button>
                  </div>`;
                })
                .join('')}
            </div>
          </div>

          <div class="chess-lobby-block">
            <div class="chess-panel-head">
              <h3>Open Rooms (${state.openRooms.length})</h3>
            </div>
            <div class="chess-list-scroll">
              ${
                state.openRooms.length === 0
                  ? '<p class="chess-muted">No open waiting rooms right now. Create one to appear here!</p>'
                  : state.openRooms
                      .map((r) => {
                        const host = r.white_username || r.black_username || 'Player';
                        const mins = Math.round((r.initial_ms || 300000) / 60000);
                        const inc = Math.round((r.increment_ms || 0) / 1000);
                        return `
                        <div class="chess-list-row">
                          <div>
                            <strong>${escapeHtml(host)} (${escapeHtml(r.room_code)})</strong>
                            <span class="chess-sub-meta">${escapeHtml(r.time_control_category)} · ${mins}+${inc}</span>
                          </div>
                          <button type="button" class="btn-primary chess-mini-btn" data-join-room-code="${escapeHtml(r.room_code)}">Join</button>
                        </div>`;
                      })
                      .join('')
              }
            </div>
          </div>

          <div class="chess-lobby-block">
            <div class="chess-panel-head">
              <h3>Live Matches to Spectate (${state.activeMatches.length})</h3>
            </div>
            <div class="chess-list-scroll">
              ${
                state.activeMatches.length === 0
                  ? '<p class="chess-muted">No live public games currently running.</p>'
                  : state.activeMatches
                      .map(
                        (m) => `
                      <div class="chess-list-row">
                        <div>
                          <strong>${escapeHtml(m.white_username || '?')} vs ${escapeHtml(m.black_username || '?')}</strong>
                          <span class="chess-sub-meta">${escapeHtml(m.time_control_category)} · ${m.white_rating} vs ${m.black_rating}</span>
                        </div>
                        <button type="button" class="btn-secondary chess-mini-btn" data-spectate-id="${escapeHtml(m.id)}">Spectate</button>
                      </div>`
                      )
                      .join('')
              }
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function renderLiveMatchTab() {
    const m = state.liveMatch;
    if (!m) return '<p class="chess-muted">No active match selected.</p>';
    const handleLower = activeHandle().toLowerCase();
    const isWhite = String(m.whiteUsername || '').toLowerCase() === handleLower;
    const isBlack = String(m.blackUsername || '').toLowerCase() === handleLower;
    const isParticipant = isWhite || isBlack;
    const myColor = isWhite ? 'w' : isBlack ? 'b' : null;
    const topSide = state.liveOrientation === 'w' ? 'b' : 'w';
    const botSide = state.liveOrientation;

    const topName = topSide === 'w' ? m.whiteUsername : m.blackUsername;
    const botName = botSide === 'w' ? m.whiteUsername : m.blackUsername;
    const topRating = topSide === 'w' ? m.whiteRating : m.blackRating;
    const botRating = botSide === 'w' ? m.whiteRating : m.blackRating;
    const topProf = topSide === 'w' ? m.whiteProfile : m.blackProfile;
    const botProf = botSide === 'w' ? m.whiteProfile : m.blackProfile;
    const topClockId = topSide === 'w' ? 'chessClockWhite' : 'chessClockBlack';
    const botClockId = botSide === 'w' ? 'chessClockWhite' : 'chessClockBlack';

    const cap = computeCapturedAndDiff(m.fen);
    const topCap = topSide === 'w' ? cap.capturedByWhite : cap.capturedByBlack;
    const botCap = botSide === 'w' ? cap.capturedByWhite : cap.capturedByBlack;
    const topAdv = topSide === 'w' ? cap.whiteAdvantage : -cap.whiteAdvantage;
    const botAdv = botSide === 'w' ? cap.whiteAdvantage : -cap.whiteAdvantage;

    const moveCount = m.moves?.length || 0;
    const elapsed = m.status === 'ACTIVE' && moveCount > 0 ? Math.max(0, Date.now() - state.liveMatchClockBaseAt) : 0;
    const wClock = m.turn === 'w' ? Math.max(0, Number(m.whiteClockMs) - elapsed) : Number(m.whiteClockMs);
    const bClock = m.turn === 'b' ? Math.max(0, Number(m.blackClockMs) - elapsed) : Number(m.blackClockMs);
    const topClock = topSide === 'w' ? wClock : bClock;
    const botClock = botSide === 'w' ? wClock : bClock;

    const movesPairs = [];
    const list = m.moves || [];
    for (let i = 0; i < list.length; i += 2) {
      movesPairs.push({
        num: Math.floor(i / 2) + 1,
        w: list[i]?.san || '',
        b: list[i + 1]?.san || '',
      });
    }

    const inviteUrl = `${window.location.origin}/?chessRoom=${encodeURIComponent(m.roomCode || m.id)}#chess`;
    const drawOfferedToMe = m.status === 'ACTIVE' && m.drawOfferBy && myColor && m.drawOfferBy !== myColor;

    return `
      <div class="chess-live-layout">
        <div class="chess-live-board-col">
          <div class="chess-player-card ${m.status === 'ACTIVE' && m.turn === topSide ? 'is-turn' : ''}">
            <div class="chess-player-card-info">
              <img src="${escapeHtml(topProf?.avatar || defaultAvatar)}" alt="" class="chess-card-avatar" referrerpolicy="no-referrer" />
              <div>
                <div class="chess-card-name">
                  <strong>${escapeHtml(topProf?.display_name || topName || 'Waiting for player...')}</strong>
                  <span>${countryFlag(topProf?.country)}</span>
                </div>
                <div class="chess-card-sub">
                  <span>Rating ${topRating || 1200}</span>
                  ${topCap.length ? `<span class="chess-cap-list">${topCap.map((x) => x.toUpperCase()).join(' ')}</span>` : ''}
                  ${topAdv > 0 ? `<b class="chess-mat-adv">+${topAdv}</b>` : ''}
                </div>
              </div>
            </div>
            <div class="chess-clock-box" id="${topClockId}">${formatClock(topClock)}</div>
          </div>

          <div id="chessLiveBoardHost" class="chess-main-board-host"></div>

          <div class="chess-player-card ${m.status === 'ACTIVE' && m.turn === botSide ? 'is-turn' : ''}">
            <div class="chess-player-card-info">
              <img src="${escapeHtml(botProf?.avatar || defaultAvatar)}" alt="" class="chess-card-avatar" referrerpolicy="no-referrer" />
              <div>
                <div class="chess-card-name">
                  <strong>${escapeHtml(botProf?.display_name || botName || 'Waiting for player...')}</strong>
                  <span>${countryFlag(botProf?.country)}</span>
                </div>
                <div class="chess-card-sub">
                  <span>Rating ${botRating || 1200}</span>
                  ${botCap.length ? `<span class="chess-cap-list">${botCap.map((x) => x.toUpperCase()).join(' ')}</span>` : ''}
                  ${botAdv > 0 ? `<b class="chess-mat-adv">+${botAdv}</b>` : ''}
                </div>
              </div>
            </div>
            <div class="chess-clock-box" id="${botClockId}">${formatClock(botClock)}</div>
          </div>
        </div>

        <aside class="chess-live-side-col">
          <div class="chess-panel chess-match-meta-panel">
            <div class="chess-panel-head">
              <div>
                <strong>Room ${escapeHtml(m.roomCode || '')}</strong>
                <span class="chess-sub-meta">${escapeHtml(m.timeControlCategory || '')} · ${m.rated ? 'Rated' : 'Casual'} · ${m.spectatorCount || 1} watching</span>
              </div>
              <div class="chess-tiny-actions">
                <button type="button" class="btn-secondary chess-mini-btn" id="chessLiveFlipBtn">Flip</button>
                <button type="button" class="btn-secondary chess-mini-btn" id="chessCopyInviteBtn" data-invite="${escapeHtml(inviteUrl)}">Copy Link</button>
              </div>
            </div>

            ${
              m.status === 'WAITING'
                ? `<div class="chess-status-callout">Waiting for opponent to join room <b>${escapeHtml(m.roomCode)}</b>. Share the invite link above!</div>`
                : ''
            }

            ${
              drawOfferedToMe
                ? `
              <div class="chess-draw-offer-bar">
                <span>Opponent offers a draw</span>
                <div class="chess-challenge-actions">
                  <button type="button" class="btn-primary chess-mini-btn" id="chessAcceptDrawBtn">Accept Draw</button>
                  <button type="button" class="btn-ghost chess-mini-btn" id="chessDeclineDrawBtn">Decline</button>
                </div>
              </div>
            `
                : ''
            }

            ${
              m.status === 'COMPLETED'
                ? `
              <div class="chess-result-callout">
                <h3>${escapeHtml(m.result)} · ${escapeHtml(m.resultReason || 'Completed')}</h3>
                <p>${m.winnerUsername ? `Winner: ${escapeHtml(m.winnerUsername)}` : 'Game Drawn'}</p>
                <div class="chess-result-btns">
                  <button type="button" class="btn-primary" id="chessReviewCompletedBtn">Free AI Game Review</button>
                  ${
                    isParticipant
                      ? `<button type="button" class="btn-secondary" id="chessRematchBtn">${
                          (isWhite && m.rematchWhite) || (isBlack && m.rematchBlack) ? 'Rematch Requested...' : 'Rematch'
                        }</button>`
                      : ''
                  }
                </div>
              </div>
            `
                : isParticipant && m.status === 'ACTIVE'
                  ? `
              <div class="chess-action-row">
                <button type="button" class="btn-secondary" id="chessOfferDrawBtn" ${m.drawOfferBy === myColor ? 'disabled' : ''}>
                  ${m.drawOfferBy === myColor ? 'Draw Offered' : 'Offer Draw'}
                </button>
                <button type="button" class="btn-secondary" id="chessResignBtn">Resign</button>
              </div>
            `
                  : ''
            }
          </div>

          <div class="chess-panel chess-moves-panel">
            <h3>Moves</h3>
            <div class="chess-moves-table-wrap">
              <table class="chess-moves-table">
                <tbody>
                  ${movesPairs
                    .map(
                      (row) => `
                    <tr>
                      <td class="mv-num">${row.num}.</td>
                      <td>${escapeHtml(row.w)}</td>
                      <td>${escapeHtml(row.b)}</td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="chess-panel chess-live-chat-panel">
            <h3>Match Chat</h3>
            <div class="chess-chat-list" id="chessLiveChatList">
              ${(m.chat || [])
                .map(
                  (c) => `<div class="chess-chat-msg"><strong>${escapeHtml(c.sender_username)}:</strong> <span>${escapeHtml(c.message)}</span></div>`
                )
                .join('')}
            </div>
            <form id="chessLiveChatForm" class="inline-field-row">
              <input id="chessLiveChatInput" type="text" maxlength="250" placeholder="Type a message..." />
              <button type="submit" class="btn-primary chess-mini-btn">Send</button>
            </form>
          </div>
        </aside>
      </div>
    `;
  }

  function renderEvalTimelineSvg(analysis, currentPly) {
    const moves = analysis?.moves || [];
    if (moves.length === 0) return '<p class="chess-muted">Run Free AI Analysis to plot move accuracy &amp; win probability.</p>';
    const w = 340;
    const h = 118;
    const pts = [50, ...moves.map((m) => Number(m.whiteWinPctAfter ?? 50))];
    const stepX = w / Math.max(1, pts.length - 1);

    const coords = pts.map((pct, idx) => {
      const x = Math.round(idx * stepX * 10) / 10;
      const y = Math.round((h - (pct / 100) * h) * 10) / 10;
      return { x, y, idx, pct, m: idx > 0 ? moves[idx - 1] : null };
    });

    const polyline = coords.map((p) => `${p.x},${p.y}`).join(' ');
    const area = `0,${h} ${polyline} ${coords[coords.length - 1].x},${h}`;
    const markers = coords
      .filter((p) => p.m && ['BLUNDER', 'MISTAKE', 'INACCURACY', 'BRILLIANT', 'GREAT'].includes(p.m.classification))
      .map(
        (p) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="${MOVE_CLASSIFICATIONS[p.m.classification]?.color || '#fff'}" stroke="#08090e" stroke-width="1.2" class="chess-chart-dot" data-jump-ply="${p.idx}" />`
      )
      .join('');

    const cur = coords[Math.min(currentPly, coords.length - 1)];

    return `
      <svg viewBox="0 0 ${w} ${h}" class="chess-eval-chart-svg" role="img" aria-label="White win probability chart">
        <defs>
          <linearGradient id="evalFillGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="rgba(255,36,70,0.45)" />
            <stop offset="100%" stop-color="rgba(255,36,70,0.03)" />
          </linearGradient>
        </defs>
        <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="rgba(255,255,255,0.22)" stroke-dasharray="4 4" />
        <polygon points="${area}" fill="url(#evalFillGrad)" />
        <polyline points="${polyline}" fill="none" stroke="#ff3050" stroke-width="2.2" />
        ${markers}
        ${cur ? `<line x1="${cur.x}" y1="0" x2="${cur.x}" y2="${h}" stroke="#ffffff" stroke-opacity="0.5" /><circle cx="${cur.x}" cy="${cur.y}" r="4.5" fill="#ffffff" stroke="#ff1e3c" stroke-width="2" />` : ''}
      </svg>
    `;
  }

  function renderReviewTab() {
    const match = state.reviewMatch;
    const analysis = state.reviewAnalysis;
    const moves = match?.moves || [];
    const currentPly = Math.max(0, Math.min(state.reviewPly, moves.length));
    const activeReviewed = currentPly > 0 ? analysis?.moves?.[currentPly - 1] : null;
    const liveEv = state.reviewLiveEval;

    const winPct = state.reviewExplorationChess
      ? (liveEv?.whiteWinPct ?? 50)
      : (activeReviewed?.whiteWinPctAfter ?? (analysis ? 50 : 50));
    const evalLabel = state.reviewExplorationChess
      ? (liveEv?.evalLabel ?? '0.0')
      : (activeReviewed?.evalAfterLabel ?? '0.0');
    const candidates = state.reviewExplorationChess
      ? (liveEv?.candidates || [])
      : (activeReviewed?.candidates || []);

    const pairs = [];
    for (let i = 0; i < moves.length; i += 2) {
      pairs.push({
        num: Math.floor(i / 2) + 1,
        wPly: i + 1,
        bPly: i + 2,
        wMove: moves[i],
        bMove: moves[i + 1] || null,
        wRev: analysis?.moves?.[i] || null,
        bRev: analysis?.moves?.[i + 1] || null,
      });
    }

    const countsW = analysis?.counts?.w || {};
    const countsB = analysis?.counts?.b || {};

    const renderClassTag = (rev) => {
      if (!rev) return '';
      const cls = MOVE_CLASSIFICATIONS[rev.classification] || MOVE_CLASSIFICATIONS.GOOD;
      return `<span class="review-cls-pill" style="background:${cls.color}22;color:${cls.color};border-color:${cls.color}66;" title="${escapeHtml(cls.label)}">${escapeHtml(cls.badge)}</span>`;
    };

    const recentCompleted = state.recentMatches || [];

    return `
      <div class="chess-review-shell">
        <div class="chess-review-left-col chess-panel">
          <div class="chess-panel-head">
            <div>
              <p class="chess-kicker">Free Stockfish 19 Review</p>
              <h3>${match ? `${escapeHtml(match.whiteUsername || 'White')} vs ${escapeHtml(match.blackUsername || 'Black')}` : 'Select or Paste Game'}</h3>
              ${match ? `<span class="chess-sub-meta">${escapeHtml(match.result || '*')} · ${escapeHtml(match.resultReason || '')}</span>` : ''}
            </div>
          </div>

          <div class="review-source-picker">
            <select id="reviewSavedGameSelect" aria-label="Choose completed match">
              <option value="">Load completed game from history...</option>
              ${recentCompleted
                .map(
                  (rm) => `<option value="${escapeHtml(rm.id)}" ${match?.id === rm.id ? 'selected' : ''}>${escapeHtml(rm.white_username)} vs ${escapeHtml(rm.black_username)} (${escapeHtml(rm.result)})</option>`
                )
                .join('')}
            </select>
            <button type="button" class="btn-secondary chess-mini-btn" id="reviewTogglePgnPasteBtn">Paste PGN</button>
          </div>

          <div id="reviewPgnPasteBox" class="review-pgn-box hidden">
            <textarea id="reviewPgnInput" rows="3" placeholder="Paste any PGN moves (e.g. 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6...)"></textarea>
            <button type="button" class="btn-primary chess-mini-btn" id="reviewLoadPgnBtn">Load PGN</button>
          </div>

          ${
            state.reviewProgress !== null
              ? `
            <div class="review-progress-wrap">
              <span id="reviewProgressLabel">Analyzing with Stockfish 19... ${state.reviewProgress}%</span>
              <div class="review-progress-track"><div id="reviewProgressFill" style="width:${state.reviewProgress}%"></div></div>
            </div>
          `
              : ''
          }

          <div class="review-moves-scroll">
            <table class="chess-moves-table review-moves-table">
              <tbody>
                ${
                  pairs.length === 0
                    ? '<tr><td colspan="3" class="chess-muted">No moves loaded yet. Select a match or paste PGN above.</td></tr>'
                    : pairs
                        .map(
                          (row) => `
                      <tr>
                        <td class="mv-num">${row.num}.</td>
                        <td>
                          <button type="button" class="review-mv-btn ${!state.reviewExplorationChess && currentPly === row.wPly ? 'is-current' : ''}" data-review-ply="${row.wPly}">
                            <span>${escapeHtml(row.wMove.san)}</span>
                            ${renderClassTag(row.wRev)}
                          </button>
                        </td>
                        <td>
                          ${
                            row.bMove
                              ? `<button type="button" class="review-mv-btn ${!state.reviewExplorationChess && currentPly === row.bPly ? 'is-current' : ''}" data-review-ply="${row.bPly}">
                                  <span>${escapeHtml(row.bMove.san)}</span>
                                  ${renderClassTag(row.bRev)}
                                </button>`
                              : ''
                          }
                        </td>
                      </tr>`
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>

          <div class="review-nav-controls">
            <button type="button" class="btn-secondary" id="revStartBtn" title="First position">|&lt;</button>
            <button type="button" class="btn-secondary" id="revPrevBtn" title="Previous move">&lt;</button>
            <button type="button" class="btn-secondary" id="revNextBtn" title="Next move">&gt;</button>
            <button type="button" class="btn-secondary" id="revEndBtn" title="Final position">&gt;|</button>
            <button type="button" class="btn-secondary" id="revFlipBtn" title="Flip board">Flip</button>
          </div>
        </div>

        <div class="chess-review-center-col">
          <div class="review-board-stage">
            <div class="review-eval-bar-wrap" aria-label="White win percentage ${winPct}%">
              <span class="eval-bar-title">Win %</span>
              <div class="review-eval-bar">
                <div class="review-eval-fill-white" style="height:${Math.max(4, Math.min(96, winPct))}%"></div>
                <span class="review-eval-badge">${winPct.toFixed(1)}%</span>
              </div>
            </div>

            <div id="chessReviewBoardHost" class="chess-main-board-host"></div>

            <div class="review-eval-bar-wrap" aria-label="Stockfish evaluation ${evalLabel}">
              <span class="eval-bar-title">SF Eval</span>
              <div class="review-eval-bar sf-bar">
                <div class="review-eval-fill-sf" style="height:${Math.max(4, Math.min(96, winPct))}%"></div>
                <span class="review-eval-badge">${escapeHtml(evalLabel)}</span>
              </div>
            </div>
          </div>

          <div class="review-legend-bar">
            <span><i style="background:#38bdf8"></i> Stockfish Best Move Arrow</span>
            <span><i style="background:#ff2446"></i> Played Move Arrow</span>
            ${
              state.reviewExplorationChess
                ? `<button type="button" class="btn-primary chess-mini-btn" id="revResetMainlineBtn">Reset to Mainline</button>`
                : `<span class="chess-sub-meta">Drag/click any piece to explore alternate lines</span>`
            }
          </div>

          ${
            analysis
              ? `
            <div class="chess-panel review-accuracy-summary">
              <div class="review-acc-pair">
                <div class="review-acc-box">
                  <span>White Accuracy</span>
                  <strong>${analysis.whiteAccuracy}%</strong>
                </div>
                <div class="review-acc-box">
                  <span>Black Accuracy</span>
                  <strong>${analysis.blackAccuracy}%</strong>
                </div>
              </div>
              <div class="review-counts-grid">
                ${Object.keys(MOVE_CLASSIFICATIONS)
                  .map((k) => {
                    const cls = MOVE_CLASSIFICATIONS[k];
                    const cw = countsW[k] || 0;
                    const cb = countsB[k] || 0;
                    return `
                      <div class="review-count-row" style="color:${cls.color}">
                        <b>${cw}</b>
                        <span>${cls.label}</span>
                        <b>${cb}</b>
                      </div>`;
                  })
                  .join('')}
              </div>
            </div>
          `
              : ''
          }
        </div>

        <div class="chess-review-right-col">
          <div class="chess-panel review-insight-panel">
            <div class="chess-panel-head">
              <h3>Engine Moves &amp; Explanation</h3>
              <div class="chess-tiny-actions">
                <select id="reviewDepthSelect" aria-label="Engine analysis depth">
                  <option value="7" ${state.reviewDepth === 7 ? 'selected' : ''}>Fast (d7)</option>
                  <option value="9" ${state.reviewDepth === 9 ? 'selected' : ''}>Standard (d9)</option>
                  <option value="12" ${state.reviewDepth === 12 ? 'selected' : ''}>Deep (d12)</option>
                </select>
                <button type="button" class="btn-primary chess-mini-btn" id="reviewRunAnalysisBtn">
                  ${analysis ? 'Re-Analyze' : 'Analyze Free'}
                </button>
              </div>
            </div>

            ${
              activeReviewed && !state.reviewExplorationChess
                ? `
              <div class="review-move-verdict">
                <span class="review-verdict-badge" style="background:${activeReviewed.colorHex}26;color:${activeReviewed.colorHex};border-color:${activeReviewed.colorHex}">
                  ${escapeHtml(activeReviewed.san)} · ${escapeHtml(activeReviewed.classification)}
                </span>
                <p>${escapeHtml(activeReviewed.explanation)}</p>
              </div>
            `
                : `<p class="chess-muted">${
                    state.reviewExplorationChess
                      ? 'Exploring custom line — live Stockfish evaluation updates below.'
                      : 'Step through any move in the move table or click Analyze Free to evaluate every move.'
                  }</p>`
            }

            <div class="review-candidates-table">
              <div class="review-cand-head">
                <span>Best Lines</span>
                <span>Eval</span>
                <span>White Win %</span>
              </div>
              ${
                candidates.length === 0
                  ? '<p class="chess-muted">No candidate lines for this position.</p>'
                  : candidates
                      .map(
                        (c) => `
                      <div class="review-cand-row">
                        <strong>${escapeHtml(c.san || c.uci)}</strong>
                        <span>${escapeHtml(c.evalLabel)}</span>
                        <span>${c.whiteWinPct}%</span>
                      </div>`
                      )
                      .join('')
              }
            </div>
          </div>

          <div class="chess-panel review-chart-panel">
            <h3>Advantage &amp; Turning Points</h3>
            ${renderEvalTimelineSvg(analysis, currentPly)}
            ${
              analysis?.turningPoints?.length
                ? `
              <div class="review-turning-list">
                ${analysis.turningPoints
                  .map(
                    (tp) => `
                  <button type="button" class="review-tp-item" data-review-ply="${tp.ply}">
                    <strong>#${Math.ceil(tp.ply / 2)} ${escapeHtml(tp.san)} (${escapeHtml(tp.classification)})</strong>
                    <span>Best: ${escapeHtml(tp.bestMoveSan)} · -${tp.winLoss}% Win</span>
                  </button>`
                  )
                  .join('')}
              </div>
            `
                : ''
            }
          </div>

          <div class="chess-panel review-export-panel">
            <h3>Export &amp; Share</h3>
            <div class="chess-action-row">
              <button type="button" class="btn-secondary" id="revCopyPgnBtn">Copy PGN</button>
              <button type="button" class="btn-secondary" id="revDownloadJsonBtn">Download Analysis JSON</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderBotTab() {
    const movesPairs = [];
    for (let i = 0; i < state.botMoves.length; i += 2) {
      movesPairs.push({
        num: Math.floor(i / 2) + 1,
        w: state.botMoves[i]?.san || '',
        b: state.botMoves[i + 1]?.san || '',
      });
    }

    return `
      <div class="chess-live-layout">
        <div class="chess-live-board-col">
          <div class="chess-player-card">
            <div class="chess-player-card-info">
              <div class="chess-bot-badge">SF19</div>
              <div>
                <div class="chess-card-name"><strong>Stockfish 19 AI (${escapeHtml(state.botDifficulty)})</strong></div>
                <div class="chess-card-sub"><span>${state.botThinking ? 'Thinking...' : 'Ready'}</span></div>
              </div>
            </div>
          </div>

          <div id="chessBotBoardHost" class="chess-main-board-host"></div>

          <div class="chess-player-card">
            <div class="chess-player-card-info">
              <img src="${escapeHtml(activeDisplayMeta().avatar)}" alt="" class="chess-card-avatar" referrerpolicy="no-referrer" />
              <div>
                <div class="chess-card-name"><strong>${escapeHtml(activeDisplayMeta().displayName)}</strong></div>
                <div class="chess-card-sub"><span>Playing ${state.botColor === 'w' ? 'White' : 'Black'}</span></div>
              </div>
            </div>
          </div>
        </div>

        <aside class="chess-live-side-col">
          <div class="chess-panel">
            <h3>Practice vs Stockfish AI</h3>
            <div class="chess-room-controls">
              <select id="botDifficultySelect" aria-label="AI difficulty">
                <option value="beginner" ${state.botDifficulty === 'beginner' ? 'selected' : ''}>Beginner (~650)</option>
                <option value="casual" ${state.botDifficulty === 'casual' ? 'selected' : ''}>Casual (~1050)</option>
                <option value="medium" ${state.botDifficulty === 'medium' ? 'selected' : ''}>Intermediate (~1450)</option>
                <option value="hard" ${state.botDifficulty === 'hard' ? 'selected' : ''}>Hard (~1950)</option>
                <option value="master" ${state.botDifficulty === 'master' ? 'selected' : ''}>Master (~2500+)</option>
              </select>
              <select id="botColorSelect" aria-label="Your color">
                <option value="w" ${state.botColor === 'w' ? 'selected' : ''}>Play White</option>
                <option value="b" ${state.botColor === 'b' ? 'selected' : ''}>Play Black</option>
              </select>
              <button type="button" class="btn-primary" id="botNewGameBtn">New Match</button>
            </div>
            <div class="chess-action-row" style="margin-top:10px;">
              <button type="button" class="btn-secondary" id="botHintBtn" ${state.botStatus !== 'active' ? 'disabled' : ''}>AI Hint</button>
              <button type="button" class="btn-secondary" id="botUndoBtn" ${state.botStatus !== 'active' || state.botMoves.length < 2 ? 'disabled' : ''}>Undo Turn</button>
              <button type="button" class="btn-secondary" id="botResignBtn" ${state.botStatus !== 'active' ? 'disabled' : ''}>Resign</button>
            </div>
            ${
              state.botStatus === 'ended'
                ? `
              <div class="chess-result-callout" style="margin-top:12px;">
                <h3>${escapeHtml(state.botResult)} · ${escapeHtml(state.botResultReason)}</h3>
                <button type="button" class="btn-primary" id="botOpenReviewBtn">Open Free AI Game Review</button>
              </div>
            `
                : ''
            }
          </div>

          <div class="chess-panel chess-moves-panel">
            <h3>Practice Moves</h3>
            <div class="chess-moves-table-wrap">
              <table class="chess-moves-table">
                <tbody>
                  ${movesPairs
                    .map(
                      (r) => `<tr><td class="mv-num">${r.num}.</td><td>${escapeHtml(r.w)}</td><td>${escapeHtml(r.b)}</td></tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </aside>
      </div>
    `;
  }

  function renderPuzzlesTab() {
    if (!state.puzzleChess) initPuzzleState(state.puzzleIndex, state.puzzleMode);
    const puz = currentPuzzle();
    const dailyStreak = state.player?.daily_streak || 0;
    const totalSolved = state.player?.puzzles_solved || 0;

    return `
      <div class="chess-live-layout">
        <div class="chess-live-board-col">
          <div id="chessPuzzleBoardHost" class="chess-main-board-host"></div>
        </div>
        <aside class="chess-live-side-col">
          <div class="chess-panel">
            <div class="studio-mode-tabs">
              <button type="button" class="tab-btn ${state.puzzleMode === 'daily' ? 'is-active' : ''}" id="puzModeDailyBtn">Daily Challenge</button>
              <button type="button" class="tab-btn ${state.puzzleMode === 'training' ? 'is-active' : ''}" id="puzModeTrainingBtn">Puzzle Trainer</button>
            </div>
            <p class="chess-kicker" style="margin-top:10px;">${escapeHtml(puz.theme)} · Rating ${puz.rating}</p>
            <h3>${escapeHtml(puz.title)}</h3>
            <p class="chess-sub-meta">Solved: <b>${totalSolved}</b> · Daily Streak: <b>${dailyStreak} days</b></p>

            ${
              state.puzzleStatus === 'solved'
                ? `<div class="chess-result-callout"><h3>Puzzle Solved!</h3><p>Clean tactical execution.</p></div>`
                : state.puzzleStatus === 'wrong'
                  ? `<div class="chess-draw-offer-bar"><span>Not quite — try a stronger forcing move!</span><button type="button" class="btn-secondary chess-mini-btn" id="puzRetryBtn">Retry</button></div>`
                  : `<div class="chess-status-callout">White to move — find the winning continuation on the board.</div>`
            }

            ${state.puzzleHintShown ? `<p class="chess-hint-box">Hint: ${escapeHtml(puz.hint)}</p>` : ''}

            <div class="chess-action-row" style="margin-top:12px;">
              <button type="button" class="btn-secondary" id="puzHintBtn">Show Hint</button>
              <button type="button" class="btn-secondary" id="puzResetBtn">Reset</button>
              <button type="button" class="btn-primary" id="puzNextBtn">Next Puzzle</button>
            </div>
          </div>
        </aside>
      </div>
    `;
  }

  function renderOpeningsTab() {
    const opening = CHESS_OPENINGS[state.openingIndex % CHESS_OPENINGS.length];
    const replay = new Chess();
    const clampedStep = Math.max(0, Math.min(state.openingStep, opening.moves.length));
    for (let i = 0; i < clampedStep; i++) {
      replay.move(opening.moves[i]);
    }

    return `
      <div class="chess-live-layout">
        <div class="chess-live-board-col">
          <div id="chessOpeningBoardHost" class="chess-main-board-host"></div>
          <div class="review-nav-controls">
            <button type="button" class="btn-secondary" id="opStartBtn">|&lt;</button>
            <button type="button" class="btn-secondary" id="opPrevBtn">&lt;</button>
            <button type="button" class="btn-secondary" id="opNextBtn">&gt;</button>
            <button type="button" class="btn-secondary" id="opEndBtn">&gt;|</button>
            <button type="button" class="btn-primary" id="opPracticeBtn">Practice From Here vs Stockfish</button>
          </div>
        </div>
        <aside class="chess-live-side-col">
          <div class="chess-panel">
            <h3>Opening Explorer</h3>
            <p class="chess-kicker">${escapeHtml(opening.eco)} · ${escapeHtml(opening.difficulty)}</p>
            <h4>${escapeHtml(opening.name)}</h4>
            <p class="chess-sub-meta" style="margin:8px 0 12px;">${escapeHtml(opening.idea)}</p>
            <div class="chess-opening-line">
              ${opening.moves
                .map(
                  (mv, i) => `
                  <button type="button" class="review-mv-btn ${clampedStep === i + 1 ? 'is-current' : ''}" data-op-step="${i + 1}">
                    ${i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}${escapeHtml(mv)}
                  </button>`
                )
                .join('')}
            </div>
            <div class="chess-list-scroll" style="margin-top:14px;">
              ${CHESS_OPENINGS.map(
                (op, idx) => `
                <button type="button" class="chess-list-row ${idx === state.openingIndex ? 'is-selected' : ''}" data-select-opening="${idx}">
                  <div>
                    <strong>${escapeHtml(op.name)}</strong>
                    <span class="chess-sub-meta">${escapeHtml(op.eco)} · ${escapeHtml(op.difficulty)}</span>
                  </div>
                </button>`
              ).join('')}
            </div>
          </div>
        </aside>
      </div>
    `;
  }

  function renderTournamentsTab() {
    const cat = state.reviewLeaderboardCat || 'BLITZ';
    const ratingKey = cat === 'BULLET' ? 'rating_bullet' : cat === 'RAPID' ? 'rating_rapid' : cat === 'CLASSICAL' ? 'rating_classical' : 'rating_blitz';
    const sortedLeaders = [...(state.leaderboard || [])].sort((a, b) => (b[ratingKey] || 1200) - (a[ratingKey] || 1200));

    return `
      <div class="chess-hub-grid">
        <section class="chess-panel">
          <div class="chess-panel-head">
            <div>
              <p class="chess-kicker">Community Brackets</p>
              <h2>Arena Tournaments</h2>
            </div>
          </div>

          <form id="chessCreateTourneyForm" class="inline-field-row" style="margin-bottom:14px;">
            <input id="chessTourneyNameInput" type="text" maxlength="48" placeholder="New Tournament Title..." required />
            <button type="submit" class="btn-primary chess-mini-btn">Create 3+2 Arena</button>
          </form>

          <div class="chess-list-scroll">
            ${(state.tournaments || [])
              .map((t) => {
                const joined = (t.participants || []).some((p) => p.toLowerCase() === activeHandle().toLowerCase());
                return `
                  <div class="chess-tourney-card">
                    <div class="chess-panel-head">
                      <div>
                        <strong>${escapeHtml(t.name)}</strong>
                        <span class="chess-sub-meta">${escapeHtml(t.timeControlCategory)} · ${escapeHtml(t.status)} · ${(t.participants || []).length} players</span>
                      </div>
                      <div class="chess-challenge-actions">
                        ${
                          t.status === 'OPEN' && !joined
                            ? `<button type="button" class="btn-primary chess-mini-btn" data-join-tourney="${escapeHtml(t.id)}">Join</button>`
                            : ''
                        }
                        ${
                          t.status === 'OPEN' && (t.participants || []).length >= 2
                            ? `<button type="button" class="btn-secondary chess-mini-btn" data-start-tourney="${escapeHtml(t.id)}">Pair Round 1</button>`
                            : ''
                        }
                      </div>
                    </div>
                  </div>`;
              })
              .join('')}
          </div>
        </section>

        <section class="chess-panel">
          <div class="chess-panel-head">
            <div>
              <p class="chess-kicker">Ranked Standings</p>
              <h2>Global Leaderboard</h2>
            </div>
            <div class="chess-tiny-actions">
              ${['BULLET', 'BLITZ', 'RAPID', 'CLASSICAL']
                .map(
                  (c) => `<button type="button" class="tab-btn ${cat === c ? 'is-active' : ''}" data-lb-cat="${c}">${c}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="chess-list-scroll">
            ${
              sortedLeaders.length === 0
                ? '<p class="chess-muted">Play rated online matches to claim the #1 spot on the leaderboard.</p>'
                : sortedLeaders
                    .map(
                      (p, i) => `
                    <div class="chess-list-row">
                      <div>
                        <strong>#${i + 1} ${countryFlag(p.country)} ${escapeHtml(p.display_name || p.username)}</strong>
                        <span class="chess-sub-meta">W ${p.wins || 0} · L ${p.losses || 0} · D ${p.draws || 0}</span>
                      </div>
                      <b class="chess-elo-badge">${p[ratingKey] || 1200}</b>
                    </div>`
                    )
                    .join('')
            }
          </div>

          <h3 style="margin-top:16px;">Your Recent Matches</h3>
          <div class="chess-list-scroll">
            ${(state.recentMatches || [])
              .slice(0, 12)
              .map(
                (rm) => `
                <div class="chess-list-row">
                  <div>
                    <strong>${escapeHtml(rm.white_username)} vs ${escapeHtml(rm.black_username)}</strong>
                    <span class="chess-sub-meta">${escapeHtml(rm.result)} · ${escapeHtml(rm.result_reason || '')}</span>
                  </div>
                  <button type="button" class="btn-secondary chess-mini-btn" data-open-review-id="${escapeHtml(rm.id)}">Review</button>
                </div>`
              )
              .join('')}
          </div>
        </section>
      </div>
    `;
  }

  function render() {
    if (!containerEl || !isOpen) return;

    let bodyHtml = '';
    if (activeTab === 'hub') bodyHtml = renderHubTab();
    else if (activeTab === 'live') bodyHtml = renderLiveMatchTab();
    else if (activeTab === 'review') bodyHtml = renderReviewTab();
    else if (activeTab === 'bot') bodyHtml = renderBotTab();
    else if (activeTab === 'puzzles') bodyHtml = renderPuzzlesTab();
    else if (activeTab === 'openings') bodyHtml = renderOpeningsTab();
    else if (activeTab === 'tournaments') bodyHtml = renderTournamentsTab();
    else if (activeTab === 'studio') bodyHtml = '<div id="chessStudioHost"></div>';

    containerEl.innerHTML = `
      <div class="chess-arena-shell">
        ${renderHeaderBar()}
        <div class="chess-arena-body">${bodyHtml}</div>
      </div>
    `;

    renderNoticeBannerOnly();
    mountInteractiveSubViews();
    bindArenaEvents();
  }

  function mountInteractiveSubViews() {
    if (activeTab === 'live' && state.liveMatch) {
      const m = state.liveMatch;
      const host = containerEl.querySelector('#chessLiveBoardHost');
      const handleLower = activeHandle().toLowerCase();
      const myColor =
        String(m.whiteUsername || '').toLowerCase() === handleLower
          ? 'w'
          : String(m.blackUsername || '').toLowerCase() === handleLower
            ? 'b'
            : null;
      const last = m.moves?.length ? m.moves[m.moves.length - 1] : null;
      liveBoardCtrl = new ChessBoardController(host, {
        fen: m.fen,
        orientation: state.liveOrientation,
        interactive: m.status === 'ACTIVE' && Boolean(myColor) && m.turn === myColor,
        allowedColors: myColor ? [myColor] : [],
        theme: state.activeTheme,
        pieceStyle: state.activePieceStyle,
        customPieces: state.activeCustomPieces,
        lastMove: last ? { from: last.from, to: last.to } : null,
        checkmateAnim: m.resultReason === 'Checkmate',
        escapeFn: escapeHtml,
        onMoveAttempt: ({ from, to, promotion }) => {
          sendWs({ type: 'match:move', matchId: m.id, from, to, promotion });
        },
      });
    }

    if (activeTab === 'bot') {
      const host = containerEl.querySelector('#chessBotBoardHost');
      botBoardCtrl = new ChessBoardController(host, {
        fen: state.botChess.fen(),
        orientation: state.botColor,
        interactive: state.botStatus === 'active' && !state.botThinking && state.botChess.turn() === state.botColor,
        allowedColors: [state.botColor],
        theme: state.activeTheme,
        pieceStyle: state.activePieceStyle,
        customPieces: state.activeCustomPieces,
        lastMove: state.botLastMove,
        arrows: state.botHintArrow ? [state.botHintArrow] : [],
        checkmateAnim: state.botChess.isCheckmate(),
        escapeFn: escapeHtml,
        onMoveAttempt: handleBotPlayerMove,
      });
    }

    if (activeTab === 'review') {
      const host = containerEl.querySelector('#chessReviewBoardHost');
      const pos = buildReviewPositionData();
      const arrows = [];
      const curRev =
        !pos.isExploring && state.reviewPly > 0 ? state.reviewAnalysis?.moves?.[state.reviewPly - 1] : null;
      if (curRev && curRev.bestMoveUci && curRev.bestMoveUci.length >= 4) {
        arrows.push({ from: curRev.bestMoveUci.slice(0, 2), to: curRev.bestMoveUci.slice(2, 4), color: '#38bdf8' });
        if (curRev.playedUci && curRev.playedUci !== curRev.bestMoveUci && ['BLUNDER', 'MISTAKE', 'INACCURACY'].includes(curRev.classification)) {
          arrows.push({ from: curRev.from, to: curRev.to, color: '#ff2446' });
        }
      } else if (pos.isExploring && state.reviewLiveEval?.candidates?.[0]?.uci?.length >= 4) {
        const bm = state.reviewLiveEval.candidates[0].uci;
        arrows.push({ from: bm.slice(0, 2), to: bm.slice(2, 4), color: '#38bdf8' });
      }

      reviewBoardCtrl = new ChessBoardController(host, {
        fen: pos.fen,
        orientation: state.reviewOrientation,
        interactive: true,
        allowedColors: ['w', 'b'],
        theme: state.activeTheme,
        pieceStyle: state.activePieceStyle,
        customPieces: state.activeCustomPieces,
        lastMove: pos.lastMove,
        arrows,
        escapeFn: escapeHtml,
        onMoveAttempt: async ({ from, to, promotion }) => {
          if (!state.reviewExplorationChess) {
            state.reviewExplorationChess = new Chess(pos.fen);
            state.reviewExplorationMoves = [];
          }
          try {
            const mv = state.reviewExplorationChess.move({ from, to, promotion });
            state.reviewExplorationMoves.push(mv);
            playChessSound(mv.captured ? 'capture' : 'move');
            render();
            const ev = await analyzePositionWithStockfish(state.reviewExplorationChess.fen(), { depth: 8, multiPv: 3 });
            state.reviewLiveEval = ev;
            render();
          } catch {
            // ignore illegal move
          }
        },
      });
    }

    if (activeTab === 'puzzles') {
      const host = containerEl.querySelector('#chessPuzzleBoardHost');
      const puz = currentPuzzle();
      puzzleBoardCtrl = new ChessBoardController(host, {
        fen: state.puzzleChess.fen(),
        orientation: puz.fen.split(' ')[1] === 'b' ? 'b' : 'w',
        interactive: state.puzzleStatus === 'playing',
        allowedColors: [state.puzzleChess.turn()],
        theme: state.activeTheme,
        pieceStyle: state.activePieceStyle,
        customPieces: state.activeCustomPieces,
        escapeFn: escapeHtml,
        onMoveAttempt: handlePuzzleMoveAttempt,
      });
    }

    if (activeTab === 'openings') {
      const host = containerEl.querySelector('#chessOpeningBoardHost');
      const opening = CHESS_OPENINGS[state.openingIndex % CHESS_OPENINGS.length];
      const replay = new Chess();
      let last = null;
      const step = Math.max(0, Math.min(state.openingStep, opening.moves.length));
      for (let i = 0; i < step; i++) {
        last = replay.move(opening.moves[i]);
      }
      openingBoardCtrl = new ChessBoardController(host, {
        fen: replay.fen(),
        orientation: 'w',
        interactive: false,
        theme: state.activeTheme,
        pieceStyle: state.activePieceStyle,
        customPieces: state.activeCustomPieces,
        lastMove: last ? { from: last.from, to: last.to } : null,
        escapeFn: escapeHtml,
      });
    }

    if (activeTab === 'studio') {
      const host = containerEl.querySelector('#chessStudioHost');
      renderStudioWorkspace({
        containerEl: host,
        activeTheme: state.activeTheme,
        activePieceStyle: state.activePieceStyle,
        activeCustomPieces: state.activeCustomPieces,
        savedThemes: state.savedThemes,
        savedPieceSets: state.savedPieceSets,
        escapeHtml,
        onThemeChange: (nextTheme) => {
          state.activeTheme = nextTheme;
          savePreferencesToServer();
        },
        onPieceChange: (styleKey, customPieces) => {
          state.activePieceStyle = styleKey;
          state.activeCustomPieces = customPieces;
          savePreferencesToServer();
        },
        onSaveTheme: async (name, themeObj) => {
          try {
            const res = await fetch('/api/chess/themes', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ username: activeHandle(), name, theme: themeObj }),
            });
            const data = await res.json();
            if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save theme.');
            setNotice(`Saved board theme "${name}".`, 'success');
            await bootstrapChess();
          } catch (err) {
            setNotice(err.message, 'error');
          }
        },
        onDeleteTheme: async (id) => {
          await fetch(`/api/chess/themes/${encodeURIComponent(id)}?username=${encodeURIComponent(activeHandle())}`, {
            method: 'DELETE',
          }).catch(() => {});
          await bootstrapChess();
        },
        onSavePieceSet: async (name, styleKey, customPieces) => {
          try {
            const res = await fetch('/api/chess/piece-sets', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ username: activeHandle(), name, styleKey, customPieces }),
            });
            const data = await res.json();
            if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save piece set.');
            setNotice(`Saved piece set "${name}".`, 'success');
            await bootstrapChess();
          } catch (err) {
            setNotice(err.message, 'error');
          }
        },
        onDeletePieceSet: async (id) => {
          await fetch(`/api/chess/piece-sets/${encodeURIComponent(id)}?username=${encodeURIComponent(activeHandle())}`, {
            method: 'DELETE',
          }).catch(() => {});
          await bootstrapChess();
        },
      });
    }
  }

  async function handleBotPlayerMove({ from, to, promotion }) {
    if (state.botStatus !== 'active' || state.botThinking) return;
    let mv;
    try {
      mv = state.botChess.move({ from, to, promotion });
    } catch {
      return;
    }
    state.botHintArrow = null;
    state.botMoves.push({
      ply: state.botMoves.length + 1,
      color: mv.color,
      san: mv.san,
      from: mv.from,
      to: mv.to,
      fenBefore: mv.before,
      fenAfter: mv.after,
    });
    state.botLastMove = { from: mv.from, to: mv.to };
    playChessSound(state.botChess.inCheck() ? 'check' : mv.captured ? 'capture' : 'move');

    if (checkBotGameEnd()) return;

    state.botThinking = true;
    render();
    try {
      const uci = await getAiBotMove(state.botChess.fen(), state.botDifficulty);
      if (state.botStatus === 'active' && uci && uci.length >= 4) {
        const aiMv = state.botChess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
        });
        state.botMoves.push({
          ply: state.botMoves.length + 1,
          color: aiMv.color,
          san: aiMv.san,
          from: aiMv.from,
          to: aiMv.to,
          fenBefore: aiMv.before,
          fenAfter: aiMv.after,
        });
        state.botLastMove = { from: aiMv.from, to: aiMv.to };
        playChessSound(state.botChess.inCheck() ? 'check' : aiMv.captured ? 'capture' : 'move');
        checkBotGameEnd();
      }
    } finally {
      state.botThinking = false;
      if (isOpen && activeTab === 'bot') render();
    }
  }

  function checkBotGameEnd() {
    const c = state.botChess;
    let res = null;
    let reason = '';
    if (c.isCheckmate()) {
      res = c.turn() === 'b' ? '1-0' : '0-1';
      reason = 'Checkmate';
    } else if (c.isStalemate()) {
      res = '1/2-1/2';
      reason = 'Stalemate';
    } else if (c.isInsufficientMaterial()) {
      res = '1/2-1/2';
      reason = 'Insufficient material';
    } else if (c.isThreefoldRepetition()) {
      res = '1/2-1/2';
      reason = 'Threefold repetition';
    } else if (c.isDraw()) {
      res = '1/2-1/2';
      reason = '50-move rule draw';
    }
    if (!res) return false;
    finalizeBotMatch(res, reason);
    return true;
  }

  async function finalizeBotMatch(result, reason) {
    state.botStatus = 'ended';
    state.botResult = result;
    state.botResultReason = reason;
    playChessSound('gameover');
    render();
    try {
      const resp = await fetch('/api/chess/matches/record-local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: activeHandle(),
          playerColor: state.botColor,
          aiLabel: `AI:Stockfish-${state.botDifficulty}`,
          result,
          resultReason: reason,
          moves: state.botMoves,
        }),
      });
      const data = await resp.json();
      if (data?.match?.id) {
        state.botSavedMatchId = data.match.id;
        bootstrapChess();
      }
    } catch {
      // ignore
    }
  }

  async function handlePuzzleMoveAttempt({ from, to, promotion }) {
    if (state.puzzleStatus !== 'playing') return;
    const puz = currentPuzzle();
    const expectedSan = puz.solution[state.puzzleStep];
    let mv;
    try {
      mv = state.puzzleChess.move({ from, to, promotion });
    } catch {
      return;
    }

    if (mv.san === expectedSan || state.puzzleChess.isCheckmate()) {
      playChessSound(state.puzzleChess.isCheckmate() ? 'gameover' : 'move');
      state.puzzleStep += 1;
      if (state.puzzleStep >= puz.solution.length || state.puzzleChess.isCheckmate()) {
        state.puzzleStatus = 'solved';
        fetch('/api/chess/puzzles/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: activeHandle(), isDaily: state.puzzleMode === 'daily' }),
        })
          .then((r) => r.json())
          .then((d) => {
            if (d?.player) state.player = d.player;
            render();
          })
          .catch(() => {});
        render();
      } else {
        // Play opponent reply move automatically after brief pause
        render();
        window.setTimeout(() => {
          const replySan = puz.solution[state.puzzleStep];
          if (replySan) {
            state.puzzleChess.move(replySan);
            state.puzzleStep += 1;
          }
          render();
        }, 320);
      }
    } else {
      state.puzzleChess.undo();
      state.puzzleStatus = 'wrong';
      playChessSound('check');
      render();
    }
  }

  function bindArenaEvents() {
    containerEl.querySelector('#chessBackLibraryBtn')?.addEventListener('click', () => {
      close();
      onBackToLibrary?.();
    });

    containerEl.querySelector('#chessSignInPromptBtn')?.addEventListener('click', () => {
      openAuthModal?.('login', 'Sign in to save your Elo ratings, custom themes, piece sets, and game history.');
    });

    containerEl.querySelector('#chessCountrySelect')?.addEventListener('change', (e) => {
      state.country = e.target.value;
      savePreferencesToServer();
      sendWsAuth();
      render();
    });

    containerEl.querySelector('#chessSoundToggleBtn')?.addEventListener('click', () => {
      setChessSoundEnabled(!isChessSoundEnabled());
      render();
    });

    containerEl.querySelectorAll('[data-chess-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.chessTab;
        render();
      });
    });

    containerEl.querySelector('#chessAcceptChallengeBtn')?.addEventListener('click', async () => {
      if (!state.incomingChallenge) return;
      const res = await fetch(`/api/chess/challenges/${encodeURIComponent(state.incomingChallenge.id)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: activeHandle(), accept: true }),
      });
      const data = await res.json().catch(() => ({}));
      state.incomingChallenge = null;
      if (data.ok && data.match) {
        openLiveMatchSnapshot(data.match);
      } else {
        setNotice(data.error || 'Could not start challenge match.', 'error');
        render();
      }
    });

    containerEl.querySelector('#chessDeclineChallengeBtn')?.addEventListener('click', async () => {
      if (!state.incomingChallenge) return;
      await fetch(`/api/chess/challenges/${encodeURIComponent(state.incomingChallenge.id)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: activeHandle(), accept: false }),
      }).catch(() => {});
      state.incomingChallenge = null;
      render();
    });

    // HUB events
    containerEl.querySelectorAll('[data-tc-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = CHESS_TIME_CONTROLS.find((t) => t.id === btn.dataset.tcId);
        if (found) {
          state.selectedTimeControl = found;
          render();
        }
      });
    });

    containerEl.querySelector('#chessFindMatchBtn')?.addEventListener('click', () => {
      connectWebSocket();
      sendWsAuth();
      const sent = sendWs({
        type: 'queue:join',
        initialMs: state.selectedTimeControl.initialMs,
        incrementMs: state.selectedTimeControl.incrementMs,
        rated: Boolean(getCurrentUser?.()),
      });
      if (!sent) {
        window.setTimeout(() => {
          sendWsAuth();
          sendWs({
            type: 'queue:join',
            initialMs: state.selectedTimeControl.initialMs,
            incrementMs: state.selectedTimeControl.incrementMs,
            rated: Boolean(getCurrentUser?.()),
          });
        }, 450);
      }
      state.searchingQueue = true;
      render();
    });

    containerEl.querySelector('#chessCancelQueueBtn')?.addEventListener('click', () => {
      sendWs({ type: 'queue:leave' });
      state.searchingQueue = false;
      render();
    });

    containerEl.querySelector('#chessCreateRoomBtn')?.addEventListener('click', async () => {
      const color = containerEl.querySelector('#chessRoomColorSelect')?.value || 'random';
      const visibility = containerEl.querySelector('#chessRoomVisibilitySelect')?.value || 'PUBLIC';
      const res = await fetch('/api/chess/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: activeHandle(),
          preferredColor: color,
          visibility,
          initialMs: state.selectedTimeControl.initialMs,
          incrementMs: state.selectedTimeControl.incrementMs,
          rated: Boolean(getCurrentUser?.()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && data.match) {
        openLiveMatchSnapshot(data.match);
      } else {
        setNotice(data.error || 'Could not create chess room.', 'error');
      }
    });

    const joinByCode = async (code) => {
      const trimmed = String(code || '').trim();
      if (!trimmed) return;
      const res = await fetch(`/api/chess/rooms/${encodeURIComponent(trimmed)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: activeHandle() }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && data.match) {
        openLiveMatchSnapshot(data.match);
      } else {
        setNotice(data.error || 'Could not join room.', 'error');
      }
    };

    containerEl.querySelector('#chessJoinCodeBtn')?.addEventListener('click', () => {
      joinByCode(containerEl.querySelector('#chessJoinCodeInput')?.value);
    });

    containerEl.querySelectorAll('[data-join-room-code]').forEach((btn) => {
      btn.addEventListener('click', () => joinByCode(btn.dataset.joinRoomCode));
    });

    containerEl.querySelectorAll('[data-spectate-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await fetch(`/api/chess/matches/${encodeURIComponent(btn.dataset.spectateId)}`);
        const data = await res.json().catch(() => ({}));
        if (data.ok && data.match) openLiveMatchSnapshot(data.match);
      });
    });

    const sendChallengeTo = async (targetUser) => {
      const target = String(targetUser || '').trim();
      if (!target) return;
      const res = await fetch('/api/chess/challenges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengerUsername: activeHandle(),
          targetUsername: target,
          initialMs: state.selectedTimeControl.initialMs,
          incrementMs: state.selectedTimeControl.incrementMs,
          rated: Boolean(getCurrentUser?.()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) setNotice(`Challenge sent to ${target}!`, 'success');
      else setNotice(data.error || 'Failed to send challenge.', 'error');
    };

    containerEl.querySelector('#chessSendDirectChallengeBtn')?.addEventListener('click', () => {
      sendChallengeTo(containerEl.querySelector('#chessChallengeUserInput')?.value);
    });

    containerEl.querySelectorAll('[data-challenge-user]').forEach((btn) => {
      btn.addEventListener('click', () => sendChallengeTo(btn.dataset.challengeUser));
    });

    containerEl.querySelector('#chessRefreshLobbyBtn')?.addEventListener('click', bootstrapChess);

    // LIVE MATCH events
    containerEl.querySelector('#chessLiveFlipBtn')?.addEventListener('click', () => {
      state.liveOrientation = state.liveOrientation === 'w' ? 'b' : 'w';
      render();
    });

    containerEl.querySelector('#chessCopyInviteBtn')?.addEventListener('click', async (e) => {
      const link = e.currentTarget.dataset.invite || '';
      try {
        await navigator.clipboard.writeText(link);
        setNotice('Invite link copied to clipboard!', 'success');
      } catch {
        setNotice(`Share code: ${state.liveMatch?.roomCode || ''}`, 'info');
      }
    });

    containerEl.querySelector('#chessResignBtn')?.addEventListener('click', () => {
      if (state.liveMatch) sendWs({ type: 'match:resign', matchId: state.liveMatch.id });
    });

    containerEl.querySelector('#chessOfferDrawBtn')?.addEventListener('click', () => {
      if (state.liveMatch) sendWs({ type: 'match:draw_offer', matchId: state.liveMatch.id });
    });

    containerEl.querySelector('#chessAcceptDrawBtn')?.addEventListener('click', () => {
      if (state.liveMatch) sendWs({ type: 'match:draw_respond', matchId: state.liveMatch.id, accept: true });
    });

    containerEl.querySelector('#chessDeclineDrawBtn')?.addEventListener('click', () => {
      if (state.liveMatch) sendWs({ type: 'match:draw_respond', matchId: state.liveMatch.id, accept: false });
    });

    containerEl.querySelector('#chessRematchBtn')?.addEventListener('click', () => {
      if (state.liveMatch) sendWs({ type: 'match:rematch', matchId: state.liveMatch.id });
    });

    containerEl.querySelector('#chessReviewCompletedBtn')?.addEventListener('click', () => {
      if (state.liveMatch) openReviewForMatch(state.liveMatch);
    });

    containerEl.querySelector('#chessLiveChatForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const reason = getChatRestrictionReason?.();
      if (reason) {
        setNotice(reason, 'error');
        return;
      }
      const inp = containerEl.querySelector('#chessLiveChatInput');
      const txt = inp?.value.trim();
      if (!txt || !state.liveMatch) return;
      sendWs({ type: 'match:chat', matchId: state.liveMatch.id, message: txt });
      inp.value = '';
    });

    // REVIEW & ANALYSIS events
    containerEl.querySelector('#reviewSavedGameSelect')?.addEventListener('change', async (e) => {
      const id = e.target.value;
      if (!id) return;
      const res = await fetch(`/api/chess/matches/${encodeURIComponent(id)}`);
      const data = await res.json().catch(() => ({}));
      if (data.ok && data.match) openReviewForMatch(data.match);
    });

    containerEl.querySelector('#reviewTogglePgnPasteBtn')?.addEventListener('click', () => {
      containerEl.querySelector('#reviewPgnPasteBox')?.classList.toggle('hidden');
    });

    containerEl.querySelector('#reviewLoadPgnBtn')?.addEventListener('click', async () => {
      const raw = containerEl.querySelector('#reviewPgnInput')?.value.trim() || '';
      if (!raw) return;
      try {
        const c = new Chess();
        c.loadPgn(raw);
        const hist = c.history({ verbose: true });
        if (!hist.length) throw new Error('No legal moves found in PGN.');
        const moves = hist.map((m, idx) => ({
          ply: idx + 1,
          color: m.color,
          san: m.san,
          from: m.from,
          to: m.to,
          fenBefore: m.before,
          fenAfter: m.after,
        }));
        openReviewForMatch({
          id: null,
          whiteUsername: 'White (PGN)',
          blackUsername: 'Black (PGN)',
          result: '*',
          resultReason: 'Custom PGN Import',
          pgn: raw,
          moves,
        });
      } catch (err) {
        setNotice(err.message || 'Could not parse PGN.', 'error');
      }
    });

    containerEl.querySelectorAll('[data-review-ply], [data-jump-ply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ply = Number(btn.dataset.reviewPly ?? btn.dataset.jumpPly ?? 0);
        state.reviewExplorationChess = null;
        state.reviewExplorationMoves = [];
        state.reviewPly = ply;
        render();
      });
    });

    containerEl.querySelector('#revStartBtn')?.addEventListener('click', () => {
      state.reviewExplorationChess = null;
      state.reviewPly = 0;
      render();
    });
    containerEl.querySelector('#revPrevBtn')?.addEventListener('click', () => {
      state.reviewExplorationChess = null;
      state.reviewPly = Math.max(0, state.reviewPly - 1);
      render();
    });
    containerEl.querySelector('#revNextBtn')?.addEventListener('click', () => {
      state.reviewExplorationChess = null;
      state.reviewPly = Math.min((state.reviewMatch?.moves || []).length, state.reviewPly + 1);
      render();
    });
    containerEl.querySelector('#revEndBtn')?.addEventListener('click', () => {
      state.reviewExplorationChess = null;
      state.reviewPly = (state.reviewMatch?.moves || []).length;
      render();
    });
    containerEl.querySelector('#revFlipBtn')?.addEventListener('click', () => {
      state.reviewOrientation = state.reviewOrientation === 'w' ? 'b' : 'w';
      render();
    });
    containerEl.querySelector('#revResetMainlineBtn')?.addEventListener('click', () => {
      state.reviewExplorationChess = null;
      state.reviewExplorationMoves = [];
      render();
    });
    containerEl.querySelector('#reviewDepthSelect')?.addEventListener('change', (e) => {
      state.reviewDepth = Number(e.target.value) || 9;
    });
    containerEl.querySelector('#reviewRunAnalysisBtn')?.addEventListener('click', runFreeStockfishReview);

    containerEl.querySelector('#revCopyPgnBtn')?.addEventListener('click', async () => {
      const pgn = state.reviewMatch?.pgn || (state.reviewMatch?.moves || []).map((m) => m.san).join(' ');
      try {
        await navigator.clipboard.writeText(pgn);
        setNotice('Game PGN copied to clipboard!', 'success');
      } catch {
        setNotice('Unable to copy automatically.', 'error');
      }
    });

    containerEl.querySelector('#revDownloadJsonBtn')?.addEventListener('click', () => {
      const payload = JSON.stringify({ match: state.reviewMatch, analysis: state.reviewAnalysis }, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chickenduck-chess-review-${state.reviewMatch?.roomCode || 'pgn'}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // BOT PRACTICE events
    containerEl.querySelector('#botDifficultySelect')?.addEventListener('change', (e) => {
      state.botDifficulty = e.target.value;
    });
    containerEl.querySelector('#botColorSelect')?.addEventListener('change', (e) => {
      state.botColor = e.target.value;
    });
    containerEl.querySelector('#botNewGameBtn')?.addEventListener('click', async () => {
      state.botChess = new Chess();
      state.botMoves = [];
      state.botStatus = 'active';
      state.botResult = '*';
      state.botResultReason = '';
      state.botLastMove = null;
      state.botHintArrow = null;
      state.botSavedMatchId = null;
      state.botThinking = false;
      render();
      if (state.botColor === 'b') {
        state.botThinking = true;
        render();
        const uci = await getAiBotMove(state.botChess.fen(), state.botDifficulty);
        state.botThinking = false;
        if (uci && uci.length >= 4) {
          const mv = state.botChess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
          state.botMoves.push({ ply: 1, color: mv.color, san: mv.san, from: mv.from, to: mv.to, fenBefore: mv.before, fenAfter: mv.after });
          state.botLastMove = { from: mv.from, to: mv.to };
          playChessSound('move');
        }
        render();
      }
    });

    containerEl.querySelector('#botHintBtn')?.addEventListener('click', async () => {
      const ev = await analyzePositionWithStockfish(state.botChess.fen(), { depth: 9, multiPv: 1 });
      if (ev?.bestMoveUci?.length >= 4) {
        state.botHintArrow = { from: ev.bestMoveUci.slice(0, 2), to: ev.bestMoveUci.slice(2, 4), color: '#38bdf8' };
        botBoardCtrl?.setArrows([state.botHintArrow]);
      }
    });

    containerEl.querySelector('#botUndoBtn')?.addEventListener('click', () => {
      if (state.botStatus !== 'active' || state.botMoves.length < 2) return;
      state.botChess.undo();
      state.botChess.undo();
      state.botMoves.pop();
      state.botMoves.pop();
      const last = state.botMoves[state.botMoves.length - 1];
      state.botLastMove = last ? { from: last.from, to: last.to } : null;
      render();
    });

    containerEl.querySelector('#botResignBtn')?.addEventListener('click', () => {
      if (state.botStatus !== 'active') return;
      finalizeBotMatch(state.botColor === 'w' ? '0-1' : '1-0', 'Player resigned');
    });

    containerEl.querySelector('#botOpenReviewBtn')?.addEventListener('click', async () => {
      if (state.botSavedMatchId) {
        const res = await fetch(`/api/chess/matches/${encodeURIComponent(state.botSavedMatchId)}`);
        const data = await res.json().catch(() => ({}));
        if (data.ok && data.match) {
          openReviewForMatch(data.match);
          return;
        }
      }
      openReviewForMatch({
        id: null,
        whiteUsername: state.botColor === 'w' ? activeHandle() : `AI:Stockfish-${state.botDifficulty}`,
        blackUsername: state.botColor === 'b' ? activeHandle() : `AI:Stockfish-${state.botDifficulty}`,
        result: state.botResult,
        resultReason: state.botResultReason,
        pgn: state.botChess.pgn(),
        moves: state.botMoves,
      });
    });

    // PUZZLES events
    containerEl.querySelector('#puzModeDailyBtn')?.addEventListener('click', () => {
      initPuzzleState(state.puzzleIndex, 'daily');
      render();
    });
    containerEl.querySelector('#puzModeTrainingBtn')?.addEventListener('click', () => {
      initPuzzleState(state.puzzleIndex, 'training');
      render();
    });
    containerEl.querySelector('#puzHintBtn')?.addEventListener('click', () => {
      state.puzzleHintShown = true;
      render();
    });
    containerEl.querySelector('#puzResetBtn')?.addEventListener('click', () => {
      initPuzzleState(state.puzzleIndex, state.puzzleMode);
      render();
    });
    containerEl.querySelector('#puzRetryBtn')?.addEventListener('click', () => {
      state.puzzleStatus = 'playing';
      render();
    });
    containerEl.querySelector('#puzNextBtn')?.addEventListener('click', () => {
      state.puzzleIndex = (state.puzzleIndex + 1) % CHESS_PUZZLES.length;
      initPuzzleState(state.puzzleIndex, 'training');
      render();
    });

    // OPENINGS events
    containerEl.querySelectorAll('[data-select-opening]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.openingIndex = Number(btn.dataset.selectOpening) || 0;
        state.openingStep = CHESS_OPENINGS[state.openingIndex].moves.length;
        render();
      });
    });
    containerEl.querySelectorAll('[data-op-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.openingStep = Number(btn.dataset.opStep) || 0;
        render();
      });
    });
    containerEl.querySelector('#opStartBtn')?.addEventListener('click', () => {
      state.openingStep = 0;
      render();
    });
    containerEl.querySelector('#opPrevBtn')?.addEventListener('click', () => {
      state.openingStep = Math.max(0, state.openingStep - 1);
      render();
    });
    containerEl.querySelector('#opNextBtn')?.addEventListener('click', () => {
      const max = CHESS_OPENINGS[state.openingIndex % CHESS_OPENINGS.length].moves.length;
      state.openingStep = Math.min(max, state.openingStep + 1);
      render();
    });
    containerEl.querySelector('#opEndBtn')?.addEventListener('click', () => {
      state.openingStep = CHESS_OPENINGS[state.openingIndex % CHESS_OPENINGS.length].moves.length;
      render();
    });
    containerEl.querySelector('#opPracticeBtn')?.addEventListener('click', () => {
      const opening = CHESS_OPENINGS[state.openingIndex % CHESS_OPENINGS.length];
      const c = new Chess();
      const moves = [];
      for (let i = 0; i < Math.min(state.openingStep, opening.moves.length); i++) {
        const mv = c.move(opening.moves[i]);
        moves.push({ ply: i + 1, color: mv.color, san: mv.san, from: mv.from, to: mv.to, fenBefore: mv.before, fenAfter: mv.after });
      }
      state.botChess = c;
      state.botMoves = moves;
      state.botColor = c.turn();
      state.botStatus = 'active';
      state.botResult = '*';
      state.botResultReason = '';
      const last = moves[moves.length - 1];
      state.botLastMove = last ? { from: last.from, to: last.to } : null;
      activeTab = 'bot';
      render();
    });

    // TOURNAMENTS & LEADERS events
    containerEl.querySelectorAll('[data-lb-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.reviewLeaderboardCat = btn.dataset.lbCat;
        render();
      });
    });

    containerEl.querySelector('#chessCreateTourneyForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = containerEl.querySelector('#chessTourneyNameInput')?.value.trim();
      if (!name) return;
      const res = await fetch('/api/chess/tournaments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: activeHandle(), name, initialMs: 180000, incrementMs: 2000 }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setNotice(`Created tournament "${name}"!`, 'success');
        await bootstrapChess();
      } else {
        setNotice(data.error || 'Could not create tournament.', 'error');
      }
    });

    containerEl.querySelectorAll('[data-join-tourney]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await fetch(`/api/chess/tournaments/${encodeURIComponent(btn.dataset.joinTourney)}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: activeHandle() }),
        });
        await bootstrapChess();
      });
    });

    containerEl.querySelectorAll('[data-start-tourney]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await fetch(`/api/chess/tournaments/${encodeURIComponent(btn.dataset.startTourney)}/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const data = await res.json().catch(() => ({}));
        if (!data.ok) setNotice(data.error || 'Could not start pairings.', 'error');
        await bootstrapChess();
      });
    });

    containerEl.querySelectorAll('[data-open-review-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await fetch(`/api/chess/matches/${encodeURIComponent(btn.dataset.openReviewId)}`);
        const data = await res.json().catch(() => ({}));
        if (data.ok && data.match) openReviewForMatch(data.match);
      });
    });
  }

  async function open(opts = {}) {
    isOpen = true;
    containerEl?.classList.remove('hidden');
    connectWebSocket();
    await bootstrapChess();

    if (opts.roomCode) {
      const res = await fetch(`/api/chess/rooms/${encodeURIComponent(opts.roomCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: activeHandle() }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && data.match) {
        openLiveMatchSnapshot(data.match);
        return;
      }
    }

    if (opts.matchId) {
      const res = await fetch(`/api/chess/matches/${encodeURIComponent(opts.matchId)}`);
      const data = await res.json().catch(() => ({}));
      if (data.ok && data.match) {
        if (data.match.status === 'COMPLETED') {
          await openReviewForMatch(data.match);
        } else {
          openLiveMatchSnapshot(data.match);
        }
        return;
      }
    }

    if (opts.tab) activeTab = opts.tab;
    render();
  }

  function close() {
    isOpen = false;
    window.clearInterval(clockTickerId);
    containerEl?.classList.add('hidden');
  }

  function onAuthChanged() {
    if (isOpen) {
      sendWsAuth();
      bootstrapChess();
    }
  }

  return {
    open,
    close,
    isOpen: () => isOpen,
    onAuthChanged,
  };
}
