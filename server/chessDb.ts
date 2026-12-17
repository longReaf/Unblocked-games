import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { createId, getDb } from './adminDb.ts';

export type TimeControlCategory = 'BULLET' | 'BLITZ' | 'RAPID' | 'CLASSICAL';

export interface ChessPlayerRow {
  username: string;
  display_name: string;
  avatar: string;
  country: string;
  rating_bullet: number;
  rating_blitz: number;
  rating_rapid: number;
  rating_classical: number;
  wins: number;
  losses: number;
  draws: number;
  games_played: number;
  puzzles_solved: number;
  daily_streak: number;
  last_daily_key: string;
  preferences_json: string;
  updated_at: number;
}

let chessSchemaInitialized = false;

export function ensureChessSchema(): DatabaseSync {
  const db = getDb();
  if (chessSchemaInitialized) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS chess_players (
      username TEXT PRIMARY KEY COLLATE NOCASE,
      display_name TEXT NOT NULL,
      avatar TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT 'GLOBAL',
      rating_bullet INTEGER NOT NULL DEFAULT 1200,
      rating_blitz INTEGER NOT NULL DEFAULT 1200,
      rating_rapid INTEGER NOT NULL DEFAULT 1200,
      rating_classical INTEGER NOT NULL DEFAULT 1200,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0,
      games_played INTEGER NOT NULL DEFAULT 0,
      puzzles_solved INTEGER NOT NULL DEFAULT 0,
      daily_streak INTEGER NOT NULL DEFAULT 0,
      last_daily_key TEXT NOT NULL DEFAULT '',
      preferences_json TEXT NOT NULL DEFAULT '{}',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chess_themes (
      id TEXT PRIMARY KEY,
      owner_username TEXT NOT NULL COLLATE NOCASE,
      name TEXT NOT NULL,
      theme_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chess_piece_sets (
      id TEXT PRIMARY KEY,
      owner_username TEXT NOT NULL COLLATE NOCASE,
      name TEXT NOT NULL,
      style_key TEXT NOT NULL,
      custom_pieces_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chess_matches (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL UNIQUE,
      mode TEXT NOT NULL CHECK(mode IN ('MATCHMAKING','ROOM','CHALLENGE','BOT','TOURNAMENT')),
      visibility TEXT NOT NULL DEFAULT 'PUBLIC' CHECK(visibility IN ('PUBLIC','PRIVATE')),
      time_control_category TEXT NOT NULL CHECK(time_control_category IN ('BULLET','BLITZ','RAPID','CLASSICAL')),
      initial_ms INTEGER NOT NULL,
      increment_ms INTEGER NOT NULL,
      rated INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK(status IN ('WAITING','ACTIVE','COMPLETED','ABORTED')),
      white_username TEXT,
      black_username TEXT,
      white_rating INTEGER NOT NULL DEFAULT 1200,
      black_rating INTEGER NOT NULL DEFAULT 1200,
      turn TEXT NOT NULL DEFAULT 'w' CHECK(turn IN ('w','b')),
      fen TEXT NOT NULL,
      pgn TEXT NOT NULL DEFAULT '',
      moves_json TEXT NOT NULL DEFAULT '[]',
      white_clock_ms INTEGER NOT NULL,
      black_clock_ms INTEGER NOT NULL,
      last_move_at INTEGER,
      result TEXT NOT NULL DEFAULT '*',
      result_reason TEXT NOT NULL DEFAULT '',
      winner_username TEXT,
      draw_offer_by TEXT,
      rematch_white INTEGER NOT NULL DEFAULT 0,
      rematch_black INTEGER NOT NULL DEFAULT 0,
      rematch_match_id TEXT,
      analysis_json TEXT,
      created_at INTEGER NOT NULL,
      ended_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS chess_match_chat (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      sender_username TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chess_challenges (
      id TEXT PRIMARY KEY,
      challenger_username TEXT NOT NULL,
      target_username TEXT NOT NULL,
      time_control_category TEXT NOT NULL,
      initial_ms INTEGER NOT NULL,
      increment_ms INTEGER NOT NULL,
      preferred_color TEXT NOT NULL DEFAULT 'random',
      rated INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','DECLINED','EXPIRED')),
      match_id TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chess_tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      time_control_category TEXT NOT NULL,
      initial_ms INTEGER NOT NULL,
      increment_ms INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','COMPLETED')),
      participants_json TEXT NOT NULL DEFAULT '[]',
      matches_json TEXT NOT NULL DEFAULT '[]',
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  // Seed default community Arena tournaments if empty
  const existingTourneys = db.prepare('SELECT COUNT(*) AS c FROM chess_tournaments').get() as { c: number };
  if ((existingTourneys?.c || 0) === 0) {
    const now = Date.now();
    db.prepare(
      `INSERT INTO chess_tournaments (id, name, time_control_category, initial_ms, increment_ms, status, participants_json, matches_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', '[]', '[]', 'ChickenDuck', ?)`
    ).run(createId('TRN'), 'Crimson Blitz Arena (3+2)', 'BLITZ', 180000, 2000, now);

    db.prepare(
      `INSERT INTO chess_tournaments (id, name, time_control_category, initial_ms, increment_ms, status, participants_json, matches_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', '[]', '[]', 'ChickenDuck', ?)`
    ).run(createId('TRN'), 'Chrome Rapid Open (10+0)', 'RAPID', 600000, 0, now - 60000);
  }

  chessSchemaInitialized = true;
  return db;
}

export function cleanChessText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

/**
 * Validates uploaded custom image data URLs strictly:
 * only compact raster PNG, JPEG, or WebP base64 payloads are accepted (no SVG/HTML/JS).
 */
export function validateSafeImageDataUrl(val: unknown, maxChars = 420_000): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.length > maxChars) return null;
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed);
  return match ? trimmed : null;
}

export function ensureChessPlayer(
  username: string,
  opts?: { displayName?: string; avatar?: string; country?: string }
): ChessPlayerRow {
  const db = ensureChessSchema();
  const cleanName = cleanChessText(username, 32);
  if (!cleanName) {
    throw new Error('Valid username required for Chess Arena.');
  }

  const existing = db
    .prepare('SELECT * FROM chess_players WHERE username = ? LIMIT 1')
    .get(cleanName) as ChessPlayerRow | undefined;

  const now = Date.now();
  if (existing) {
    const nextDisplay = opts?.displayName ? cleanChessText(opts.displayName, 40) : existing.display_name;
    const nextAvatar = opts?.avatar ? cleanChessText(opts.avatar, 200_000) : existing.avatar;
    const nextCountry = opts?.country ? cleanChessText(opts.country, 8).toUpperCase() : existing.country;
    db.prepare(
      'UPDATE chess_players SET display_name = ?, avatar = ?, country = ?, updated_at = ? WHERE username = ?'
    ).run(nextDisplay || existing.username, nextAvatar, nextCountry || 'GLOBAL', now, existing.username);

    return db.prepare('SELECT * FROM chess_players WHERE username = ? LIMIT 1').get(existing.username) as unknown as ChessPlayerRow;
  }

  const displayName = cleanChessText(opts?.displayName, 40) || cleanName;
  const avatar = cleanChessText(opts?.avatar, 200_000) || '';
  const country = cleanChessText(opts?.country, 8).toUpperCase() || 'GLOBAL';

  db.prepare(
    `INSERT INTO chess_players (
      username, display_name, avatar, country,
      rating_bullet, rating_blitz, rating_rapid, rating_classical,
      wins, losses, draws, games_played, puzzles_solved, daily_streak, last_daily_key,
      preferences_json, updated_at
    ) VALUES (?, ?, ?, ?, 1200, 1200, 1200, 1200, 0, 0, 0, 0, 0, 0, '', '{}', ?)`
  ).run(cleanName, displayName, avatar, country, now);

  return db.prepare('SELECT * FROM chess_players WHERE username = ? LIMIT 1').get(cleanName) as unknown as ChessPlayerRow;
}

export function getRatingColumn(cat: TimeControlCategory): 'rating_bullet' | 'rating_blitz' | 'rating_rapid' | 'rating_classical' {
  if (cat === 'BULLET') return 'rating_bullet';
  if (cat === 'BLITZ') return 'rating_blitz';
  if (cat === 'RAPID') return 'rating_rapid';
  return 'rating_classical';
}

export function getPlayerRatingForCategory(player: ChessPlayerRow, cat: TimeControlCategory): number {
  const col = getRatingColumn(cat);
  return Number(player[col]) || 1200;
}

export function calculateEloDelta(ratingA: number, ratingB: number, scoreA: number, k = 32): number {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  return Math.round(k * (scoreA - expectedA));
}

export function makeRoomCode(): string {
  return `CD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function classifyTimeControl(initialMs: number, incrementMs: number): TimeControlCategory {
  const estimatedSeconds = initialMs / 1000 + (incrementMs / 1000) * 40;
  if (estimatedSeconds < 180) return 'BULLET';
  if (estimatedSeconds < 600) return 'BLITZ';
  if (estimatedSeconds < 1500) return 'RAPID';
  return 'CLASSICAL';
}
