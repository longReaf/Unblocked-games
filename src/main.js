import { createDiscordModule } from './messaging.js';

const STORAGE_FAVS = 'arcadedeck_favorites';
const STORAGE_RECENT = 'arcadedeck_recent';
const STORAGE_CUSTOM = 'arcadedeck_custom_games';
const STORAGE_ACCOUNTS = 'arcadedeck_accounts';
const STORAGE_SESSION = 'arcadedeck_session';
const STORAGE_REQUESTS = 'arcadedeck_requests';
const STORAGE_UTILS = 'arcadedeck_utilities';

let discord = null;

const DEFAULT_TITLE = 'ChickenDuck — Unblocked Browser Games';
const DEFAULT_FAVICON = './src/assets/images/image_c5d55eb4.png';
const FALLBACK_CATALOG_GAMES = [
  {
    id: '1v1-lol',
    title: '1v1.LOL',
    category: 'Action',
    controls: 'WASD + Mouse',
    description: 'Competitive third-person building and arena shooter where you construct cover and duel opponents.',
    coverImage: './src/assets/images/image_ce87ad42.png',
    aspectRatio: '16/10',
    featured: true,
    iframe: '<iframe src="https://1v1lolreloaded.com/index.html" allowfullscreen="true" border="0" frameborder="0" scrolling="no"></iframe>',
  },
];

function makeSvgIcon(bg, fg, letter) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="${bg}"/><text x="32" y="43" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="34" fill="${fg}">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const CLOAK_PRESETS = {
  default: { title: DEFAULT_TITLE, icon: DEFAULT_FAVICON, type: 'image/png' },
  docs: { title: 'Google Docs', icon: makeSvgIcon('#2563eb', '#ffffff', 'D'), type: 'image/svg+xml' },
  drive: { title: 'My Drive - Google Drive', icon: makeSvgIcon('#0f766e', '#ffffff', '▲'), type: 'image/svg+xml' },
  wiki: { title: 'Cellular respiration - Wikipedia', icon: makeSvgIcon('#f8fafc', '#0f172a', 'W'), type: 'image/svg+xml' },
  canvas: { title: 'Dashboard', icon: makeSvgIcon('#dc2626', '#ffffff', 'C'), type: 'image/svg+xml' },
};

const state = {
  catalog: [],
  customGames: [],
  requests: [],
  favorites: new Set(),
  recent: [],
  currentUser: null,
  authMode: 'login',
  activeView: 'all',
  activeCategory: 'All',
  searchQuery: '',
  activeGameId: null,
  isDimmed: false,
  isPanicOpen: false,
  sessionStartedAt: null,
  sessionTimerId: null,
  utilities: {
    cloakId: 'default',
    customTitle: '',
    panicEnabled: true,
    aspectRatio: '16/10',
  },
};

const els = {
  brandHome: document.getElementById('brandHome'),
  navLinks: Array.from(document.querySelectorAll('.nav-link[data-view]')),
  openAddModalBtn: document.getElementById('openAddModalBtn'),
  footerAddGameBtn: document.getElementById('footerAddGameBtn'),
  headerAuthBtn: document.getElementById('headerAuthBtn'),
  randomGameBtn: document.getElementById('randomGameBtn'),
  accountHero: document.getElementById('accountHero'),
  heroSignedOutView: document.getElementById('heroSignedOutView'),
  heroSignedInView: document.getElementById('heroSignedInView'),
  heroAuthTitle: document.getElementById('heroAuthTitle'),
  heroAuthSubtitle: document.getElementById('heroAuthSubtitle'),
  heroTabLogin: document.getElementById('heroTabLogin'),
  heroTabSignup: document.getElementById('heroTabSignup'),
  heroAuthForm: document.getElementById('heroAuthForm'),
  heroUsernameInput: document.getElementById('heroUsernameInput'),
  heroPasswordInput: document.getElementById('heroPasswordInput'),
  heroConfirmRow: document.getElementById('heroConfirmRow'),
  heroConfirmInput: document.getElementById('heroConfirmInput'),
  heroAuthError: document.getElementById('heroAuthError'),
  heroAuthSubmitBtn: document.getElementById('heroAuthSubmitBtn'),
  accountGreeting: document.getElementById('accountGreeting'),
  accountStats: document.getElementById('accountStats'),
  viewHistoryBtn: document.getElementById('viewHistoryBtn'),
  viewFavoritesBtn: document.getElementById('viewFavoritesBtn'),
  logoutBtn: document.getElementById('logoutBtn'),
  viewJsonBtn: document.getElementById('viewJsonBtn'),
  playerStage: document.getElementById('playerStage'),
  backToLibraryBtn: document.getElementById('backToLibraryBtn'),
  playerTitle: document.getElementById('playerTitle'),
  playerSubtitle: document.getElementById('playerSubtitle'),
  playerDescription: document.getElementById('playerDescription'),
  playerSourceNote: document.getElementById('playerSourceNote'),
  iframeContainer: document.getElementById('iframeContainer'),
  openDirectLink: document.getElementById('openDirectLink'),
  favoriteActiveBtn: document.getElementById('favoriteActiveBtn'),
  reloadFrameBtn: document.getElementById('reloadFrameBtn'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),
  catalogSection: document.getElementById('catalogSection'),
  categoryTabs: Array.from(document.querySelectorAll('.tab-btn[data-category]')),
  searchInput: document.getElementById('searchInput'),
  catalogHeading: document.getElementById('catalogHeading'),
  catalogCount: document.getElementById('catalogCount'),
  gamesGrid: document.getElementById('gamesGrid'),
  emptyState: document.getElementById('emptyState'),
  emptyTitle: document.getElementById('emptyTitle'),
  emptyDesc: document.getElementById('emptyDesc'),
  resetFiltersBtn: document.getElementById('resetFiltersBtn'),
  emptyAddGameBtn: document.getElementById('emptyAddGameBtn'),
  authModal: document.getElementById('authModal'),
  authModalTitle: document.getElementById('authModalTitle'),
  authModalIntro: document.getElementById('authModalIntro'),
  authTabLogin: document.getElementById('authTabLogin'),
  authTabSignup: document.getElementById('authTabSignup'),
  closeAuthModalBtn: document.getElementById('closeAuthModalBtn'),
  cancelAuthBtn: document.getElementById('cancelAuthBtn'),
  authForm: document.getElementById('authForm'),
  authUsernameInput: document.getElementById('authUsernameInput'),
  authPasswordInput: document.getElementById('authPasswordInput'),
  authConfirmRow: document.getElementById('authConfirmRow'),
  authConfirmInput: document.getElementById('authConfirmInput'),
  authError: document.getElementById('authError'),
  authSubmitBtn: document.getElementById('authSubmitBtn'),
  addModal: document.getElementById('addModal'),
  closeAddModalBtn: document.getElementById('closeAddModalBtn'),
  cancelAddBtn: document.getElementById('cancelAddBtn'),
  addGameForm: document.getElementById('addGameForm'),
  gameTitleInput: document.getElementById('gameTitleInput'),
  gameCategoryInput: document.getElementById('gameCategoryInput'),
  gameControlsInput: document.getElementById('gameControlsInput'),
  gameIframeInput: document.getElementById('gameIframeInput'),
  gameDescInput: document.getElementById('gameDescInput'),
  formError: document.getElementById('formError'),
  jsonModal: document.getElementById('jsonModal'),
  closeJsonModalBtn: document.getElementById('closeJsonModalBtn'),
  doneJsonBtn: document.getElementById('doneJsonBtn'),
  copyJsonBtn: document.getElementById('copyJsonBtn'),
  jsonPreviewCode: document.getElementById('jsonPreviewCode'),
  openRequestModalBtn: document.getElementById('openRequestModalBtn'),
  footerRequestGameBtn: document.getElementById('footerRequestGameBtn'),
  requestModal: document.getElementById('requestModal'),
  closeRequestModalBtn: document.getElementById('closeRequestModalBtn'),
  cancelRequestBtn: document.getElementById('cancelRequestBtn'),
  requestGameForm: document.getElementById('requestGameForm'),
  requestTitleInput: document.getElementById('requestTitleInput'),
  requestCategoryInput: document.getElementById('requestCategoryInput'),
  requestUrlInput: document.getElementById('requestUrlInput'),
  requestNotesInput: document.getElementById('requestNotesInput'),
  requestError: document.getElementById('requestError'),
  requestSuccess: document.getElementById('requestSuccess'),
  requestsList: document.getElementById('requestsList'),
  copyRequestsBtn: document.getElementById('copyRequestsBtn'),
  siteFavicon: document.getElementById('siteFavicon'),
  sessionTimer: document.getElementById('sessionTimer'),
  aspectRatioSelect: document.getElementById('aspectRatioSelect'),
  dimLightsBtn: document.getElementById('dimLightsBtn'),
  dimLightsBackdrop: document.getElementById('dimLightsBackdrop'),
  panicTriggerBtn: document.getElementById('panicTriggerBtn'),
  openUtilitiesBtn: document.getElementById('openUtilitiesBtn'),
  footerUtilitiesBtn: document.getElementById('footerUtilitiesBtn'),
  utilitiesModal: document.getElementById('utilitiesModal'),
  closeUtilitiesModalBtn: document.getElementById('closeUtilitiesModalBtn'),
  doneUtilitiesBtn: document.getElementById('doneUtilitiesBtn'),
  cloakPresetBtns: Array.from(document.querySelectorAll('#cloakPresets [data-cloak]')),
  resetCloakBtn: document.getElementById('resetCloakBtn'),
  customCloakTitleInput: document.getElementById('customCloakTitleInput'),
  applyCustomCloakBtn: document.getElementById('applyCustomCloakBtn'),
  togglePanicKeyBtn: document.getElementById('togglePanicKeyBtn'),
  launchPanicFromModalBtn: document.getElementById('launchPanicFromModalBtn'),
  exportBackupBtn: document.getElementById('exportBackupBtn'),
  importBackupInput: document.getElementById('importBackupInput'),
  footerDownloadCodeBtn: document.getElementById('footerDownloadCodeBtn'),
  downloadLabeledCodeBtn: document.getElementById('downloadLabeledCodeBtn'),
  downloadSingleHtmlBtn: document.getElementById('downloadSingleHtmlBtn'),
  utilityStatusError: document.getElementById('utilityStatusError'),
  utilityStatusSuccess: document.getElementById('utilityStatusSuccess'),
  panicScreen: document.getElementById('panicScreen'),
  exitPanicBtn: document.getElementById('exitPanicBtn'),
  headerAvatarImg: document.getElementById('headerAvatarImg'),
  headerAuthLabel: document.getElementById('headerAuthLabel'),
  heroAvatarImg: document.getElementById('heroAvatarImg'),
  heroBioNote: document.getElementById('heroBioNote'),
  openProfileModalBtn: document.getElementById('openProfileModalBtn'),
  profileModal: document.getElementById('profileModal'),
  closeProfileModalBtn: document.getElementById('closeProfileModalBtn'),
  profileTabBtn: document.getElementById('profileTabBtn'),
  friendsTabBtn: document.getElementById('friendsTabBtn'),
  profileTabPanel: document.getElementById('profileTabPanel'),
  friendsTabPanel: document.getElementById('friendsTabPanel'),
  profileAvatarPreview: document.getElementById('profileAvatarPreview'),
  avatarUploadInput: document.getElementById('avatarUploadInput'),
  resetAvatarBtn: document.getElementById('resetAvatarBtn'),
  avatarPresets: document.getElementById('avatarPresets'),
  profileForm: document.getElementById('profileForm'),
  profileDisplayNameInput: document.getElementById('profileDisplayNameInput'),
  profileUsernameReadonly: document.getElementById('profileUsernameReadonly'),
  profileBioInput: document.getElementById('profileBioInput'),
  profileError: document.getElementById('profileError'),
  profileSuccess: document.getElementById('profileSuccess'),
  profileLogoutBtn: document.getElementById('profileLogoutBtn'),
  addFriendForm: document.getElementById('addFriendForm'),
  friendUsernameInput: document.getElementById('friendUsernameInput'),
  friendError: document.getElementById('friendError'),
  friendSuccess: document.getElementById('friendSuccess'),
  friendDetailCard: document.getElementById('friendDetailCard'),
  incomingRequestsSection: document.getElementById('incomingRequestsSection'),
  incomingRequestsList: document.getElementById('incomingRequestsList'),
  friendsListHeading: document.getElementById('friendsListHeading'),
  friendsList: document.getElementById('friendsList'),
  browserPlayersList: document.getElementById('browserPlayersList'),
  openMessagesBtn: document.getElementById('openMessagesBtn'),
  heroOpenMessagesBtn: document.getElementById('heroOpenMessagesBtn'),
  toolbarMessagesBtn: document.getElementById('toolbarMessagesBtn'),
  footerMessagesBtn: document.getElementById('footerMessagesBtn'),
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

async function hashPassword(password, salt) {
  const input = `${salt}:${password}`;
  if (window.crypto && window.crypto.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function createSalt() {
  if (window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint8Array(12);
    window.crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function getAccounts() {
  return readJson(STORAGE_ACCOUNTS, {});
}

function saveAccounts(accounts) {
  saveJson(STORAGE_ACCOUNTS, accounts);
}

function getDefaultAvatar(account) {
  if (account?.avatar && typeof account.avatar === 'string') {
    return account.avatar;
  }
  return DEFAULT_FAVICON;
}

function ensureAccountShape(account, fallbackUsername = '') {
  if (!account || typeof account !== 'object') return null;
  const username = account.username || fallbackUsername;
  return {
    ...account,
    username,
    displayName: typeof account.displayName === 'string' && account.displayName.trim() ? account.displayName.trim() : username,
    bio: typeof account.bio === 'string' ? account.bio : '',
    avatar: typeof account.avatar === 'string' && account.avatar ? account.avatar : DEFAULT_FAVICON,
    recent: Array.isArray(account.recent) ? account.recent : [],
    favorites: Array.isArray(account.favorites) ? account.favorites : [],
    friends: Array.isArray(account.friends) ? Array.from(new Set(account.friends)) : [],
    friendRequestsIncoming: Array.isArray(account.friendRequestsIncoming)
      ? Array.from(new Set(account.friendRequestsIncoming))
      : [],
    friendRequestsOutgoing: Array.isArray(account.friendRequestsOutgoing)
      ? Array.from(new Set(account.friendRequestsOutgoing))
      : [],
  };
}

function getCurrentAccount() {
  if (!state.currentUser) return null;
  const accounts = getAccounts();
  const key = state.currentUser.toLowerCase();
  return ensureAccountShape(accounts[key], state.currentUser);
}

function loadUserData() {
  if (state.currentUser) {
    const account = getCurrentAccount();
    if (account) {
      state.favorites = new Set(account.favorites);
      state.recent = account.recent;
      return;
    }
  }
  state.favorites = new Set(readJson(STORAGE_FAVS, []));
  state.recent = readJson(STORAGE_RECENT, []);
}

function persistUserData() {
  const favList = Array.from(state.favorites);
  if (state.currentUser) {
    const accounts = getAccounts();
    const key = state.currentUser.toLowerCase();
    if (accounts[key]) {
      const shaped = ensureAccountShape(accounts[key], state.currentUser);
      shaped.favorites = favList;
      shaped.recent = state.recent;
      accounts[key] = shaped;
      saveAccounts(accounts);
    }
  } else {
    saveJson(STORAGE_FAVS, favList);
    saveJson(STORAGE_RECENT, state.recent);
  }
  syncAccountUI();
}

function syncAccountUI() {
  const account = getCurrentAccount();
  if (state.currentUser && account) {
    const avatarSrc = getDefaultAvatar(account);
    const label = account.displayName || account.username;
    els.headerAuthLabel.textContent = label;
    els.headerAvatarImg.src = avatarSrc;
    els.headerAvatarImg.classList.remove('hidden');

    els.heroSignedOutView.classList.add('hidden');
    els.heroSignedInView.classList.remove('hidden');
    els.heroAvatarImg.src = avatarSrc;
    els.accountGreeting.textContent = label === account.username ? label : `${label} (@${account.username})`;

    const playedCount = state.recent.length;
    const favCount = state.favorites.size;
    const friendCount = account.friends.length;
    const pendingCount = account.friendRequestsIncoming.length;
    const statsParts = [
      `${playedCount} ${playedCount === 1 ? 'game' : 'games'}`,
      `${favCount} ${favCount === 1 ? 'favorite' : 'favorites'}`,
      `${friendCount} ${friendCount === 1 ? 'friend' : 'friends'}`,
    ];
    if (pendingCount > 0) {
      statsParts.push(`${pendingCount} ${pendingCount === 1 ? 'request' : 'requests'}`);
    }
    els.accountStats.textContent = statsParts.join(' · ');
    els.heroBioNote.textContent = account.bio
      ? account.bio
      : 'Your launched games, favorites, and friends list are saved on this profile.';
  } else {
    els.headerAuthLabel.textContent = 'Sign In';
    els.headerAvatarImg.classList.add('hidden');
    els.heroSignedInView.classList.add('hidden');
    els.heroSignedOutView.classList.remove('hidden');
  }
}

function getAllGames() {
  return [...state.catalog, ...state.customGames];
}

function sanitizeGameUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;
  try {
    const parsed = new URL(trimmed, window.location.href);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Parses an iframe tag stored inside games.json and builds a safe DOM <iframe> element.
 */
function buildIframeElementFromJson(iframeString, fallbackTitle) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(iframeString || ''), 'text/html');
  const parsedFrame = doc.querySelector('iframe');
  const candidateSrc = parsedFrame ? parsedFrame.getAttribute('src') : String(iframeString || '').trim();
  const safeSrc = sanitizeGameUrl(candidateSrc);

  if (!safeSrc) return null;

  const iframe = document.createElement('iframe');
  iframe.src = safeSrc;
  iframe.title = parsedFrame?.getAttribute('title') || fallbackTitle || 'Unblocked Game';
  iframe.loading = 'eager';
  iframe.setAttribute('allowfullscreen', '');
  iframe.setAttribute('allow', parsedFrame?.getAttribute('allow') || 'fullscreen; autoplay');
  if (parsedFrame?.getAttribute('sandbox')) {
    iframe.setAttribute('sandbox', parsedFrame.getAttribute('sandbox'));
  }
  if (parsedFrame?.getAttribute('scrolling')) {
    iframe.setAttribute('scrolling', parsedFrame.getAttribute('scrolling'));
  }
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  return iframe;
}

function escapeHtml(text) {
  return String(text || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getFilteredGames() {
  const query = state.searchQuery.trim().toLowerCase();
  let list = getAllGames();

  if (state.activeView === 'favorites') {
    list = list.filter((g) => state.favorites.has(g.id));
  } else if (state.activeView === 'recent') {
    const order = new Map(state.recent.map((id, idx) => [id, idx]));
    list = list
      .filter((g) => order.has(g.id))
      .sort((a, b) => order.get(a.id) - order.get(b.id));
  }

  if (state.activeCategory !== 'All') {
    list = list.filter((g) => g.category === state.activeCategory);
  }

  if (query) {
    list = list.filter(
      (g) =>
        g.title.toLowerCase().includes(query) ||
        g.category.toLowerCase().includes(query) ||
        g.controls.toLowerCase().includes(query) ||
        g.description.toLowerCase().includes(query)
    );
  }

  return list;
}

function updateCatalogHeading() {
  if (state.activeView === 'favorites') {
    els.catalogHeading.textContent = 'Favorite Games';
  } else if (state.activeView === 'recent') {
    els.catalogHeading.textContent = 'Recently Played';
  } else if (state.activeCategory !== 'All') {
    els.catalogHeading.textContent = `${state.activeCategory} Games`;
  } else {
    els.catalogHeading.textContent = 'All Unblocked Games';
  }
}

function renderGamesGrid() {
  const allGames = getAllGames();
  const games = getFilteredGames();
  updateCatalogHeading();
  syncAccountUI();
  els.catalogCount.textContent = `${games.length} ${games.length === 1 ? 'game' : 'games'}`;
  els.gamesGrid.innerHTML = '';

  if (games.length === 0) {
    if (allGames.length === 0) {
      els.emptyTitle.textContent = 'No games in library';
      els.emptyDesc.textContent = 'Add a game using an iframe tag or URL, or populate games.json directly.';
      els.resetFiltersBtn.classList.add('hidden');
      els.emptyAddGameBtn.classList.remove('hidden');
    } else if (state.activeView === 'recent') {
      els.emptyTitle.textContent = 'No play history yet';
      els.emptyDesc.textContent = 'Launch any game from the catalog to record it in your history.';
      els.resetFiltersBtn.textContent = 'Browse All Games';
      els.resetFiltersBtn.classList.remove('hidden');
      els.emptyAddGameBtn.classList.add('hidden');
    } else if (state.activeView === 'favorites') {
      els.emptyTitle.textContent = 'No favorites saved yet';
      els.emptyDesc.textContent = 'Click the star on any game card to save it to your favorites.';
      els.resetFiltersBtn.textContent = 'Browse All Games';
      els.resetFiltersBtn.classList.remove('hidden');
      els.emptyAddGameBtn.classList.add('hidden');
    } else {
      els.emptyTitle.textContent = `No ${state.activeCategory === 'All' ? 'matching' : state.activeCategory} games found`;
      els.emptyDesc.textContent = 'Switch back to All Games or add your own custom iframe game to this category.';
      els.resetFiltersBtn.textContent = 'Show All Games';
      els.resetFiltersBtn.classList.remove('hidden');
      els.emptyAddGameBtn.classList.remove('hidden');
    }
    els.emptyState.classList.remove('hidden');
    return;
  }
  els.emptyState.classList.add('hidden');

  for (const game of games) {
    const card = document.createElement('article');
    card.className = 'game-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Play ${game.title}`);

    const thumb = document.createElement('div');
    thumb.className = 'game-thumb';

    if (game.coverImage) {
      const img = document.createElement('img');
      img.src = game.coverImage;
      img.alt = `${game.title} game artwork`;
      img.loading = 'lazy';
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.addEventListener('error', () => {
        thumb.innerHTML = `<div class="game-thumb-fallback">${escapeHtml(game.title)}</div>`;
      });
      thumb.appendChild(img);
    } else {
      thumb.innerHTML = `<div class="game-thumb-fallback">${escapeHtml(game.title)}</div>`;
    }

    const body = document.createElement('div');
    body.className = 'game-card-body';

    const top = document.createElement('div');
    top.className = 'game-card-top';

    const title = document.createElement('h3');
    title.className = 'game-card-title';
    title.textContent = game.title;

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    const isFav = state.favorites.has(game.id);
    favBtn.className = `game-card-fav${isFav ? ' is-active' : ''}`;
    favBtn.setAttribute('aria-label', isFav ? `Remove ${game.title} from favorites` : `Add ${game.title} to favorites`);
    favBtn.textContent = isFav ? '★' : '☆';
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorite(game.id);
    });

    top.appendChild(title);
    top.appendChild(favBtn);

    const meta = document.createElement('p');
    meta.className = 'game-card-meta';
    meta.textContent = `${game.category} · ${game.controls}`;

    const desc = document.createElement('p');
    desc.className = 'game-card-desc';
    desc.textContent = game.description;

    body.appendChild(top);
    body.appendChild(meta);
    body.appendChild(desc);

    card.appendChild(thumb);
    card.appendChild(body);

    card.addEventListener('click', () => launchGame(game.id));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        launchGame(game.id);
      }
    });

    els.gamesGrid.appendChild(card);
  }
}

function toggleFavorite(gameId) {
  if (state.favorites.has(gameId)) {
    state.favorites.delete(gameId);
  } else {
    state.favorites.add(gameId);
  }
  persistUserData();
  syncFavoriteActiveButton();
  renderGamesGrid();
}

function syncFavoriteActiveButton() {
  if (!state.activeGameId) return;
  const isFav = state.favorites.has(state.activeGameId);
  els.favoriteActiveBtn.classList.toggle('is-favorited', isFav);
  els.favoriteActiveBtn.textContent = isFav ? 'Favorited' : 'Favorite';
}

function recordRecent(gameId) {
  state.recent = [gameId, ...state.recent.filter((id) => id !== gameId)].slice(0, 20);
  persistUserData();
}

function formatDuration(totalSeconds) {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function stopSessionTimer() {
  if (state.sessionTimerId !== null) {
    window.clearInterval(state.sessionTimerId);
    state.sessionTimerId = null;
  }
  state.sessionStartedAt = null;
  if (els.sessionTimer) {
    els.sessionTimer.textContent = '00:00';
  }
}

function startSessionTimer() {
  stopSessionTimer();
  state.sessionStartedAt = Date.now();
  els.sessionTimer.textContent = '00:00';
  state.sessionTimerId = window.setInterval(() => {
    if (!state.sessionStartedAt) return;
    const elapsed = Math.max(0, Math.floor((Date.now() - state.sessionStartedAt) / 1000));
    els.sessionTimer.textContent = formatDuration(elapsed);
  }, 1000);
}

function applyAspectRatio(ratio) {
  const validRatios = new Set(['16/10', '16/9', '4/3', 'fill']);
  const nextRatio = validRatios.has(ratio) ? ratio : '16/10';
  state.utilities.aspectRatio = nextRatio;
  saveJson(STORAGE_UTILS, state.utilities);
  els.aspectRatioSelect.value = nextRatio;
  els.iframeContainer.classList.remove('ratio-16-9', 'ratio-4-3', 'ratio-fill');
  if (nextRatio === '16/9') els.iframeContainer.classList.add('ratio-16-9');
  else if (nextRatio === '4/3') els.iframeContainer.classList.add('ratio-4-3');
  else if (nextRatio === 'fill') els.iframeContainer.classList.add('ratio-fill');
}

function toggleDimLights(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !state.isDimmed;
  state.isDimmed = next;
  els.playerStage.classList.toggle('is-dimmed', next);
  els.dimLightsBackdrop.classList.toggle('hidden', !next);
  els.dimLightsBtn.classList.toggle('is-active-util', next);
  els.dimLightsBtn.textContent = next ? 'Lights On' : 'Dim Lights';
}

function applyTabCloak() {
  const preset = CLOAK_PRESETS[state.utilities.cloakId] || CLOAK_PRESETS.default;
  const customTitle = (state.utilities.customTitle || '').trim();
  const activeTitle = state.isPanicOpen
    ? 'AP Biology — Unit 3 Study Notes'
    : customTitle || preset.title;

  document.title = activeTitle;
  if (els.siteFavicon) {
    els.siteFavicon.type = preset.type;
    els.siteFavicon.href = preset.icon;
  }

  els.cloakPresetBtns.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.cloak === (CLOAK_PRESETS[state.utilities.cloakId] ? state.utilities.cloakId : 'default'));
  });
  els.customCloakTitleInput.value = customTitle;
  els.togglePanicKeyBtn.textContent = state.utilities.panicEnabled ? 'Hotkey: On' : 'Hotkey: Off';
  els.togglePanicKeyBtn.setAttribute('aria-pressed', state.utilities.panicEnabled ? 'true' : 'false');
}

function togglePanicScreen(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !state.isPanicOpen;
  state.isPanicOpen = next;
  els.panicScreen.classList.toggle('hidden', !next);
  if (next) {
    closeUtilitiesModal();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }
  applyTabCloak();
}

function launchGame(gameId) {
  const game = getAllGames().find((g) => g.id === gameId);
  if (!game) return;

  const iframeEl = buildIframeElementFromJson(game.iframe, game.title);
  if (!iframeEl) return;

  state.activeGameId = game.id;
  recordRecent(game.id);

  const src = iframeEl.getAttribute('src') || '#';
  els.playerTitle.textContent = game.title;
  els.playerSubtitle.textContent = `${game.category} · ${game.controls}`;
  els.playerDescription.textContent = game.description;
  els.playerSourceNote.textContent = `If "refused to connect" appears, the host blocks iframe embedding · ${src}`;
  els.openDirectLink.href = src;

  els.iframeContainer.innerHTML = '';
  els.iframeContainer.appendChild(iframeEl);

  applyAspectRatio(state.utilities.aspectRatio || game.aspectRatio || '16/10');
  startSessionTimer();
  syncFavoriteActiveButton();
  els.accountHero.classList.add('hidden');
  els.playerStage.classList.remove('hidden');
  els.playerStage.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closePlayer() {
  state.activeGameId = null;
  stopSessionTimer();
  toggleDimLights(false);
  els.playerStage.classList.remove('is-expanded');
  els.fullscreenBtn.textContent = 'Fullscreen';
  els.playerStage.classList.add('hidden');
  els.iframeContainer.innerHTML = '';
  els.accountHero.classList.remove('hidden');
}

function setActiveView(view, opts = {}) {
  state.activeView = view;
  state.activeCategory = 'All';
  if (view === 'all' && opts.resetSearch) {
    state.searchQuery = '';
    els.searchInput.value = '';
  }
  els.navLinks.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === view);
  });
  els.categoryTabs.forEach((btn) => {
    const active = btn.dataset.category === 'All';
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  if (state.activeGameId) {
    closePlayer();
  }
  renderGamesGrid();
  if (opts.scroll && els.catalogSection) {
    els.catalogSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function setActiveCategory(category) {
  state.activeCategory = category;
  els.categoryTabs.forEach((btn) => {
    const active = btn.dataset.category === category;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  renderGamesGrid();
}

function setAuthMode(mode) {
  state.authMode = mode;
  const isSignup = mode === 'signup';

  els.authTabLogin.classList.toggle('is-active', !isSignup);
  els.authTabLogin.setAttribute('aria-selected', !isSignup ? 'true' : 'false');
  els.authTabSignup.classList.toggle('is-active', isSignup);
  els.authTabSignup.setAttribute('aria-selected', isSignup ? 'true' : 'false');
  els.authModalTitle.textContent = isSignup ? 'Create an Account' : 'Log In to Your Account';
  els.authModalIntro.textContent = isSignup
    ? 'Create a local account to save your game history and favorites.'
    : 'Enter your username and password to restore your saved game history and favorites.';
  els.authConfirmRow.classList.toggle('hidden', !isSignup);
  els.authConfirmInput.required = isSignup;
  els.authPasswordInput.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
  els.authSubmitBtn.textContent = isSignup ? 'Create Account' : 'Log In';
  els.authError.classList.add('hidden');

  els.heroTabLogin.classList.toggle('is-active', !isSignup);
  els.heroTabLogin.setAttribute('aria-selected', !isSignup ? 'true' : 'false');
  els.heroTabSignup.classList.toggle('is-active', isSignup);
  els.heroTabSignup.setAttribute('aria-selected', isSignup ? 'true' : 'false');
  els.heroAuthTitle.textContent = isSignup ? 'Create an Account' : 'Log In to Your Account';
  els.heroAuthSubtitle.textContent = isSignup
    ? 'Create a username and password to start saving history.'
    : 'Enter your username and password to load your saved history.';
  els.heroConfirmRow.classList.toggle('hidden', !isSignup);
  els.heroConfirmInput.required = isSignup;
  els.heroPasswordInput.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
  els.heroAuthSubmitBtn.textContent = isSignup ? 'Create Account' : 'Log In';
  els.heroAuthError.classList.add('hidden');
}

async function processAuthSubmission(usernameInput, passwordInput, confirmInput, errorEl, onSuccess) {
  const rawUsername = usernameInput.value.trim();
  const usernameKey = rawUsername.toLowerCase();
  const password = passwordInput.value;

  if (!/^[a-zA-Z0-9_-]{3,24}$/.test(rawUsername)) {
    errorEl.textContent = 'Username must be 3-24 characters (letters, numbers, _ or -).';
    errorEl.classList.remove('hidden');
    return;
  }

  if (password.length < 4) {
    errorEl.textContent = 'Password must be at least 4 characters.';
    errorEl.classList.remove('hidden');
    return;
  }

  const accounts = getAccounts();

  if (state.authMode === 'signup') {
    if (password !== confirmInput.value) {
      errorEl.textContent = 'Passwords do not match.';
      errorEl.classList.remove('hidden');
      return;
    }
    if (accounts[usernameKey]) {
      errorEl.textContent = 'That username already exists. Switch to Log In instead.';
      errorEl.classList.remove('hidden');
      return;
    }

    const salt = createSalt();
    const passwordHash = await hashPassword(password, salt);
    accounts[usernameKey] = {
      username: rawUsername,
      displayName: rawUsername,
      bio: '',
      avatar: DEFAULT_FAVICON,
      salt,
      passwordHash,
      recent: [...state.recent],
      favorites: Array.from(state.favorites),
      friends: [],
      friendRequestsIncoming: [],
      friendRequestsOutgoing: [],
    };
    saveAccounts(accounts);
    state.currentUser = rawUsername;
    localStorage.setItem(STORAGE_SESSION, rawUsername);
    loadUserData();
    onSuccess();
    syncFavoriteActiveButton();
    renderGamesGrid();
    return;
  }

  const existing = accounts[usernameKey];
  if (!existing) {
    errorEl.textContent = 'No account found with that username.';
    errorEl.classList.remove('hidden');
    return;
  }

  const candidateHash = await hashPassword(password, existing.salt);
  if (candidateHash !== existing.passwordHash) {
    errorEl.textContent = 'Incorrect password. Please try again.';
    errorEl.classList.remove('hidden');
    return;
  }

  state.currentUser = existing.username;
  localStorage.setItem(STORAGE_SESSION, existing.username);
  loadUserData();
  onSuccess();
  syncFavoriteActiveButton();
  renderGamesGrid();
}

function openAuthModal(mode = 'login', customIntro = null) {
  setAuthMode(mode);
  if (customIntro) {
    els.authModalIntro.textContent = customIntro;
  }
  els.authModal.classList.remove('hidden');
  els.authUsernameInput.focus();
}

function closeAuthModal() {
  els.authModal.classList.add('hidden');
  els.authForm.reset();
  els.authError.classList.add('hidden');
}

function logoutAccount() {
  state.currentUser = null;
  localStorage.removeItem(STORAGE_SESSION);
  closeProfileModal();
  loadUserData();
  syncFavoriteActiveButton();
  renderGamesGrid();
}

function getAvatarPresetOptions(username) {
  const initial = (username || 'P').charAt(0).toUpperCase();
  return [
    { id: 'chicken', label: 'ChickenDuck', src: DEFAULT_FAVICON },
    { id: 'amber', label: 'Amber badge', src: makeSvgIcon('#f59e0b', '#0f1419', initial) },
    { id: 'cobalt', label: 'Blue badge', src: makeSvgIcon('#2563eb', '#f8fafc', initial) },
    { id: 'emerald', label: 'Green badge', src: makeSvgIcon('#059669', '#f8fafc', initial) },
    { id: 'crimson', label: 'Red badge', src: makeSvgIcon('#dc2626', '#f8fafc', initial) },
    { id: 'violet', label: 'Violet badge', src: makeSvgIcon('#7c3aed', '#f8fafc', initial) },
  ];
}

function renderAvatarPresets(currentAvatar, username) {
  els.avatarPresets.innerHTML = '';
  const options = getAvatarPresetOptions(username);
  for (const preset of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `avatar-preset-btn${currentAvatar === preset.src ? ' is-selected' : ''}`;
    btn.setAttribute('aria-label', `Select ${preset.label} profile picture`);
    const img = document.createElement('img');
    img.src = preset.src;
    img.alt = '';
    btn.appendChild(img);
    btn.addEventListener('click', () => {
      updateUserAvatar(preset.src);
    });
    els.avatarPresets.appendChild(btn);
  }
}

function updateUserAvatar(avatarDataUrl) {
  if (!state.currentUser) return;
  const accounts = getAccounts();
  const key = state.currentUser.toLowerCase();
  const account = ensureAccountShape(accounts[key], state.currentUser);
  if (!account) return;
  account.avatar = avatarDataUrl || DEFAULT_FAVICON;
  accounts[key] = account;
  saveAccounts(accounts);
  els.profileAvatarPreview.src = account.avatar;
  renderAvatarPresets(account.avatar, account.username);
  syncAccountUI();
  discord?.refreshIfOpen?.();
  els.profileError.classList.add('hidden');
  els.profileSuccess.textContent = 'Profile picture updated.';
  els.profileSuccess.classList.remove('hidden');
}

function compressAvatarImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 192;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas unavailable'));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        URL.revokeObjectURL(objectUrl);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not load image'));
    };
    img.src = objectUrl;
  });
}

function setProfileTab(tab) {
  const isFriends = tab === 'friends';
  els.profileTabBtn.classList.toggle('is-active', !isFriends);
  els.profileTabBtn.setAttribute('aria-selected', !isFriends ? 'true' : 'false');
  els.friendsTabBtn.classList.toggle('is-active', isFriends);
  els.friendsTabBtn.setAttribute('aria-selected', isFriends ? 'true' : 'false');
  els.profileTabPanel.classList.toggle('hidden', isFriends);
  els.friendsTabPanel.classList.toggle('hidden', !isFriends);
  if (isFriends) {
    renderFriendsPanel();
  }
}

function renderFriendDetailCard(targetKey) {
  const accounts = getAccounts();
  const friend = ensureAccountShape(accounts[targetKey], targetKey);
  if (!friend) {
    els.friendDetailCard.classList.add('hidden');
    els.friendDetailCard.innerHTML = '';
    return;
  }

  const allGames = getAllGames();
  const gameTitleById = new Map(allGames.map((g) => [g.id, g.title]));
  const recentTitles = friend.recent
    .map((id) => gameTitleById.get(id))
    .filter(Boolean)
    .slice(0, 4);

  els.friendDetailCard.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'friend-detail-head';

  const identity = document.createElement('div');
  identity.className = 'friend-detail-identity';

  const avatar = document.createElement('img');
  avatar.className = 'profile-avatar profile-avatar-md';
  avatar.src = getDefaultAvatar(friend);
  avatar.alt = `${friend.displayName} avatar`;

  const textWrap = document.createElement('div');
  const title = document.createElement('h4');
  title.className = 'requests-title';
  title.textContent = friend.displayName === friend.username ? friend.username : `${friend.displayName} (@${friend.username})`;
  const stats = document.createElement('p');
  stats.className = 'friend-detail-meta';
  stats.textContent = `${friend.recent.length} played · ${friend.favorites.length} favorites · ${friend.friends.length} friends`;

  textWrap.appendChild(title);
  textWrap.appendChild(stats);
  identity.appendChild(avatar);
  identity.appendChild(textWrap);

  const closeDetailBtn = document.createElement('button');
  closeDetailBtn.type = 'button';
  closeDetailBtn.className = 'footer-link-btn';
  closeDetailBtn.textContent = 'Hide';
  closeDetailBtn.addEventListener('click', () => {
    els.friendDetailCard.classList.add('hidden');
  });

  head.appendChild(identity);
  head.appendChild(closeDetailBtn);

  const bio = document.createElement('p');
  bio.className = 'friend-detail-bio';
  bio.textContent = friend.bio || 'No bio added yet.';

  const recentLine = document.createElement('p');
  recentLine.className = 'friend-detail-meta';
  recentLine.textContent = recentTitles.length
    ? `Recently played: ${recentTitles.join(', ')}`
    : 'Recently played: No games recorded yet.';

  els.friendDetailCard.appendChild(head);
  els.friendDetailCard.appendChild(bio);
  els.friendDetailCard.appendChild(recentLine);
  els.friendDetailCard.classList.remove('hidden');
}

function sendFriendRequest(rawTarget) {
  els.friendError.classList.add('hidden');
  els.friendSuccess.classList.add('hidden');
  if (!state.currentUser) return;

  const trimmed = (rawTarget || '').trim();
  if (!trimmed) {
    els.friendError.textContent = 'Enter a username to add.';
    els.friendError.classList.remove('hidden');
    return;
  }

  const meKey = state.currentUser.toLowerCase();
  const targetKey = trimmed.toLowerCase();
  if (targetKey === meKey) {
    els.friendError.textContent = 'You cannot add yourself as a friend.';
    els.friendError.classList.remove('hidden');
    return;
  }

  const accounts = getAccounts();
  if (!accounts[targetKey]) {
    els.friendError.textContent = `No account found for "${trimmed}" on this browser. Have them create an account first.`;
    els.friendError.classList.remove('hidden');
    return;
  }

  const me = ensureAccountShape(accounts[meKey], state.currentUser);
  const target = ensureAccountShape(accounts[targetKey], trimmed);

  if (me.friends.includes(targetKey)) {
    els.friendError.textContent = `You are already friends with ${target.displayName}.`;
    els.friendError.classList.remove('hidden');
    return;
  }

  if (me.friendRequestsIncoming.includes(targetKey)) {
    acceptFriendRequest(targetKey);
    els.friendSuccess.textContent = `You and ${target.displayName} are now friends.`;
    els.friendSuccess.classList.remove('hidden');
    return;
  }

  if (me.friendRequestsOutgoing.includes(targetKey)) {
    els.friendError.textContent = `Friend request already sent to ${target.displayName}.`;
    els.friendError.classList.remove('hidden');
    return;
  }

  me.friendRequestsOutgoing.push(targetKey);
  target.friendRequestsIncoming.push(meKey);
  accounts[meKey] = me;
  accounts[targetKey] = target;
  saveAccounts(accounts);
  els.friendUsernameInput.value = '';
  els.friendSuccess.textContent = `Friend request sent to ${target.displayName}. They can accept it when logged into their account.`;
  els.friendSuccess.classList.remove('hidden');
  syncAccountUI();
  renderFriendsPanel();
  discord?.refreshIfOpen?.();
}

function acceptFriendRequest(senderKey) {
  if (!state.currentUser) return;
  const accounts = getAccounts();
  const meKey = state.currentUser.toLowerCase();
  const me = ensureAccountShape(accounts[meKey], state.currentUser);
  const sender = ensureAccountShape(accounts[senderKey], senderKey);
  if (!me || !sender) return;

  me.friendRequestsIncoming = me.friendRequestsIncoming.filter((k) => k !== senderKey);
  me.friendRequestsOutgoing = me.friendRequestsOutgoing.filter((k) => k !== senderKey);
  sender.friendRequestsOutgoing = sender.friendRequestsOutgoing.filter((k) => k !== meKey);
  sender.friendRequestsIncoming = sender.friendRequestsIncoming.filter((k) => k !== meKey);

  if (!me.friends.includes(senderKey)) me.friends.push(senderKey);
  if (!sender.friends.includes(meKey)) sender.friends.push(meKey);

  accounts[meKey] = me;
  accounts[senderKey] = sender;
  saveAccounts(accounts);
  syncAccountUI();
  renderFriendsPanel();
  discord?.refreshIfOpen?.();
}

function declineFriendRequest(senderKey) {
  if (!state.currentUser) return;
  const accounts = getAccounts();
  const meKey = state.currentUser.toLowerCase();
  const me = ensureAccountShape(accounts[meKey], state.currentUser);
  const sender = ensureAccountShape(accounts[senderKey], senderKey);
  if (!me) return;

  me.friendRequestsIncoming = me.friendRequestsIncoming.filter((k) => k !== senderKey);
  accounts[meKey] = me;
  if (sender) {
    sender.friendRequestsOutgoing = sender.friendRequestsOutgoing.filter((k) => k !== meKey);
    accounts[senderKey] = sender;
  }
  saveAccounts(accounts);
  syncAccountUI();
  renderFriendsPanel();
  discord?.refreshIfOpen?.();
}

function removeFriend(friendKey) {
  if (!state.currentUser) return;
  const accounts = getAccounts();
  const meKey = state.currentUser.toLowerCase();
  const me = ensureAccountShape(accounts[meKey], state.currentUser);
  const friend = ensureAccountShape(accounts[friendKey], friendKey);
  if (!me) return;

  me.friends = me.friends.filter((k) => k !== friendKey);
  accounts[meKey] = me;
  if (friend) {
    friend.friends = friend.friends.filter((k) => k !== meKey);
    accounts[friendKey] = friend;
  }
  saveAccounts(accounts);
  els.friendDetailCard.classList.add('hidden');
  syncAccountUI();
  renderFriendsPanel();
  discord?.refreshIfOpen?.();
}

function createPersonRow(account, subtitleText, buttons) {
  const row = document.createElement('div');
  row.className = 'friend-row';

  const info = document.createElement('div');
  info.className = 'friend-row-info';

  const avatar = document.createElement('img');
  avatar.className = 'profile-avatar profile-avatar-sm';
  avatar.src = getDefaultAvatar(account);
  avatar.alt = `${account.displayName} avatar`;

  const main = document.createElement('div');
  main.className = 'request-item-main';

  const title = document.createElement('p');
  title.className = 'request-item-title';
  title.textContent = account.displayName === account.username ? account.username : `${account.displayName} (@${account.username})`;

  const meta = document.createElement('p');
  meta.className = 'request-item-meta';
  meta.textContent = subtitleText;

  main.appendChild(title);
  main.appendChild(meta);
  info.appendChild(avatar);
  info.appendChild(main);

  const actions = document.createElement('div');
  actions.className = 'friend-row-actions';
  for (const btn of buttons) {
    actions.appendChild(btn);
  }

  row.appendChild(info);
  row.appendChild(actions);
  return row;
}

function renderFriendsPanel() {
  const me = getCurrentAccount();
  if (!me) return;
  const meKey = me.username.toLowerCase();
  const accounts = getAccounts();

  const incoming = me.friendRequestsIncoming
    .map((key) => ({ key, acc: ensureAccountShape(accounts[key], key) }))
    .filter((item) => item.acc);

  els.friendsTabBtn.textContent = incoming.length ? `Friends (${incoming.length})` : 'Friends';
  els.incomingRequestsList.innerHTML = '';
  els.incomingRequestsSection.classList.toggle('hidden', incoming.length === 0);

  for (const { key, acc } of incoming) {
    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'btn-primary';
    acceptBtn.textContent = 'Accept';
    acceptBtn.addEventListener('click', () => acceptFriendRequest(key));

    const declineBtn = document.createElement('button');
    declineBtn.type = 'button';
    declineBtn.className = 'btn-ghost';
    declineBtn.textContent = 'Decline';
    declineBtn.addEventListener('click', () => declineFriendRequest(key));

    const sub = acc.bio || `${acc.recent.length} games played`;
    els.incomingRequestsList.appendChild(createPersonRow(acc, sub, [acceptBtn, declineBtn]));
  }

  const friends = me.friends
    .map((key) => ({ key, acc: ensureAccountShape(accounts[key], key) }))
    .filter((item) => item.acc);

  els.friendsListHeading.textContent = `Your Friends (${friends.length})`;
  els.friendsList.innerHTML = '';
  if (!friends.length) {
    const empty = document.createElement('p');
    empty.className = 'request-empty';
    empty.textContent = 'No friends added yet. Enter a player username above or connect with another profile below.';
    els.friendsList.appendChild(empty);
  } else {
    for (const { key, acc } of friends) {
      const msgBtn = document.createElement('button');
      msgBtn.type = 'button';
      msgBtn.className = 'btn-primary';
      msgBtn.textContent = 'Message';
      msgBtn.addEventListener('click', () => {
        closeProfileModal();
        discord?.openWorkspace({ dmTargetKey: key });
      });

      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.className = 'btn-secondary';
      viewBtn.textContent = 'Profile';
      viewBtn.addEventListener('click', () => renderFriendDetailCard(key));

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn-ghost';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => removeFriend(key));

      const sub = acc.bio || `${acc.recent.length} played · ${acc.favorites.length} favorites`;
      els.friendsList.appendChild(createPersonRow(acc, sub, [msgBtn, viewBtn, removeBtn]));
    }
  }

  els.browserPlayersList.innerHTML = '';
  const others = Object.keys(accounts)
    .filter((key) => key !== meKey && !me.friends.includes(key))
    .map((key) => ({ key, acc: ensureAccountShape(accounts[key], key) }))
    .filter((item) => item.acc);

  if (!others.length) {
    const empty = document.createElement('p');
    empty.className = 'request-empty';
    empty.textContent = 'No other accounts exist on this browser yet. Create a second profile to test friending across accounts.';
    els.browserPlayersList.appendChild(empty);
  } else {
    for (const { key, acc } of others) {
      const isOutgoing = me.friendRequestsOutgoing.includes(key);
      const isIncoming = me.friendRequestsIncoming.includes(key);

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      if (isIncoming) {
        actionBtn.className = 'btn-primary';
        actionBtn.textContent = 'Accept';
        actionBtn.addEventListener('click', () => acceptFriendRequest(key));
      } else if (isOutgoing) {
        actionBtn.className = 'btn-ghost';
        actionBtn.textContent = 'Requested';
        actionBtn.disabled = true;
      } else {
        actionBtn.className = 'btn-secondary';
        actionBtn.textContent = 'Add Friend';
        actionBtn.addEventListener('click', () => sendFriendRequest(acc.username));
      }

      const sub = acc.bio || `${acc.recent.length} played · ${acc.favorites.length} favorites`;
      els.browserPlayersList.appendChild(createPersonRow(acc, sub, [actionBtn]));
    }
  }
}

function openProfileModal(defaultTab = 'profile') {
  const account = getCurrentAccount();
  if (!account) {
    openAuthModal('login');
    return;
  }
  els.profileError.classList.add('hidden');
  els.profileSuccess.classList.add('hidden');
  els.friendError.classList.add('hidden');
  els.friendSuccess.classList.add('hidden');
  els.friendDetailCard.classList.add('hidden');

  els.profileAvatarPreview.src = getDefaultAvatar(account);
  els.profileDisplayNameInput.value = account.displayName || account.username;
  els.profileUsernameReadonly.value = `@${account.username}`;
  els.profileBioInput.value = account.bio || '';
  renderAvatarPresets(getDefaultAvatar(account), account.username);
  renderFriendsPanel();
  setProfileTab(defaultTab);
  els.profileModal.classList.remove('hidden');
}

function closeProfileModal() {
  els.profileModal.classList.add('hidden');
  els.profileError.classList.add('hidden');
  els.profileSuccess.classList.add('hidden');
  els.friendError.classList.add('hidden');
  els.friendSuccess.classList.add('hidden');
}

function openAddModal() {
  els.formError.classList.add('hidden');
  els.addModal.classList.remove('hidden');
  els.gameTitleInput.focus();
}

function closeAddModal() {
  els.addModal.classList.add('hidden');
  els.addGameForm.reset();
}

function openJsonModal() {
  const payload = { games: getAllGames() };
  els.jsonPreviewCode.textContent = JSON.stringify(payload, null, 2);
  els.jsonModal.classList.remove('hidden');
}

function closeJsonModal() {
  els.jsonModal.classList.add('hidden');
}

function renderRequestsList() {
  els.requestsList.innerHTML = '';
  if (!state.requests.length) {
    const empty = document.createElement('p');
    empty.className = 'request-empty';
    empty.textContent = 'No game requests submitted yet.';
    els.requestsList.appendChild(empty);
    return;
  }

  for (const req of state.requests) {
    const row = document.createElement('div');
    row.className = 'request-item';

    const main = document.createElement('div');
    main.className = 'request-item-main';

    const title = document.createElement('p');
    title.className = 'request-item-title';
    title.textContent = req.title;

    const meta = document.createElement('p');
    meta.className = 'request-item-meta';
    const parts = [req.category, req.requestedBy || 'Guest', req.date];
    if (req.notes) parts.push(req.notes);
    meta.textContent = parts.join(' · ');

    main.appendChild(title);
    main.appendChild(meta);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'footer-link-btn';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
      state.requests = state.requests.filter((item) => item.id !== req.id);
      saveJson(STORAGE_REQUESTS, state.requests);
      renderRequestsList();
    });

    row.appendChild(main);
    row.appendChild(removeBtn);
    els.requestsList.appendChild(row);
  }
}

function openRequestModal() {
  els.requestError.classList.add('hidden');
  els.requestSuccess.classList.add('hidden');
  renderRequestsList();
  els.requestModal.classList.remove('hidden');
  els.requestTitleInput.focus();
}

function closeRequestModal() {
  els.requestModal.classList.add('hidden');
  els.requestError.classList.add('hidden');
  els.requestSuccess.classList.add('hidden');
}

function openUtilitiesModal() {
  els.utilityStatusError.classList.add('hidden');
  els.utilityStatusSuccess.classList.add('hidden');
  applyTabCloak();
  els.utilitiesModal.classList.remove('hidden');
}

function closeUtilitiesModal() {
  els.utilitiesModal.classList.add('hidden');
  els.utilityStatusError.classList.add('hidden');
  els.utilityStatusSuccess.classList.add('hidden');
}

function exportBackupJson() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    accounts: getAccounts(),
    favorites: readJson(STORAGE_FAVS, []),
    recent: readJson(STORAGE_RECENT, []),
    customGames: state.customGames,
    requests: state.requests,
    utilities: state.utilities,
    discord: discord ? discord.getExportPayload() : undefined,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `chickenduck-backup-${stamp}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  els.utilityStatusError.classList.add('hidden');
  els.utilityStatusSuccess.textContent = 'Backup file exported.';
  els.utilityStatusSuccess.classList.remove('hidden');
}

async function importBackupFile(file) {
  els.utilityStatusError.classList.add('hidden');
  els.utilityStatusSuccess.classList.add('hidden');
  if (!file) return;

  try {
    const raw = await file.text();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid backup format.');
    }

    if (parsed.accounts && typeof parsed.accounts === 'object' && !Array.isArray(parsed.accounts)) {
      saveAccounts(parsed.accounts);
    }
    if (Array.isArray(parsed.favorites)) {
      saveJson(STORAGE_FAVS, parsed.favorites);
    }
    if (Array.isArray(parsed.recent)) {
      saveJson(STORAGE_RECENT, parsed.recent);
    }
    if (Array.isArray(parsed.customGames)) {
      state.customGames = parsed.customGames;
      saveJson(STORAGE_CUSTOM, state.customGames);
    }
    if (Array.isArray(parsed.requests)) {
      state.requests = parsed.requests;
      saveJson(STORAGE_REQUESTS, state.requests);
    }
    if (parsed.utilities && typeof parsed.utilities === 'object') {
      state.utilities = { ...state.utilities, ...parsed.utilities };
      saveJson(STORAGE_UTILS, state.utilities);
    }
    if (parsed.discord && discord) {
      discord.importPayload(parsed.discord);
    }

    loadUserData();
    applyTabCloak();
    applyAspectRatio(state.utilities.aspectRatio);
    syncFavoriteActiveButton();
    renderGamesGrid();

    els.utilityStatusSuccess.textContent = 'Backup restored successfully.';
    els.utilityStatusSuccess.classList.remove('hidden');
  } catch {
    els.utilityStatusError.textContent = 'Could not read that backup file. Make sure it is a valid ChickenDuck JSON backup.';
    els.utilityStatusError.classList.remove('hidden');
  } finally {
    els.importBackupInput.value = '';
  }
}

function triggerTextDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fetchSiteSourceFiles() {
  try {
    const res = await fetch('./site-source.json', { cache: 'no-store' });
    if (res.ok) {
      const bundle = await res.json();
      if (bundle && Array.isArray(bundle.files) && bundle.files.length > 0) {
        return bundle.files;
      }
    }
  } catch {
    // Fallback to direct static file fetches below
  }

  const paths = [
    { path: 'index.html', label: 'HTML Structure (index.html)' },
    { path: 'src/styles.css', label: 'Stylesheet & RGB Border Theme (src/styles.css)' },
    { path: 'src/main.js', label: 'Main App, Catalog, Accounts & Utilities (src/main.js)' },
    { path: 'src/messaging.js', label: 'Discord-Style Messaging & Groups (src/messaging.js)' },
    { path: 'games.json', label: 'Game Catalog JSON (games.json)' },
  ];

  const fetched = [];
  for (const item of paths) {
    const resp = await fetch(`./${item.path}`, { cache: 'no-store' });
    if (!resp.ok) throw new Error(`Could not load ${item.path}`);
    fetched.push({
      path: item.path,
      label: item.label,
      content: await resp.text(),
    });
  }
  return fetched;
}

async function downloadLabeledSiteCode() {
  els.utilityStatusError.classList.add('hidden');
  els.utilityStatusSuccess.classList.add('hidden');
  const prevText = els.downloadLabeledCodeBtn.textContent;
  els.downloadLabeledCodeBtn.disabled = true;
  els.downloadLabeledCodeBtn.textContent = 'Preparing...';

  try {
    const files = await fetchSiteSourceFiles();
    const header = [
      'CHICKENDUCK — COMPLETE SITE SOURCE CODE',
      `Exported: ${new Date().toISOString()}`,
      `Files Included: ${files.map((f) => f.path).join(', ')}`,
      '',
    ].join('\n');

    const body = files
      .map((f, idx) => {
        const lineCount = f.content.split('\n').length;
        const bar = '='.repeat(76);
        return `${bar}\n[FILE ${idx + 1}/${files.length}] ${f.path} — ${f.label} (${lineCount} lines)\n${bar}\n${f.content}`;
      })
      .join('\n\n\n');

    triggerTextDownload('chickenduck-full-code.txt', `${header}\n${body}\n`, 'text/plain;charset=utf-8');
    els.utilityStatusSuccess.textContent = `Downloaded chickenduck-full-code.txt with all ${files.length} labeled source files.`;
    els.utilityStatusSuccess.classList.remove('hidden');
  } catch (err) {
    els.utilityStatusError.textContent = err?.message || 'Unable to bundle site source files.';
    els.utilityStatusError.classList.remove('hidden');
  } finally {
    els.downloadLabeledCodeBtn.disabled = false;
    els.downloadLabeledCodeBtn.textContent = prevText;
  }
}

async function downloadSingleFileHtml() {
  els.utilityStatusError.classList.add('hidden');
  els.utilityStatusSuccess.classList.add('hidden');
  const prevText = els.downloadSingleHtmlBtn.textContent;
  els.downloadSingleHtmlBtn.disabled = true;
  els.downloadSingleHtmlBtn.textContent = 'Bundling...';

  try {
    const files = await fetchSiteSourceFiles();
    const byPath = new Map(files.map((f) => [f.path, f.content]));
    let html = byPath.get('index.html');
    const css = byPath.get('src/styles.css');
    const mainJs = byPath.get('src/main.js');
    const msgJs = byPath.get('src/messaging.js');
    const gamesJson = byPath.get('games.json');

    if (!html || !css || !mainJs || !msgJs) {
      throw new Error('Missing core HTML/CSS/JS source files for single-file export.');
    }

    const safeCss = css.replace(/<\/style>/gi, '<\\/style>');
    const cleanMsgJs = msgJs
      .replace(/^export\s+const\s+STORAGE_DISCORD/m, 'const STORAGE_DISCORD')
      .replace(/^export\s+function\s+createDiscordModule/m, 'function createDiscordModule');
    const cleanMainJs = mainJs.replace(/^\s*import\s*\{\s*createDiscordModule\s*\}\s*from\s*['"]\.\/messaging\.js['"];\s*\n?/m, '');

    const combinedJs = [
      '/* ==========================================================================',
      '   [PART 1] GAMES CATALOG DATA (games.json)',
      '   ========================================================================== */',
      `const INLINE_GAMES_CATALOG = ${gamesJson ? gamesJson.trim() : '{"games": []}'};`,
      '',
      '/* ==========================================================================',
      '   [PART 2] DISCORD-STYLE MESSAGING & GROUPS (src/messaging.js)',
      '   ========================================================================== */',
      cleanMsgJs,
      '',
      '/* ==========================================================================',
      '   [PART 3] MAIN APPLICATION, ACCOUNTS & UTILITIES (src/main.js)',
      '   ========================================================================== */',
      cleanMainJs.replace(
        "const response = await fetch('./games.json');",
        "const response = { ok: true, json: async () => INLINE_GAMES_CATALOG };"
      ),
    ]
      .join('\n')
      .replace(/<\/script>/gi, '<\\/script>');

    const labeledStyleTag = [
      '<!-- [CSS] src/styles.css -->',
      '    <style>',
      safeCss,
      '    </style>',
    ].join('\n');

    const labeledScriptTag = [
      '<!-- [JS] games.json + src/messaging.js + src/main.js -->',
      '    <script type="module">',
      combinedJs,
      '    </script>',
    ].join('\n');

    html = html.replace(/<link\s+rel="stylesheet"\s+href="\.\/src\/styles\.css"\s*\/?>/i, () => labeledStyleTag);
    html = html.replace(/<script\s+type="module"\s+src="\.\/src\/main\.js"><\/script>/i, () => labeledScriptTag);

    triggerTextDownload('chickenduck-singlefile.html', html, 'text/html;charset=utf-8');
    els.utilityStatusSuccess.textContent = 'Downloaded chickenduck-singlefile.html (all HTML, CSS, JS, and games.json merged and labeled).';
    els.utilityStatusSuccess.classList.remove('hidden');
  } catch (err) {
    els.utilityStatusError.textContent = err?.message || 'Unable to build single-file HTML bundle.';
    els.utilityStatusError.classList.remove('hidden');
  } finally {
    els.downloadSingleHtmlBtn.disabled = false;
    els.downloadSingleHtmlBtn.textContent = prevText;
  }
}

function bindEvents() {
  els.brandHome.addEventListener('click', (e) => {
    e.preventDefault();
    setActiveView('all', { resetSearch: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  els.navLinks.forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveView(btn.dataset.view, {
        resetSearch: btn.dataset.view === 'all',
        scroll: true,
      });
    });
  });

  els.categoryTabs.forEach((btn) => {
    btn.addEventListener('click', () => setActiveCategory(btn.dataset.category));
  });

  els.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderGamesGrid();
  });

  els.resetFiltersBtn.addEventListener('click', () => {
    if (getAllGames().length === 0) {
      openAddModal();
      return;
    }
    setActiveView('all', { resetSearch: true });
  });

  els.emptyAddGameBtn.addEventListener('click', openAddModal);

  els.randomGameBtn.addEventListener('click', () => {
    const games = getAllGames();
    if (!games.length) {
      openAddModal();
      return;
    }
    const pool = games.filter((g) => g.id !== state.activeGameId);
    const pick = (pool.length ? pool : games)[Math.floor(Math.random() * (pool.length ? pool.length : games.length))];
    launchGame(pick.id);
  });

  els.headerAuthBtn.addEventListener('click', () => {
    if (state.currentUser) {
      openProfileModal('profile');
    } else if (state.activeGameId) {
      openAuthModal('login');
    } else {
      els.accountHero.scrollIntoView({ behavior: 'smooth', block: 'start' });
      els.heroUsernameInput.focus();
    }
  });

  els.openProfileModalBtn.addEventListener('click', () => openProfileModal('profile'));
  els.closeProfileModalBtn.addEventListener('click', closeProfileModal);
  els.profileModal.addEventListener('click', (e) => {
    if (e.target === els.profileModal) closeProfileModal();
  });
  els.profileTabBtn.addEventListener('click', () => setProfileTab('profile'));
  els.friendsTabBtn.addEventListener('click', () => setProfileTab('friends'));
  els.profileLogoutBtn.addEventListener('click', logoutAccount);

  els.avatarUploadInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    els.profileError.classList.add('hidden');
    els.profileSuccess.classList.add('hidden');
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      els.profileError.textContent = 'Please select an image file (PNG, JPG, GIF, or WebP).';
      els.profileError.classList.remove('hidden');
      els.avatarUploadInput.value = '';
      return;
    }
    try {
      const compressed = await compressAvatarImage(file);
      updateUserAvatar(compressed);
    } catch {
      els.profileError.textContent = 'Could not read that image file. Try another picture.';
      els.profileError.classList.remove('hidden');
    } finally {
      els.avatarUploadInput.value = '';
    }
  });

  els.resetAvatarBtn.addEventListener('click', () => {
    updateUserAvatar(DEFAULT_FAVICON);
  });

  els.profileForm.addEventListener('submit', (e) => {
    e.preventDefault();
    els.profileError.classList.add('hidden');
    els.profileSuccess.classList.add('hidden');
    if (!state.currentUser) return;

    const displayName = els.profileDisplayNameInput.value.trim();
    const bio = els.profileBioInput.value.trim();
    if (displayName.length > 30) {
      els.profileError.textContent = 'Display name must be 30 characters or fewer.';
      els.profileError.classList.remove('hidden');
      return;
    }

    const accounts = getAccounts();
    const key = state.currentUser.toLowerCase();
    const account = ensureAccountShape(accounts[key], state.currentUser);
    if (!account) return;

    account.displayName = displayName || account.username;
    account.bio = bio;
    accounts[key] = account;
    saveAccounts(accounts);
    syncAccountUI();
    discord?.refreshIfOpen?.();
    els.profileSuccess.textContent = 'Profile saved.';
    els.profileSuccess.classList.remove('hidden');
  });

  els.addFriendForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sendFriendRequest(els.friendUsernameInput.value);
  });

  els.heroTabLogin.addEventListener('click', () => setAuthMode('login'));
  els.heroTabSignup.addEventListener('click', () => setAuthMode('signup'));
  els.heroAuthForm.addEventListener('submit', (e) => {
    e.preventDefault();
    processAuthSubmission(
      els.heroUsernameInput,
      els.heroPasswordInput,
      els.heroConfirmInput,
      els.heroAuthError,
      () => {
        els.heroAuthForm.reset();
        els.heroAuthError.classList.add('hidden');
      }
    );
  });

  els.viewHistoryBtn.addEventListener('click', () => setActiveView('recent', { scroll: true }));
  els.viewFavoritesBtn.addEventListener('click', () => setActiveView('favorites', { scroll: true }));
  els.logoutBtn.addEventListener('click', logoutAccount);

  els.authTabLogin.addEventListener('click', () => setAuthMode('login'));
  els.authTabSignup.addEventListener('click', () => setAuthMode('signup'));
  els.closeAuthModalBtn.addEventListener('click', closeAuthModal);
  els.cancelAuthBtn.addEventListener('click', closeAuthModal);
  els.authModal.addEventListener('click', (e) => {
    if (e.target === els.authModal) closeAuthModal();
  });

  els.authForm.addEventListener('submit', (e) => {
    e.preventDefault();
    processAuthSubmission(
      els.authUsernameInput,
      els.authPasswordInput,
      els.authConfirmInput,
      els.authError,
      closeAuthModal
    );
  });

  els.backToLibraryBtn.addEventListener('click', closePlayer);

  els.favoriteActiveBtn.addEventListener('click', () => {
    if (state.activeGameId) toggleFavorite(state.activeGameId);
  });

  els.reloadFrameBtn.addEventListener('click', () => {
    const iframe = els.iframeContainer.querySelector('iframe');
    if (iframe) {
      iframe.src = iframe.src;
    }
  });

  els.fullscreenBtn.addEventListener('click', async () => {
    const frame = els.iframeContainer.querySelector('iframe');
    if (!frame) return;

    if (!document.fullscreenElement && els.playerStage.classList.contains('is-expanded')) {
      els.playerStage.classList.remove('is-expanded');
      els.fullscreenBtn.textContent = 'Fullscreen';
      return;
    }

    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }

    if (frame.requestFullscreen) {
      try {
        await frame.requestFullscreen();
        return;
      } catch {
        // Fallback to expanded theater mode if iframe sandbox blocks native fullscreen
      }
    }

    els.playerStage.classList.toggle('is-expanded');
    els.fullscreenBtn.textContent = els.playerStage.classList.contains('is-expanded') ? 'Exit Fullscreen' : 'Fullscreen';
  });

  els.openAddModalBtn.addEventListener('click', openAddModal);
  els.footerAddGameBtn.addEventListener('click', openAddModal);
  els.closeAddModalBtn.addEventListener('click', closeAddModal);
  els.cancelAddBtn.addEventListener('click', closeAddModal);

  els.addModal.addEventListener('click', (e) => {
    if (e.target === els.addModal) closeAddModal();
  });

  els.addGameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = els.gameTitleInput.value.trim();
    const category = els.gameCategoryInput.value;
    const controls = els.gameControlsInput.value.trim() || 'Keyboard / Mouse';
    const rawIframe = els.gameIframeInput.value.trim();
    const description = els.gameDescInput.value.trim() || 'Custom iframe game added to your local library.';

    if (!title) {
      els.formError.textContent = 'Please enter a game title.';
      els.formError.classList.remove('hidden');
      return;
    }

    const normalizedIframe = rawIframe.toLowerCase().includes('<iframe')
      ? rawIframe
      : `<iframe src="${rawIframe}" title="${escapeHtml(title)}" loading="lazy" allow="fullscreen" allowfullscreen></iframe>`;

    const testFrame = buildIframeElementFromJson(normalizedIframe, title);
    if (!testFrame) {
      els.formError.textContent = 'Provide a valid <iframe> tag or an http(s) / relative game URL.';
      els.formError.classList.remove('hidden');
      return;
    }

    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'custom-game';
    const newGame = {
      id: `${slug}-${Date.now().toString(36)}`,
      title,
      category,
      controls,
      description,
      coverImage: null,
      aspectRatio: '16/10',
      featured: false,
      iframe: `<iframe src="${testFrame.getAttribute('src')}" title="${escapeHtml(title)}" loading="lazy" allow="fullscreen" allowfullscreen></iframe>`,
    };

    state.customGames.push(newGame);
    saveJson(STORAGE_CUSTOM, state.customGames);
    closeAddModal();
    renderGamesGrid();
    launchGame(newGame.id);
  });

  els.viewJsonBtn.addEventListener('click', openJsonModal);
  els.closeJsonModalBtn.addEventListener('click', closeJsonModal);
  els.doneJsonBtn.addEventListener('click', closeJsonModal);
  els.jsonModal.addEventListener('click', (e) => {
    if (e.target === els.jsonModal) closeJsonModal();
  });

  els.copyJsonBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(els.jsonPreviewCode.textContent || '');
      els.copyJsonBtn.textContent = 'Copied';
      setTimeout(() => {
        els.copyJsonBtn.textContent = 'Copy JSON';
      }, 1500);
    } catch {
      els.copyJsonBtn.textContent = 'Copy failed';
    }
  });

  els.openRequestModalBtn.addEventListener('click', openRequestModal);
  els.footerRequestGameBtn.addEventListener('click', openRequestModal);
  els.closeRequestModalBtn.addEventListener('click', closeRequestModal);
  els.cancelRequestBtn.addEventListener('click', closeRequestModal);
  els.requestModal.addEventListener('click', (e) => {
    if (e.target === els.requestModal) closeRequestModal();
  });

  els.requestGameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    els.requestError.classList.add('hidden');
    els.requestSuccess.classList.add('hidden');

    const title = els.requestTitleInput.value.trim();
    const category = els.requestCategoryInput.value;
    const rawUrl = els.requestUrlInput.value.trim();
    const notes = els.requestNotesInput.value.trim();

    if (!title) {
      els.requestError.textContent = 'Please enter the name of the game you are requesting.';
      els.requestError.classList.remove('hidden');
      return;
    }

    if (rawUrl && !sanitizeGameUrl(rawUrl)) {
      els.requestError.textContent = 'Please enter a valid http(s) URL or leave the URL field blank.';
      els.requestError.classList.remove('hidden');
      return;
    }

    const entry = {
      id: `req-${Date.now().toString(36)}`,
      title,
      category,
      url: rawUrl,
      notes,
      requestedBy: state.currentUser || 'Guest',
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    };

    state.requests = [entry, ...state.requests].slice(0, 50);
    saveJson(STORAGE_REQUESTS, state.requests);
    els.requestGameForm.reset();
    els.requestSuccess.textContent = `Request for "${title}" saved.`;
    els.requestSuccess.classList.remove('hidden');
    renderRequestsList();
  });

  els.copyRequestsBtn.addEventListener('click', async () => {
    if (!state.requests.length) return;
    const summary = state.requests
      .map((r) => `${r.title} (${r.category})${r.url ? ' - ' + r.url : ''}${r.notes ? ' | ' + r.notes : ''}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      els.copyRequestsBtn.textContent = 'Copied';
      setTimeout(() => {
        els.copyRequestsBtn.textContent = 'Copy List';
      }, 1500);
    } catch {
      els.copyRequestsBtn.textContent = 'Copy failed';
    }
  });

  els.aspectRatioSelect.addEventListener('change', (e) => {
    applyAspectRatio(e.target.value);
  });

  els.dimLightsBtn.addEventListener('click', () => toggleDimLights());
  els.dimLightsBackdrop.addEventListener('click', () => toggleDimLights(false));
  els.panicTriggerBtn.addEventListener('click', () => togglePanicScreen(true));

  els.openUtilitiesBtn.addEventListener('click', openUtilitiesModal);
  els.footerUtilitiesBtn.addEventListener('click', openUtilitiesModal);
  els.closeUtilitiesModalBtn.addEventListener('click', closeUtilitiesModal);
  els.doneUtilitiesBtn.addEventListener('click', closeUtilitiesModal);
  els.utilitiesModal.addEventListener('click', (e) => {
    if (e.target === els.utilitiesModal) closeUtilitiesModal();
  });

  els.cloakPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const cloakId = btn.dataset.cloak;
      if (!CLOAK_PRESETS[cloakId]) return;
      state.utilities.cloakId = cloakId;
      state.utilities.customTitle = '';
      saveJson(STORAGE_UTILS, state.utilities);
      applyTabCloak();
    });
  });

  els.applyCustomCloakBtn.addEventListener('click', () => {
    state.utilities.customTitle = els.customCloakTitleInput.value.trim();
    saveJson(STORAGE_UTILS, state.utilities);
    applyTabCloak();
  });

  els.resetCloakBtn.addEventListener('click', () => {
    state.utilities.cloakId = 'default';
    state.utilities.customTitle = '';
    saveJson(STORAGE_UTILS, state.utilities);
    applyTabCloak();
  });

  els.togglePanicKeyBtn.addEventListener('click', () => {
    state.utilities.panicEnabled = !state.utilities.panicEnabled;
    saveJson(STORAGE_UTILS, state.utilities);
    applyTabCloak();
  });

  els.launchPanicFromModalBtn.addEventListener('click', () => togglePanicScreen(true));
  els.exitPanicBtn.addEventListener('click', () => togglePanicScreen(false));
  els.exportBackupBtn.addEventListener('click', exportBackupJson);
  els.importBackupInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) importBackupFile(file);
  });
  els.downloadLabeledCodeBtn.addEventListener('click', downloadLabeledSiteCode);
  els.downloadSingleHtmlBtn.addEventListener('click', downloadSingleFileHtml);
  els.footerDownloadCodeBtn.addEventListener('click', openUtilitiesModal);

  els.openMessagesBtn.addEventListener('click', () => discord?.openWorkspace());
  els.heroOpenMessagesBtn.addEventListener('click', () => discord?.openWorkspace());
  els.toolbarMessagesBtn.addEventListener('click', () => discord?.openWorkspace());
  els.footerMessagesBtn.addEventListener('click', () => discord?.openWorkspace());

  window.addEventListener('keydown', (e) => {
    const target = e.target;
    const isTyping =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '`' && state.utilities.panicEnabled) {
      e.preventDefault();
      togglePanicScreen();
      return;
    }

    if (e.key === 'Escape') {
      if (state.isPanicOpen) togglePanicScreen(false);
      else if (discord?.handleEscape()) return;
      else if (!els.profileModal.classList.contains('hidden')) closeProfileModal();
      else if (!els.utilitiesModal.classList.contains('hidden')) closeUtilitiesModal();
      else if (!els.authModal.classList.contains('hidden')) closeAuthModal();
      else if (!els.requestModal.classList.contains('hidden')) closeRequestModal();
      else if (!els.addModal.classList.contains('hidden')) closeAddModal();
      else if (!els.jsonModal.classList.contains('hidden')) closeJsonModal();
      else if (els.playerStage.classList.contains('is-expanded')) {
        els.playerStage.classList.remove('is-expanded');
        els.fullscreenBtn.textContent = 'Fullscreen';
      } else if (state.isDimmed) {
        toggleDimLights(false);
      }
    }
  });
}

async function init() {
  state.customGames = readJson(STORAGE_CUSTOM, []);
  state.requests = readJson(STORAGE_REQUESTS, []);
  const savedUtils = readJson(STORAGE_UTILS, null);
  if (savedUtils && typeof savedUtils === 'object') {
    state.utilities = { ...state.utilities, ...savedUtils };
  }
  const savedSession = localStorage.getItem(STORAGE_SESSION);
  if (savedSession) {
    const accounts = getAccounts();
    if (accounts[savedSession.toLowerCase()]) {
      state.currentUser = accounts[savedSession.toLowerCase()].username;
    }
  }
  loadUserData();
  applyTabCloak();
  applyAspectRatio(state.utilities.aspectRatio);
  discord = createDiscordModule({
    defaultAvatar: DEFAULT_FAVICON,
    getAccounts,
    saveAccounts,
    ensureAccountShape,
    getCurrentUser: () => state.currentUser,
    getAllGames,
    compressImage: compressAvatarImage,
    escapeHtml,
    openAuthModal,
    openProfileModal,
    launchGame,
    logoutAccount,
    syncAccountUI,
  });
  bindEvents();

  try {
    const response = await fetch('./games.json');
    if (!response.ok) throw new Error('Failed to load games.json');
    const data = await response.json();
    state.catalog = Array.isArray(data.games) && data.games.length > 0 ? data.games : [...FALLBACK_CATALOG_GAMES];
  } catch (err) {
    state.catalog = [...FALLBACK_CATALOG_GAMES];
    console.warn('Loaded built-in game catalog fallback:', err);
  }

  renderGamesGrid();
}

init();
