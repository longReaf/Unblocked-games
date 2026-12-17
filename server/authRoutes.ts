import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  createId,
  expireTemporaryActions,
  getDb,
  getPersistentSecret,
  getSetting,
  hashStaffPassword,
  incrementDailyMetric,
  logSecurityEvent,
  verifyStaffPassword,
  type GlobalSettings,
  type StaffRank,
} from './adminDb.ts';

export const USER_SESSION_COOKIE = 'cd_session';
export const ADMIN_SESSION_COOKIE = 'cd_admin_session';
const USER_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const LOGIN_WINDOW_MS = 60_000;
const AUTH_MAX_ATTEMPTS = 30;

const authAttemptsByIp = new Map<string, number[]>();

interface UserTokenPayload {
  scope: 'user';
  userId: string;
  username: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface UserRow {
  id: string;
  username: string;
  email: string;
  password_salt: string;
  password_hash: string;
  display_name: string;
  bio: string;
  avatar: string;
  favorites_json: string;
  recent_json: string;
  role: string;
  status: string;
  muted_until: number | null;
  suspended_until: number | null;
  warnings_count: number;
  games_played: number;
  last_active_at: number;
  created_at: number;
  is_online: number;
}

export interface VerifiedUserContext {
  user: UserRow;
  token: string;
  jti: string;
  expiresAt: number;
  viaCookie: boolean;
}

function isAuthRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (authAttemptsByIp.get(ip) ?? []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  if (recent.length >= AUTH_MAX_ATTEMPTS) {
    authAttemptsByIp.set(ip, recent);
    return true;
  }
  recent.push(now);
  authAttemptsByIp.set(ip, recent);
  return false;
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_-]{3,24}$/.test(username);
}

export function isValidEmail(email: string): boolean {
  if (!email || email.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function sanitizeStringList(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function parseJsonStringList(raw: string): string[] {
  try {
    return sanitizeStringList(JSON.parse(raw || '[]'), 200, 80);
  } catch {
    return [];
  }
}

export function sanitizeAvatarValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160_000) return '';
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('./src/assets/') ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed;
  }
  return '';
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || proto === 'https';
}

export function setHttpOnlyCookie(
  req: Request,
  res: Response,
  name: string,
  value: string,
  maxAgeSeconds: number
): void {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isHttpsRequest(req)) {
    attrs.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

export function clearHttpOnlyCookie(req: Request, res: Response, name: string): void {
  const attrs = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    attrs.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

export function isCsrfProtectedRequest(req: Request): boolean {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return true;
  }
  const xhr = String(req.headers['x-requested-with'] || '');
  if (xhr === 'ChickenDuck' || xhr === 'XMLHttpRequest') {
    return true;
  }
  const host = String(req.headers.host || '').toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  const referer = String(req.headers.referer || '').toLowerCase();
  if (referer && host) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (refHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function getAuthSecret(): string {
  const db = getDb();
  return getPersistentSecret(db, 'auth_session_secret', process.env.AUTH_SESSION_SECRET);
}

function signUserToken(payload: UserTokenPayload): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', getAuthSecret()).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function createUserSession(userId: string, username: string): { token: string; expiresAt: number; jti: string } {
  const db = getDb();
  const now = Date.now();
  const expiresAt = now + USER_TOKEN_TTL_MS;
  const jti = crypto.randomBytes(16).toString('hex');
  const payload: UserTokenPayload = {
    scope: 'user',
    userId,
    username,
    iat: now,
    exp: expiresAt,
    jti,
  };
  db.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').run(now);
  db.prepare(
    'INSERT INTO user_sessions (jti, user_id, username, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(jti, userId, username, now, expiresAt);

  return { token: signUserToken(payload), expiresAt, jti };
}

function verifyUserTokenString(rawToken: string): UserTokenPayload | null {
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = rawToken.slice(0, dotIdx);
  const sigB64 = rawToken.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', getAuthSecret()).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as UserTokenPayload;
    if (
      !decoded ||
      decoded.scope !== 'user' ||
      typeof decoded.userId !== 'string' ||
      typeof decoded.jti !== 'string' ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now()
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function resolveUserFromRequest(req: Request): VerifiedUserContext | null {
  let rawToken = '';
  let viaCookie = false;

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[USER_SESSION_COOKIE]) {
      rawToken = cookies[USER_SESSION_COOKIE];
      viaCookie = true;
    }
  }

  if (!rawToken) return null;
  const payload = verifyUserTokenString(rawToken);
  if (!payload) return null;

  const db = getDb();
  const now = Date.now();
  const sessionRow = db
    .prepare('SELECT jti, expires_at FROM user_sessions WHERE jti = ? AND expires_at > ? LIMIT 1')
    .get(payload.jti, now) as { jti: string; expires_at: number } | undefined;

  if (!sessionRow) return null;

  const user = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(payload.userId) as UserRow | undefined;
  if (!user) return null;

  return {
    user,
    token: rawToken,
    jti: payload.jti,
    expiresAt: sessionRow.expires_at,
    viaCookie,
  };
}

export function buildUserStatusPayload(user: UserRow) {
  const db = getDb();
  const activeBan = db
    .prepare(
      'SELECT id, ban_type, reason, moderator_username, created_at, expires_at FROM bans WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1'
    )
    .get(user.id) as
    | {
        id: string;
        ban_type: string;
        reason: string;
        moderator_username: string;
        created_at: number;
        expires_at: number | null;
      }
    | undefined;

  const latestAppeal = db
    .prepare(
      'SELECT id, ban_id, status, review_note, created_at, reviewed_at FROM ban_appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 1'
    )
    .get(user.id) as Record<string, unknown> | undefined;

  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    role: user.role,
    status: user.status,
    mutedUntil: user.muted_until,
    suspendedUntil: user.suspended_until,
    warningsCount: user.warnings_count,
    activeBan: activeBan || null,
    latestAppeal: latestAppeal || null,
  };
}

function serializePublicUser(user: UserRow) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.display_name || user.username,
    bio: user.bio || '',
    avatar: user.avatar || '',
    favorites: parseJsonStringList(user.favorites_json),
    recent: parseJsonStringList(user.recent_json),
    role: user.role,
    status: user.status,
    gamesPlayed: user.games_played || 0,
    createdAt: user.created_at,
  };
}

function requireUserAuth(req: Request, res: Response, next: NextFunction): void {
  const ctx = resolveUserFromRequest(req);
  if (!ctx) {
    res.status(401).json({ ok: false, error: 'Authentication required. Please sign in again.' });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD' && ctx.viaCookie && !isCsrfProtectedRequest(req)) {
    res.status(403).json({ ok: false, error: 'Security verification failed. Please refresh and try again.' });
    return;
  }
  res.locals.userCtx = ctx;
  next();
}

export function createAuthRouter(): express.Router {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Restore user session without generating 401 console errors for guests
  router.get('/auth/session', (req, res) => {
    const db = getDb();
    expireTemporaryActions(db);
    const ctx = resolveUserFromRequest(req);
    if (!ctx) {
      res.json({ ok: true, authenticated: false, user: null, userStatus: null });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE users SET last_active_at = ?, is_online = 1 WHERE id = ?').run(now, ctx.user.id);

    // Refresh cookie lifetime gently if over half expired
    const remainingMs = ctx.expiresAt - now;
    if (remainingMs < USER_TOKEN_TTL_MS / 2) {
      const nextExpires = now + USER_TOKEN_TTL_MS;
      db.prepare('UPDATE user_sessions SET expires_at = ? WHERE jti = ?').run(nextExpires, ctx.jti);
      const refreshedToken = signUserToken({
        scope: 'user',
        userId: ctx.user.id,
        username: ctx.user.username,
        iat: now,
        exp: nextExpires,
        jti: ctx.jti,
      });
      setHttpOnlyCookie(req, res, USER_SESSION_COOKIE, refreshedToken, USER_TOKEN_TTL_MS / 1000);
      res.json({
        ok: true,
        authenticated: true,
        token: refreshedToken,
        user: serializePublicUser(ctx.user),
        userStatus: buildUserStatusPayload(ctx.user),
      });
      return;
    }

    res.json({
      ok: true,
      authenticated: true,
      token: ctx.token,
      user: serializePublicUser(ctx.user),
      userStatus: buildUserStatusPayload(ctx.user),
    });
  });

  router.post('/auth/signup', (req, res) => {
    if (!isCsrfProtectedRequest(req)) {
      res.status(403).json({ ok: false, error: 'Security verification failed. Please reload the page.' });
      return;
    }

    const ip = req.ip || 'unknown';
    if (isAuthRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many signup attempts. Please wait a minute and try again.' });
      return;
    }

    const db = getDb();
    expireTemporaryActions(db);
    const settings = getSetting<GlobalSettings>(db, 'globalSettings', {
      registrationOpen: true,
      guestPlayAllowed: true,
      chatEnabled: true,
      reportsEnabled: true,
      allowBanAppeals: true,
    });

    if (!settings.registrationOpen) {
      res.status(403).json({ ok: false, error: 'New account registration is currently closed by the server Owner.' });
      return;
    }

    const username = cleanStr(req.body?.username, 24);
    const emailRaw = cleanStr(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : undefined;
    const displayName = cleanStr(req.body?.displayName, 30) || username;
    const bio = cleanStr(req.body?.bio, 140);
    const avatar = sanitizeAvatarValue(req.body?.avatar);
    const favorites = sanitizeStringList(req.body?.favorites, 200, 80);
    const recent = sanitizeStringList(req.body?.recent, 30, 80);

    if (!isValidUsername(username)) {
      res.status(400).json({
        ok: false,
        error: 'Username must be 3–24 characters using letters, numbers, underscores (_), or hyphens (-).',
      });
      return;
    }

    if (!isValidEmail(emailRaw)) {
      res.status(400).json({
        ok: false,
        error: 'Please enter a valid email address (for example: name@example.com).',
      });
      return;
    }

    if (password.length < 6 || password.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'Password must be at least 6 characters long.',
      });
      return;
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      res.status(400).json({ ok: false, error: 'Passwords do not match.' });
      return;
    }

    const existingUsername = db
      .prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE LIMIT 1')
      .get(username) as { id: string } | undefined;
    if (existingUsername) {
      res.status(409).json({
        ok: false,
        error: 'That username is already taken. Log in instead or choose another username.',
      });
      return;
    }

    const existingEmail = db
      .prepare("SELECT id FROM users WHERE email != '' AND email = ? COLLATE NOCASE LIMIT 1")
      .get(emailRaw) as { id: string } | undefined;
    if (existingEmail) {
      res.status(409).json({
        ok: false,
        error: 'An account with that email address already exists. Try logging in instead.',
      });
      return;
    }

    const now = Date.now();
    const id = createId('USR');
    const { salt, hash } = hashStaffPassword(password);

    const staffMatch = db
      .prepare('SELECT rank FROM staff_accounts WHERE username = ? AND is_active = 1 LIMIT 1')
      .get(username) as { rank: StaffRank } | undefined;
    const role = staffMatch ? staffMatch.rank : 'USER';

    db.prepare(
      `INSERT INTO users (
        id, username, email, password_salt, password_hash,
        display_name, bio, avatar, favorites_json, recent_json,
        role, status, last_active_at, created_at, is_online
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, 1)`
    ).run(
      id,
      username,
      emailRaw,
      salt,
      hash,
      displayName,
      bio,
      avatar,
      JSON.stringify(favorites),
      JSON.stringify(recent),
      role,
      now,
      now
    );

    incrementDailyMetric(db, 'new_users', 1);
    logSecurityEvent(db, {
      actorUsername: username,
      actorRank: role,
      action: 'USER_SIGNUP',
      targetType: 'USER',
      targetRef: username,
      details: `Registered with email ${emailRaw}`,
      ip,
    });

    const userRow = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(id) as unknown as UserRow;
    const session = createUserSession(userRow.id, userRow.username);
    setHttpOnlyCookie(req, res, USER_SESSION_COOKIE, session.token, USER_TOKEN_TTL_MS / 1000);

    res.status(201).json({
      ok: true,
      token: session.token,
      user: serializePublicUser(userRow),
      userStatus: buildUserStatusPayload(userRow),
    });
  });

  router.post('/auth/login', (req, res) => {
    if (!isCsrfProtectedRequest(req)) {
      res.status(403).json({ ok: false, error: 'Security verification failed. Please reload the page.' });
      return;
    }

    const ip = req.ip || 'unknown';
    if (isAuthRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many login attempts. Wait a minute and try again.' });
      return;
    }

    const identifier = cleanStr(req.body?.identifier ?? req.body?.username ?? req.body?.email, 120);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ ok: false, error: 'Please enter both your username or email and your password.' });
      return;
    }

    const db = getDb();
    expireTemporaryActions(db);

    const lookupEmail = identifier.includes('@') ? identifier.toLowerCase() : '';
    const userRow = db
      .prepare(
        `SELECT * FROM users
         WHERE username = ? COLLATE NOCASE
            OR (? != '' AND email != '' AND email = ? COLLATE NOCASE)
         LIMIT 1`
      )
      .get(identifier, lookupEmail, lookupEmail) as UserRow | undefined;

    if (!userRow) {
      logSecurityEvent(db, {
        actorUsername: identifier,
        actorRank: 'NONE',
        action: 'USER_LOGIN_FAILED',
        targetType: 'AUTH',
        targetRef: identifier,
        details: 'Unknown username or email',
        ip,
      });
      res.status(401).json({ ok: false, error: 'No account found with that username or email address.' });
      return;
    }

    if (!userRow.password_salt || !userRow.password_hash) {
      res.status(401).json({
        ok: false,
        error: 'This account has no password set yet. Please create a new account with an email and password.',
      });
      return;
    }

    if (!verifyStaffPassword(password, userRow.password_salt, userRow.password_hash)) {
      logSecurityEvent(db, {
        actorUsername: userRow.username,
        actorRank: userRow.role,
        action: 'USER_LOGIN_FAILED',
        targetType: 'AUTH',
        targetRef: userRow.username,
        details: 'Incorrect password submitted',
        ip,
      });
      res.status(401).json({ ok: false, error: 'Incorrect password. Please check your password and try again.' });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE users SET last_active_at = ?, is_online = 1 WHERE id = ?').run(now, userRow.id);
    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(userRow.id) as unknown as UserRow;

    const session = createUserSession(updatedUser.id, updatedUser.username);
    setHttpOnlyCookie(req, res, USER_SESSION_COOKIE, session.token, USER_TOKEN_TTL_MS / 1000);

    res.json({
      ok: true,
      token: session.token,
      user: serializePublicUser(updatedUser),
      userStatus: buildUserStatusPayload(updatedUser),
    });
  });

  router.post('/auth/logout', (req, res) => {
    if (!isCsrfProtectedRequest(req)) {
      res.status(403).json({ ok: false, error: 'Security verification failed.' });
      return;
    }
    const ctx = resolveUserFromRequest(req);
    const db = getDb();
    if (ctx) {
      db.prepare('DELETE FROM user_sessions WHERE jti = ?').run(ctx.jti);
      db.prepare('UPDATE users SET is_online = 0 WHERE id = ?').run(ctx.user.id);
    }
    clearHttpOnlyCookie(req, res, USER_SESSION_COOKIE);
    res.json({ ok: true });
  });

  router.put('/auth/profile', requireUserAuth, (req, res) => {
    const ctx = res.locals.userCtx as VerifiedUserContext;
    const db = getDb();
    const current = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(ctx.user.id) as UserRow | undefined;
    if (!current) {
      res.status(404).json({ ok: false, error: 'Account not found.' });
      return;
    }

    let nextDisplayName = current.display_name || current.username;
    if (typeof req.body?.displayName === 'string') {
      const cleaned = cleanStr(req.body.displayName, 30);
      if (req.body.displayName.trim().length > 30) {
        res.status(400).json({ ok: false, error: 'Display name must be 30 characters or fewer.' });
        return;
      }
      nextDisplayName = cleaned || current.username;
    }

    let nextBio = current.bio || '';
    if (typeof req.body?.bio === 'string') {
      nextBio = cleanStr(req.body.bio, 140);
    }

    let nextAvatar = current.avatar || '';
    if (req.body?.avatar !== undefined) {
      nextAvatar = req.body.avatar === '' ? '' : sanitizeAvatarValue(req.body.avatar) || current.avatar;
    }

    let nextEmail = current.email || '';
    if (typeof req.body?.email === 'string' && req.body.email.trim() !== '') {
      const candidateEmail = req.body.email.trim().toLowerCase();
      if (!isValidEmail(candidateEmail)) {
        res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
        return;
      }
      const dup = db
        .prepare("SELECT id FROM users WHERE email != '' AND email = ? COLLATE NOCASE AND id != ? LIMIT 1")
        .get(candidateEmail, current.id) as { id: string } | undefined;
      if (dup) {
        res.status(409).json({ ok: false, error: 'That email address is already linked to another account.' });
        return;
      }
      nextEmail = candidateEmail;
    }

    let nextFavJson = current.favorites_json || '[]';
    if (req.body?.favorites !== undefined) {
      nextFavJson = JSON.stringify(sanitizeStringList(req.body.favorites, 200, 80));
    }

    let nextRecentJson = current.recent_json || '[]';
    if (req.body?.recent !== undefined) {
      nextRecentJson = JSON.stringify(sanitizeStringList(req.body.recent, 30, 80));
    }

    db.prepare(
      `UPDATE users
       SET display_name = ?, bio = ?, avatar = ?, email = ?, favorites_json = ?, recent_json = ?, last_active_at = ?, is_online = 1
       WHERE id = ?`
    ).run(
      nextDisplayName,
      nextBio,
      nextAvatar,
      nextEmail,
      nextFavJson,
      nextRecentJson,
      Date.now(),
      current.id
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(current.id) as unknown as UserRow;
    res.json({
      ok: true,
      user: serializePublicUser(updated),
      userStatus: buildUserStatusPayload(updated),
    });
  });

  router.get('/auth/players', requireUserAuth, (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT id, username, display_name, avatar, bio, games_played, is_online, last_active_at
         FROM users
         WHERE status != 'BANNED'
         ORDER BY is_online DESC, last_active_at DESC
         LIMIT 100`
      )
      .all() as Array<{
      id: string;
      username: string;
      display_name: string;
      avatar: string;
      bio: string;
      games_played: number;
      is_online: number;
      last_active_at: number;
    }>;

    res.json({
      ok: true,
      players: rows.map((r) => ({
        id: r.id,
        username: r.username,
        displayName: r.display_name || r.username,
        avatar: r.avatar || '',
        bio: r.bio || '',
        gamesPlayed: r.games_played || 0,
        isOnline: r.is_online === 1,
        lastActiveAt: r.last_active_at,
      })),
    });
  });

  return router;
}
