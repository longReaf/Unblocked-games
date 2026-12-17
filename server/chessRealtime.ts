import type http from 'node:http';
import { Chess } from 'chess.js';
import { WebSocket, WebSocketServer } from 'ws';
import { createId, getDb, getSetting, type GlobalSettings } from './adminDb.ts';
import {
  calculateEloDelta,
  classifyTimeControl,
  cleanChessText,
  ensureChessPlayer,
  ensureChessSchema,
  getPlayerRatingForCategory,
  getRatingColumn,
  makeRoomCode,
  type TimeControlCategory,
} from './chessDb.ts';

interface ClientPresence {
  ws: WebSocket;
  username: string;
  displayName: string;
  avatar: string;
  country: string;
  ratingBlitz: number;
  subscribedMatchId: string | null;
}

interface QueueEntry {
  username: string;
  displayName: string;
  avatar: string;
  country: string;
  rating: number;
  timeControlCategory: TimeControlCategory;
  initialMs: number;
  incrementMs: number;
  rated: boolean;
  joinedAt: number;
}

const clientsBySocket = new Map<WebSocket, ClientPresence>();
const socketsByUsername = new Map<string, Set<WebSocket>>();
const roomSubscribers = new Map<string, Set<WebSocket>>();
const matchmakingQueue: QueueEntry[] = [];

function keyOf(username: string): string {
  return username.trim().toLowerCase();
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function broadcastToUser(username: string, payload: Record<string, unknown>): void {
  const set = socketsByUsername.get(keyOf(username));
  if (!set) return;
  for (const ws of set) {
    sendJson(ws, payload);
  }
}

export function broadcastToRoom(matchId: string, payload: Record<string, unknown>): void {
  const subs = roomSubscribers.get(matchId);
  if (!subs) return;
  for (const ws of subs) {
    sendJson(ws, payload);
  }
}

export function getOnlineChessPlayers(): Array<{
  username: string;
  displayName: string;
  avatar: string;
  country: string;
  ratingBlitz: number;
}> {
  const map = new Map<string, { username: string; displayName: string; avatar: string; country: string; ratingBlitz: number }>();
  for (const client of clientsBySocket.values()) {
    if (!client.username) continue;
    const k = keyOf(client.username);
    if (!map.has(k)) {
      map.set(k, {
        username: client.username,
        displayName: client.displayName,
        avatar: client.avatar,
        country: client.country,
        ratingBlitz: client.ratingBlitz,
      });
    }
  }
  return Array.from(map.values());
}

function broadcastPresenceList(): void {
  const players = getOnlineChessPlayers();
  for (const client of clientsBySocket.values()) {
    sendJson(client.ws, { type: 'presence:update', players, queueSize: matchmakingQueue.length });
  }
}

export function serializeMatchForClient(matchId: string): Record<string, unknown> | null {
  const db = ensureChessSchema();
  const row = db.prepare('SELECT * FROM chess_matches WHERE id = ? OR room_code = ? LIMIT 1').get(matchId, matchId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  const whiteProfile = row.white_username
    ? (db.prepare('SELECT username, display_name, avatar, country, rating_bullet, rating_blitz, rating_rapid, rating_classical, wins, losses, draws FROM chess_players WHERE username = ? LIMIT 1').get(String(row.white_username)) as Record<string, unknown> | undefined)
    : undefined;
  const blackProfile = row.black_username
    ? (db.prepare('SELECT username, display_name, avatar, country, rating_bullet, rating_blitz, rating_rapid, rating_classical, wins, losses, draws FROM chess_players WHERE username = ? LIMIT 1').get(String(row.black_username)) as Record<string, unknown> | undefined)
    : undefined;

  const chat = db
    .prepare('SELECT id, sender_username, message, created_at FROM chess_match_chat WHERE match_id = ? ORDER BY created_at ASC LIMIT 120')
    .all(String(row.id));

  let moves: unknown[] = [];
  try {
    moves = JSON.parse(String(row.moves_json || '[]'));
  } catch {
    moves = [];
  }

  let analysis: unknown = null;
  if (row.analysis_json) {
    try {
      analysis = JSON.parse(String(row.analysis_json));
    } catch {
      analysis = null;
    }
  }

  // Compute live clock snapshot for active games
  let whiteClockMs = Number(row.white_clock_ms) || 0;
  let blackClockMs = Number(row.black_clock_ms) || 0;
  if (row.status === 'ACTIVE' && row.last_move_at && moves.length > 0) {
    const elapsed = Math.max(0, Date.now() - Number(row.last_move_at));
    if (row.turn === 'w') whiteClockMs = Math.max(0, whiteClockMs - elapsed);
    else blackClockMs = Math.max(0, blackClockMs - elapsed);
  }

  return {
    id: row.id,
    roomCode: row.room_code,
    mode: row.mode,
    visibility: row.visibility,
    timeControlCategory: row.time_control_category,
    initialMs: row.initial_ms,
    incrementMs: row.increment_ms,
    rated: Boolean(row.rated),
    status: row.status,
    whiteUsername: row.white_username,
    blackUsername: row.black_username,
    whiteRating: row.white_rating,
    blackRating: row.black_rating,
    whiteProfile: whiteProfile || null,
    blackProfile: blackProfile || null,
    turn: row.turn,
    fen: row.fen,
    pgn: row.pgn,
    moves,
    whiteClockMs,
    blackClockMs,
    lastMoveAt: row.last_move_at,
    result: row.result,
    resultReason: row.result_reason,
    winnerUsername: row.winner_username,
    drawOfferBy: row.draw_offer_by,
    rematchWhite: Boolean(row.rematch_white),
    rematchBlack: Boolean(row.rematch_black),
    rematchMatchId: row.rematch_match_id,
    analysis,
    chat,
    spectatorCount: roomSubscribers.get(String(row.id))?.size || 0,
    createdAt: row.created_at,
    endedAt: row.ended_at,
  };
}

export function createChessMatchRecord(params: {
  mode: 'MATCHMAKING' | 'ROOM' | 'CHALLENGE' | 'BOT' | 'TOURNAMENT';
  visibility: 'PUBLIC' | 'PRIVATE';
  initialMs: number;
  incrementMs: number;
  rated: boolean;
  whiteUsername: string | null;
  blackUsername: string | null;
  status: 'WAITING' | 'ACTIVE';
}): string {
  const db = ensureChessSchema();
  const id = createId('CHS');
  const roomCode = makeRoomCode();
  const cat = classifyTimeControl(params.initialMs, params.incrementMs);
  const startFen = new Chess().fen();

  let whiteRating = 1200;
  let blackRating = 1200;
  if (params.whiteUsername) {
    const wp = ensureChessPlayer(params.whiteUsername);
    whiteRating = getPlayerRatingForCategory(wp, cat);
  }
  if (params.blackUsername) {
    const bp = ensureChessPlayer(params.blackUsername);
    blackRating = getPlayerRatingForCategory(bp, cat);
  }

  const now = Date.now();
  db.prepare(
    `INSERT INTO chess_matches (
      id, room_code, mode, visibility, time_control_category, initial_ms, increment_ms, rated,
      status, white_username, black_username, white_rating, black_rating, turn, fen, pgn,
      moves_json, white_clock_ms, black_clock_ms, last_move_at, result, result_reason, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'w', ?, '', '[]', ?, ?, ?, '*', '', ?)`
  ).run(
    id,
    roomCode,
    params.mode,
    params.visibility,
    cat,
    params.initialMs,
    params.incrementMs,
    params.rated ? 1 : 0,
    params.status,
    params.whiteUsername,
    params.blackUsername,
    whiteRating,
    blackRating,
    startFen,
    params.initialMs,
    params.initialMs,
    params.status === 'ACTIVE' ? now : null,
    now
  );

  return id;
}

export function finalizeChessMatch(
  matchId: string,
  result: '1-0' | '0-1' | '1/2-1/2',
  reason: string
): void {
  const db = ensureChessSchema();
  const row = db.prepare('SELECT * FROM chess_matches WHERE id = ? LIMIT 1').get(matchId) as
    | Record<string, unknown>
    | undefined;
  if (!row || row.status === 'COMPLETED' || row.status === 'ABORTED') return;

  const whiteUsername = row.white_username ? String(row.white_username) : null;
  const blackUsername = row.black_username ? String(row.black_username) : null;
  const winnerUsername = result === '1-0' ? whiteUsername : result === '0-1' ? blackUsername : null;
  const now = Date.now();

  db.prepare(
    `UPDATE chess_matches
     SET status = 'COMPLETED', result = ?, result_reason = ?, winner_username = ?, draw_offer_by = NULL, ended_at = ?
     WHERE id = ?`
  ).run(result, reason, winnerUsername, now, matchId);

  // Update Elo ratings & W/L/D stats for real accounts (not AI bots)
  const isHumanWhite = Boolean(whiteUsername && !whiteUsername.startsWith('AI:') && !whiteUsername.startsWith('Guest-'));
  const isHumanBlack = Boolean(blackUsername && !blackUsername.startsWith('AI:') && !blackUsername.startsWith('Guest-'));
  const cat = String(row.time_control_category || 'BLITZ') as TimeControlCategory;
  const ratingCol = getRatingColumn(cat);

  if (row.rated && isHumanWhite && isHumanBlack && whiteUsername && blackUsername && keyOf(whiteUsername) !== keyOf(blackUsername)) {
    const wp = ensureChessPlayer(whiteUsername);
    const bp = ensureChessPlayer(blackUsername);
    const rW = getPlayerRatingForCategory(wp, cat);
    const rB = getPlayerRatingForCategory(bp, cat);
    const scoreW = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
    const scoreB = 1 - scoreW;
    const deltaW = calculateEloDelta(rW, rB, scoreW);
    const deltaB = calculateEloDelta(rB, rW, scoreB);

    const nextW = Math.max(200, rW + deltaW);
    const nextB = Math.max(200, rB + deltaB);

    const updateRating = (username: string, newRating: number, score: number) => {
      const winInc = score === 1 ? 1 : 0;
      const lossInc = score === 0 ? 1 : 0;
      const drawInc = score === 0.5 ? 1 : 0;
      db.prepare(
        `UPDATE chess_players
         SET ${ratingCol} = ?, wins = wins + ?, losses = losses + ?, draws = draws + ?, games_played = games_played + 1, updated_at = ?
         WHERE username = ?`
      ).run(newRating, winInc, lossInc, drawInc, now, username);
    };

    updateRating(whiteUsername, nextW, scoreW);
    updateRating(blackUsername, nextB, scoreB);
  } else {
    // Still increment W/L/D/played on casual or guest-vs-human games
    const updateStatsOnly = (username: string | null, score: number) => {
      if (!username || username.startsWith('AI:')) return;
      ensureChessPlayer(username);
      db.prepare(
        `UPDATE chess_players
         SET wins = wins + ?, losses = losses + ?, draws = draws + ?, games_played = games_played + 1, updated_at = ?
         WHERE username = ?`
      ).run(score === 1 ? 1 : 0, score === 0 ? 1 : 0, score === 0.5 ? 1 : 0, now, username);
    };
    const scoreW = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
    updateStatsOnly(whiteUsername, scoreW);
    updateStatsOnly(blackUsername, 1 - scoreW);
  }

  const snapshot = serializeMatchForClient(matchId);
  if (snapshot) {
    broadcastToRoom(matchId, { type: 'match:over', match: snapshot });
  }
}

function tryPairMatchmaking(): void {
  if (matchmakingQueue.length < 2) return;

  for (let i = 0; i < matchmakingQueue.length; i++) {
    const a = matchmakingQueue[i];
    let bestIdx = -1;
    let bestRatingDiff = Infinity;

    for (let j = i + 1; j < matchmakingQueue.length; j++) {
      const b = matchmakingQueue[j];
      if (keyOf(a.username) === keyOf(b.username)) continue;
      if (a.initialMs !== b.initialMs || a.incrementMs !== b.incrementMs || a.rated !== b.rated) continue;
      const diff = Math.abs(a.rating - b.rating);
      if (diff < bestRatingDiff) {
        bestRatingDiff = diff;
        bestIdx = j;
      }
    }

    if (bestIdx !== -1) {
      const [playerB] = matchmakingQueue.splice(bestIdx, 1);
      const [playerA] = matchmakingQueue.splice(i, 1);
      const swap = Math.random() < 0.5;
      const white = swap ? playerA : playerB;
      const black = swap ? playerB : playerA;

      const matchId = createChessMatchRecord({
        mode: 'MATCHMAKING',
        visibility: 'PUBLIC',
        initialMs: playerA.initialMs,
        incrementMs: playerA.incrementMs,
        rated: playerA.rated,
        whiteUsername: white.username,
        blackUsername: black.username,
        status: 'ACTIVE',
      });

      const snapshot = serializeMatchForClient(matchId);
      if (snapshot) {
        broadcastToUser(white.username, { type: 'match:started', match: snapshot, yourColor: 'w' });
        broadcastToUser(black.username, { type: 'match:started', match: snapshot, yourColor: 'b' });
      }
      broadcastPresenceList();
      return;
    }
  }
}

function subscribeSocketToRoom(ws: WebSocket, matchId: string): void {
  const client = clientsBySocket.get(ws);
  if (client && client.subscribedMatchId && client.subscribedMatchId !== matchId) {
    roomSubscribers.get(client.subscribedMatchId)?.delete(ws);
  }
  if (!roomSubscribers.has(matchId)) {
    roomSubscribers.set(matchId, new Set());
  }
  roomSubscribers.get(matchId)!.add(ws);
  if (client) {
    client.subscribedMatchId = matchId;
  }
}

function removeFromQueue(username: string): void {
  const k = keyOf(username);
  for (let i = matchmakingQueue.length - 1; i >= 0; i--) {
    if (keyOf(matchmakingQueue[i].username) === k) {
      matchmakingQueue.splice(i, 1);
    }
  }
}

function handleChessMove(ws: WebSocket, msg: Record<string, unknown>): void {
  const client = clientsBySocket.get(ws);
  if (!client || !client.username) return;
  const matchId = cleanChessText(msg.matchId, 48);
  const from = cleanChessText(msg.from, 4).toLowerCase();
  const to = cleanChessText(msg.to, 4).toLowerCase();
  const promotion = cleanChessText(msg.promotion, 2).toLowerCase() || undefined;
  if (!matchId || !from || !to) return;

  const db = ensureChessSchema();
  const row = db.prepare('SELECT * FROM chess_matches WHERE id = ? LIMIT 1').get(matchId) as
    | Record<string, unknown>
    | undefined;
  if (!row || row.status !== 'ACTIVE') {
    sendJson(ws, { type: 'error', error: 'Match is not active.' });
    return;
  }

  const expectedPlayer = row.turn === 'w' ? String(row.white_username || '') : String(row.black_username || '');
  if (keyOf(expectedPlayer) !== keyOf(client.username)) {
    sendJson(ws, { type: 'error', error: 'Not your turn.' });
    return;
  }

  const chess = new Chess(String(row.fen));
  let moveResult;
  try {
    moveResult = chess.move({ from, to, promotion: promotion as 'q' | 'r' | 'b' | 'n' | undefined });
  } catch {
    sendJson(ws, { type: 'error', error: 'Illegal chess move.' });
    return;
  }
  if (!moveResult) {
    sendJson(ws, { type: 'error', error: 'Illegal chess move.' });
    return;
  }

  const now = Date.now();
  let moves: Array<Record<string, unknown>> = [];
  try {
    moves = JSON.parse(String(row.moves_json || '[]'));
  } catch {
    moves = [];
  }

  let whiteClockMs = Number(row.white_clock_ms) || 0;
  let blackClockMs = Number(row.black_clock_ms) || 0;
  const incMs = Number(row.increment_ms) || 0;

  // Deduct elapsed time after move 1
  if (moves.length > 0 && row.last_move_at) {
    const elapsed = Math.max(0, now - Number(row.last_move_at));
    if (row.turn === 'w') {
      whiteClockMs -= elapsed;
      if (whiteClockMs <= 0) {
        db.prepare('UPDATE chess_matches SET white_clock_ms = 0 WHERE id = ?').run(matchId);
        finalizeChessMatch(matchId, '0-1', 'White ran out of time');
        return;
      }
      whiteClockMs += incMs;
    } else {
      blackClockMs -= elapsed;
      if (blackClockMs <= 0) {
        db.prepare('UPDATE chess_matches SET black_clock_ms = 0 WHERE id = ?').run(matchId);
        finalizeChessMatch(matchId, '1-0', 'Black ran out of time');
        return;
      }
      blackClockMs += incMs;
    }
  } else {
    // First move adds increment optionally or keeps clock running on subsequent turns
    if (row.turn === 'w') whiteClockMs += incMs;
    else blackClockMs += incMs;
  }

  moves.push({
    ply: moves.length + 1,
    color: moveResult.color,
    san: moveResult.san,
    from: moveResult.from,
    to: moveResult.to,
    promotion: moveResult.promotion || null,
    captured: moveResult.captured || null,
    flags: moveResult.flags,
    fenBefore: moveResult.before,
    fenAfter: moveResult.after,
    clockAfterMs: moveResult.color === 'w' ? whiteClockMs : blackClockMs,
    ts: now,
  });

  // Rebuild PGN cleanly from move list
  const pgnChess = new Chess();
  for (const m of moves) {
    pgnChess.move(String(m.san));
  }

  db.prepare(
    `UPDATE chess_matches
     SET turn = ?, fen = ?, pgn = ?, moves_json = ?, white_clock_ms = ?, black_clock_ms = ?, last_move_at = ?, draw_offer_by = NULL
     WHERE id = ?`
  ).run(
    chess.turn(),
    chess.fen(),
    pgnChess.pgn(),
    JSON.stringify(moves),
    whiteClockMs,
    blackClockMs,
    now,
    matchId
  );

  // Check official automatic game-over conditions
  if (chess.isCheckmate()) {
    finalizeChessMatch(matchId, chess.turn() === 'b' ? '1-0' : '0-1', 'Checkmate');
    return;
  }
  if (chess.isStalemate()) {
    finalizeChessMatch(matchId, '1/2-1/2', 'Stalemate');
    return;
  }
  if (chess.isInsufficientMaterial()) {
    finalizeChessMatch(matchId, '1/2-1/2', 'Insufficient material');
    return;
  }
  if (chess.isThreefoldRepetition()) {
    finalizeChessMatch(matchId, '1/2-1/2', 'Threefold repetition');
    return;
  }
  if (chess.isDraw()) {
    finalizeChessMatch(matchId, '1/2-1/2', '50-move rule draw');
    return;
  }

  const snapshot = serializeMatchForClient(matchId);
  if (snapshot) {
    broadcastToRoom(matchId, { type: 'match:state', match: snapshot, lastMove: moves[moves.length - 1] });
  }
}

export function attachChessWebSocket(server: http.Server): WebSocketServer {
  ensureChessSchema();
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws/chess') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws) => {
    const presence: ClientPresence = {
      ws,
      username: '',
      displayName: '',
      avatar: '',
      country: 'GLOBAL',
      ratingBlitz: 1200,
      subscribedMatchId: null,
    };
    clientsBySocket.set(ws, presence);

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'auth') {
        const username = cleanChessText(msg.username, 32);
        if (!username) return;
        const displayName = cleanChessText(msg.displayName, 40) || username;
        const avatar = cleanChessText(msg.avatar, 200_000);
        const country = cleanChessText(msg.country, 8).toUpperCase() || 'GLOBAL';
        const player = ensureChessPlayer(username, { displayName, avatar, country });

        if (presence.username && keyOf(presence.username) !== keyOf(username)) {
          socketsByUsername.get(keyOf(presence.username))?.delete(ws);
        }
        presence.username = player.username;
        presence.displayName = player.display_name;
        presence.avatar = player.avatar;
        presence.country = player.country;
        presence.ratingBlitz = player.rating_blitz;

        const k = keyOf(player.username);
        if (!socketsByUsername.has(k)) socketsByUsername.set(k, new Set());
        socketsByUsername.get(k)!.add(ws);

        broadcastPresenceList();
        return;
      }

      if (type === 'queue:join') {
        if (!presence.username) return;
        removeFromQueue(presence.username);
        const initialMs = Math.max(30_000, Math.min(3_600_000, Number(msg.initialMs) || 180_000));
        const incrementMs = Math.max(0, Math.min(60_000, Number(msg.incrementMs) || 2_000));
        const rated = msg.rated !== false;
        const cat = classifyTimeControl(initialMs, incrementMs);
        const player = ensureChessPlayer(presence.username);

        matchmakingQueue.push({
          username: player.username,
          displayName: player.display_name,
          avatar: player.avatar,
          country: player.country,
          rating: getPlayerRatingForCategory(player, cat),
          timeControlCategory: cat,
          initialMs,
          incrementMs,
          rated,
          joinedAt: Date.now(),
        });
        sendJson(ws, { type: 'queue:status', searching: true, category: cat, initialMs, incrementMs });
        broadcastPresenceList();
        tryPairMatchmaking();
        return;
      }

      if (type === 'queue:leave') {
        if (presence.username) {
          removeFromQueue(presence.username);
        }
        sendJson(ws, { type: 'queue:status', searching: false });
        broadcastPresenceList();
        return;
      }

      if (type === 'room:subscribe') {
        const matchId = cleanChessText(msg.matchId, 48);
        if (!matchId) return;
        const db = ensureChessSchema();
        const row = db.prepare('SELECT id FROM chess_matches WHERE id = ? OR room_code = ? LIMIT 1').get(matchId, matchId) as
          | { id: string }
          | undefined;
        if (!row) {
          sendJson(ws, { type: 'error', error: 'Match not found.' });
          return;
        }
        subscribeSocketToRoom(ws, row.id);
        const snap = serializeMatchForClient(row.id);
        if (snap) sendJson(ws, { type: 'match:state', match: snap });
        return;
      }

      if (type === 'match:move') {
        handleChessMove(ws, msg);
        return;
      }

      if (type === 'match:resign') {
        if (!presence.username) return;
        const matchId = cleanChessText(msg.matchId, 48);
        const db = ensureChessSchema();
        const row = db.prepare('SELECT white_username, black_username, status FROM chess_matches WHERE id = ? LIMIT 1').get(matchId) as
          | { white_username: string | null; black_username: string | null; status: string }
          | undefined;
        if (!row || row.status !== 'ACTIVE') return;
        if (keyOf(row.white_username || '') === keyOf(presence.username)) {
          finalizeChessMatch(matchId, '0-1', 'White resigned');
        } else if (keyOf(row.black_username || '') === keyOf(presence.username)) {
          finalizeChessMatch(matchId, '1-0', 'Black resigned');
        }
        return;
      }

      if (type === 'match:draw_offer') {
        if (!presence.username) return;
        const matchId = cleanChessText(msg.matchId, 48);
        const db = ensureChessSchema();
        const row = db.prepare('SELECT white_username, black_username, status FROM chess_matches WHERE id = ? LIMIT 1').get(matchId) as
          | { white_username: string | null; black_username: string | null; status: string }
          | undefined;
        if (!row || row.status !== 'ACTIVE') return;
        const color = keyOf(row.white_username || '') === keyOf(presence.username) ? 'w' : keyOf(row.black_username || '') === keyOf(presence.username) ? 'b' : null;
        if (!color) return;
        db.prepare('UPDATE chess_matches SET draw_offer_by = ? WHERE id = ?').run(color, matchId);
        const snap = serializeMatchForClient(matchId);
        if (snap) broadcastToRoom(matchId, { type: 'match:state', match: snap });
        return;
      }

      if (type === 'match:draw_respond') {
        if (!presence.username) return;
        const matchId = cleanChessText(msg.matchId, 48);
        const accept = Boolean(msg.accept);
        const db = ensureChessSchema();
        const row = db.prepare('SELECT white_username, black_username, status, draw_offer_by FROM chess_matches WHERE id = ? LIMIT 1').get(matchId) as
          | { white_username: string | null; black_username: string | null; status: string; draw_offer_by: string | null }
          | undefined;
        if (!row || row.status !== 'ACTIVE' || !row.draw_offer_by) return;
        const color = keyOf(row.white_username || '') === keyOf(presence.username) ? 'w' : keyOf(row.black_username || '') === keyOf(presence.username) ? 'b' : null;
        if (!color || color === row.draw_offer_by) return;
        if (accept) {
          finalizeChessMatch(matchId, '1/2-1/2', 'Draw by mutual agreement');
        } else {
          db.prepare('UPDATE chess_matches SET draw_offer_by = NULL WHERE id = ?').run(matchId);
          const snap = serializeMatchForClient(matchId);
          if (snap) broadcastToRoom(matchId, { type: 'match:state', match: snap });
        }
        return;
      }

      if (type === 'match:rematch') {
        if (!presence.username) return;
        const matchId = cleanChessText(msg.matchId, 48);
        const db = ensureChessSchema();
        const row = db.prepare('SELECT * FROM chess_matches WHERE id = ? LIMIT 1').get(matchId) as
          | Record<string, unknown>
          | undefined;
        if (!row || row.status !== 'COMPLETED') return;
        const isW = keyOf(String(row.white_username || '')) === keyOf(presence.username);
        const isB = keyOf(String(row.black_username || '')) === keyOf(presence.username);
        if (!isW && !isB) return;

        if (isW) db.prepare('UPDATE chess_matches SET rematch_white = 1 WHERE id = ?').run(matchId);
        if (isB) db.prepare('UPDATE chess_matches SET rematch_black = 1 WHERE id = ?').run(matchId);

        const updated = db.prepare('SELECT * FROM chess_matches WHERE id = ? LIMIT 1').get(matchId) as Record<string, unknown>;
        if (updated.rematch_white && updated.rematch_black && !updated.rematch_match_id && updated.white_username && updated.black_username) {
          const newId = createChessMatchRecord({
            mode: 'CHALLENGE',
            visibility: updated.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
            initialMs: Number(updated.initial_ms) || 180_000,
            incrementMs: Number(updated.increment_ms) || 2_000,
            rated: Boolean(updated.rated),
            // Swap colors on rematch
            whiteUsername: String(updated.black_username),
            blackUsername: String(updated.white_username),
            status: 'ACTIVE',
          });
          db.prepare('UPDATE chess_matches SET rematch_match_id = ? WHERE id = ?').run(newId, matchId);
          const nextSnap = serializeMatchForClient(newId);
          if (nextSnap) {
            broadcastToRoom(matchId, { type: 'match:rematch_started', match: nextSnap });
          }
        } else {
          const snap = serializeMatchForClient(matchId);
          if (snap) broadcastToRoom(matchId, { type: 'match:state', match: snap });
        }
        return;
      }

      if (type === 'match:chat') {
        if (!presence.username) return;
        const matchId = cleanChessText(msg.matchId, 48);
        const text = cleanChessText(msg.message, 300);
        if (!matchId || !text) return;

        const db = getDb();
        const globalCfg = getSetting<GlobalSettings>(db, 'globalSettings', {
          registrationOpen: true,
          guestPlayAllowed: true,
          chatEnabled: true,
          reportsEnabled: true,
          allowBanAppeals: true,
        });
        if (!globalCfg.chatEnabled) {
          sendJson(ws, { type: 'error', error: 'Chat is disabled by server settings.' });
          return;
        }
        const userRow = db.prepare('SELECT status FROM users WHERE username = ? LIMIT 1').get(presence.username) as
          | { status: string }
          | undefined;
        if (userRow && userRow.status !== 'ACTIVE') {
          sendJson(ws, { type: 'error', error: `Account is currently ${userRow.status.toLowerCase()}.` });
          return;
        }

        const msgRow = {
          id: createId('CM'),
          match_id: matchId,
          sender_username: presence.username,
          message: text,
          created_at: Date.now(),
        };
        db.prepare(
          'INSERT INTO chess_match_chat (id, match_id, sender_username, message, created_at) VALUES (?, ?, ?, ?, ?)'
        ).run(msgRow.id, msgRow.match_id, msgRow.sender_username, msgRow.message, msgRow.created_at);

        broadcastToRoom(matchId, { type: 'match:chat', chatMessage: msgRow });
      }
    });

    ws.on('close', () => {
      const client = clientsBySocket.get(ws);
      if (client) {
        if (client.subscribedMatchId) {
          roomSubscribers.get(client.subscribedMatchId)?.delete(ws);
        }
        if (client.username) {
          const set = socketsByUsername.get(keyOf(client.username));
          if (set) {
            set.delete(ws);
            if (set.size === 0) {
              socketsByUsername.delete(keyOf(client.username));
              removeFromQueue(client.username);
            }
          }
        }
        clientsBySocket.delete(ws);
        broadcastPresenceList();
      }
    });
  });

  // Authoritative server clock reaper checks active games every 1s for timeouts
  const timer = setInterval(() => {
    const db = ensureChessSchema();
    const active = db
      .prepare("SELECT id, turn, white_clock_ms, black_clock_ms, last_move_at, moves_json FROM chess_matches WHERE status = 'ACTIVE' AND last_move_at IS NOT NULL")
      .all() as Array<{
      id: string;
      turn: 'w' | 'b';
      white_clock_ms: number;
      black_clock_ms: number;
      last_move_at: number;
      moves_json: string;
    }>;

    const now = Date.now();
    for (const m of active) {
      let len = 0;
      try {
        len = (JSON.parse(m.moves_json || '[]') as unknown[]).length;
      } catch {
        len = 0;
      }
      if (len === 0) continue; // Clocks start ticking after first move
      const elapsed = now - m.last_move_at;
      if (m.turn === 'w' && m.white_clock_ms - elapsed <= 0) {
        db.prepare('UPDATE chess_matches SET white_clock_ms = 0 WHERE id = ?').run(m.id);
        finalizeChessMatch(m.id, '0-1', 'White ran out of time');
      } else if (m.turn === 'b' && m.black_clock_ms - elapsed <= 0) {
        db.prepare('UPDATE chess_matches SET black_clock_ms = 0 WHERE id = ?').run(m.id);
        finalizeChessMatch(m.id, '1-0', 'Black ran out of time');
      }
    }
  }, 1000);

  wss.on('close', () => clearInterval(timer));
  return wss;
}
