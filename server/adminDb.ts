import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_PATH = path.resolve(DATA_DIR, 'chickenduck.db');

export type StaffRank = 'OWNER' | 'HEAD_ADMIN' | 'ADMIN';
export type UserRole = StaffRank | 'USER';
export type UserStatus = 'ACTIVE' | 'MUTED' | 'SUSPENDED' | 'BANNED';

export interface StaffPermissions {
  canViewUsers: boolean;
  canWarn: boolean;
  canMute: boolean;
  canSuspend: boolean;
  canTemporaryBan: boolean;
  canPermanentBan: boolean;
  canUnban: boolean;
  canReviewReports: boolean;
  canRemoveContent: boolean;
  canPublishAnnouncements: boolean;
  canManageServer: boolean;
  canViewAnalytics: boolean;
  canViewStaffActivity: boolean;
  canViewSecurityLogs: boolean;
  canManageAdmins: boolean;
  canManageHeadAdmins: boolean;
  canManageGlobalSettings: boolean;
  canCustomizeDashboard: boolean;
}

export const OWNER_PERMISSIONS: StaffPermissions = {
  canViewUsers: true,
  canWarn: true,
  canMute: true,
  canSuspend: true,
  canTemporaryBan: true,
  canPermanentBan: true,
  canUnban: true,
  canReviewReports: true,
  canRemoveContent: true,
  canPublishAnnouncements: true,
  canManageServer: true,
  canViewAnalytics: true,
  canViewStaffActivity: true,
  canViewSecurityLogs: true,
  canManageAdmins: true,
  canManageHeadAdmins: true,
  canManageGlobalSettings: true,
  canCustomizeDashboard: true,
};

export const DEFAULT_HEAD_ADMIN_PERMISSIONS: StaffPermissions = {
  canViewUsers: true,
  canWarn: true,
  canMute: true,
  canSuspend: true,
  canTemporaryBan: true,
  canPermanentBan: true,
  canUnban: true,
  canReviewReports: true,
  canRemoveContent: true,
  canPublishAnnouncements: true,
  canManageServer: false,
  canViewAnalytics: true,
  canViewStaffActivity: true,
  canViewSecurityLogs: false,
  canManageAdmins: false, // Owner must explicitly grant this
  canManageHeadAdmins: false,
  canManageGlobalSettings: false,
  canCustomizeDashboard: false,
};

export const DEFAULT_ADMIN_PERMISSIONS: StaffPermissions = {
  canViewUsers: true,
  canWarn: true,
  canMute: true,
  canSuspend: false,
  canTemporaryBan: true,
  canPermanentBan: false,
  canUnban: false,
  canReviewReports: true,
  canRemoveContent: true,
  canPublishAnnouncements: false,
  canManageServer: false,
  canViewAnalytics: false,
  canViewStaffActivity: false,
  canViewSecurityLogs: false,
  canManageAdmins: false,
  canManageHeadAdmins: false,
  canManageGlobalSettings: false,
  canCustomizeDashboard: false,
};

export interface DashboardConfig {
  showTrafficChart: boolean;
  showTopGamesChart: boolean;
  showStaffActivity: boolean;
  showRecentLogs: boolean;
  layoutDensity: 'comfortable' | 'compact';
  rankFeatures: {
    HEAD_ADMIN: {
      analytics: boolean;
      announcements: boolean;
      serverHealth: boolean;
      staffActivity: boolean;
    };
    ADMIN: {
      analytics: boolean;
      announcements: boolean;
      serverHealth: boolean;
    };
  };
}

export interface GlobalSettings {
  registrationOpen: boolean;
  guestPlayAllowed: boolean;
  chatEnabled: boolean;
  reportsEnabled: boolean;
  allowBanAppeals: boolean;
}

export interface MaintenanceConfig {
  enabled: boolean;
  message: string;
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedDefaults(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL DEFAULT '',
      password_salt TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar TEXT NOT NULL DEFAULT '',
      favorites_json TEXT NOT NULL DEFAULT '[]',
      recent_json TEXT NOT NULL DEFAULT '[]',
      role TEXT NOT NULL DEFAULT 'USER' CHECK(role IN ('OWNER','HEAD_ADMIN','ADMIN','USER')),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','MUTED','SUSPENDED','BANNED')),
      muted_until INTEGER,
      suspended_until INTEGER,
      warnings_count INTEGER NOT NULL DEFAULT 0,
      games_played INTEGER NOT NULL DEFAULT 0,
      last_active_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      is_online INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      jti TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      jti TEXT PRIMARY KEY,
      staff_id TEXT NOT NULL,
      rank TEXT NOT NULL,
      username TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_accounts (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      rank TEXT NOT NULL CHECK(rank IN ('OWNER','HEAD_ADMIN','ADMIN')),
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      assigned_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_login_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS bans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      ban_type TEXT NOT NULL CHECK(ban_type IN ('PERMANENT','TEMPORARY')),
      reason TEXT NOT NULL,
      moderator_username TEXT NOT NULL,
      moderator_rank TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      unbanned_by TEXT,
      unbanned_at INTEGER,
      unban_reason TEXT
    );

    CREATE TABLE IF NOT EXISTS warnings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      reason TEXT NOT NULL,
      moderator_username TEXT NOT NULL,
      moderator_rank TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ban_appeals (
      id TEXT PRIMARY KEY,
      ban_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
      reviewed_by TEXT,
      review_note TEXT,
      created_at INTEGER NOT NULL,
      reviewed_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_username TEXT NOT NULL,
      target_type TEXT NOT NULL CHECK(target_type IN ('USER','GAME','CHAT','OTHER')),
      target_ref TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','RESOLVED','REJECTED')),
      moderator_notes TEXT NOT NULL DEFAULT '',
      handled_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'INFO' CHECK(severity IN ('INFO','ALERT','EVENT')),
      pinned INTEGER NOT NULL DEFAULT 0,
      author_username TEXT NOT NULL,
      author_rank TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_logs (
      id TEXT PRIMARY KEY,
      actor_username TEXT NOT NULL,
      actor_rank TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_ref TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_activity (
      id TEXT PRIMARY KEY,
      staff_username TEXT NOT NULL,
      staff_rank TEXT NOT NULL,
      event_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      target_min_rank TEXT NOT NULL DEFAULT 'ADMIN' CHECK(target_min_rank IN ('ADMIN','HEAD_ADMIN','OWNER')),
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analytics_daily (
      day_key TEXT PRIMARY KEY,
      visits INTEGER NOT NULL DEFAULT 0,
      game_launches INTEGER NOT NULL DEFAULT 0,
      new_users INTEGER NOT NULL DEFAULT 0,
      moderation_actions INTEGER NOT NULL DEFAULT 0,
      reports_filed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS game_stats (
      game_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      plays INTEGER NOT NULL DEFAULT 0,
      is_disabled INTEGER NOT NULL DEFAULT 0,
      removed_reason TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS server_errors (
      id TEXT PRIMARY KEY,
      route TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  const existingCols = new Set(
    (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!existingCols.has('email')) {
    db.exec("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT '';");
  }
  if (!existingCols.has('password_salt')) {
    db.exec("ALTER TABLE users ADD COLUMN password_salt TEXT NOT NULL DEFAULT '';");
  }
  if (!existingCols.has('password_hash')) {
    db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT '';");
  }
  if (!existingCols.has('favorites_json')) {
    db.exec("ALTER TABLE users ADD COLUMN favorites_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!existingCols.has('recent_json')) {
    db.exec("ALTER TABLE users ADD COLUMN recent_json TEXT NOT NULL DEFAULT '[]';");
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
    ON users(email COLLATE NOCASE)
    WHERE email != '';
  `);
}

export function getPersistentSecret(db: DatabaseSync, key: string, envOverride?: string): string {
  if (envOverride && envOverride.trim().length >= 16) {
    return envOverride.trim();
  }
  const existing = getSetting<string>(db, key, '');
  if (typeof existing === 'string' && existing.length >= 32) {
    return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  setSetting(db, key, generated);
  return generated;
}

export function hashStaffPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

export function verifyStaffPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!password || !salt || !expectedHash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function getSetting<T>(db: DatabaseSync, key: string, fallback: T): T {
  const row = db.prepare('SELECT value_json FROM site_settings WHERE key = ?').get(key) as
    | { value_json: string }
    | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export function setSetting<T>(db: DatabaseSync, key: string, value: T): void {
  db.prepare(
    'INSERT INTO site_settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json'
  ).run(key, JSON.stringify(value));
}

export function dayKeyFor(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export function incrementDailyMetric(
  db: DatabaseSync,
  column: 'visits' | 'game_launches' | 'new_users' | 'moderation_actions' | 'reports_filed',
  amount = 1
): void {
  const key = dayKeyFor();
  db.prepare('INSERT OR IGNORE INTO analytics_daily (day_key) VALUES (?)').run(key);
  if (column === 'visits') {
    db.prepare('UPDATE analytics_daily SET visits = visits + ? WHERE day_key = ?').run(amount, key);
  } else if (column === 'game_launches') {
    db.prepare('UPDATE analytics_daily SET game_launches = game_launches + ? WHERE day_key = ?').run(amount, key);
  } else if (column === 'new_users') {
    db.prepare('UPDATE analytics_daily SET new_users = new_users + ? WHERE day_key = ?').run(amount, key);
  } else if (column === 'moderation_actions') {
    db.prepare('UPDATE analytics_daily SET moderation_actions = moderation_actions + ? WHERE day_key = ?').run(amount, key);
  } else if (column === 'reports_filed') {
    db.prepare('UPDATE analytics_daily SET reports_filed = reports_filed + ? WHERE day_key = ?').run(amount, key);
  }
}

export function createId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function logSecurityEvent(
  db: DatabaseSync,
  params: {
    actorUsername: string;
    actorRank: string;
    action: string;
    targetType: string;
    targetRef: string;
    details?: string;
    ip?: string;
  }
): void {
  db.prepare(
    `INSERT INTO security_logs (id, actor_username, actor_rank, action, target_type, target_ref, details, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    createId('LOG'),
    params.actorUsername,
    params.actorRank,
    params.action,
    params.targetType,
    params.targetRef,
    params.details || '',
    params.ip || '',
    Date.now()
  );
}

export function logStaffActivity(
  db: DatabaseSync,
  staffUsername: string,
  staffRank: string,
  eventType: string,
  summary: string
): void {
  db.prepare(
    `INSERT INTO staff_activity (id, staff_username, staff_rank, event_type, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(createId('ACT'), staffUsername, staffRank, eventType, summary, Date.now());
}

export function pushStaffNotification(
  db: DatabaseSync,
  category: string,
  title: string,
  message: string,
  targetMinRank: StaffRank = 'ADMIN'
): void {
  db.prepare(
    `INSERT INTO notifications (id, category, title, message, target_min_rank, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(createId('NTF'), category, title, message, targetMinRank, Date.now());
}

function seedDefaults(db: DatabaseSync): void {
  const now = Date.now();

  // Ensure canonical Owner staff record exists (authenticates via server Owner access code)
  const ownerRow = db.prepare("SELECT id FROM staff_accounts WHERE rank = 'OWNER' LIMIT 1").get();
  if (!ownerRow) {
    const dummySalt = crypto.randomBytes(16).toString('hex');
    const dummyHash = crypto.randomBytes(64).toString('hex');
    db.prepare(
      `INSERT INTO staff_accounts (id, username, display_name, rank, password_salt, password_hash, permissions_json, is_active, assigned_by, created_at)
       VALUES (?, ?, ?, 'OWNER', ?, ?, ?, 1, 'SYSTEM', ?)`
    ).run('STF-OWNER', 'Owner', 'Server Owner', dummySalt, dummyHash, JSON.stringify(OWNER_PERMISSIONS), now);
  }

  // Default site settings
  if (!db.prepare("SELECT key FROM site_settings WHERE key = 'maintenanceMode'").get()) {
    setSetting<MaintenanceConfig>(db, 'maintenanceMode', {
      enabled: false,
      message: 'Scheduled server maintenance is currently underway. Normal gameplay will resume shortly.',
    });
  }

  if (!db.prepare("SELECT key FROM site_settings WHERE key = 'globalSettings'").get()) {
    setSetting<GlobalSettings>(db, 'globalSettings', {
      registrationOpen: true,
      guestPlayAllowed: true,
      chatEnabled: true,
      reportsEnabled: true,
      allowBanAppeals: true,
    });
  }

  if (!db.prepare("SELECT key FROM site_settings WHERE key = 'dashboardConfig'").get()) {
    setSetting<DashboardConfig>(db, 'dashboardConfig', {
      showTrafficChart: true,
      showTopGamesChart: true,
      showStaffActivity: true,
      showRecentLogs: true,
      layoutDensity: 'comfortable',
      rankFeatures: {
        HEAD_ADMIN: {
          analytics: true,
          announcements: true,
          serverHealth: true,
          staffActivity: true,
        },
        ADMIN: {
          analytics: true,
          announcements: false,
          serverHealth: true,
        },
      },
    });
  }

  // Sync catalog games into game_stats if missing
  const gamesJsonPath = path.resolve(__dirname, '..', 'games.json');
  if (fs.existsSync(gamesJsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(gamesJsonPath, 'utf8')) as {
        games?: Array<{ id?: string; title?: string }>;
      };
      if (Array.isArray(parsed.games)) {
        const stmt = db.prepare(
          `INSERT OR IGNORE INTO game_stats (game_id, title, plays, is_disabled, updated_at)
           VALUES (?, ?, ?, 0, ?)`
        );
        for (const g of parsed.games) {
          if (g.id && g.title) {
            stmt.run(g.id, g.title, 0, now);
          }
        }
      }
    } catch {
      // Ignore parse failure during seeding
    }
  }

  // Ensure today's daily analytics row exists
  db.prepare('INSERT OR IGNORE INTO analytics_daily (day_key) VALUES (?)').run(dayKeyFor(now));
}

export function expireTemporaryActions(db: DatabaseSync): void {
  const now = Date.now();
  // Expire temporary bans
  const expiredBans = db
    .prepare(
      "SELECT id, user_id, username FROM bans WHERE is_active = 1 AND ban_type = 'TEMPORARY' AND expires_at IS NOT NULL AND expires_at <= ?"
    )
    .all(now) as Array<{ id: string; user_id: string; username: string }>;

  for (const ban of expiredBans) {
    db.prepare("UPDATE bans SET is_active = 0, unbanned_by = 'SYSTEM_EXPIRY', unbanned_at = ?, unban_reason = 'Temporary ban expired' WHERE id = ?").run(
      now,
      ban.id
    );
    db.prepare("UPDATE users SET status = 'ACTIVE' WHERE id = ? AND status = 'BANNED'").run(ban.user_id);
  }

  // Expire temporary mutes
  db.prepare(
    "UPDATE users SET status = 'ACTIVE', muted_until = NULL WHERE status = 'MUTED' AND muted_until IS NOT NULL AND muted_until <= ?"
  ).run(now);

  // Expire temporary suspensions
  db.prepare(
    "UPDATE users SET status = 'ACTIVE', suspended_until = NULL WHERE status = 'SUSPENDED' AND suspended_until IS NOT NULL AND suspended_until <= ?"
  ).run(now);
}

export function resolveEffectivePermissions(
  rank: StaffRank,
  rawPermJson: string,
  dashCfg: DashboardConfig
): StaffPermissions {
  if (rank === 'OWNER') return { ...OWNER_PERMISSIONS };

  const base = rank === 'HEAD_ADMIN' ? { ...DEFAULT_HEAD_ADMIN_PERMISSIONS } : { ...DEFAULT_ADMIN_PERMISSIONS };
  try {
    const parsed = JSON.parse(rawPermJson || '{}') as Partial<StaffPermissions>;
    for (const key of Object.keys(base) as Array<keyof StaffPermissions>) {
      if (typeof parsed[key] === 'boolean') {
        base[key] = parsed[key];
      }
    }
  } catch {
    // Keep defaults
  }

  // Hard security ceilings regardless of stored flags
  if (rank === 'HEAD_ADMIN') {
    base.canManageHeadAdmins = false;
    base.canViewSecurityLogs = false;
    base.canManageGlobalSettings = false;
    base.canCustomizeDashboard = false;
    if (!dashCfg.rankFeatures.HEAD_ADMIN.analytics) base.canViewAnalytics = false;
    if (!dashCfg.rankFeatures.HEAD_ADMIN.announcements) base.canPublishAnnouncements = false;
    if (!dashCfg.rankFeatures.HEAD_ADMIN.staffActivity) base.canViewStaffActivity = false;
    if (!dashCfg.rankFeatures.HEAD_ADMIN.serverHealth) base.canManageServer = false;
  } else if (rank === 'ADMIN') {
    base.canManageAdmins = false;
    base.canManageHeadAdmins = false;
    base.canViewSecurityLogs = false;
    base.canManageGlobalSettings = false;
    base.canCustomizeDashboard = false;
    base.canViewStaffActivity = false;
    base.canManageServer = false;
    if (!dashCfg.rankFeatures.ADMIN.analytics) base.canViewAnalytics = false;
    if (!dashCfg.rankFeatures.ADMIN.announcements) base.canPublishAnnouncements = false;
  }

  return base;
}

export function rankWeight(rank: StaffRank): number {
  if (rank === 'OWNER') return 3;
  if (rank === 'HEAD_ADMIN') return 2;
  return 1;
}
