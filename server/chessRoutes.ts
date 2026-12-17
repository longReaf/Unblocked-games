import express, { type Request, type Response } from 'express';
import { Chess } from 'chess.js';
import { createId } from './adminDb.ts';
import {
  classifyTimeControl,
  cleanChessText,
  ensureChessPlayer,
  ensureChessSchema,
  getPlayerRatingForCategory,
  validateSafeImageDataUrl,
} from './chessDb.ts';
import {
  broadcastToRoom,
  broadcastToUser,
  createChessMatchRecord,
  getOnlineChessPlayers,
  serializeMatchForClient,
} from './chessRealtime.ts';

const ALLOWED_PIECE_STYLES = new Set([
  'classic-wood',
  'realistic-3d',
  'modern-metallic',
  'futuristic-chrome',
  'cartoon',
  'cute-animated',
  'pixel-art',
  'minimalist',
  'custom',
]);

const PIECE_KEYS = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const;

function sanitizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeImageCrop(raw: unknown) {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    zoom: clampNum(obj.zoom, 0.5, 4, 1),
    panX: clampNum(obj.panX, -200, 200, 0),
    panY: clampNum(obj.panY, -200, 200, 0),
    cropTop: clampNum(obj.cropTop, 0, 45, 0),
    cropRight: clampNum(obj.cropRight, 0, 45, 0),
    cropBottom: clampNum(obj.cropBottom, 0, 45, 0),
    cropLeft: clampNum(obj.cropLeft, 0, 45, 0),
    skewX: clampNum(obj.skewX, -25, 25, 0),
    skewY: clampNum(obj.skewY, -25, 25, 0),
    brightness: clampNum(obj.brightness, 30, 200, 100),
    contrast: clampNum(obj.contrast, 30, 200, 100),
    saturate: clampNum(obj.saturate, 0, 220, 100),
    opacity: clampNum(obj.opacity, 10, 100, 88),
    fitMode: obj.fitMode === 'tile' || obj.fitMode === 'contain' || obj.fitMode === 'cover' ? obj.fitMode : 'cover',
    target:
      obj.target === 'light' || obj.target === 'dark' || obj.target === 'frame' || obj.target === 'board'
        ? obj.target
        : 'board',
  };
}

function sanitizeThemePayload(raw: unknown): Record<string, unknown> {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const boardImg = obj.boardImageDataUrl ? validateSafeImageDataUrl(obj.boardImageDataUrl) : '';
  const lightImg = obj.lightSquareImageDataUrl ? validateSafeImageDataUrl(obj.lightSquareImageDataUrl) : '';
  const darkImg = obj.darkSquareImageDataUrl ? validateSafeImageDataUrl(obj.darkSquareImageDataUrl) : '';
  if (boardImg === null || lightImg === null || darkImg === null) {
    throw new Error('Uploaded textures must be valid PNG, JPEG, or WebP images under 420KB.');
  }

  return {
    lightSquare: sanitizeHexColor(obj.lightSquare, '#2d323e'),
    darkSquare: sanitizeHexColor(obj.darkSquare, '#12151d'),
    borderColor: sanitizeHexColor(obj.borderColor, '#ff1e3c'),
    frameBg: sanitizeHexColor(obj.frameBg, '#0a0b10'),
    highlightLastMove: sanitizeHexColor(obj.highlightLastMove, '#ff2e4c'),
    highlightSelected: sanitizeHexColor(obj.highlightSelected, '#f59e0b'),
    highlightCheck: sanitizeHexColor(obj.highlightCheck, '#ef4444'),
    legalDotColor: sanitizeHexColor(obj.legalDotColor, '#ff3554'),
    boardTexturePreset: cleanChessText(obj.boardTexturePreset, 32) || 'carbon-chrome',
    showCoords: obj.showCoords !== false,
    boardImageDataUrl: boardImg,
    lightSquareImageDataUrl: lightImg,
    darkSquareImageDataUrl: darkImg,
    boardCrop: sanitizeImageCrop(obj.boardCrop),
    lightCrop: sanitizeImageCrop(obj.lightCrop),
    darkCrop: sanitizeImageCrop(obj.darkCrop),
  };
}

export function createChessRouter() {
  const router = express.Router();
  ensureChessSchema();

  router.get('/bootstrap', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const username = cleanChessText(req.query.username, 32);
    const displayName = cleanChessText(req.query.displayName, 40);
    const avatar = cleanChessText(req.query.avatar, 200_000);

    let player = null;
    let themes: Array<Record<string, unknown>> = [];
    let pieceSets: Array<Record<string, unknown>> = [];
    let pendingChallenges: Array<Record<string, unknown>> = [];

    if (username) {
      player = ensureChessPlayer(username, { displayName: displayName || undefined, avatar: avatar || undefined });
      themes = (
        db
          .prepare('SELECT id, name, theme_json, created_at, updated_at FROM chess_themes WHERE owner_username = ? ORDER BY updated_at DESC')
          .all(player.username) as Array<{ id: string; name: string; theme_json: string; created_at: number; updated_at: number }>
      ).map((t) => {
        let parsed = {};
        try {
          parsed = JSON.parse(t.theme_json);
        } catch {
          parsed = {};
        }
        return { id: t.id, name: t.name, theme: parsed, createdAt: t.created_at, updatedAt: t.updated_at };
      });

      pieceSets = (
        db
          .prepare('SELECT id, name, style_key, custom_pieces_json, created_at, updated_at FROM chess_piece_sets WHERE owner_username = ? ORDER BY updated_at DESC')
          .all(player.username) as Array<{
          id: string;
          name: string;
          style_key: string;
          custom_pieces_json: string;
          created_at: number;
          updated_at: number;
        }>
      ).map((p) => {
        let customPieces = {};
        try {
          customPieces = JSON.parse(p.custom_pieces_json);
        } catch {
          customPieces = {};
        }
        return {
          id: p.id,
          name: p.name,
          styleKey: p.style_key,
          customPieces,
          createdAt: p.created_at,
          updatedAt: p.updated_at,
        };
      });

      pendingChallenges = db
        .prepare(
          `SELECT * FROM chess_challenges
           WHERE status = 'PENDING' AND (lower(target_username) = lower(?) OR lower(challenger_username) = lower(?))
           ORDER BY created_at DESC LIMIT 20`
        )
        .all(player.username, player.username) as Array<Record<string, unknown>>;
    }

    const activeMatches = db
      .prepare(
        `SELECT id, room_code, mode, time_control_category, initial_ms, increment_ms, white_username, black_username, white_rating, black_rating, turn, created_at
         FROM chess_matches
         WHERE status = 'ACTIVE' AND visibility = 'PUBLIC'
         ORDER BY created_at DESC LIMIT 20`
      )
      .all();

    const openRooms = db
      .prepare(
        `SELECT id, room_code, mode, time_control_category, initial_ms, increment_ms, rated, white_username, black_username, white_rating, black_rating, created_at
         FROM chess_matches
         WHERE status = 'WAITING' AND visibility = 'PUBLIC'
         ORDER BY created_at DESC LIMIT 20`
      )
      .all();

    const recentMatches = username
      ? db
          .prepare(
            `SELECT id, room_code, mode, time_control_category, initial_ms, increment_ms, rated, white_username, black_username, white_rating, black_rating, result, result_reason, winner_username, created_at, ended_at,
                    CASE WHEN analysis_json IS NOT NULL THEN 1 ELSE 0 END AS has_analysis
             FROM chess_matches
             WHERE status = 'COMPLETED' AND (lower(white_username) = lower(?) OR lower(black_username) = lower(?))
             ORDER BY COALESCE(ended_at, created_at) DESC LIMIT 25`
          )
          .all(username, username)
      : db
          .prepare(
            `SELECT id, room_code, mode, time_control_category, initial_ms, increment_ms, rated, white_username, black_username, white_rating, black_rating, result, result_reason, winner_username, created_at, ended_at,
                    CASE WHEN analysis_json IS NOT NULL THEN 1 ELSE 0 END AS has_analysis
             FROM chess_matches
             WHERE status = 'COMPLETED' AND visibility = 'PUBLIC'
             ORDER BY COALESCE(ended_at, created_at) DESC LIMIT 20`
          )
          .all();

    const leaderboard = db
      .prepare(
        `SELECT username, display_name, avatar, country, rating_bullet, rating_blitz, rating_rapid, rating_classical, wins, losses, draws, games_played, puzzles_solved
         FROM chess_players
         WHERE username NOT LIKE 'Guest-%' AND username NOT LIKE 'AI:%'
         ORDER BY rating_blitz DESC, games_played DESC LIMIT 25`
      )
      .all();

    const tournaments = (
      db.prepare('SELECT * FROM chess_tournaments ORDER BY created_at DESC LIMIT 12').all() as Array<Record<string, unknown>>
    ).map((t) => {
      let participants: unknown[] = [];
      let matches: unknown[] = [];
      try {
        participants = JSON.parse(String(t.participants_json || '[]'));
      } catch {
        participants = [];
      }
      try {
        matches = JSON.parse(String(t.matches_json || '[]'));
      } catch {
        matches = [];
      }
      return {
        id: t.id,
        name: t.name,
        timeControlCategory: t.time_control_category,
        initialMs: t.initial_ms,
        incrementMs: t.increment_ms,
        status: t.status,
        participants,
        matches,
        createdBy: t.created_by,
        createdAt: t.created_at,
      };
    });

    res.json({
      ok: true,
      player,
      themes,
      pieceSets,
      onlinePlayers: getOnlineChessPlayers(),
      activeMatches,
      openRooms,
      recentMatches,
      leaderboard,
      tournaments,
      pendingChallenges,
    });
  });

  router.put('/profile', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const username = cleanChessText(req.body?.username, 32);
    if (!username) {
      res.status(400).json({ ok: false, error: 'Username required.' });
      return;
    }
    const existing = ensureChessPlayer(username, {
      displayName: cleanChessText(req.body?.displayName, 40) || undefined,
      avatar: cleanChessText(req.body?.avatar, 200_000) || undefined,
      country: cleanChessText(req.body?.country, 8) || undefined,
    });

    let prefsJson = existing.preferences_json || '{}';
    if (req.body?.preferences && typeof req.body.preferences === 'object') {
      prefsJson = JSON.stringify(req.body.preferences).slice(0, 8000);
    }
    db.prepare('UPDATE chess_players SET preferences_json = ?, updated_at = ? WHERE username = ?').run(
      prefsJson,
      Date.now(),
      existing.username
    );
    const updated = db.prepare('SELECT * FROM chess_players WHERE username = ? LIMIT 1').get(existing.username);
    res.json({ ok: true, player: updated });
  });

  router.post('/puzzles/progress', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const username = cleanChessText(req.body?.username, 32);
    const isDaily = Boolean(req.body?.isDaily);
    if (!username) {
      res.status(400).json({ ok: false, error: 'Username required.' });
      return;
    }
    const player = ensureChessPlayer(username);
    const todayKey = new Date().toISOString().slice(0, 10);
    const yesterdayKey = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    let nextStreak = Number(player.daily_streak) || 0;
    let nextDailyKey = player.last_daily_key || '';

    if (isDaily && nextDailyKey !== todayKey) {
      nextStreak = nextDailyKey === yesterdayKey ? nextStreak + 1 : 1;
      nextDailyKey = todayKey;
    }

    db.prepare(
      'UPDATE chess_players SET puzzles_solved = puzzles_solved + 1, daily_streak = ?, last_daily_key = ?, updated_at = ? WHERE username = ?'
    ).run(nextStreak, nextDailyKey, Date.now(), player.username);

    const updated = db.prepare('SELECT * FROM chess_players WHERE username = ? LIMIT 1').get(player.username);
    res.json({ ok: true, player: updated });
  });

  router.post('/themes', (req: Request, res: Response) => {
    try {
      const db = ensureChessSchema();
      const username = cleanChessText(req.body?.username, 32);
      const name = cleanChessText(req.body?.name, 48);
      if (!username || !name) {
        res.status(400).json({ ok: false, error: 'Username and theme name are required.' });
        return;
      }
      const player = ensureChessPlayer(username);
      const sanitizedTheme = sanitizeThemePayload(req.body?.theme);
      const existingId = cleanChessText(req.body?.id, 48);
      const now = Date.now();

      if (existingId) {
        const row = db
          .prepare('SELECT id FROM chess_themes WHERE id = ? AND owner_username = ? LIMIT 1')
          .get(existingId, player.username) as { id: string } | undefined;
        if (row) {
          db.prepare('UPDATE chess_themes SET name = ?, theme_json = ?, updated_at = ? WHERE id = ?').run(
            name,
            JSON.stringify(sanitizedTheme),
            now,
            row.id
          );
          res.json({ ok: true, theme: { id: row.id, name, theme: sanitizedTheme, updatedAt: now } });
          return;
        }
      }

      const id = createId('THM');
      db.prepare(
        'INSERT INTO chess_themes (id, owner_username, name, theme_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(id, player.username, name, JSON.stringify(sanitizedTheme), now, now);

      res.json({ ok: true, theme: { id, name, theme: sanitizedTheme, createdAt: now, updatedAt: now } });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Invalid board theme.' });
    }
  });

  router.delete('/themes/:id', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const username = cleanChessText(req.query.username, 32);
    const id = cleanChessText(req.params.id, 48);
    if (!username || !id) {
      res.status(400).json({ ok: false, error: 'Theme ID and username required.' });
      return;
    }
    db.prepare('DELETE FROM chess_themes WHERE id = ? AND lower(owner_username) = lower(?)').run(id, username);
    res.json({ ok: true });
  });

  router.post('/piece-sets', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const username = cleanChessText(req.body?.username, 32);
    const name = cleanChessText(req.body?.name, 48);
    const rawStyle = cleanChessText(req.body?.styleKey, 32);
    const styleKey = ALLOWED_PIECE_STYLES.has(rawStyle) ? rawStyle : 'futuristic-chrome';
    if (!username || !name) {
      res.status(400).json({ ok: false, error: 'Username and piece set name required.' });
      return;
    }
    const player = ensureChessPlayer(username);

    const rawCustom = req.body?.customPieces && typeof req.body.customPieces === 'object' ? req.body.customPieces : {};
    const customPieces: Record<string, string> = {};
    for (const k of PIECE_KEYS) {
      const candidate = (rawCustom as Record<string, unknown>)[k];
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        const valid = validateSafeImageDataUrl(candidate, 180_000);
        if (valid === null) {
          res.status(400).json({ ok: false, error: `Invalid image for piece ${k}. Use PNG, JPEG, or WebP under 180KB.` });
          return;
        }
        if (valid) customPieces[k] = valid;
      }
    }

    const existingId = cleanChessText(req.body?.id, 48);
    const now = Date.now();
    if (existingId) {
      const row = db
        .prepare('SELECT id FROM chess_piece_sets WHERE id = ? AND owner_username = ? LIMIT 1')
        .get(existingId, player.username) as { id: string } | undefined;
      if (row) {
        db.prepare('UPDATE chess_piece_sets SET name = ?, style_key = ?, custom_pieces_json = ?, updated_at = ? WHERE id = ?').run(
          name,
          styleKey,
          JSON.stringify(customPieces),
          now,
          row.id
        );
        res.json({ ok: true, pieceSet: { id: row.id, name, styleKey, customPieces, updatedAt: now } });
        return;
      }
    }

    const id = createId('PCS');
    db.prepare(
      'INSERT INTO chess_piece_sets (id, owner_username, name, style_key, custom_pieces_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, player.username, name, styleKey, JSON.stringify(customPieces), now, now);

    res.json({ ok: true, pieceSet: { id, name, styleKey, customPieces, createdAt: now, updatedAt: now } });
  });

  router.delete('/piece-sets/:id', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const username = cleanChessText(req.query.username, 32);
    const id = cleanChessText(req.params.id, 48);
    if (!username || !id) {
      res.status(400).json({ ok: false, error: 'Piece set ID and username required.' });
      return;
    }
    db.prepare('DELETE FROM chess_piece_sets WHERE id = ? AND lower(owner_username) = lower(?)').run(id, username);
    res.json({ ok: true });
  });

  router.post('/rooms', (req: Request, res: Response) => {
    const username = cleanChessText(req.body?.username, 32);
    if (!username) {
      res.status(400).json({ ok: false, error: 'Username required to create a chess room.' });
      return;
    }
    ensureChessPlayer(username);

    const visibility = req.body?.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
    const initialMs = clampNum(req.body?.initialMs, 30_000, 3_600_000, 300_000);
    const incrementMs = clampNum(req.body?.incrementMs, 0, 60_000, 0);
    const rated = req.body?.rated !== false;
    const pref = req.body?.preferredColor === 'white' || req.body?.preferredColor === 'black'
      ? req.body.preferredColor
      : Math.random() < 0.5
        ? 'white'
        : 'black';

    const matchId = createChessMatchRecord({
      mode: 'ROOM',
      visibility,
      initialMs,
      incrementMs,
      rated,
      whiteUsername: pref === 'white' ? username : null,
      blackUsername: pref === 'black' ? username : null,
      status: 'WAITING',
    });

    const match = serializeMatchForClient(matchId);
    res.json({ ok: true, match });
  });

  router.post('/rooms/:roomCode/join', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const roomCode = cleanChessText(req.params.roomCode, 48);
    const username = cleanChessText(req.body?.username, 32);
    if (!roomCode || !username) {
      res.status(400).json({ ok: false, error: 'Room code and username are required.' });
      return;
    }
    const player = ensureChessPlayer(username);

    const row = db
      .prepare('SELECT * FROM chess_matches WHERE upper(room_code) = upper(?) OR id = ? LIMIT 1')
      .get(roomCode, roomCode) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Chess room not found.' });
      return;
    }

    const white = row.white_username ? String(row.white_username) : null;
    const black = row.black_username ? String(row.black_username) : null;
    const isSeated =
      (white && white.toLowerCase() === player.username.toLowerCase()) ||
      (black && black.toLowerCase() === player.username.toLowerCase());

    if (row.status === 'WAITING' && !isSeated) {
      const cat = classifyTimeControl(Number(row.initial_ms) || 300_000, Number(row.increment_ms) || 0);
      const rating = getPlayerRatingForCategory(player, cat);
      if (!white) {
        db.prepare("UPDATE chess_matches SET white_username = ?, white_rating = ?, status = 'ACTIVE' WHERE id = ?").run(
          player.username,
          rating,
          String(row.id)
        );
      } else if (!black) {
        db.prepare("UPDATE chess_matches SET black_username = ?, black_rating = ?, status = 'ACTIVE' WHERE id = ?").run(
          player.username,
          rating,
          String(row.id)
        );
      } else {
        res.status(409).json({ ok: false, error: 'Room is already full — open it in Spectate mode instead.' });
        return;
      }

      const snap = serializeMatchForClient(String(row.id));
      if (snap) {
        if (snap.whiteUsername) {
          broadcastToUser(String(snap.whiteUsername), { type: 'match:started', match: snap, yourColor: 'w' });
        }
        if (snap.blackUsername) {
          broadcastToUser(String(snap.blackUsername), { type: 'match:started', match: snap, yourColor: 'b' });
        }
        broadcastToRoom(String(row.id), { type: 'match:state', match: snap });
      }
      res.json({ ok: true, match: snap, spectator: false });
      return;
    }

    const snap = serializeMatchForClient(String(row.id));
    res.json({ ok: true, match: snap, spectator: !isSeated });
  });

  router.post('/challenges', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const challenger = cleanChessText(req.body?.challengerUsername, 32);
    const target = cleanChessText(req.body?.targetUsername, 32);
    if (!challenger || !target) {
      res.status(400).json({ ok: false, error: 'Challenger and opponent usernames are required.' });
      return;
    }
    if (challenger.toLowerCase() === target.toLowerCase()) {
      res.status(400).json({ ok: false, error: 'You cannot challenge yourself.' });
      return;
    }
    const challengerPlayer = ensureChessPlayer(challenger);
    const initialMs = clampNum(req.body?.initialMs, 30_000, 3_600_000, 180_000);
    const incrementMs = clampNum(req.body?.incrementMs, 0, 60_000, 2_000);
    const cat = classifyTimeControl(initialMs, incrementMs);
    const rated = req.body?.rated !== false;
    const preferredColor =
      req.body?.preferredColor === 'white' || req.body?.preferredColor === 'black' ? req.body.preferredColor : 'random';

    const id = createId('CHG');
    const createdAt = Date.now();
    db.prepare(
      `INSERT INTO chess_challenges (id, challenger_username, target_username, time_control_category, initial_ms, increment_ms, preferred_color, rated, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
    ).run(id, challengerPlayer.username, target, cat, initialMs, incrementMs, preferredColor, rated ? 1 : 0, createdAt);

    const challenge = {
      id,
      challenger_username: challengerPlayer.username,
      target_username: target,
      time_control_category: cat,
      initial_ms: initialMs,
      increment_ms: incrementMs,
      preferred_color: preferredColor,
      rated: rated ? 1 : 0,
      status: 'PENDING',
      created_at: createdAt,
    };

    broadcastToUser(target, { type: 'challenge:incoming', challenge });
    res.json({ ok: true, challenge });
  });

  router.post('/challenges/:id/respond', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const id = cleanChessText(req.params.id, 48);
    const username = cleanChessText(req.body?.username, 32);
    const accept = Boolean(req.body?.accept);
    const row = db.prepare('SELECT * FROM chess_challenges WHERE id = ? LIMIT 1').get(id) as
      | Record<string, unknown>
      | undefined;

    if (!row || row.status !== 'PENDING') {
      res.status(404).json({ ok: false, error: 'Challenge is no longer pending.' });
      return;
    }
    if (!username || String(row.target_username).toLowerCase() !== username.toLowerCase()) {
      res.status(403).json({ ok: false, error: 'Only the challenged player can respond.' });
      return;
    }

    if (!accept) {
      db.prepare("UPDATE chess_challenges SET status = 'DECLINED' WHERE id = ?").run(id);
      broadcastToUser(String(row.challenger_username), {
        type: 'challenge:declined',
        challengeId: id,
        by: username,
      });
      res.json({ ok: true, accepted: false });
      return;
    }

    const pref = String(row.preferred_color || 'random');
    const challengerWhite = pref === 'white' ? true : pref === 'black' ? false : Math.random() < 0.5;
    const matchId = createChessMatchRecord({
      mode: 'CHALLENGE',
      visibility: 'PUBLIC',
      initialMs: Number(row.initial_ms) || 180_000,
      incrementMs: Number(row.increment_ms) || 2_000,
      rated: Boolean(row.rated),
      whiteUsername: challengerWhite ? String(row.challenger_username) : username,
      blackUsername: challengerWhite ? username : String(row.challenger_username),
      status: 'ACTIVE',
    });

    db.prepare("UPDATE chess_challenges SET status = 'ACCEPTED', match_id = ? WHERE id = ?").run(matchId, id);
    const match = serializeMatchForClient(matchId);
    if (match) {
      broadcastToUser(String(match.whiteUsername), { type: 'match:started', match, yourColor: 'w' });
      broadcastToUser(String(match.blackUsername), { type: 'match:started', match, yourColor: 'b' });
    }
    res.json({ ok: true, accepted: true, match });
  });

  router.post('/matches/record-local', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const username = cleanChessText(req.body?.username, 32) || 'Guest';
    const playerColor = req.body?.playerColor === 'b' ? 'b' : 'w';
    const aiLabel = cleanChessText(req.body?.aiLabel, 32) || 'AI:Stockfish';
    const result =
      req.body?.result === '1-0' || req.body?.result === '0-1' || req.body?.result === '1/2-1/2'
        ? req.body.result
        : '1/2-1/2';
    const reason = cleanChessText(req.body?.resultReason, 80) || 'Game completed';
    const rawMoves = Array.isArray(req.body?.moves) ? req.body.moves : [];

    // Verify SAN sequence strictly with chess.js
    const chess = new Chess();
    const verifiedMoves: Array<Record<string, unknown>> = [];
    for (const item of rawMoves.slice(0, 400)) {
      const san = cleanChessText((item as Record<string, unknown>)?.san, 16);
      if (!san) break;
      try {
        const mv = chess.move(san);
        verifiedMoves.push({
          ply: verifiedMoves.length + 1,
          color: mv.color,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          promotion: mv.promotion || null,
          captured: mv.captured || null,
          flags: mv.flags,
          fenBefore: mv.before,
          fenAfter: mv.after,
        });
      } catch {
        break;
      }
    }

    const whiteUsername = playerColor === 'w' ? username : aiLabel;
    const blackUsername = playerColor === 'b' ? username : aiLabel;
    const winnerUsername = result === '1-0' ? whiteUsername : result === '0-1' ? blackUsername : null;
    const initialMs = clampNum(req.body?.initialMs, 60_000, 3_600_000, 600_000);
    const incrementMs = clampNum(req.body?.incrementMs, 0, 60_000, 0);
    const cat = classifyTimeControl(initialMs, incrementMs);
    const id = createId('CHS');
    const roomCode = `AI-${createId('').slice(0, 6).toUpperCase()}`;
    const now = Date.now();

    let analysisJson: string | null = null;
    if (req.body?.analysis && typeof req.body.analysis === 'object') {
      const serialized = JSON.stringify(req.body.analysis);
      if (serialized.length <= 650_000) analysisJson = serialized;
    }

    db.prepare(
      `INSERT INTO chess_matches (
        id, room_code, mode, visibility, time_control_category, initial_ms, increment_ms, rated,
        status, white_username, black_username, white_rating, black_rating, turn, fen, pgn,
        moves_json, white_clock_ms, black_clock_ms, last_move_at, result, result_reason, winner_username,
        analysis_json, created_at, ended_at
      ) VALUES (?, ?, 'BOT', 'PRIVATE', ?, ?, ?, 0, 'COMPLETED', ?, ?, 1200, 1500, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      roomCode,
      cat,
      initialMs,
      incrementMs,
      whiteUsername,
      blackUsername,
      chess.turn(),
      chess.fen(),
      chess.pgn(),
      JSON.stringify(verifiedMoves),
      initialMs,
      initialMs,
      now,
      result,
      reason,
      winnerUsername,
      analysisJson,
      now,
      now
    );

    const match = serializeMatchForClient(id);
    res.json({ ok: true, match });
  });

  router.get('/matches/:id', (req: Request, res: Response) => {
    const id = cleanChessText(req.params.id, 48);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Match ID required.' });
      return;
    }
    const match = serializeMatchForClient(id);
    if (!match) {
      res.status(404).json({ ok: false, error: 'Match not found.' });
      return;
    }
    res.json({ ok: true, match });
  });

  router.post('/matches/:id/analysis', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const id = cleanChessText(req.params.id, 48);
    if (!id || !req.body?.analysis || typeof req.body.analysis !== 'object') {
      res.status(400).json({ ok: false, error: 'Valid match ID and analysis payload required.' });
      return;
    }
    const serialized = JSON.stringify(req.body.analysis);
    if (serialized.length > 650_000) {
      res.status(400).json({ ok: false, error: 'Analysis payload exceeds limit.' });
      return;
    }
    db.prepare('UPDATE chess_matches SET analysis_json = ? WHERE id = ? OR room_code = ?').run(serialized, id, id);
    res.json({ ok: true });
  });

  router.post('/tournaments', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const name = cleanChessText(req.body?.name, 56);
    const createdBy = cleanChessText(req.body?.username, 32);
    if (!name || !createdBy) {
      res.status(400).json({ ok: false, error: 'Tournament name and creator username are required.' });
      return;
    }
    ensureChessPlayer(createdBy);
    const initialMs = clampNum(req.body?.initialMs, 60_000, 1_800_000, 180_000);
    const incrementMs = clampNum(req.body?.incrementMs, 0, 30_000, 2_000);
    const cat = classifyTimeControl(initialMs, incrementMs);
    const id = createId('TRN');
    const now = Date.now();
    const participants = [createdBy];

    db.prepare(
      `INSERT INTO chess_tournaments (id, name, time_control_category, initial_ms, increment_ms, status, participants_json, matches_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', ?, '[]', ?, ?)`
    ).run(id, name, cat, initialMs, incrementMs, JSON.stringify(participants), createdBy, now);

    res.json({
      ok: true,
      tournament: {
        id,
        name,
        timeControlCategory: cat,
        initialMs,
        incrementMs,
        status: 'OPEN',
        participants,
        matches: [],
        createdBy,
        createdAt: now,
      },
    });
  });

  router.post('/tournaments/:id/join', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const id = cleanChessText(req.params.id, 48);
    const username = cleanChessText(req.body?.username, 32);
    if (!id || !username) {
      res.status(400).json({ ok: false, error: 'Tournament ID and username required.' });
      return;
    }
    const player = ensureChessPlayer(username);
    const row = db.prepare('SELECT * FROM chess_tournaments WHERE id = ? LIMIT 1').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row || row.status !== 'OPEN') {
      res.status(404).json({ ok: false, error: 'Tournament is not open for registration.' });
      return;
    }

    let participants: string[] = [];
    try {
      participants = JSON.parse(String(row.participants_json || '[]'));
    } catch {
      participants = [];
    }

    if (!participants.some((p) => p.toLowerCase() === player.username.toLowerCase())) {
      participants.push(player.username);
      db.prepare('UPDATE chess_tournaments SET participants_json = ? WHERE id = ?').run(
        JSON.stringify(participants),
        id
      );
    }

    res.json({ ok: true, participants });
  });

  router.post('/tournaments/:id/start', (req: Request, res: Response) => {
    const db = ensureChessSchema();
    const id = cleanChessText(req.params.id, 48);
    const row = db.prepare('SELECT * FROM chess_tournaments WHERE id = ? LIMIT 1').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row || row.status !== 'OPEN') {
      res.status(404).json({ ok: false, error: 'Tournament cannot be started.' });
      return;
    }

    let participants: string[] = [];
    try {
      participants = JSON.parse(String(row.participants_json || '[]'));
    } catch {
      participants = [];
    }

    if (participants.length < 2) {
      res.status(400).json({ ok: false, error: 'Need at least 2 players to start tournament pairings.' });
      return;
    }

    // Shuffle participants and create Round 1 live tournament matches
    const shuffled = [...participants].sort(() => Math.random() - 0.5);
    const createdMatches: Array<{ matchId: string; white: string; black: string }> = [];

    for (let i = 0; i + 1 < shuffled.length; i += 2) {
      const white = shuffled[i];
      const black = shuffled[i + 1];
      const matchId = createChessMatchRecord({
        mode: 'TOURNAMENT',
        visibility: 'PUBLIC',
        initialMs: Number(row.initial_ms) || 180_000,
        incrementMs: Number(row.increment_ms) || 2_000,
        rated: true,
        whiteUsername: white,
        blackUsername: black,
        status: 'ACTIVE',
      });
      createdMatches.push({ matchId, white, black });
      const snap = serializeMatchForClient(matchId);
      if (snap) {
        broadcastToUser(white, { type: 'match:started', match: snap, yourColor: 'w' });
        broadcastToUser(black, { type: 'match:started', match: snap, yourColor: 'b' });
      }
    }

    db.prepare("UPDATE chess_tournaments SET status = 'IN_PROGRESS', matches_json = ? WHERE id = ?").run(
      JSON.stringify(createdMatches),
      id
    );

    res.json({ ok: true, matches: createdMatches });
  });

  return router;
}
