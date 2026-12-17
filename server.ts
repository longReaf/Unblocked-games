import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createId, getDb } from './server/adminDb.ts';
import { createAuthRouter } from './server/authRoutes.ts';
import { createAdminRouter } from './server/adminRoutes.ts';
import { createChessRouter } from './server/chessRoutes.ts';
import { attachChessWebSocket } from './server/chessRealtime.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Server-only salted scrypt verifier for the configured default access code.
const DEFAULT_CODE_SALT = '673d39efb19527e1cf21c24d203f85aa';
const DEFAULT_CODE_HASH =
  'a84053907c383fd141cffeb6aa3b838f22a03f38b69706f2fdda56fb88b1c7c9d82fa9c50a04b3d143fe5e468a3fcdadcbee1730d5f0e9869ba91ec0d779b7ed';

// Ephemeral per-process HMAC secret unless explicitly configured via server env.
const SESSION_SECRET = process.env.UTILITIES_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const revokedTokenIds = new Set<string>();

interface TokenPayload {
  scope: 'utilities';
  iat: number;
  exp: number;
  jti: string;
}

interface RateBucket {
  timestamps: number[];
}

const verifyAttemptsByIp = new Map<string, RateBucket>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_ATTEMPTS = 25;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = verifyAttemptsByIp.get(ip) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (bucket.timestamps.length >= RATE_MAX_ATTEMPTS) {
    verifyAttemptsByIp.set(ip, bucket);
    return true;
  }
  bucket.timestamps.push(now);
  verifyAttemptsByIp.set(ip, bucket);
  return false;
}

function verifyAccessCode(candidate: string): boolean {
  if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > 128) {
    return false;
  }

  const configuredCode = process.env.UTILITIES_ACCESS_CODE;
  if (configuredCode && configuredCode.length > 0) {
    const candidateDigest = crypto.createHash('sha256').update(candidate, 'utf8').digest();
    const expectedDigest = crypto.createHash('sha256').update(configuredCode, 'utf8').digest();
    return crypto.timingSafeEqual(candidateDigest, expectedDigest);
  }

  const derived = crypto.scryptSync(candidate, DEFAULT_CODE_SALT, 64);
  const expected = Buffer.from(DEFAULT_CODE_HASH, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function issueUtilitiesToken(): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + TOKEN_TTL_MS;
  const payload: TokenPayload = {
    scope: 'utilities',
    iat: now,
    exp: expiresAt,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return { token: `${payloadB64}.${sigB64}`, expiresAt };
}

function parseAndVerifyToken(authHeader: string | undefined): TokenPayload | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as TokenPayload;
    if (
      !decoded ||
      decoded.scope !== 'utilities' ||
      typeof decoded.exp !== 'number' ||
      typeof decoded.jti !== 'string' ||
      decoded.exp <= Date.now() ||
      revokedTokenIds.has(decoded.jti)
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function requireUtilitiesAuth(req: Request, res: Response, next: NextFunction): void {
  const verified = parseAndVerifyToken(req.headers.authorization);
  if (!verified) {
    res.status(401).json({ ok: false, error: 'Utilities access verification required.' });
    return;
  }
  res.locals.utilitiesSession = verified;
  next();
}

const UTILITIES_PANEL_HTML = `
  <div class="utilities-unlocked-banner">
    <span class="utilities-unlocked-tag">Verified Access</span>
    <button type="button" class="btn-ghost" id="lockUtilitiesBtn">Lock Utilities</button>
  </div>

  <p class="modal-intro">
    Customize tab cloaking, quick study decoy shortcuts, and JSON backups for your browser data.
  </p>

  <div class="utilities-stack">
    <section class="utility-block" aria-labelledby="cloakSectionTitle">
      <div class="utility-head">
        <div>
          <h3 class="utility-title" id="cloakSectionTitle">Tab Cloak</h3>
          <p class="utility-desc">Disguise the browser tab title and icon while keeping your session open.</p>
        </div>
        <button type="button" class="footer-link-btn" id="resetCloakBtn">Reset Default</button>
      </div>
      <div class="cloak-presets" id="cloakPresets">
        <button type="button" class="tab-btn is-active" data-cloak="default">ChickenDuck</button>
        <button type="button" class="tab-btn" data-cloak="docs">Google Docs</button>
        <button type="button" class="tab-btn" data-cloak="drive">Google Drive</button>
        <button type="button" class="tab-btn" data-cloak="wiki">Wikipedia</button>
        <button type="button" class="tab-btn" data-cloak="canvas">Canvas</button>
      </div>
      <div class="form-row">
        <label for="customCloakTitleInput">Custom Tab Title (optional)</label>
        <div class="inline-field-row">
          <input
            id="customCloakTitleInput"
            type="text"
            maxlength="64"
            placeholder="e.g. Biology Study Guide"
          />
          <button type="button" class="btn-secondary" id="applyCustomCloakBtn">Apply</button>
        </div>
      </div>
    </section>

    <section class="utility-block" aria-labelledby="panicSectionTitle">
      <div class="utility-head">
        <div>
          <h3 class="utility-title" id="panicSectionTitle">Study Cloak &amp; Panic Key</h3>
          <p class="utility-desc">
            Press the backtick key (<kbd>\`</kbd>) outside text inputs or click below to switch instantly to clean study notes.
          </p>
        </div>
        <button type="button" class="btn-secondary" id="togglePanicKeyBtn" aria-pressed="true">Hotkey: On</button>
      </div>
      <div class="utility-actions">
        <button type="button" class="btn-primary" id="launchPanicFromModalBtn">Activate Study Cloak</button>
      </div>
    </section>

    <section class="utility-block" aria-labelledby="backupSectionTitle">
      <div class="utility-head">
        <div>
          <h3 class="utility-title" id="backupSectionTitle">Backup &amp; Restore Data</h3>
          <p class="utility-desc">
            Export your local accounts, play history, favorites, custom games, requests, and utility preferences to JSON.
          </p>
        </div>
      </div>
      <div class="utility-actions">
        <button type="button" class="btn-secondary" id="exportBackupBtn">Export Backup (.json)</button>
        <label for="importBackupInput" class="btn-secondary file-trigger-btn">Import Backup (.json)</label>
        <input id="importBackupInput" type="file" accept="application/json,.json" class="sr-only" />
      </div>
    </section>

    <section class="utility-block" aria-labelledby="sourceCodeSectionTitle">
      <div class="utility-head">
        <div>
          <h3 class="utility-title" id="sourceCodeSectionTitle">Download Entire Site Code</h3>
          <p class="utility-desc">
            Download every HTML, CSS, JavaScript, and JSON file labeled in one file, or as a merged single-file HTML bundle.
          </p>
        </div>
      </div>
      <div class="utility-actions">
        <button type="button" class="btn-primary" id="downloadLabeledCodeBtn">Download All Code (Labeled .txt)</button>
        <button type="button" class="btn-secondary" id="downloadSingleHtmlBtn">Download Single-File HTML (.html)</button>
      </div>
      <p class="form-error hidden" id="utilityStatusError"></p>
      <p class="form-success hidden" id="utilityStatusSuccess"></p>
    </section>
  </div>

  <div class="modal-actions">
    <button type="button" class="btn-primary" id="doneUtilitiesBtn">Done</button>
  </div>
`;

const PANIC_SCREEN_HTML = `
  <section class="panic-screen hidden" id="panicScreen" aria-label="Study Notes View">
    <header class="panic-topbar">
      <span class="panic-doc-name">AP Biology — Unit 3 Study Notes</span>
      <button type="button" class="panic-exit-btn" id="exitPanicBtn">Exit Study View</button>
    </header>
    <article class="panic-article">
      <h1>Cellular Respiration &amp; Energy Transfer</h1>
      <p class="panic-meta">Last edited today · Review Outline</p>
      <h2>1. Glycolysis Overview</h2>
      <p>
        Glycolysis takes place in the cytosol and converts a six-carbon glucose molecule into two three-carbon pyruvate molecules. The pathway invests 2 ATP in early phosphorylation steps and produces 4 ATP along with 2 NADH, yielding a net gain of 2 ATP per glucose molecule.
      </p>
      <h2>2. Citric Acid Cycle</h2>
      <p>
        Inside the mitochondrial matrix, pyruvate is oxidized into acetyl-CoA before entering the citric acid cycle. Each turn of the cycle releases carbon dioxide and transfers high-energy electrons to NAD+ and FAD, generating NADH and FADH2 for oxidative phosphorylation.
      </p>
      <h2>3. Oxidative Phosphorylation</h2>
      <p>
        Electrons carried by NADH and FADH2 pass through protein complexes along the inner mitochondrial membrane, pumping protons into the intermembrane space. The resulting electrochemical gradient drives ATP synthase to phosphorylate ADP into ATP, with oxygen serving as the final electron acceptor.
      </p>
    </article>
  </section>
`;

function buildAllowedSiteSourceBundle() {
  const sourceEntries = [
    { path: 'index.html', label: 'HTML Structure (index.html)' },
    { path: 'src/styles.css', label: 'Chrome Neon Stylesheet (src/styles.css)' },
    { path: 'src/arenaFx.js', label: 'Esports Visuals, Parallax & Scroll Animations (src/arenaFx.js)' },
    { path: 'src/admin.js', label: 'Admin & Server Management Command Center (src/admin.js)' },
    { path: 'src/main.js', label: 'Main App, Catalog, Accounts & Utilities (src/main.js)' },
    { path: 'src/messaging.js', label: 'Discord-Style Messaging & Groups (src/messaging.js)' },
    { path: 'src/chess/chessArena.js', label: 'Chess Arena Controller (src/chess/chessArena.js)' },
    { path: 'src/chess/boardRenderer.js', label: 'Interactive Chessboard Renderer (src/chess/boardRenderer.js)' },
    { path: 'src/chess/boardDesigner.js', label: 'Chessboard & Piece Studio (src/chess/boardDesigner.js)' },
    { path: 'src/chess/pieceStyles.js', label: '8 Built-in Chess Piece Styles (src/chess/pieceStyles.js)' },
    { path: 'src/chess/stockfishAnalyzer.js', label: 'Stockfish 19 Game Review Engine (src/chess/stockfishAnalyzer.js)' },
    { path: 'src/chess/chessData.js', label: 'Chess Puzzles & Openings Library (src/chess/chessData.js)' },
    { path: 'games.json', label: 'Game Catalog JSON (games.json)' },
    { path: 'vite.config.js', label: 'Vite Build Config (vite.config.js)' },
    { path: 'package.json', label: 'Package Manifest (package.json)' },
  ];

  const files = [];
  for (const entry of sourceEntries) {
    const absPath = path.resolve(__dirname, entry.path);
    if (!absPath.startsWith(__dirname + path.sep)) continue;
    if (fs.existsSync(absPath)) {
      files.push({
        path: entry.path,
        label: entry.label,
        content: fs.readFileSync(absPath, 'utf8'),
      });
    }
  }

  return {
    name: 'ChickenDuck',
    generatedAt: new Date().toISOString(),
    files,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // Ensure SQLite administration & site database is ready
  getDb();

  // Chess endpoints accept higher JSON limit for validated cropped board/piece textures
  app.use('/api/chess', express.json({ limit: '1500kb' }), createChessRouter());

  app.use(express.json({ limit: '256kb' }));

  // Never expose server secrets, server entrypoint, database, or unauthenticated source bundles over HTTP
  app.use((req, res, next) => {
    const normalized = req.path.toLowerCase();
    if (
      normalized === '/server.ts' ||
      normalized.startsWith('/server/') ||
      normalized.startsWith('/data/') ||
      normalized === '/site-source.json' ||
      normalized.startsWith('/.env')
    ) {
      res.status(403).json({ ok: false, error: 'Forbidden' });
      return;
    }
    next();
  });

  app.use('/api', createAuthRouter());
  app.use('/api', createAdminRouter());

  app.get('/api/utilities/status', (req, res) => {
    const session = parseAndVerifyToken(req.headers.authorization);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ unlocked: Boolean(session) });
  });

  app.post('/api/utilities/verify', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Too many verification attempts. Please wait a moment and try again.',
      });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!verifyAccessCode(code)) {
      res.status(401).json({
        ok: false,
        error: 'Access denied. Incorrect code — check uppercase and lowercase characters.',
      });
      return;
    }

    const { token, expiresAt } = issueUtilitiesToken();
    res.json({ ok: true, token, expiresAt });
  });

  app.post('/api/utilities/lock', (req, res) => {
    const session = parseAndVerifyToken(req.headers.authorization);
    if (session) {
      revokedTokenIds.add(session.jti);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  app.get('/api/utilities/panel', requireUtilitiesAuth, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      panelHtml: UTILITIES_PANEL_HTML,
      panicHtml: PANIC_SCREEN_HTML,
    });
  });

  app.get('/api/utilities/site-source', requireUtilitiesAuth, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildAllowedSiteSourceBundle());
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    try {
      const db = getDb();
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      db.prepare('INSERT INTO server_errors (id, route, message, created_at) VALUES (?, ?, ?, ?)').run(
        createId('ERR'),
        `${req.method} ${req.path}`.slice(0, 100),
        msg.slice(0, 240),
        Date.now()
      );
    } catch {
      // Ignore secondary logging error
    }
    if (!res.headersSent) {
      res.status(500).json({ ok: false, error: 'Internal server error.' });
    }
  });

  const httpServer = http.createServer(app);
  attachChessWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ChickenDuck server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
