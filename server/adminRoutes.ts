import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_HEAD_ADMIN_PERMISSIONS,
  OWNER_PERMISSIONS,
  createId,
  dayKeyFor,
  expireTemporaryActions,
  getDb,
  getSetting,
  hashStaffPassword,
  incrementDailyMetric,
  logSecurityEvent,
  logStaffActivity,
  pushStaffNotification,
  rankWeight,
  resolveEffectivePermissions,
  setSetting,
  verifyStaffPassword,
  type DashboardConfig,
  type GlobalSettings,
  type MaintenanceConfig,
  type StaffPermissions,
  type StaffRank,
} from './adminDb.ts';

// Server-only salted scrypt verifier for the Owner access code (never sent to client).
const OWNER_CODE_SALT = '0b0caaf71727fe36a5fabb279fea1236';
const OWNER_CODE_HASH =
  'e0c4aec6ec25ac02c553821fd57ee0010e01c1e9ac2d1a000e3e1d0896c8e029a1ea54647eb7c74712a4465369d3eff29b4a591209aa30d61895794ac4c3b2ba';

const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_TOKEN_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const revokedAdminTokenIds = new Set<string>();

interface AdminTokenPayload {
  scope: 'admin';
  staffId: string;
  rank: StaffRank;
  username: string;
  iat: number;
  exp: number;
  jti: string;
}

interface VerifiedAdminContext {
  staffId: string;
  username: string;
  displayName: string;
  rank: StaffRank;
  permissions: StaffPermissions;
  jti: string;
  expiresAt: number;
}

const loginAttemptsByIp = new Map<string, number[]>();
const LOGIN_WINDOW_MS = 60_000;
const LOGIN_MAX_ATTEMPTS = 20;

function isLoginRateLimited(ip: string): boolean {
  const now = Date.now();
  const list = (loginAttemptsByIp.get(ip) ?? []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  if (list.length >= LOGIN_MAX_ATTEMPTS) {
    loginAttemptsByIp.set(ip, list);
    return true;
  }
  list.push(now);
  loginAttemptsByIp.set(ip, list);
  return false;
}

function verifyOwnerCode(candidate: string): boolean {
  if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 128) {
    return false;
  }
  const configured = process.env.OWNER_ACCESS_CODE;
  if (configured && configured.length > 0) {
    const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
    const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
    return crypto.timingSafeEqual(a, b);
  }
  const derived = crypto.scryptSync(candidate, OWNER_CODE_SALT, 64);
  const expected = Buffer.from(OWNER_CODE_HASH, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function issueAdminToken(staffId: string, rank: StaffRank, username: string): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + ADMIN_TOKEN_TTL_MS;
  const payload: AdminTokenPayload = {
    scope: 'admin',
    staffId,
    rank,
    username,
    iat: now,
    exp: expiresAt,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(payloadB64).digest('base64url');
  return { token: `${payloadB64}.${sigB64}`, expiresAt };
}

function parseAdminToken(authHeader: string | undefined): AdminTokenPayload | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (
      !decoded ||
      decoded.scope !== 'admin' ||
      typeof decoded.staffId !== 'string' ||
      typeof decoded.exp !== 'number' ||
      typeof decoded.jti !== 'string' ||
      decoded.exp <= Date.now() ||
      revokedAdminTokenIds.has(decoded.jti)
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function resolveAdminFromHeader(authHeader: string | undefined): VerifiedAdminContext | null {
  const payload = parseAdminToken(authHeader);
  if (!payload) return null;

  const db = getDb();
  const staffRow = db
    .prepare(
      'SELECT id, username, display_name, rank, permissions_json, is_active FROM staff_accounts WHERE id = ? LIMIT 1'
    )
    .get(payload.staffId) as
    | {
        id: string;
        username: string;
        display_name: string;
        rank: StaffRank;
        permissions_json: string;
        is_active: number;
      }
    | undefined;

  if (!staffRow || staffRow.is_active !== 1) {
    return null;
  }

  const dashCfg = getSetting<DashboardConfig>(db, 'dashboardConfig', {
    showTrafficChart: true,
    showTopGamesChart: true,
    showStaffActivity: true,
    showRecentLogs: true,
    layoutDensity: 'comfortable',
    rankFeatures: {
      HEAD_ADMIN: { analytics: true, announcements: true, serverHealth: true, staffActivity: true },
      ADMIN: { analytics: true, announcements: false, serverHealth: true },
    },
  });

  return {
    staffId: staffRow.id,
    username: staffRow.username,
    displayName: staffRow.display_name,
    rank: staffRow.rank,
    permissions: resolveEffectivePermissions(staffRow.rank, staffRow.permissions_json, dashCfg),
    jti: payload.jti,
    expiresAt: payload.exp,
  };
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const ctx = resolveAdminFromHeader(req.headers.authorization);
  if (!ctx) {
    res.status(401).json({ ok: false, error: 'Staff authentication required or access revoked.' });
    return;
  }
  res.locals.admin = ctx;
  next();
}

function getAdmin(res: Response): VerifiedAdminContext {
  return res.locals.admin as VerifiedAdminContext;
}

function getDashConfig(): DashboardConfig {
  const db = getDb();
  return getSetting<DashboardConfig>(db, 'dashboardConfig', {
    showTrafficChart: true,
    showTopGamesChart: true,
    showStaffActivity: true,
    showRecentLogs: true,
    layoutDensity: 'comfortable',
    rankFeatures: {
      HEAD_ADMIN: { analytics: true, announcements: true, serverHealth: true, staffActivity: true },
      ADMIN: { analytics: true, announcements: false, serverHealth: true },
    },
  });
}

function getGlobalSettings(): GlobalSettings {
  const db = getDb();
  return getSetting<GlobalSettings>(db, 'globalSettings', {
    registrationOpen: true,
    guestPlayAllowed: true,
    chatEnabled: true,
    reportsEnabled: true,
    allowBanAppeals: true,
  });
}

function getMaintenance(): MaintenanceConfig {
  const db = getDb();
  return getSetting<MaintenanceConfig>(db, 'maintenanceMode', {
    enabled: false,
    message: 'Scheduled server maintenance is currently underway. Normal gameplay will resume shortly.',
  });
}

function markIdleUsersOffline(): void {
  const db = getDb();
  const cutoff = Date.now() - 95_000;
  db.prepare('UPDATE users SET is_online = 0 WHERE is_online = 1 AND last_active_at < ?').run(cutoff);
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function createAdminRouter(): express.Router {
  const router = express.Router();

  // Disable caching on all API routes
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // =========================================================
  // PUBLIC SITE INTEGRATION ROUTES (/api/site/*)
  // =========================================================

  router.get('/site/state', (req, res) => {
    const db = getDb();
    expireTemporaryActions(db);
    markIdleUsersOffline();

    if (req.query.trackVisit === '1') {
      incrementDailyMetric(db, 'visits', 1);
    }

    const maintenanceMode = getMaintenance();
    const globalSettings = getGlobalSettings();

    const announcements = db
      .prepare(
        `SELECT id, title, body, severity, pinned, author_username, author_rank, created_at
         FROM announcements
         WHERE is_active = 1
         ORDER BY pinned DESC, created_at DESC
         LIMIT 8`
      )
      .all();

    const disabledRows = db.prepare('SELECT game_id, removed_reason FROM game_stats WHERE is_disabled = 1').all() as Array<{
      game_id: string;
      removed_reason: string | null;
    }>;

    const username = cleanStr(req.query.username, 32);
    let userStatus: Record<string, unknown> | null = null;

    if (username) {
      const u = db
        .prepare(
          'SELECT id, username, display_name, role, status, muted_until, suspended_until, warnings_count FROM users WHERE username = ? LIMIT 1'
        )
        .get(username) as
        | {
            id: string;
            username: string;
            display_name: string;
            role: string;
            status: string;
            muted_until: number | null;
            suspended_until: number | null;
            warnings_count: number;
          }
        | undefined;

      if (u) {
        const activeBan = db
          .prepare(
            'SELECT id, ban_type, reason, moderator_username, created_at, expires_at FROM bans WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1'
          )
          .get(u.id) as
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
          .get(u.id) as Record<string, unknown> | undefined;

        userStatus = {
          id: u.id,
          username: u.username,
          displayName: u.display_name,
          role: u.role,
          status: u.status,
          mutedUntil: u.muted_until,
          suspendedUntil: u.suspended_until,
          warningsCount: u.warnings_count,
          activeBan: activeBan || null,
          latestAppeal: latestAppeal || null,
        };
      }
    }

    const adminCtx = resolveAdminFromHeader(req.headers.authorization);

    res.json({
      ok: true,
      maintenanceMode,
      globalSettings,
      announcements,
      disabledGameIds: disabledRows.map((r) => r.game_id),
      userStatus,
      isStaffBypass: Boolean(adminCtx),
    });
  });

  router.post('/site/heartbeat', (req, res) => {
    const db = getDb();
    markIdleUsersOffline();
    const username = cleanStr(req.body?.username, 32);
    if (username) {
      db.prepare('UPDATE users SET last_active_at = ?, is_online = 1 WHERE username = ?').run(Date.now(), username);
    }
    res.json({ ok: true });
  });

  router.post('/site/users/sync', (req, res) => {
    const db = getDb();
    expireTemporaryActions(db);

    const username = cleanStr(req.body?.username, 32);
    if (!username || username.length < 3) {
      res.status(400).json({ ok: false, error: 'Valid username is required.' });
      return;
    }

    const displayName = cleanStr(req.body?.displayName, 40) || username;
    const bio = cleanStr(req.body?.bio, 160);
    const avatar = cleanStr(req.body?.avatar, 160000);
    const mode = req.body?.mode === 'signup' ? 'signup' : 'sync';
    const now = Date.now();

    const existing = db.prepare('SELECT id, role, status, muted_until, suspended_until, warnings_count FROM users WHERE username = ? LIMIT 1').get(
      username
    ) as
      | {
          id: string;
          role: string;
          status: string;
          muted_until: number | null;
          suspended_until: number | null;
          warnings_count: number;
        }
      | undefined;

    const settings = getGlobalSettings();

    if (!existing) {
      if (mode === 'signup' && !settings.registrationOpen) {
        res.status(403).json({
          ok: false,
          error: 'New account registration is currently closed by the server Owner.',
        });
        return;
      }

      const id = createId('USR');
      const staffMatch = db.prepare('SELECT rank FROM staff_accounts WHERE username = ? AND is_active = 1 LIMIT 1').get(username) as
        | { rank: StaffRank }
        | undefined;
      const initialRole = staffMatch ? staffMatch.rank : 'USER';

      db.prepare(
        `INSERT INTO users (id, username, display_name, bio, avatar, role, status, last_active_at, created_at, is_online)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, 1)`
      ).run(id, username, displayName, bio, avatar, initialRole, now, now);

      incrementDailyMetric(db, 'new_users', 1);

      res.json({
        ok: true,
        user: {
          id,
          username,
          displayName,
          role: initialRole,
          status: 'ACTIVE',
          mutedUntil: null,
          suspendedUntil: null,
          warningsCount: 0,
          activeBan: null,
        },
      });
      return;
    }

    db.prepare(
      `UPDATE users
       SET display_name = ?, bio = ?, avatar = ?, last_active_at = ?, is_online = 1
       WHERE id = ?`
    ).run(displayName, bio, avatar, now, existing.id);

    const activeBan = db
      .prepare('SELECT id, ban_type, reason, moderator_username, created_at, expires_at FROM bans WHERE user_id = ? AND is_active = 1 LIMIT 1')
      .get(existing.id);

    res.json({
      ok: true,
      user: {
        id: existing.id,
        username,
        displayName,
        role: existing.role,
        status: existing.status,
        mutedUntil: existing.muted_until,
        suspendedUntil: existing.suspended_until,
        warningsCount: existing.warnings_count,
        activeBan: activeBan || null,
      },
    });
  });

  router.post('/site/game-launch', (req, res) => {
    const db = getDb();
    expireTemporaryActions(db);

    const gameId = cleanStr(req.body?.gameId, 64);
    const title = cleanStr(req.body?.title, 80) || gameId;
    const username = cleanStr(req.body?.username, 32);

    if (!gameId) {
      res.status(400).json({ ok: false, error: 'Game ID is required.' });
      return;
    }

    const adminCtx = resolveAdminFromHeader(req.headers.authorization);
    const maintenance = getMaintenance();
    if (maintenance.enabled && !adminCtx) {
      res.status(503).json({ ok: false, error: maintenance.message || 'Server is in maintenance mode.' });
      return;
    }

    const settings = getGlobalSettings();
    if (!username && !settings.guestPlayAllowed && !adminCtx) {
      res.status(403).json({ ok: false, error: 'Guest play is disabled. Please sign in to play.' });
      return;
    }

    if (username) {
      const user = db.prepare('SELECT id, status, suspended_until FROM users WHERE username = ? LIMIT 1').get(username) as
        | { id: string; status: string; suspended_until: number | null }
        | undefined;
      if (user && (user.status === 'BANNED' || user.status === 'SUSPENDED')) {
        res.status(403).json({ ok: false, error: `Account is currently ${user.status.toLowerCase()}.` });
        return;
      }
      if (user) {
        db.prepare('UPDATE users SET games_played = games_played + 1, last_active_at = ?, is_online = 1 WHERE id = ?').run(
          Date.now(),
          user.id
        );
      }
    }

    const gameRow = db.prepare('SELECT is_disabled, removed_reason FROM game_stats WHERE game_id = ?').get(gameId) as
      | { is_disabled: number; removed_reason: string | null }
      | undefined;

    if (gameRow && gameRow.is_disabled === 1) {
      res.status(403).json({
        ok: false,
        error: gameRow.removed_reason || 'This game has been disabled by administration.',
      });
      return;
    }

    const now = Date.now();
    db.prepare(
      `INSERT INTO game_stats (game_id, title, plays, is_disabled, updated_at)
       VALUES (?, ?, 1, 0, ?)
       ON CONFLICT(game_id) DO UPDATE SET plays = plays + 1, title = excluded.title, updated_at = excluded.updated_at`
    ).run(gameId, title, now);

    incrementDailyMetric(db, 'game_launches', 1);
    res.json({ ok: true });
  });

  router.post('/site/reports', (req, res) => {
    const db = getDb();
    const settings = getGlobalSettings();
    if (!settings.reportsEnabled) {
      res.status(403).json({ ok: false, error: 'Report submissions are currently paused by the Owner.' });
      return;
    }

    const reporterUsername = cleanStr(req.body?.reporterUsername, 32) || 'Guest';
    const targetTypeRaw = cleanStr(req.body?.targetType, 16).toUpperCase();
    const targetType = ['USER', 'GAME', 'CHAT', 'OTHER'].includes(targetTypeRaw) ? targetTypeRaw : 'OTHER';
    const targetRef = cleanStr(req.body?.targetRef, 80);
    const reason = cleanStr(req.body?.reason, 120);
    const details = cleanStr(req.body?.details, 500);

    if (!targetRef || !reason) {
      res.status(400).json({ ok: false, error: 'Target and reason are required.' });
      return;
    }

    const id = createId('RPT');
    const now = Date.now();
    db.prepare(
      `INSERT INTO reports (id, reporter_username, target_type, target_ref, reason, details, status, moderator_notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', '', ?, ?)`
    ).run(id, reporterUsername, targetType, targetRef, reason, details, now, now);

    incrementDailyMetric(db, 'reports_filed', 1);
    pushStaffNotification(
      db,
      'REPORT',
      `New ${targetType} Report (${id})`,
      `${reporterUsername} reported "${targetRef}": ${reason}`,
      'ADMIN'
    );

    res.json({ ok: true, id });
  });

  router.post('/site/appeals', (req, res) => {
    const db = getDb();
    const settings = getGlobalSettings();
    if (!settings.allowBanAppeals) {
      res.status(403).json({ ok: false, error: 'Ban appeals are currently disabled by administration.' });
      return;
    }

    const username = cleanStr(req.body?.username, 32);
    const message = cleanStr(req.body?.message, 600);
    if (!username || message.length < 8) {
      res.status(400).json({ ok: false, error: 'Please explain your appeal (at least 8 characters).' });
      return;
    }

    const user = db.prepare('SELECT id, username, status FROM users WHERE username = ? LIMIT 1').get(username) as
      | { id: string; username: string; status: string }
      | undefined;

    if (!user) {
      res.status(404).json({ ok: false, error: 'Account not found.' });
      return;
    }

    const activeBan = db
      .prepare('SELECT id FROM bans WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1')
      .get(user.id) as { id: string } | undefined;

    if (!activeBan) {
      res.status(400).json({ ok: false, error: 'No active ban found for this account.' });
      return;
    }

    const existingPending = db
      .prepare("SELECT id FROM ban_appeals WHERE ban_id = ? AND status = 'PENDING' LIMIT 1")
      .get(activeBan.id);

    if (existingPending) {
      res.status(409).json({ ok: false, error: 'An appeal for this ban is already awaiting staff review.' });
      return;
    }

    const id = createId('APL');
    db.prepare(
      `INSERT INTO ban_appeals (id, ban_id, user_id, username, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`
    ).run(id, activeBan.id, user.id, user.username, message, Date.now());

    pushStaffNotification(
      db,
      'APPEAL',
      `New Ban Appeal (${id})`,
      `${user.username} appealed ban ${activeBan.id}`,
      'HEAD_ADMIN'
    );

    res.json({ ok: true, id });
  });

  // =========================================================
  // ADMIN AUTHENTICATION (/api/admin/login/*, /logout, /session)
  // =========================================================

  router.post('/admin/login/owner', (req, res) => {
    const ip = req.ip || 'unknown';
    if (isLoginRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many authentication attempts. Wait 60 seconds and try again.' });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const db = getDb();

    if (!verifyOwnerCode(code)) {
      logSecurityEvent(db, {
        actorUsername: 'UNKNOWN',
        actorRank: 'NONE',
        action: 'OWNER_LOGIN_FAILED',
        targetType: 'AUTH',
        targetRef: 'STF-OWNER',
        details: 'Incorrect Owner access code submitted',
        ip,
      });
      res.status(401).json({ ok: false, error: 'Authorization denied. Invalid Owner access code.' });
      return;
    }

    const ownerRow = db
      .prepare("SELECT id, username, display_name, rank FROM staff_accounts WHERE rank = 'OWNER' AND is_active = 1 LIMIT 1")
      .get() as { id: string; username: string; display_name: string; rank: StaffRank } | undefined;

    if (!ownerRow) {
      res.status(500).json({ ok: false, error: 'Owner account record unavailable.' });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE staff_accounts SET last_login_at = ? WHERE id = ?').run(now, ownerRow.id);
    logSecurityEvent(db, {
      actorUsername: ownerRow.username,
      actorRank: 'OWNER',
      action: 'OWNER_LOGIN',
      targetType: 'AUTH',
      targetRef: ownerRow.id,
      details: 'Owner authenticated with master access code',
      ip,
    });
    logStaffActivity(db, ownerRow.username, 'OWNER', 'LOGIN', 'Owner authenticated into Command Center');

    const { token, expiresAt } = issueAdminToken(ownerRow.id, 'OWNER', ownerRow.username);

    res.json({
      ok: true,
      token,
      expiresAt,
      session: {
        staffId: ownerRow.id,
        username: ownerRow.username,
        displayName: ownerRow.display_name,
        rank: 'OWNER',
        permissions: OWNER_PERMISSIONS,
        dashboardConfig: getDashConfig(),
      },
    });
  });

  router.post('/admin/login/staff', (req, res) => {
    const ip = req.ip || 'unknown';
    if (isLoginRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many login attempts. Wait 60 seconds and try again.' });
      return;
    }

    const username = cleanStr(req.body?.username, 32);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const db = getDb();

    if (!username || !password) {
      res.status(400).json({ ok: false, error: 'Staff username and password are required.' });
      return;
    }

    const staff = db
      .prepare(
        `SELECT id, username, display_name, rank, password_salt, password_hash, permissions_json, is_active
         FROM staff_accounts
         WHERE username = ? AND rank IN ('HEAD_ADMIN', 'ADMIN')
         LIMIT 1`
      )
      .get(username) as
      | {
          id: string;
          username: string;
          display_name: string;
          rank: StaffRank;
          password_salt: string;
          password_hash: string;
          permissions_json: string;
          is_active: number;
        }
      | undefined;

    if (!staff || staff.is_active !== 1 || !verifyStaffPassword(password, staff.password_salt, staff.password_hash)) {
      logSecurityEvent(db, {
        actorUsername: username || 'UNKNOWN',
        actorRank: 'NONE',
        action: 'STAFF_LOGIN_FAILED',
        targetType: 'AUTH',
        targetRef: username || 'UNKNOWN',
        details: staff && staff.is_active !== 1 ? 'Attempted login to revoked staff account' : 'Invalid staff credentials',
        ip,
      });
      res.status(401).json({ ok: false, error: 'Invalid staff credentials or account revoked.' });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE staff_accounts SET last_login_at = ? WHERE id = ?').run(now, staff.id);
    logSecurityEvent(db, {
      actorUsername: staff.username,
      actorRank: staff.rank,
      action: 'STAFF_LOGIN',
      targetType: 'AUTH',
      targetRef: staff.id,
      details: `${staff.rank} signed in`,
      ip,
    });
    logStaffActivity(db, staff.username, staff.rank, 'LOGIN', `${staff.rank} signed into Admin Panel`);

    const dashConfig = getDashConfig();
    const permissions = resolveEffectivePermissions(staff.rank, staff.permissions_json, dashConfig);
    const { token, expiresAt } = issueAdminToken(staff.id, staff.rank, staff.username);

    res.json({
      ok: true,
      token,
      expiresAt,
      session: {
        staffId: staff.id,
        username: staff.username,
        displayName: staff.display_name,
        rank: staff.rank,
        permissions,
        dashboardConfig: dashConfig,
      },
    });
  });

  router.post('/admin/logout', (req, res) => {
    const payload = parseAdminToken(req.headers.authorization);
    if (payload) {
      revokedAdminTokenIds.add(payload.jti);
      const db = getDb();
      logStaffActivity(db, payload.username, payload.rank, 'LOGOUT', 'Signed out of Admin Panel');
    }
    res.json({ ok: true });
  });

  router.get('/admin/session', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    const db = getDb();
    const minRanks = admin.rank === 'OWNER' ? "'ADMIN','HEAD_ADMIN','OWNER'" : admin.rank === 'HEAD_ADMIN' ? "'ADMIN','HEAD_ADMIN'" : "'ADMIN'";
    const unreadRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM notifications WHERE is_read = 0 AND target_min_rank IN (${minRanks})`)
      .get() as { cnt: number };

    res.json({
      ok: true,
      session: {
        staffId: admin.staffId,
        username: admin.username,
        displayName: admin.displayName,
        rank: admin.rank,
        permissions: admin.permissions,
        dashboardConfig: getDashConfig(),
        unreadNotifications: unreadRow?.cnt || 0,
      },
    });
  });

  // =========================================================
  // PROTECTED ADMIN PANEL ENDPOINTS
  // =========================================================

  router.get('/admin/overview', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    const db = getDb();
    expireTemporaryActions(db);
    markIdleUsersOffline();

    const totalUsers = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
    const onlineUsers = (db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_online = 1').get() as { c: number }).c;
    const activeStaff = (db.prepare('SELECT COUNT(*) AS c FROM staff_accounts WHERE is_active = 1').get() as { c: number }).c;
    const bannedUsers = (db.prepare('SELECT COUNT(*) AS c FROM bans WHERE is_active = 1').get() as { c: number }).c;
    const mutedUsers = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'MUTED'").get() as { c: number }).c;
    const suspendedUsers = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'SUSPENDED'").get() as { c: number }).c;
    const pendingReports = (db.prepare("SELECT COUNT(*) AS c FROM reports WHERE status = 'PENDING'").get() as { c: number }).c;
    const pendingAppeals = (db.prepare("SELECT COUNT(*) AS c FROM ban_appeals WHERE status = 'PENDING'").get() as { c: number }).c;
    const today = db.prepare('SELECT * FROM analytics_daily WHERE day_key = ?').get(dayKeyFor()) as
      | { visits: number; game_launches: number; moderation_actions: number; reports_filed: number }
      | undefined;
    const errorCount = (db.prepare('SELECT COUNT(*) AS c FROM server_errors').get() as { c: number }).c;

    const recentStaffActivity = db
      .prepare('SELECT * FROM staff_activity ORDER BY created_at DESC LIMIT 12')
      .all();

    const recentLogs =
      admin.rank === 'OWNER'
        ? db.prepare('SELECT * FROM security_logs ORDER BY created_at DESC LIMIT 12').all()
        : [];

    const topGames = db.prepare('SELECT * FROM game_stats ORDER BY plays DESC LIMIT 6').all();
    const dailySeries = db.prepare('SELECT * FROM analytics_daily ORDER BY day_key DESC LIMIT 7').all().reverse();

    const mem = process.memoryUsage();

    res.json({
      ok: true,
      stats: {
        totalUsers,
        onlineUsers,
        activeStaff,
        bannedUsers,
        mutedUsers,
        suspendedUsers,
        pendingReports,
        pendingAppeals,
        visitsToday: today?.visits || 0,
        gameLaunchesToday: today?.game_launches || 0,
        moderationActionsToday: today?.moderation_actions || 0,
      },
      serverHealth: {
        status: getMaintenance().enabled ? 'MAINTENANCE' : errorCount > 10 ? 'DEGRADED' : 'OPERATIONAL',
        uptimeSeconds: Math.floor(process.uptime()),
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        errorCount,
      },
      recentStaffActivity,
      recentLogs,
      topGames,
      dailySeries,
    });
  });

  // 1. USER MANAGEMENT
  router.get('/admin/users', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canViewUsers && admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Missing permission to view users.' });
      return;
    }

    const db = getDb();
    expireTemporaryActions(db);
    markIdleUsersOffline();

    const search = cleanStr(req.query.search, 64).toLowerCase();
    const statusFilter = cleanStr(req.query.status, 16).toUpperCase();

    let sql = 'SELECT * FROM users WHERE 1=1';
    const params: Array<string> = [];

    if (search) {
      sql += ' AND (LOWER(username) LIKE ? OR LOWER(id) LIKE ? OR LOWER(display_name) LIKE ?)';
      const pat = `%${search}%`;
      params.push(pat, pat, pat);
    }

    if (['ACTIVE', 'MUTED', 'SUSPENDED', 'BANNED'].includes(statusFilter)) {
      sql += ' AND status = ?';
      params.push(statusFilter);
    }

    sql += ' ORDER BY is_online DESC, last_active_at DESC LIMIT 200';
    const users = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    const activeBans = db.prepare('SELECT * FROM bans WHERE is_active = 1').all() as Array<Record<string, unknown>>;
    const banByUserId = new Map<string, Record<string, unknown>>();
    for (const b of activeBans) {
      banByUserId.set(String(b.user_id), b);
    }

    const enriched = users.map((u) => ({
      ...u,
      activeBan: banByUserId.get(String(u.id)) || null,
    }));

    res.json({ ok: true, users: enriched });
  });

  router.get('/admin/users/:id', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canViewUsers && admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Missing permission to inspect user details.' });
      return;
    }
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(req.params.id);
    if (!user) {
      res.status(404).json({ ok: false, error: 'User not found.' });
      return;
    }
    const warnings = db.prepare('SELECT * FROM warnings WHERE user_id = ? ORDER BY created_at DESC LIMIT 25').all(req.params.id);
    const bans = db.prepare('SELECT * FROM bans WHERE user_id = ? ORDER BY created_at DESC LIMIT 25').all(req.params.id);
    const appeals = db.prepare('SELECT * FROM ban_appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 15').all(req.params.id);
    res.json({ ok: true, user, warnings, bans, appeals });
  });

  router.post('/admin/users/:id/moderate', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    const db = getDb();
    expireTemporaryActions(db);

    const user = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(req.params.id) as
      | { id: string; username: string; role: string; status: string; warnings_count: number }
      | undefined;

    if (!user) {
      res.status(404).json({ ok: false, error: 'User not found.' });
      return;
    }

    // Protect Owner and higher/equal staff accounts from lower-ranked moderators
    const targetStaff = db
      .prepare('SELECT rank FROM staff_accounts WHERE username = ? AND is_active = 1 LIMIT 1')
      .get(user.username) as { rank: StaffRank } | undefined;

    if (targetStaff) {
      if (targetStaff.rank === 'OWNER' && admin.rank !== 'OWNER') {
        res.status(403).json({ ok: false, error: 'You cannot take moderation actions against the Owner.' });
        return;
      }
      if (admin.rank !== 'OWNER' && rankWeight(targetStaff.rank) >= rankWeight(admin.rank)) {
        res.status(403).json({ ok: false, error: 'Cannot moderate staff of equal or higher rank.' });
        return;
      }
    }

    const action = cleanStr(req.body?.action, 24).toUpperCase();
    const reason = cleanStr(req.body?.reason, 260) || 'Policy enforcement by moderation team';
    const rawMins = Number(req.body?.durationMinutes);
    const durationMinutes = Number.isFinite(rawMins) && rawMins > 0 ? Math.min(rawMins, 525600) : 60;
    const now = Date.now();
    const ip = req.ip || 'unknown';

    if (action === 'WARN') {
      if (!admin.permissions.canWarn) {
        res.status(403).json({ ok: false, error: 'Missing permission: canWarn.' });
        return;
      }
      db.prepare(
        `INSERT INTO warnings (id, user_id, username, reason, moderator_username, moderator_rank, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(createId('WRN'), user.id, user.username, reason, admin.username, admin.rank, now);
      db.prepare('UPDATE users SET warnings_count = warnings_count + 1 WHERE id = ?').run(user.id);

      if (user.warnings_count + 1 >= 3) {
        pushStaffNotification(
          db,
          'SUSPICIOUS',
          `Repeated Warnings: ${user.username}`,
          `${user.username} now has ${user.warnings_count + 1} warnings. Latest: ${reason}`,
          'HEAD_ADMIN'
        );
      }
    } else if (action === 'MUTE') {
      if (!admin.permissions.canMute) {
        res.status(403).json({ ok: false, error: 'Missing permission: canMute.' });
        return;
      }
      const until = now + durationMinutes * 60_000;
      db.prepare("UPDATE users SET status = 'MUTED', muted_until = ? WHERE id = ?").run(until, user.id);
    } else if (action === 'UNMUTE') {
      if (!admin.permissions.canMute && !admin.permissions.canUnban) {
        res.status(403).json({ ok: false, error: 'Missing permission to unmute user.' });
        return;
      }
      db.prepare("UPDATE users SET status = 'ACTIVE', muted_until = NULL WHERE id = ?").run(user.id);
    } else if (action === 'SUSPEND') {
      if (!admin.permissions.canSuspend) {
        res.status(403).json({ ok: false, error: 'Missing permission: canSuspend.' });
        return;
      }
      const until = now + durationMinutes * 60_000;
      db.prepare("UPDATE users SET status = 'SUSPENDED', suspended_until = ? WHERE id = ?").run(until, user.id);
    } else if (action === 'TEMP_BAN' || action === 'PERM_BAN') {
      const isPerm = action === 'PERM_BAN';
      if (isPerm && !admin.permissions.canPermanentBan) {
        res.status(403).json({ ok: false, error: 'Missing permission: permanent bans require Owner or Head Admin.' });
        return;
      }
      if (!isPerm && !admin.permissions.canTemporaryBan) {
        res.status(403).json({ ok: false, error: 'Missing permission: canTemporaryBan.' });
        return;
      }

      // Close prior active bans on user before creating new one
      db.prepare(
        "UPDATE bans SET is_active = 0, unbanned_by = ?, unbanned_at = ?, unban_reason = 'Superseded by new ban' WHERE user_id = ? AND is_active = 1"
      ).run(admin.username, now, user.id);

      const expiresAt = isPerm ? null : now + durationMinutes * 60_000;
      db.prepare(
        `INSERT INTO bans (id, user_id, username, ban_type, reason, moderator_username, moderator_rank, created_at, expires_at, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      ).run(
        createId('BAN'),
        user.id,
        user.username,
        isPerm ? 'PERMANENT' : 'TEMPORARY',
        reason,
        admin.username,
        admin.rank,
        now,
        expiresAt
      );
      db.prepare("UPDATE users SET status = 'BANNED', is_online = 0 WHERE id = ?").run(user.id);

      if (isPerm) {
        pushStaffNotification(
          db,
          'BAN',
          `Permanent Ban Issued: ${user.username}`,
          `${admin.rank} ${admin.username} permanently banned ${user.username}: ${reason}`,
          'OWNER'
        );
      }
    } else if (action === 'UNBAN') {
      if (!admin.permissions.canUnban) {
        res.status(403).json({ ok: false, error: 'Missing permission: canUnban.' });
        return;
      }
      db.prepare('UPDATE bans SET is_active = 0, unbanned_by = ?, unbanned_at = ?, unban_reason = ? WHERE user_id = ? AND is_active = 1').run(
        admin.username,
        now,
        reason,
        user.id
      );
      db.prepare("UPDATE users SET status = 'ACTIVE', suspended_until = NULL, muted_until = NULL WHERE id = ?").run(user.id);
    } else {
      res.status(400).json({ ok: false, error: 'Unsupported moderation action.' });
      return;
    }

    incrementDailyMetric(db, 'moderation_actions', 1);
    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: `USER_${action}`,
      targetType: 'USER',
      targetRef: user.username,
      details: `${reason}${['MUTE', 'SUSPEND', 'TEMP_BAN'].includes(action) ? ` (${durationMinutes}m)` : ''}`,
      ip,
    });
    logStaffActivity(db, admin.username, admin.rank, action, `${action} on ${user.username}: ${reason}`);

    res.json({ ok: true });
  });

  // 2. BAN MANAGEMENT & BAN APPEALS
  router.get('/admin/bans', requireAdminAuth, (req, res) => {
    const db = getDb();
    expireTemporaryActions(db);

    const search = cleanStr(req.query.search, 64).toLowerCase();
    const filter = cleanStr(req.query.filter, 16).toLowerCase();

    let sql = 'SELECT * FROM bans WHERE 1=1';
    const params: string[] = [];
    if (filter === 'active') sql += ' AND is_active = 1';
    else if (filter === 'history') sql += ' AND is_active = 0';

    if (search) {
      sql += ' AND (LOWER(username) LIKE ? OR LOWER(reason) LIKE ? OR LOWER(moderator_username) LIKE ?)';
      const pat = `%${search}%`;
      params.push(pat, pat, pat);
    }
    sql += ' ORDER BY is_active DESC, created_at DESC LIMIT 200';

    const bans = db.prepare(sql).all(...params);
    const appeals = db.prepare('SELECT * FROM ban_appeals ORDER BY CASE WHEN status = \'PENDING\' THEN 0 ELSE 1 END, created_at DESC LIMIT 100').all();

    res.json({ ok: true, bans, appeals });
  });

  router.post('/admin/bans/unban', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canUnban) {
      res.status(403).json({ ok: false, error: 'Missing permission: canUnban.' });
      return;
    }

    const db = getDb();
    const banId = cleanStr(req.body?.banId, 40);
    const reason = cleanStr(req.body?.reason, 200) || 'Unbanned via Ban Management';
    const ban = db.prepare('SELECT * FROM bans WHERE id = ? LIMIT 1').get(banId) as
      | { id: string; user_id: string; username: string; is_active: number }
      | undefined;

    if (!ban) {
      res.status(404).json({ ok: false, error: 'Ban record not found.' });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE bans SET is_active = 0, unbanned_by = ?, unbanned_at = ?, unban_reason = ? WHERE id = ?').run(
      admin.username,
      now,
      reason,
      ban.id
    );
    db.prepare("UPDATE users SET status = 'ACTIVE' WHERE id = ? AND status = 'BANNED'").run(ban.user_id);

    incrementDailyMetric(db, 'moderation_actions', 1);
    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: 'BAN_REVOKED',
      targetType: 'BAN',
      targetRef: ban.username,
      details: `${ban.id}: ${reason}`,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, admin.rank, 'UNBAN', `Unbanned ${ban.username} (${ban.id})`);

    res.json({ ok: true });
  });

  router.post('/admin/appeals/:id/review', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    const decision = cleanStr(req.body?.decision, 16).toUpperCase();
    const note = cleanStr(req.body?.note, 300) || '';

    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      res.status(400).json({ ok: false, error: 'Decision must be APPROVED or REJECTED.' });
      return;
    }
    if (decision === 'APPROVED' && !admin.permissions.canUnban) {
      res.status(403).json({ ok: false, error: 'Approving appeals requires unban permission.' });
      return;
    }
    if (decision === 'REJECTED' && !admin.permissions.canReviewReports) {
      res.status(403).json({ ok: false, error: 'Missing permission to review appeals.' });
      return;
    }

    const db = getDb();
    const appeal = db.prepare('SELECT * FROM ban_appeals WHERE id = ? LIMIT 1').get(req.params.id) as
      | { id: string; ban_id: string; user_id: string; username: string }
      | undefined;

    if (!appeal) {
      res.status(404).json({ ok: false, error: 'Appeal not found.' });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE ban_appeals SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = ? WHERE id = ?').run(
      decision,
      admin.username,
      note,
      now,
      appeal.id
    );

    if (decision === 'APPROVED') {
      db.prepare('UPDATE bans SET is_active = 0, unbanned_by = ?, unbanned_at = ?, unban_reason = ? WHERE id = ?').run(
        admin.username,
        now,
        note || 'Ban appeal approved',
        appeal.ban_id
      );
      db.prepare("UPDATE users SET status = 'ACTIVE' WHERE id = ?").run(appeal.user_id);
    }

    incrementDailyMetric(db, 'moderation_actions', 1);
    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: `APPEAL_${decision}`,
      targetType: 'APPEAL',
      targetRef: appeal.username,
      details: note || appeal.id,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, admin.rank, 'APPEAL_REVIEW', `${decision} appeal ${appeal.id} for ${appeal.username}`);

    res.json({ ok: true });
  });

  // 3. STAFF MANAGEMENT (Owner full control; Head Admin only regular Admins if Owner granted canManageAdmins)
  router.get('/admin/staff', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER' && !(admin.rank === 'HEAD_ADMIN' && admin.permissions.canManageAdmins)) {
      res.status(403).json({ ok: false, error: 'Staff management is restricted to the Owner or authorized Head Admins.' });
      return;
    }

    const db = getDb();
    const rows = db
      .prepare(
        `SELECT id, username, display_name, rank, permissions_json, is_active, assigned_by, created_at, last_login_at
         FROM staff_accounts
         ORDER BY CASE rank WHEN 'OWNER' THEN 0 WHEN 'HEAD_ADMIN' THEN 1 ELSE 2 END, created_at ASC`
      )
      .all() as Array<{
      id: string;
      username: string;
      display_name: string;
      rank: StaffRank;
      permissions_json: string;
      is_active: number;
      assigned_by: string;
      created_at: number;
      last_login_at: number | null;
    }>;

    const dashCfg = getDashConfig();
    const staff = rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      rank: r.rank,
      permissions: resolveEffectivePermissions(r.rank, r.permissions_json, dashCfg),
      isActive: r.is_active === 1,
      assignedBy: r.assigned_by,
      createdAt: r.created_at,
      lastLoginAt: r.last_login_at,
    }));

    res.json({ ok: true, staff });
  });

  router.post('/admin/staff', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER' && !(admin.rank === 'HEAD_ADMIN' && admin.permissions.canManageAdmins)) {
      res.status(403).json({ ok: false, error: 'Only the Owner or authorized Head Admins can create staff.' });
      return;
    }

    const username = cleanStr(req.body?.username, 32);
    const displayName = cleanStr(req.body?.displayName, 40) || username;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const requestedRank = cleanStr(req.body?.rank, 16).toUpperCase();

    if (requestedRank === 'OWNER') {
      res.status(403).json({ ok: false, error: 'Cannot create another Owner account.' });
      return;
    }
    if (requestedRank !== 'HEAD_ADMIN' && requestedRank !== 'ADMIN') {
      res.status(400).json({ ok: false, error: 'Rank must be HEAD_ADMIN or ADMIN.' });
      return;
    }
    if (requestedRank === 'HEAD_ADMIN' && admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Only the Owner can create or assign Head Admins.' });
      return;
    }
    if (!username || username.length < 3) {
      res.status(400).json({ ok: false, error: 'Staff username must be at least 3 characters.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ ok: false, error: 'Staff password must be at least 6 characters.' });
      return;
    }

    const db = getDb();
    const existing = db.prepare('SELECT id FROM staff_accounts WHERE username = ? LIMIT 1').get(username);
    if (existing) {
      res.status(409).json({ ok: false, error: 'A staff account with that username already exists.' });
      return;
    }

    const basePerms = requestedRank === 'HEAD_ADMIN' ? { ...DEFAULT_HEAD_ADMIN_PERMISSIONS } : { ...DEFAULT_ADMIN_PERMISSIONS };
    const suppliedPerms = req.body?.permissions && typeof req.body.permissions === 'object' ? req.body.permissions : {};
    for (const key of Object.keys(basePerms) as Array<keyof StaffPermissions>) {
      if (typeof suppliedPerms[key] === 'boolean') {
        basePerms[key] = suppliedPerms[key];
      }
    }
    const cleanPerms = resolveEffectivePermissions(requestedRank, JSON.stringify(basePerms), getDashConfig());

    const { salt, hash } = hashStaffPassword(password);
    const id = createId('STF');
    const now = Date.now();

    db.prepare(
      `INSERT INTO staff_accounts (id, username, display_name, rank, password_salt, password_hash, permissions_json, is_active, assigned_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(id, username, displayName, requestedRank, salt, hash, JSON.stringify(cleanPerms), admin.username, now);

    db.prepare('UPDATE users SET role = ? WHERE username = ?').run(requestedRank, username);

    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: 'STAFF_CREATED',
      targetType: 'STAFF',
      targetRef: username,
      details: `Created ${requestedRank} (${id})`,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, admin.rank, 'STAFF_CREATE', `Assigned ${requestedRank} role to ${username}`);
    pushStaffNotification(db, 'STAFF', 'New Staff Assigned', `${admin.username} assigned ${requestedRank} to ${username}`, 'HEAD_ADMIN');

    res.json({ ok: true, id });
  });

  router.patch('/admin/staff/:id', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    const db = getDb();
    const target = db.prepare('SELECT * FROM staff_accounts WHERE id = ? LIMIT 1').get(req.params.id) as
      | { id: string; username: string; display_name: string; rank: StaffRank; permissions_json: string; is_active: number }
      | undefined;

    if (!target) {
      res.status(404).json({ ok: false, error: 'Staff account not found.' });
      return;
    }

    if (target.rank === 'OWNER') {
      res.status(403).json({ ok: false, error: 'The Owner account cannot be demoted, disabled, or modified here.' });
      return;
    }

    // Strict authority checks
    if (admin.rank === 'ADMIN') {
      res.status(403).json({ ok: false, error: 'Admins cannot modify staff accounts or permissions.' });
      return;
    }
    if (admin.rank === 'HEAD_ADMIN') {
      if (!admin.permissions.canManageAdmins) {
        res.status(403).json({ ok: false, error: 'You do not have permission to manage Admins.' });
        return;
      }
      if (target.rank === 'HEAD_ADMIN' || target.id === admin.staffId) {
        res.status(403).json({ ok: false, error: 'Head Admins cannot modify other Head Admins or elevate themselves.' });
        return;
      }
    }

    let nextRank: StaffRank = target.rank;
    if (typeof req.body?.rank === 'string') {
      const candidate = req.body.rank.toUpperCase();
      if (candidate === 'OWNER') {
        res.status(403).json({ ok: false, error: 'Cannot promote any account to Owner.' });
        return;
      }
      if (candidate !== 'HEAD_ADMIN' && candidate !== 'ADMIN') {
        res.status(400).json({ ok: false, error: 'Invalid target rank.' });
        return;
      }
      if (admin.rank !== 'OWNER' && candidate !== 'ADMIN') {
        res.status(403).json({ ok: false, error: 'Only the Owner can promote someone to Head Admin.' });
        return;
      }
      nextRank = candidate;
    }

    const nextDisplayName = cleanStr(req.body?.displayName, 40) || target.display_name;
    const nextIsActive = typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : target.is_active;

    let mergedPermsJson = target.permissions_json;
    if (req.body?.permissions && typeof req.body.permissions === 'object') {
      if (admin.rank !== 'OWNER' && nextRank !== 'ADMIN') {
        res.status(403).json({ ok: false, error: 'Only the Owner can edit Head Admin permissions.' });
        return;
      }
      const existingParsed = JSON.parse(target.permissions_json || '{}') as Record<string, boolean>;
      for (const [k, v] of Object.entries(req.body.permissions)) {
        if (typeof v === 'boolean') {
          existingParsed[k] = v;
        }
      }
      const sanitized = resolveEffectivePermissions(nextRank, JSON.stringify(existingParsed), getDashConfig());
      mergedPermsJson = JSON.stringify(sanitized);
    }

    if (typeof req.body?.password === 'string' && req.body.password.length >= 6) {
      const { salt, hash } = hashStaffPassword(req.body.password);
      db.prepare('UPDATE staff_accounts SET password_salt = ?, password_hash = ? WHERE id = ?').run(salt, hash, target.id);
    }

    db.prepare('UPDATE staff_accounts SET display_name = ?, rank = ?, permissions_json = ?, is_active = ? WHERE id = ?').run(
      nextDisplayName,
      nextRank,
      mergedPermsJson,
      nextIsActive,
      target.id
    );

    db.prepare('UPDATE users SET role = ? WHERE username = ?').run(nextIsActive ? nextRank : 'USER', target.username);

    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: 'STAFF_UPDATED',
      targetType: 'STAFF',
      targetRef: target.username,
      details: `Rank=${nextRank}, Active=${nextIsActive === 1}`,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, admin.rank, 'STAFF_UPDATE', `Updated staff ${target.username} (${nextRank})`);

    res.json({ ok: true });
  });

  router.delete('/admin/staff/:id', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    const db = getDb();
    const target = db.prepare('SELECT id, username, rank FROM staff_accounts WHERE id = ? LIMIT 1').get(req.params.id) as
      | { id: string; username: string; rank: StaffRank }
      | undefined;

    if (!target) {
      res.status(404).json({ ok: false, error: 'Staff account not found.' });
      return;
    }
    if (target.rank === 'OWNER') {
      res.status(403).json({ ok: false, error: 'The Owner account cannot be removed.' });
      return;
    }
    if (admin.rank === 'ADMIN') {
      res.status(403).json({ ok: false, error: 'Admins cannot remove staff accounts.' });
      return;
    }
    if (admin.rank === 'HEAD_ADMIN') {
      if (!admin.permissions.canManageAdmins || target.rank !== 'ADMIN') {
        res.status(403).json({ ok: false, error: 'Head Admins cannot remove Head Admins or unauthorized staff.' });
        return;
      }
    }

    db.prepare('DELETE FROM staff_accounts WHERE id = ?').run(target.id);
    db.prepare("UPDATE users SET role = 'USER' WHERE username = ?").run(target.username);

    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: 'STAFF_REMOVED',
      targetType: 'STAFF',
      targetRef: target.username,
      details: `Removed ${target.rank} (${target.id})`,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, admin.rank, 'STAFF_REMOVE', `Revoked and removed ${target.rank} ${target.username}`);

    res.json({ ok: true });
  });

  // 4. SERVER MANAGEMENT
  router.get('/admin/server', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    const dash = getDashConfig();
    const allowed =
      admin.rank === 'OWNER' ||
      (admin.rank === 'HEAD_ADMIN' && dash.rankFeatures.HEAD_ADMIN.serverHealth) ||
      (admin.rank === 'ADMIN' && dash.rankFeatures.ADMIN.serverHealth);

    if (!allowed) {
      res.status(403).json({ ok: false, error: 'Server status access disabled for your rank.' });
      return;
    }

    const db = getDb();
    const mem = process.memoryUsage();
    const errors = db.prepare('SELECT * FROM server_errors ORDER BY created_at DESC LIMIT 30').all();

    res.json({
      ok: true,
      server: {
        status: getMaintenance().enabled ? 'MAINTENANCE' : 'OPERATIONAL',
        uptimeSeconds: Math.floor(process.uptime()),
        nodeVersion: process.version,
        platform: process.platform,
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
      },
      maintenanceMode: getMaintenance(),
      globalSettings: getGlobalSettings(),
      errors,
    });
  });

  router.post('/admin/server/maintenance', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER' && !admin.permissions.canManageServer) {
      res.status(403).json({ ok: false, error: 'Only the Owner or server-authorized staff can toggle maintenance mode.' });
      return;
    }

    const enabled = Boolean(req.body?.enabled);
    const message =
      cleanStr(req.body?.message, 240) ||
      'Scheduled server maintenance is currently underway. Normal gameplay will resume shortly.';

    const db = getDb();
    setSetting<MaintenanceConfig>(db, 'maintenanceMode', { enabled, message });

    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: enabled ? 'MAINTENANCE_ENABLED' : 'MAINTENANCE_DISABLED',
      targetType: 'SERVER',
      targetRef: 'maintenanceMode',
      details: message,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, admin.rank, 'SERVER_MAINT', `${enabled ? 'Enabled' : 'Disabled'} maintenance mode`);
    pushStaffNotification(
      db,
      'SERVER',
      enabled ? 'Maintenance Mode Enabled' : 'Maintenance Mode Lifted',
      `${admin.username} ${enabled ? 'enabled' : 'disabled'} site maintenance mode.`,
      'ADMIN'
    );

    res.json({ ok: true, maintenanceMode: { enabled, message } });
  });

  router.post('/admin/server/clear-errors', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Only the Owner can permanently clear server error logs.' });
      return;
    }
    const db = getDb();
    db.prepare('DELETE FROM server_errors').run();
    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: 'SERVER_ERRORS_CLEARED',
      targetType: 'SERVER',
      targetRef: 'server_errors',
      details: 'Cleared server error log history',
    });
    res.json({ ok: true });
  });

  // 5. REPORT MANAGEMENT
  router.get('/admin/reports', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canReviewReports) {
      res.status(403).json({ ok: false, error: 'Missing permission: canReviewReports.' });
      return;
    }

    const db = getDb();
    const status = cleanStr(req.query.status, 16).toUpperCase();
    let sql = 'SELECT * FROM reports';
    const params: string[] = [];
    if (['PENDING', 'RESOLVED', 'REJECTED'].includes(status)) {
      sql += ' WHERE status = ?';
      params.push(status);
    }
    sql += " ORDER BY CASE status WHEN 'PENDING' THEN 0 ELSE 1 END, created_at DESC LIMIT 200";
    const reports = db.prepare(sql).all(...params);
    res.json({ ok: true, reports });
  });

  router.patch('/admin/reports/:id', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canReviewReports) {
      res.status(403).json({ ok: false, error: 'Missing permission: canReviewReports.' });
      return;
    }

    const db = getDb();
    const report = db.prepare('SELECT * FROM reports WHERE id = ? LIMIT 1').get(req.params.id) as
      | { id: string; target_type: string; target_ref: string }
      | undefined;

    if (!report) {
      res.status(404).json({ ok: false, error: 'Report not found.' });
      return;
    }

    const statusRaw = cleanStr(req.body?.status, 16).toUpperCase();
    const nextStatus = ['PENDING', 'RESOLVED', 'REJECTED'].includes(statusRaw) ? statusRaw : 'RESOLVED';
    const notes = cleanStr(req.body?.moderatorNotes, 400);
    const disableGameId = cleanStr(req.body?.disableGameId, 64);
    const now = Date.now();

    if (disableGameId) {
      if (!admin.permissions.canRemoveContent) {
        res.status(403).json({ ok: false, error: 'Missing permission: canRemoveContent.' });
        return;
      }
      db.prepare('UPDATE game_stats SET is_disabled = 1, removed_reason = ?, updated_at = ? WHERE game_id = ?').run(
        notes || 'Disabled after moderation report review',
        now,
        disableGameId
      );
    }

    db.prepare('UPDATE reports SET status = ?, moderator_notes = ?, handled_by = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      notes,
      admin.username,
      now,
      report.id
    );

    incrementDailyMetric(db, 'moderation_actions', 1);
    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: `REPORT_${nextStatus}`,
      targetType: 'REPORT',
      targetRef: report.id,
      details: `${report.target_type}:${report.target_ref}${disableGameId ? ` (Disabled ${disableGameId})` : ''}`,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, admin.rank, 'REPORT_REVIEW', `Marked report ${report.id} ${nextStatus}`);

    res.json({ ok: true });
  });

  router.delete('/admin/reports/:id', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Only the Owner can permanently delete report records.' });
      return;
    }
    const db = getDb();
    db.prepare('DELETE FROM reports WHERE id = ?').run(req.params.id);
    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: 'REPORT_DELETED',
      targetType: 'REPORT',
      targetRef: req.params.id,
      ip: req.ip || '',
    });
    res.json({ ok: true });
  });

  // 6. ANNOUNCEMENTS SYSTEM
  router.get('/admin/announcements', requireAdminAuth, (_req, res) => {
    const db = getDb();
    const announcements = db.prepare('SELECT * FROM announcements ORDER BY pinned DESC, created_at DESC LIMIT 100').all();
    res.json({ ok: true, announcements });
  });

  router.post('/admin/announcements', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canPublishAnnouncements) {
      res.status(403).json({ ok: false, error: 'Missing permission: canPublishAnnouncements.' });
      return;
    }

    const title = cleanStr(req.body?.title, 80);
    const body = cleanStr(req.body?.body, 320);
    const sevRaw = cleanStr(req.body?.severity, 16).toUpperCase();
    const severity = ['INFO', 'ALERT', 'EVENT'].includes(sevRaw) ? sevRaw : 'INFO';
    const pinned = req.body?.pinned ? 1 : 0;

    if (!title || !body) {
      res.status(400).json({ ok: false, error: 'Announcement title and message are required.' });
      return;
    }

    const db = getDb();
    const id = createId('ANN');
    db.prepare(
      `INSERT INTO announcements (id, title, body, severity, pinned, author_username, author_rank, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, title, body, severity, pinned, admin.username, admin.rank, Date.now());

    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: 'ANNOUNCEMENT_PUBLISHED',
      targetType: 'ANNOUNCEMENT',
      targetRef: id,
      details: `${severity}: ${title}`,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, admin.rank, 'ANNOUNCEMENT', `Published announcement "${title}"`);

    res.json({ ok: true, id });
  });

  router.patch('/admin/announcements/:id', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canPublishAnnouncements) {
      res.status(403).json({ ok: false, error: 'Missing permission: canPublishAnnouncements.' });
      return;
    }
    const db = getDb();
    const row = db.prepare('SELECT id, pinned, is_active FROM announcements WHERE id = ?').get(req.params.id) as
      | { id: string; pinned: number; is_active: number }
      | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Announcement not found.' });
      return;
    }
    const pinned = typeof req.body?.pinned === 'boolean' ? (req.body.pinned ? 1 : 0) : row.pinned;
    const isActive = typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : row.is_active;
    db.prepare('UPDATE announcements SET pinned = ?, is_active = ? WHERE id = ?').run(pinned, isActive, row.id);
    res.json({ ok: true });
  });

  router.delete('/admin/announcements/:id', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canPublishAnnouncements && admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Missing permission to delete announcements.' });
      return;
    }
    const db = getDb();
    db.prepare('DELETE FROM announcements WHERE id = ?').run(req.params.id);
    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: admin.rank,
      action: 'ANNOUNCEMENT_DELETED',
      targetType: 'ANNOUNCEMENT',
      targetRef: req.params.id,
      ip: req.ip || '',
    });
    res.json({ ok: true });
  });

  // 7. ANALYTICS
  router.get('/admin/analytics', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    if (!admin.permissions.canViewAnalytics) {
      res.status(403).json({ ok: false, error: 'Analytics viewing is restricted for your rank.' });
      return;
    }

    const db = getDb();
    const dailySeries = db.prepare('SELECT * FROM analytics_daily ORDER BY day_key DESC LIMIT 14').all().reverse();
    const topGames = db.prepare('SELECT * FROM game_stats ORDER BY plays DESC LIMIT 10').all();
    const userBreakdown = db
      .prepare('SELECT status, COUNT(*) AS count FROM users GROUP BY status')
      .all();
    const banBreakdown = db
      .prepare('SELECT ban_type, COUNT(*) AS count FROM bans GROUP BY ban_type')
      .all();

    res.json({
      ok: true,
      dailySeries,
      topGames,
      userBreakdown,
      banBreakdown,
    });
  });

  // 8. SECURITY LOGS (OWNER ONLY)
  router.get('/admin/logs', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Security Logs are restricted exclusively to the Owner.' });
      return;
    }

    const db = getDb();
    const search = cleanStr(req.query.search, 64).toLowerCase();
    let sql = 'SELECT * FROM security_logs';
    const params: string[] = [];
    if (search) {
      sql += ' WHERE LOWER(actor_username) LIKE ? OR LOWER(action) LIKE ? OR LOWER(target_ref) LIKE ? OR LOWER(details) LIKE ?';
      const pat = `%${search}%`;
      params.push(pat, pat, pat, pat);
    }
    sql += ' ORDER BY created_at DESC LIMIT 250';
    const logs = db.prepare(sql).all(...params);
    res.json({ ok: true, logs });
  });

  // 9. STAFF ACTIVITY
  router.get('/admin/staff-activity', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER' && !admin.permissions.canViewStaffActivity) {
      res.status(403).json({ ok: false, error: 'Staff activity monitoring is not enabled for your rank.' });
      return;
    }

    const db = getDb();
    const activities = db.prepare('SELECT * FROM staff_activity ORDER BY created_at DESC LIMIT 100').all();
    const summaryByStaff = db
      .prepare(
        `SELECT staff_username, staff_rank, COUNT(*) AS actions_count, MAX(created_at) AS last_action_at
         FROM staff_activity
         GROUP BY staff_username, staff_rank
         ORDER BY actions_count DESC`
      )
      .all();

    const logins = db
      .prepare(
        `SELECT id, username, display_name, rank, is_active, last_login_at
         FROM staff_accounts
         ORDER BY CASE rank WHEN 'OWNER' THEN 0 WHEN 'HEAD_ADMIN' THEN 1 ELSE 2 END, last_login_at DESC`
      )
      .all();

    res.json({ ok: true, activities, summaryByStaff, logins });
  });

  // 10. GLOBAL SETTINGS (OWNER ONLY)
  router.get('/admin/settings', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Global Settings are restricted exclusively to the Owner.' });
      return;
    }

    const db = getDb();
    const games = db.prepare('SELECT * FROM game_stats ORDER BY title ASC').all();
    res.json({
      ok: true,
      globalSettings: getGlobalSettings(),
      maintenanceMode: getMaintenance(),
      games,
    });
  });

  router.put('/admin/settings', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Only the Owner can modify Global Settings.' });
      return;
    }

    const db = getDb();
    const current = getGlobalSettings();
    const incoming = req.body?.globalSettings && typeof req.body.globalSettings === 'object' ? req.body.globalSettings : {};

    const updated: GlobalSettings = {
      registrationOpen: typeof incoming.registrationOpen === 'boolean' ? incoming.registrationOpen : current.registrationOpen,
      guestPlayAllowed: typeof incoming.guestPlayAllowed === 'boolean' ? incoming.guestPlayAllowed : current.guestPlayAllowed,
      chatEnabled: typeof incoming.chatEnabled === 'boolean' ? incoming.chatEnabled : current.chatEnabled,
      reportsEnabled: typeof incoming.reportsEnabled === 'boolean' ? incoming.reportsEnabled : current.reportsEnabled,
      allowBanAppeals: typeof incoming.allowBanAppeals === 'boolean' ? incoming.allowBanAppeals : current.allowBanAppeals,
    };
    setSetting<GlobalSettings>(db, 'globalSettings', updated);

    if (Array.isArray(req.body?.gameToggles)) {
      const stmt = db.prepare('UPDATE game_stats SET is_disabled = ?, removed_reason = ?, updated_at = ? WHERE game_id = ?');
      const now = Date.now();
      for (const item of req.body.gameToggles) {
        if (item && typeof item.gameId === 'string') {
          const disabled = item.isDisabled ? 1 : 0;
          const reason = disabled ? cleanStr(item.reason, 180) || 'Disabled in Global Settings' : null;
          stmt.run(disabled, reason, now, item.gameId);
        }
      }
    }

    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: 'OWNER',
      action: 'GLOBAL_SETTINGS_UPDATED',
      targetType: 'SETTINGS',
      targetRef: 'globalSettings',
      details: JSON.stringify(updated),
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, 'OWNER', 'GLOBAL_SETTINGS', 'Updated platform global settings');
    pushStaffNotification(db, 'SETTINGS', 'Global Settings Changed', 'Owner updated website-wide access controls.', 'ADMIN');

    res.json({ ok: true, globalSettings: updated });
  });

  // 11. NOTIFICATION SYSTEM
  router.get('/admin/notifications', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    const db = getDb();
    const minRanks = admin.rank === 'OWNER' ? "'ADMIN','HEAD_ADMIN','OWNER'" : admin.rank === 'HEAD_ADMIN' ? "'ADMIN','HEAD_ADMIN'" : "'ADMIN'";
    const notifications = db
      .prepare(`SELECT * FROM notifications WHERE target_min_rank IN (${minRanks}) ORDER BY created_at DESC LIMIT 40`)
      .all();
    res.json({ ok: true, notifications });
  });

  router.post('/admin/notifications/read', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    const db = getDb();
    const id = cleanStr(req.body?.id, 40);
    const minRanks = admin.rank === 'OWNER' ? "'ADMIN','HEAD_ADMIN','OWNER'" : admin.rank === 'HEAD_ADMIN' ? "'ADMIN','HEAD_ADMIN'" : "'ADMIN'";

    if (id) {
      db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND target_min_rank IN (${minRanks})`).run(id);
    } else {
      db.prepare(`UPDATE notifications SET is_read = 1 WHERE target_min_rank IN (${minRanks})`).run();
    }
    res.json({ ok: true });
  });

  // 12. ADMIN DASHBOARD CUSTOMIZATION (OWNER ONLY)
  router.get('/admin/customization', requireAdminAuth, (_req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Dashboard customization is restricted to the Owner.' });
      return;
    }
    res.json({ ok: true, dashboardConfig: getDashConfig() });
  });

  router.put('/admin/customization', requireAdminAuth, (req, res) => {
    const admin = getAdmin(res);
    if (admin.rank !== 'OWNER') {
      res.status(403).json({ ok: false, error: 'Only the Owner can customize dashboards and rank feature flags.' });
      return;
    }

    const current = getDashConfig();
    const raw = req.body?.dashboardConfig && typeof req.body.dashboardConfig === 'object' ? req.body.dashboardConfig : {};
    const next: DashboardConfig = {
      showTrafficChart: typeof raw.showTrafficChart === 'boolean' ? raw.showTrafficChart : current.showTrafficChart,
      showTopGamesChart: typeof raw.showTopGamesChart === 'boolean' ? raw.showTopGamesChart : current.showTopGamesChart,
      showStaffActivity: typeof raw.showStaffActivity === 'boolean' ? raw.showStaffActivity : current.showStaffActivity,
      showRecentLogs: typeof raw.showRecentLogs === 'boolean' ? raw.showRecentLogs : current.showRecentLogs,
      layoutDensity: raw.layoutDensity === 'compact' ? 'compact' : 'comfortable',
      rankFeatures: {
        HEAD_ADMIN: {
          analytics:
            typeof raw.rankFeatures?.HEAD_ADMIN?.analytics === 'boolean'
              ? raw.rankFeatures.HEAD_ADMIN.analytics
              : current.rankFeatures.HEAD_ADMIN.analytics,
          announcements:
            typeof raw.rankFeatures?.HEAD_ADMIN?.announcements === 'boolean'
              ? raw.rankFeatures.HEAD_ADMIN.announcements
              : current.rankFeatures.HEAD_ADMIN.announcements,
          serverHealth:
            typeof raw.rankFeatures?.HEAD_ADMIN?.serverHealth === 'boolean'
              ? raw.rankFeatures.HEAD_ADMIN.serverHealth
              : current.rankFeatures.HEAD_ADMIN.serverHealth,
          staffActivity:
            typeof raw.rankFeatures?.HEAD_ADMIN?.staffActivity === 'boolean'
              ? raw.rankFeatures.HEAD_ADMIN.staffActivity
              : current.rankFeatures.HEAD_ADMIN.staffActivity,
        },
        ADMIN: {
          analytics:
            typeof raw.rankFeatures?.ADMIN?.analytics === 'boolean'
              ? raw.rankFeatures.ADMIN.analytics
              : current.rankFeatures.ADMIN.analytics,
          announcements:
            typeof raw.rankFeatures?.ADMIN?.announcements === 'boolean'
              ? raw.rankFeatures.ADMIN.announcements
              : current.rankFeatures.ADMIN.announcements,
          serverHealth:
            typeof raw.rankFeatures?.ADMIN?.serverHealth === 'boolean'
              ? raw.rankFeatures.ADMIN.serverHealth
              : current.rankFeatures.ADMIN.serverHealth,
        },
      },
    };

    const db = getDb();
    setSetting<DashboardConfig>(db, 'dashboardConfig', next);
    logSecurityEvent(db, {
      actorUsername: admin.username,
      actorRank: 'OWNER',
      action: 'DASHBOARD_CUSTOMIZED',
      targetType: 'CUSTOMIZATION',
      targetRef: 'dashboardConfig',
      details: `Density=${next.layoutDensity}`,
      ip: req.ip || '',
    });
    logStaffActivity(db, admin.username, 'OWNER', 'CUSTOMIZATION', 'Updated Admin Dashboard customization & rank features');

    res.json({ ok: true, dashboardConfig: next });
  });

  return router;
}
