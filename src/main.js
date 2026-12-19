import { createDiscordModule } from './messaging.js';
import { initArenaDecorations, observeReveals } from './arenaFx.js';
import { createAdminModule } from './admin.js';
import { createChessArenaModule } from './chess/chessArena.js';

const STORAGE_FAVS = 'arcadedeck_favorites';
const STORAGE_RECENT = 'arcadedeck_recent';
const STORAGE_CUSTOM = 'arcadedeck_custom_games';
const STORAGE_ACCOUNTS = 'arcadedeck_accounts';
const LEGACY_STORAGE_SESSION = 'arcadedeck_session';
const STORAGE_REQUESTS = 'arcadedeck_requests';
const STORAGE_UTILS = 'arcadedeck_utilities';

let discord = null;
let admin = null;
let chessArena = null;
let utilitiesSessionToken = null;
let authSessionToken = null;
let profileSyncTimer = null;

function isUtilitiesUnlocked() {
  return typeof utilitiesSessionToken === 'string' && utilitiesSessionToken.length > 0;
}

function getUserAuthHeaders() {
  return authSessionToken ? { Authorization: `Bearer ${authSessionToken}` } : {};
}

async function authFetch(url, options = {}) {
  const headers = {
    'X-Requested-With': 'ChickenDuck',
    ...getUserAuthHeaders(),
    ...(options.headers || {}),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  return fetch(url, {
    ...options,
    credentials: 'same-origin',
    headers,
    cache: 'no-store',
  });
}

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
  {
    id: 'vex-5',
    title: 'Vex 5',
    category: 'Arcade',
    controls: 'Arrow Keys / WASD',
    description: 'Fast-paced stickman parkour platformer packed with deadly traps, wall jumps, zip lines, and precision obstacle acts.',
    coverImage: './assets/aistudio/image_d5adc354.png',
    aspectRatio: '16/10',
    featured: false,
    iframe: '<iframe id="innerFrame" name="innerFrame" sandbox="allow-scripts allow-popups allow-forms allow-same-origin allow-popups-to-escape-sandbox allow-downloads allow-storage-access-by-user-activation" frameborder="0" allowfullscreen="" src="https://rb.gy/xbk9nq" style="overflow: auto;"></iframe>',
  },
  {
    id: 'flappy-bird',
    title: 'Flappy Bird',
    category: 'Arcade',
    controls: 'Space / Click / Tap',
    description: 'Classic one-tap arcade flyer where you time every flap to thread between endless green pipes and chase a new high score.',
    coverImage: './assets/aistudio/image_f174ab99.png',
    aspectRatio: '16/10',
    featured: false,
    iframe: '<iframe id="iframehtml5" width="100%" height="700" frameborder="0" border="0" scrolling="no" class="iframe-default" allowfullscreen="true" src="https://flappybird.gg/game"></iframe>',
  },
  {
    id: 'bloons-td-5',
    title: 'Bloons TD 5',
    category: 'Classic',
    controls: 'Mouse + Hotkeys',
    description: 'Iconic tower defense strategy game where you place and upgrade Dart Monkeys, Super Monkeys, and turrets to pop waves of Bloons.',
    coverImage: './assets/aistudio/image_52bad5df.png',
    aspectRatio: '4/3',
    featured: false,
    iframe: '<iframe id="ruffle_embed" scrolling="no" mozallowfullscreen="true" msallowfullscreen="true" webkitallowfullscreen="true" allowfullscreen="true" allowtransparency="true" allow="autoplay; clipboard-read; clipboard-write; fullscreen *; microphone; camera; midi" frameborder="0" style="width: 800px; height: 620px; border-width: medium; border-style: none; border-color: currentcolor; border-image: none; overflow: hidden;" src="https://uploads.ungrounded.net/ruffle_wrapper/ruffleembed.html?v=1.2.4&amp;browsermode=default&amp;props=%7B%22ruffle%22%3A%22%2Fruffle_wrapper%2Flib%2Fruffle.js%3F1797074989%22%2C%22public_path%22%3A%22%2Fruffle_wrapper%2Flib%2F%22%2C%22swf%22%3A%22https%3A%2F%2Fuploads.ungrounded.net%2F610000%2F610995_btd5.swf%3F1726310975%22%2C%22vars%22%3A%7B%22NewgroundsAPI_PublisherID%22%3A1%2C%22NewgroundsAPI_SandboxID%22%3A%226b2220f5a86a4%22%2C%22NewgroundsAPI_SessionID%22%3A%22%22%2C%22NewgroundsAPI_UserName%22%3A%22%26lt%3Bdeleted%26gt%3B%22%2C%22NewgroundsAPI_UserID%22%3A0%2C%22ng_username%22%3A%22%26lt%3Bdeleted%26gt%3B%22%7D%2C%22width%22%3A800%2C%22height%22%3A620%2C%22icon%22%3A%22https%3A%2F%2Fpicon.ngfiles.com%2F610000%2Fflash_610995_card.webp%3Ff1726310979%22%2C%22warnOnUnsupportedContent%22%3Afalse%2C%22external%22%3A%22%2Fruffle_wrapper%2Fexternal%2Fruffle-external-input.js%3F1797355994%22%7D"></iframe>',
  },
  {
    id: 'chicken-gun',
    title: 'Chicken Gun',
    category: 'Action',
    controls: 'WASD + Mouse',
    description: '3D first-person arena shooter starring an armed chicken battling across sandbox maps with custom weapons and vehicles.',
    coverImage: './assets/aistudio/image_15aced2e.png',
    aspectRatio: '16/10',
    featured: false,
    iframe: '<iframe src="https://play-prod.struckd.com/api/v1/games/game/4628fa94-71d8-427b-8d48-2b7e470421e2/build/latest/frame" class="_9mmMoW_iframe" allow="autoplay; xr-spatial-tracking; cross-origin-isolated" allowfullscreen="" title="Chicken Gun"></iframe>',
  },
  {
    id: 'getaway-shootout',
    title: 'Getaway Shootout',
    category: 'Action',
    controls: 'W / E / R · I / O / P',
    description: 'Chaotic 2-player physics racer and rooftop shootout where you jump, grab weapons, and battle rivals to reach the getaway vehicle first.',
    coverImage: './assets/aistudio/image_8e4ec4e8.png',
    aspectRatio: '16/10',
    featured: false,
    iframe: '<iframe id="innerFrame" name="innerFrame" sandbox="allow-scripts allow-popups allow-forms allow-same-origin allow-popups-to-escape-sandbox allow-downloads allow-storage-access-by-user-activation" frameborder="0" allowfullscreen="" src="https://rb.gy/thrdxd" style="overflow: auto;"></iframe>',
  },
  {
    id: 'biters-io',
    title: 'Biters.io',
    category: 'Arcade',
    controls: 'Mouse + Click / Space',
    description: 'Fast-paced multiplayer .io arena where you gobble cookies, water, and smaller biters to evolve into the biggest creature on the grid.',
    coverImage: './assets/aistudio/image_1f709dc4.png',
    aspectRatio: '16/10',
    featured: false,
    iframe: '<iframe id="innerFrame" name="innerFrame" sandbox="allow-scripts allow-popups allow-forms allow-same-origin allow-popups-to-escape-sandbox allow-downloads allow-storage-access-by-user-activation" frameborder="0" allowfullscreen="" src="https://rb.gy/9knh0j" style="overflow: auto;"></iframe>',
  },
  {
    id: 'drag-racing-rivals',
    title: 'Drag Racing Rivals',
    category: 'Arcade',
    controls: 'Space / Up / Mouse',
    description: 'High-octane street drag racing showdown where you time every gear shift, fire nitro boost, and outrun rivals on neon-lit tracks.',
    coverImage: './assets/aistudio/image_168c87e0.png',
    aspectRatio: '16/10',
    featured: false,
    iframe: '<iframe id="innerFrame" name="innerFrame" sandbox="allow-scripts allow-popups allow-forms allow-same-origin allow-popups-to-escape-sandbox allow-downloads allow-storage-access-by-user-activation" frameborder="0" allowfullscreen="" src="https://rb.gy/4pmze1" style="overflow: auto;"></iframe>',
  },
];

function attachCoverImageFallback(img, rawSrc, onFinalError) {
  const src = String(rawSrc || '').trim();
  const normalized = src.startsWith('/assets/') ? `.${src}` : src;
  let triedPublic = false;
  img.src = normalized;
  img.addEventListener('error', () => {
    if (!triedPublic && normalized.startsWith('./assets/')) {
      triedPublic = true;
      img.src = `./public/${normalized.slice(2)}`;
      return;
    }
    onFinalError();
  });
}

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
  siteState: {
    maintenanceMode: { enabled: false, message: '' },
    globalSettings: {
      registrationOpen: true,
      guestPlayAllowed: true,
      chatEnabled: true,
      reportsEnabled: true,
      allowBanAppeals: true,
    },
    announcements: [],
    disabledGameIds: [],
    userStatus: null,
    isStaffBypass: false,
  },
};

const els = {
  mainShell: document.getElementById('top'),
  brandHome: document.getElementById('brandHome'),
  siteNav: document.getElementById('siteNav'),
  mobileNavToggleBtn: document.getElementById('mobileNavToggleBtn'),
  navLinks: Array.from(document.querySelectorAll('.nav-link[data-view]')),
  openChessArenaBtn: document.getElementById('openChessArenaBtn'),
  heroOpenChessBtn: document.getElementById('heroOpenChessBtn'),
  footerChessBtn: document.getElementById('footerChessBtn'),
  chessArenaSection: document.getElementById('chessArenaSection'),
  openAddModalBtn: document.getElementById('openAddModalBtn'),
  footerAddGameBtn: document.getElementById('footerAddGameBtn'),
  headerAccountWrap: document.querySelector('.header-account-wrap'),
  headerAuthBtn: document.getElementById('headerAuthBtn'),
  headerAuthChevron: document.getElementById('headerAuthChevron'),
  headerAccountMenu: document.getElementById('headerAccountMenu'),
  menuAccountDisplayName: document.getElementById('menuAccountDisplayName'),
  menuAccountSub: document.getElementById('menuAccountSub'),
  menuProfileBtn: document.getElementById('menuProfileBtn'),
  menuMessagesBtn: document.getElementById('menuMessagesBtn'),
  menuRecentBtn: document.getElementById('menuRecentBtn'),
  menuFavoritesBtn: document.getElementById('menuFavoritesBtn'),
  menuChessBtn: document.getElementById('menuChessBtn'),
  menuLogoutBtn: document.getElementById('menuLogoutBtn'),
  randomGameBtn: document.getElementById('randomGameBtn'),
  accountHero: document.getElementById('accountHero'),
  heroSignedOutView: document.getElementById('heroSignedOutView'),
  heroSignedInView: document.getElementById('heroSignedInView'),
  heroAuthTitle: document.getElementById('heroAuthTitle'),
  heroAuthSubtitle: document.getElementById('heroAuthSubtitle'),
  heroTabLogin: document.getElementById('heroTabLogin'),
  heroTabSignup: document.getElementById('heroTabSignup'),
  heroAuthForm: document.getElementById('heroAuthForm'),
  heroUsernameLabel: document.getElementById('heroUsernameLabel'),
  heroUsernameInput: document.getElementById('heroUsernameInput'),
  heroEmailRow: document.getElementById('heroEmailRow'),
  heroEmailInput: document.getElementById('heroEmailInput'),
  heroPasswordInput: document.getElementById('heroPasswordInput'),
  toggleHeroPasswordBtn: document.getElementById('toggleHeroPasswordBtn'),
  heroConfirmRow: document.getElementById('heroConfirmRow'),
  heroConfirmInput: document.getElementById('heroConfirmInput'),
  toggleHeroConfirmBtn: document.getElementById('toggleHeroConfirmBtn'),
  heroAuthError: document.getElementById('heroAuthError'),
  heroAuthSubmitBtn: document.getElementById('heroAuthSubmitBtn'),
  accountGreeting: document.getElementById('accountGreeting'),
  accountStats: document.getElementById('accountStats'),
  viewHistoryBtn: document.getElementById('viewHistoryBtn'),
  viewFavoritesBtn: document.getElementById('viewFavoritesBtn'),
  logoutBtn: document.getElementById('logoutBtn'),
  viewJsonBtn: document.getElementById('viewJsonBtn'),
  heroPlayFeaturedBtn: document.getElementById('heroPlayFeaturedBtn'),
  heroExploreBtn: document.getElementById('heroExploreBtn'),
  heroLibraryMeta: document.getElementById('heroLibraryMeta'),
  featuredSection: document.getElementById('featuredSection'),
  featuredSectionMeta: document.getElementById('featuredSectionMeta'),
  featuredSpotlightSlot: document.getElementById('featuredSpotlightSlot'),
  featuredCollectionsCol: document.getElementById('featuredCollectionsCol'),
  curatedLanesSection: document.getElementById('curatedLanesSection'),
  popularGamesMeta: document.getElementById('popularGamesMeta'),
  popularGamesSlot: document.getElementById('popularGamesSlot'),
  recentAddedMeta: document.getElementById('recentAddedMeta'),
  recentAddedGamesSlot: document.getElementById('recentAddedGamesSlot'),
  categoriesHubSection: document.getElementById('categoriesHubSection'),
  categoriesHubMeta: document.getElementById('categoriesHubMeta'),
  categoriesHubGrid: document.getElementById('categoriesHubGrid'),
  playerStage: document.getElementById('playerStage'),
  backToLibraryBtn: document.getElementById('backToLibraryBtn'),
  playerTitle: document.getElementById('playerTitle'),
  playerSubtitle: document.getElementById('playerSubtitle'),
  playerDescription: document.getElementById('playerDescription'),
  playerSourceNote: document.getElementById('playerSourceNote'),
  iframeContainer: document.getElementById('iframeContainer'),
  playerLoadingOverlay: document.getElementById('playerLoadingOverlay'),
  playerLoadingLabel: document.getElementById('playerLoadingLabel'),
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
  authUsernameLabel: document.getElementById('authUsernameLabel'),
  authUsernameInput: document.getElementById('authUsernameInput'),
  authEmailRow: document.getElementById('authEmailRow'),
  authEmailInput: document.getElementById('authEmailInput'),
  authPasswordInput: document.getElementById('authPasswordInput'),
  toggleAuthPasswordBtn: document.getElementById('toggleAuthPasswordBtn'),
  authConfirmRow: document.getElementById('authConfirmRow'),
  authConfirmInput: document.getElementById('authConfirmInput'),
  toggleAuthConfirmBtn: document.getElementById('toggleAuthConfirmBtn'),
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
  utilitiesModalCard: document.getElementById('utilitiesModalCard'),
  closeUtilitiesModalBtn: document.getElementById('closeUtilitiesModalBtn'),
  utilitiesGateView: document.getElementById('utilitiesGateView'),
  utilitiesGateForm: document.getElementById('utilitiesGateForm'),
  utilitiesCodeFieldWrap: document.getElementById('utilitiesCodeFieldWrap'),
  utilitiesCodeInput: document.getElementById('utilitiesCodeInput'),
  toggleUtilitiesCodeBtn: document.getElementById('toggleUtilitiesCodeBtn'),
  utilitiesGateError: document.getElementById('utilitiesGateError'),
  utilitiesUnlockBtn: document.getElementById('utilitiesUnlockBtn'),
  utilitiesUnlockBurst: document.getElementById('utilitiesUnlockBurst'),
  utilitiesUnlockedSlot: document.getElementById('utilitiesUnlockedSlot'),
  panicScreenSlot: document.getElementById('panicScreenSlot'),
  footerDownloadCodeBtn: document.getElementById('footerDownloadCodeBtn'),
  // Populated strictly after server-side Utilities access verification
  doneUtilitiesBtn: null,
  lockUtilitiesBtn: null,
  cloakPresetBtns: [],
  resetCloakBtn: null,
  customCloakTitleInput: null,
  applyCustomCloakBtn: null,
  togglePanicKeyBtn: null,
  launchPanicFromModalBtn: null,
  exportBackupBtn: null,
  importBackupInput: null,
  downloadLabeledCodeBtn: null,
  downloadSingleHtmlBtn: null,
  utilityStatusError: null,
  utilityStatusSuccess: null,
  panicScreen: null,
  exitPanicBtn: null,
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
  profileEmailInput: document.getElementById('profileEmailInput'),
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
  openAdminBtn: document.getElementById('openAdminBtn'),
  footerAdminBtn: document.getElementById('footerAdminBtn'),
  openReportModalBtn: document.getElementById('openReportModalBtn'),
  footerReportBtn: document.getElementById('footerReportBtn'),
  reportActiveGameBtn: document.getElementById('reportActiveGameBtn'),
  siteAnnouncementBar: document.getElementById('siteAnnouncementBar'),
  maintenanceOverlay: document.getElementById('maintenanceOverlay'),
  maintenanceMessageText: document.getElementById('maintenanceMessageText'),
  maintenanceRefreshBtn: document.getElementById('maintenanceRefreshBtn'),
  maintenanceAdminBtn: document.getElementById('maintenanceAdminBtn'),
  accountRestrictionOverlay: document.getElementById('accountRestrictionOverlay'),
  restrictionHeading: document.getElementById('restrictionHeading'),
  restrictionMetaBox: document.getElementById('restrictionMetaBox'),
  restrictionAppealSection: document.getElementById('restrictionAppealSection'),
  banAppealForm: document.getElementById('banAppealForm'),
  banAppealMessageInput: document.getElementById('banAppealMessageInput'),
  banAppealError: document.getElementById('banAppealError'),
  banAppealSuccess: document.getElementById('banAppealSuccess'),
  restrictionAppealStatusBox: document.getElementById('restrictionAppealStatusBox'),
  restrictionLogoutBtn: document.getElementById('restrictionLogoutBtn'),
  reportModal: document.getElementById('reportModal'),
  closeReportModalBtn: document.getElementById('closeReportModalBtn'),
  cancelReportBtn: document.getElementById('cancelReportBtn'),
  reportForm: document.getElementById('reportForm'),
  reportTargetTypeInput: document.getElementById('reportTargetTypeInput'),
  reportTargetRefInput: document.getElementById('reportTargetRefInput'),
  reportReasonInput: document.getElementById('reportReasonInput'),
  reportDetailsInput: document.getElementById('reportDetailsInput'),
  reportFormError: document.getElementById('reportFormError'),
  reportFormSuccess: document.getElementById('reportFormSuccess'),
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

function stripSensitiveAccountFields(acc) {
  if (!acc || typeof acc !== 'object') return null;
  const { salt: _s, passwordHash: _h, ...clean } = acc;
  return clean;
}

function getAccounts() {
  const raw = readJson(STORAGE_ACCOUNTS, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw;
}

function saveAccounts(accounts) {
  const cleaned = {};
  for (const [k, v] of Object.entries(accounts || {})) {
    const clean = stripSensitiveAccountFields(v);
    if (clean) cleaned[k] = clean;
  }
  saveJson(STORAGE_ACCOUNTS, cleaned);
}

function getDefaultAvatar(account) {
  if (account?.avatar && typeof account.avatar === 'string') {
    return account.avatar;
  }
  return DEFAULT_FAVICON;
}

function ensureAccountShape(account, fallbackUsername = '') {
  if (!account || typeof account !== 'object') return null;
  const clean = stripSensitiveAccountFields(account);
  const username = clean.username || fallbackUsername;
  return {
    ...clean,
    username,
    email: typeof clean.email === 'string' ? clean.email : '',
    displayName: typeof clean.displayName === 'string' && clean.displayName.trim() ? clean.displayName.trim() : username,
    bio: typeof clean.bio === 'string' ? clean.bio : '',
    avatar: typeof clean.avatar === 'string' && clean.avatar ? clean.avatar : DEFAULT_FAVICON,
    recent: Array.isArray(clean.recent) ? clean.recent : [],
    favorites: Array.isArray(clean.favorites) ? clean.favorites : [],
    friends: Array.isArray(clean.friends) ? Array.from(new Set(clean.friends)) : [],
    friendRequestsIncoming: Array.isArray(clean.friendRequestsIncoming)
      ? Array.from(new Set(clean.friendRequestsIncoming))
      : [],
    friendRequestsOutgoing: Array.isArray(clean.friendRequestsOutgoing)
      ? Array.from(new Set(clean.friendRequestsOutgoing))
      : [],
  };
}

function mergeServerAccount(serverUser, { overwriteLists = true } = {}) {
  if (!serverUser || !serverUser.username) return null;
  const accounts = getAccounts();
  const key = serverUser.username.toLowerCase();
  const existing = ensureAccountShape(accounts[key], serverUser.username) || ensureAccountShape({ username: serverUser.username }, serverUser.username);
  const merged = {
    ...existing,
    username: serverUser.username,
    email: typeof serverUser.email === 'string' ? serverUser.email : existing.email,
    displayName: typeof serverUser.displayName === 'string' && serverUser.displayName.trim() ? serverUser.displayName.trim() : existing.displayName,
    bio: typeof serverUser.bio === 'string' ? serverUser.bio : existing.bio,
    avatar: typeof serverUser.avatar === 'string' && serverUser.avatar ? serverUser.avatar : existing.avatar,
    favorites: overwriteLists && Array.isArray(serverUser.favorites) ? serverUser.favorites : existing.favorites,
    recent: overwriteLists && Array.isArray(serverUser.recent) ? serverUser.recent : existing.recent,
    gamesPlayed: typeof serverUser.gamesPlayed === 'number' ? serverUser.gamesPlayed : existing.gamesPlayed,
    isOnline: typeof serverUser.isOnline === 'boolean' ? serverUser.isOnline : existing.isOnline,
    lastActiveAt: typeof serverUser.lastActiveAt === 'number' ? serverUser.lastActiveAt : existing.lastActiveAt,
  };
  accounts[key] = merged;
  saveAccounts(accounts);
  return merged;
}

function sanitizeLegacyAccountsStorage() {
  try {
    localStorage.removeItem(LEGACY_STORAGE_SESSION);
  } catch {
    // Ignore storage errors
  }
  const accounts = getAccounts();
  let changed = false;
  for (const val of Object.values(accounts)) {
    if (val && (Object.prototype.hasOwnProperty.call(val, 'salt') || Object.prototype.hasOwnProperty.call(val, 'passwordHash'))) {
      changed = true;
      break;
    }
  }
  if (changed) saveAccounts(accounts);
}

async function fetchDirectoryPlayers() {
  if (!state.currentUser) return;
  try {
    const res = await authFetch('/api/auth/players');
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    if (!Array.isArray(data.players)) return;
    for (const p of data.players) {
      mergeServerAccount(p, { overwriteLists: false });
    }
  } catch {
    // Ignore network failures
  }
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

function scheduleServerProfileDataSync() {
  if (!state.currentUser) return;
  window.clearTimeout(profileSyncTimer);
  profileSyncTimer = window.setTimeout(() => {
    if (!state.currentUser) return;
    authFetch('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify({
        favorites: Array.from(state.favorites),
        recent: state.recent,
      }),
    }).catch(() => {});
  }, 350);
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
    scheduleServerProfileDataSync();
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
    els.headerAuthChevron?.classList.remove('hidden');
    if (els.menuAccountDisplayName) els.menuAccountDisplayName.textContent = label;
    if (els.menuAccountSub) {
      els.menuAccountSub.textContent = account.email ? `@${account.username} · ${account.email}` : `@${account.username}`;
    }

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
    els.headerAuthChevron?.classList.add('hidden');
    toggleHeaderAccountMenu(false);
    els.heroSignedInView.classList.add('hidden');
    els.heroSignedOutView.classList.remove('hidden');
  }

  if (els.heroLibraryMeta) {
    const totalGames = getAllGames().length;
    const playedCount = state.recent.length;
    const favCount = state.favorites.size;
    els.heroLibraryMeta.textContent = `${totalGames} ${totalGames === 1 ? 'game' : 'games'} ready · ${playedCount} played · ${favCount} ${favCount === 1 ? 'favorite' : 'favorites'}`;
  }
}

function getAllGames() {
  const disabledSet = new Set(state.siteState?.disabledGameIds || []);
  const allowAll = Boolean(admin?.isAuthenticated?.());
  return [...state.catalog, ...state.customGames].filter((g) => allowAll || !disabledSet.has(g.id));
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

function renderFeaturedSection() {
  if (!els.featuredSpotlightSlot || !els.featuredCollectionsCol) return;

  const allGames = getAllGames();
  const spotlightGame = allGames.find((g) => g.featured) || allGames[0] || null;

  if (els.featuredSectionMeta) {
    els.featuredSectionMeta.textContent = `${allGames.length} playable ${allGames.length === 1 ? 'title' : 'titles'} · ${state.customGames.length} custom added`;
  }

  els.featuredSpotlightSlot.innerHTML = '';
  if (spotlightGame) {
    const isFav = state.favorites.has(spotlightGame.id);
    const spot = document.createElement('article');
    spot.className = 'featured-spotlight-card';

    const media = document.createElement('div');
    media.className = 'featured-spotlight-media';
    media.tabIndex = 0;
    media.setAttribute('role', 'button');
    media.setAttribute('aria-label', `Launch ${spotlightGame.title}`);

    if (spotlightGame.coverImage) {
      const img = document.createElement('img');
      img.alt = `${spotlightGame.title} featured artwork`;
      img.setAttribute('referrerpolicy', 'no-referrer');
      attachCoverImageFallback(img, spotlightGame.coverImage, () => {
        media.innerHTML = `<div class="game-thumb-fallback">${escapeHtml(spotlightGame.title)}</div>`;
      });
      media.appendChild(img);
    } else {
      media.innerHTML = `<div class="game-thumb-fallback">${escapeHtml(spotlightGame.title)}</div>`;
    }

    const mediaOverlay = document.createElement('div');
    mediaOverlay.className = 'featured-media-sheen';
    mediaOverlay.innerHTML = `<span class="featured-play-cue">Launch Game</span>`;
    media.appendChild(mediaOverlay);

    media.addEventListener('click', () => launchGame(spotlightGame.id));
    media.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        launchGame(spotlightGame.id);
      }
    });

    const content = document.createElement('div');
    content.className = 'featured-spotlight-content';

    const meta = document.createElement('p');
    meta.className = 'featured-spotlight-meta';
    meta.textContent = `Featured Pick · ${spotlightGame.category} · ${spotlightGame.controls}`;

    const title = document.createElement('h3');
    title.className = 'featured-spotlight-title';
    title.textContent = spotlightGame.title;

    const desc = document.createElement('p');
    desc.className = 'featured-spotlight-desc';
    desc.textContent = spotlightGame.description;

    const actions = document.createElement('div');
    actions.className = 'featured-spotlight-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-primary btn-cta-crimson';
    playBtn.textContent = 'Play Now';
    playBtn.addEventListener('click', () => launchGame(spotlightGame.id));

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = `btn-secondary${isFav ? ' is-favorited' : ''}`;
    favBtn.textContent = isFav ? '★ Favorited' : '☆ Favorite';
    favBtn.addEventListener('click', () => toggleFavorite(spotlightGame.id));

    actions.appendChild(playBtn);
    actions.appendChild(favBtn);

    content.appendChild(meta);
    content.appendChild(title);
    content.appendChild(desc);
    content.appendChild(actions);

    spot.appendChild(media);
    spot.appendChild(content);
    els.featuredSpotlightSlot.appendChild(spot);
  } else {
    const emptySpot = document.createElement('div');
    emptySpot.className = 'featured-spotlight-empty';
    emptySpot.innerHTML = `
      <p class="featured-spotlight-meta">Empty Arena</p>
      <h3 class="featured-spotlight-title">Add Your First Playable Game</h3>
      <p class="featured-spotlight-desc">Paste any iframe tag or direct game link to build your personal esports game library.</p>
    `;
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn-primary btn-cta-crimson';
    addBtn.textContent = 'Add Game';
    addBtn.addEventListener('click', openAddModal);
    emptySpot.appendChild(addBtn);
    els.featuredSpotlightSlot.appendChild(emptySpot);
  }

  els.featuredCollectionsCol.innerHTML = '';

  const categoryCounts = new Map();
  for (const g of allGames) {
    categoryCounts.set(g.category, (categoryCounts.get(g.category) || 0) + 1);
  }
  const topCategoryEntry = Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1])[0];

  const collections = [
    {
      kicker: 'Full Library',
      title: 'All Unblocked Games',
      stat: `${allGames.length} ${allGames.length === 1 ? 'title' : 'titles'}`,
      action: () => setActiveView('all', { resetSearch: true, scroll: true }),
    },
    {
      kicker: 'Jump Back In',
      title: 'Recently Played',
      stat: `${state.recent.length} in history`,
      action: () => setActiveView('recent', { scroll: true }),
    },
    {
      kicker: 'Starred Shelf',
      title: 'Your Favorites',
      stat: `${state.favorites.size} saved`,
      action: () => setActiveView('favorites', { scroll: true }),
    },
    topCategoryEntry
      ? {
          kicker: 'Top Genre',
          title: `${topCategoryEntry[0]} Arena`,
          stat: `${topCategoryEntry[1]} ${topCategoryEntry[1] === 1 ? 'game' : 'games'}`,
          action: () => {
            setActiveView('all', { scroll: true });
            setActiveCategory(topCategoryEntry[0]);
          },
        }
      : {
          kicker: 'Expand Catalog',
          title: 'Add Custom Iframe',
          stat: 'Instant play',
          action: openAddModal,
        },
  ];

  for (const col of collections) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'collection-tile';
    tile.innerHTML = `
      <span class="collection-tile-kicker">${escapeHtml(col.kicker)}</span>
      <strong class="collection-tile-title">${escapeHtml(col.title)}</strong>
      <span class="collection-tile-stat">${escapeHtml(col.stat)}</span>
    `;
    tile.addEventListener('click', col.action);
    els.featuredCollectionsCol.appendChild(tile);
  }
}

function buildCompactLaneRow(game, badgeLabel) {
  const row = document.createElement('article');
  row.className = 'lane-game-row';
  row.tabIndex = 0;
  row.setAttribute('role', 'button');
  row.setAttribute('aria-label', `Play ${game.title}`);

  const thumb = document.createElement('div');
  thumb.className = 'lane-game-thumb';
  if (game.coverImage) {
    const img = document.createElement('img');
    img.alt = `${game.title} thumbnail`;
    img.loading = 'lazy';
    img.setAttribute('referrerpolicy', 'no-referrer');
    attachCoverImageFallback(img, game.coverImage, () => {
      thumb.innerHTML = `<div class="game-thumb-fallback">${escapeHtml(game.title.slice(0, 12))}</div>`;
    });
    thumb.appendChild(img);
  } else {
    thumb.innerHTML = `<div class="game-thumb-fallback">${escapeHtml(game.title.slice(0, 12))}</div>`;
  }

  const info = document.createElement('div');
  info.className = 'lane-game-info';

  const kicker = document.createElement('p');
  kicker.className = 'lane-game-meta';
  kicker.textContent = `${badgeLabel} · ${game.category} · ${game.controls}`;

  const title = document.createElement('h3');
  title.className = 'lane-game-title';
  title.textContent = game.title;

  info.appendChild(kicker);
  info.appendChild(title);

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'btn-primary game-play-btn';
  playBtn.textContent = 'Play Now';
  playBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    launchGame(game.id);
  });

  row.appendChild(thumb);
  row.appendChild(info);
  row.appendChild(playBtn);

  row.addEventListener('click', () => launchGame(game.id));
  row.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      launchGame(game.id);
    }
  });

  return row;
}

function renderCuratedLanes() {
  if (!els.popularGamesSlot || !els.recentAddedGamesSlot) return;

  const allGames = getAllGames();
  const recentOrder = new Map(state.recent.map((id, idx) => [id, idx]));

  const popularList = [...allGames]
    .sort((a, b) => {
      const aScore = (recentOrder.has(a.id) ? 100 - recentOrder.get(a.id) : 0) + (state.favorites.has(a.id) ? 20 : 0) + (a.featured ? 10 : 0);
      const bScore = (recentOrder.has(b.id) ? 100 - recentOrder.get(b.id) : 0) + (state.favorites.has(b.id) ? 20 : 0) + (b.featured ? 10 : 0);
      return bScore - aScore;
    })
    .slice(0, 3);

  const customReversed = [...state.customGames].reverse();
  const catalogReversed = [...state.catalog].reverse();
  const recentlyAddedList = [...customReversed, ...catalogReversed].slice(0, 3);

  if (els.popularGamesMeta) {
    els.popularGamesMeta.textContent = state.recent.length > 0 ? `${state.recent.length} played` : 'Top rotation';
  }
  if (els.recentAddedMeta) {
    els.recentAddedMeta.textContent = state.customGames.length > 0 ? `${state.customGames.length} custom drops` : `${state.catalog.length} catalog`;
  }

  els.popularGamesSlot.innerHTML = '';
  if (popularList.length) {
    popularList.forEach((game, idx) => {
      const label = recentOrder.has(game.id) ? `#${idx + 1} Played` : game.featured ? 'Featured' : 'Top Pick';
      els.popularGamesSlot.appendChild(buildCompactLaneRow(game, label));
    });
  } else {
    const emptyNote = document.createElement('p');
    emptyNote.className = 'lane-empty-note';
    emptyNote.textContent = 'Play or add games to populate your top rotation.';
    els.popularGamesSlot.appendChild(emptyNote);
  }

  els.recentAddedGamesSlot.innerHTML = '';
  if (recentlyAddedList.length) {
    const customIds = new Set(state.customGames.map((g) => g.id));
    recentlyAddedList.forEach((game) => {
      const label = customIds.has(game.id) ? 'Custom Drop' : 'Catalog';
      els.recentAddedGamesSlot.appendChild(buildCompactLaneRow(game, label));
    });
  }

  if (state.customGames.length === 0) {
    const addPromptBtn = document.createElement('button');
    addPromptBtn.type = 'button';
    addPromptBtn.className = 'lane-action-row';
    addPromptBtn.innerHTML = `
      <span>
        <strong>Add Custom Iframe Game</strong>
        <small>Drop any embeddable title straight into Recently Added</small>
      </span>
      <span class="lane-action-cta">+ Add Game</span>
    `;
    addPromptBtn.addEventListener('click', openAddModal);
    els.recentAddedGamesSlot.appendChild(addPromptBtn);
  }
}

function renderCategoriesHub() {
  if (!els.categoriesHubGrid) return;

  const allGames = getAllGames();
  const divisions = [
    { key: 'All', title: 'All Divisions', desc: 'Complete playable library across every genre.' },
    { key: 'Action', title: 'Action & Arena', desc: 'Fast reflex shooters, duels, and combat.' },
    { key: 'Arcade', title: 'Arcade Runs', desc: 'High-speed score chasers and quick restarts.' },
    { key: 'Puzzle', title: 'Puzzle & Logic', desc: 'Brain teasers, strategy boards, and spatial challenges.' },
    { key: 'Classic', title: 'Classic Retro', desc: 'Timeless browser favorites ready in seconds.' },
  ];

  els.categoriesHubGrid.innerHTML = '';
  if (els.categoriesHubMeta) {
    els.categoriesHubMeta.textContent = `${allGames.length} total ${allGames.length === 1 ? 'title' : 'titles'}`;
  }

  for (const div of divisions) {
    const count = div.key === 'All' ? allGames.length : allGames.filter((g) => g.category === div.key).length;
    const isSelected = state.activeView === 'all' && state.activeCategory === div.key;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `category-hub-card${isSelected ? ' is-selected' : ''}`;
    card.innerHTML = `
      <span class="category-hub-count">${count} ${count === 1 ? 'game' : 'games'}</span>
      <strong class="category-hub-title">${escapeHtml(div.title)}</strong>
      <span class="category-hub-desc">${escapeHtml(div.desc)}</span>
    `;
    card.addEventListener('click', () => {
      setActiveView('all', { scroll: true });
      setActiveCategory(div.key);
    });
    els.categoriesHubGrid.appendChild(card);
  }
}

function renderGamesGrid() {
  const allGames = getAllGames();
  const games = getFilteredGames();
  updateCatalogHeading();
  syncAccountUI();
  renderFeaturedSection();
  renderCuratedLanes();
  renderCategoriesHub();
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

  games.forEach((game, idx) => {
    const card = document.createElement('article');
    card.className = 'game-card';
    card.dataset.reveal = 'card';
    card.style.setProperty('--reveal-delay', `${Math.min(idx, 11) * 55}ms`);
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Play ${game.title}`);

    const thumb = document.createElement('div');
    thumb.className = 'game-thumb';

    if (game.coverImage) {
      const img = document.createElement('img');
      img.alt = `${game.title} game artwork`;
      img.loading = 'lazy';
      img.setAttribute('referrerpolicy', 'no-referrer');
      attachCoverImageFallback(img, game.coverImage, () => {
        const existingFallback = thumb.querySelector('.game-thumb-fallback');
        if (!existingFallback) {
          img.remove();
          const fb = document.createElement('div');
          fb.className = 'game-thumb-fallback';
          fb.textContent = game.title;
          thumb.prepend(fb);
        }
      });
      thumb.appendChild(img);
    } else {
      const fb = document.createElement('div');
      fb.className = 'game-thumb-fallback';
      fb.textContent = game.title;
      thumb.appendChild(fb);
    }

    const thumbOverlay = document.createElement('div');
    thumbOverlay.className = 'game-thumb-overlay';
    thumbOverlay.innerHTML = `<span class="game-thumb-hover-label">${escapeHtml(game.category)} · ${escapeHtml(game.controls)}</span>`;
    thumb.appendChild(thumbOverlay);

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

    const cardActions = document.createElement('div');
    cardActions.className = 'game-card-actions';

    const sourceHint = document.createElement('span');
    sourceHint.className = 'game-card-source';
    sourceHint.textContent = game.featured ? 'Featured' : game.coverImage ? 'Catalog' : 'Custom';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn-primary game-play-btn';
    playBtn.textContent = 'Play Now';
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      launchGame(game.id);
    });

    cardActions.appendChild(sourceHint);
    cardActions.appendChild(playBtn);

    body.appendChild(top);
    body.appendChild(meta);
    body.appendChild(desc);
    body.appendChild(cardActions);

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
  });

  observeReveals(els.gamesGrid);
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
  if (!isUtilitiesUnlocked()) {
    document.title = DEFAULT_TITLE;
    if (els.siteFavicon) {
      els.siteFavicon.type = CLOAK_PRESETS.default.type;
      els.siteFavicon.href = CLOAK_PRESETS.default.icon;
    }
    return;
  }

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
  if (els.customCloakTitleInput) {
    els.customCloakTitleInput.value = customTitle;
  }
  if (els.togglePanicKeyBtn) {
    els.togglePanicKeyBtn.textContent = state.utilities.panicEnabled ? 'Hotkey: On' : 'Hotkey: Off';
    els.togglePanicKeyBtn.setAttribute('aria-pressed', state.utilities.panicEnabled ? 'true' : 'false');
  }
}

function togglePanicScreen(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !state.isPanicOpen;
  if (next && (!isUtilitiesUnlocked() || !els.panicScreen)) {
    state.isPanicOpen = false;
    openUtilitiesModal();
    return;
  }
  state.isPanicOpen = next;
  if (els.panicScreen) {
    els.panicScreen.classList.toggle('hidden', !next);
  }
  if (next) {
    closeUtilitiesModal();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }
  applyTabCloak();
}

let playerLoadTimeout = null;

function hidePlayerLoading() {
  if (playerLoadTimeout !== null) {
    window.clearTimeout(playerLoadTimeout);
    playerLoadTimeout = null;
  }
  els.playerLoadingOverlay?.classList.add('hidden');
}

function showPlayerLoading(title) {
  if (playerLoadTimeout !== null) {
    window.clearTimeout(playerLoadTimeout);
    playerLoadTimeout = null;
  }
  if (els.playerLoadingLabel) {
    els.playerLoadingLabel.textContent = title ? `Loading ${title}...` : 'Loading game...';
  }
  els.playerLoadingOverlay?.classList.remove('hidden');
  playerLoadTimeout = window.setTimeout(() => {
    hidePlayerLoading();
  }, 2200);
}

async function launchGame(gameId) {
  const game = getAllGames().find((g) => g.id === gameId);
  if (!game) return;

  if (state.siteState.maintenanceMode?.enabled && !state.siteState.isStaffBypass) {
    renderSiteRestrictions();
    return;
  }

  if (!state.currentUser && state.siteState.globalSettings?.guestPlayAllowed === false && !state.siteState.isStaffBypass) {
    openAuthModal('login', 'Guest play is paused by server settings. Sign in to launch games.');
    return;
  }

  if (state.siteState.userStatus && ['BANNED', 'SUSPENDED'].includes(state.siteState.userStatus.status)) {
    renderSiteRestrictions();
    return;
  }

  const iframeEl = buildIframeElementFromJson(game.iframe, game.title);
  if (!iframeEl) return;

  fetch('/api/site/game-launch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(admin?.getAuthHeaders?.() || {}),
    },
    body: JSON.stringify({
      gameId: game.id,
      title: game.title,
      username: state.currentUser || '',
    }),
  }).catch(() => {});

  state.activeGameId = game.id;
  recordRecent(game.id);

  const src = iframeEl.getAttribute('src') || '#';
  els.playerTitle.textContent = game.title;
  els.playerSubtitle.textContent = `${game.category} · ${game.controls}`;
  els.playerDescription.textContent = game.description;
  els.playerSourceNote.textContent = `If "refused to connect" appears, the host blocks iframe embedding · ${src}`;
  els.openDirectLink.href = src;

  showPlayerLoading(game.title);
  iframeEl.addEventListener('load', () => hidePlayerLoading(), { once: true });

  els.iframeContainer.innerHTML = '';
  els.iframeContainer.appendChild(iframeEl);

  applyAspectRatio(state.utilities.aspectRatio || game.aspectRatio || '16/10');
  startSessionTimer();
  syncFavoriteActiveButton();
  els.accountHero.classList.add('hidden');
  els.featuredSection?.classList.add('hidden');
  els.curatedLanesSection?.classList.add('hidden');
  els.categoriesHubSection?.classList.add('hidden');
  els.mainShell?.classList.add('is-player-active');
  els.playerStage.classList.remove('hidden');
  observeReveals(els.playerStage);
  els.playerStage.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closePlayer() {
  state.activeGameId = null;
  hidePlayerLoading();
  stopSessionTimer();
  toggleDimLights(false);
  els.playerStage.classList.remove('is-expanded');
  els.fullscreenBtn.textContent = 'Fullscreen';
  els.playerStage.classList.add('hidden');
  els.mainShell?.classList.remove('is-player-active');
  els.iframeContainer.innerHTML = '';
  els.accountHero.classList.remove('hidden');
  els.featuredSection?.classList.remove('hidden');
  els.curatedLanesSection?.classList.remove('hidden');
  els.categoriesHubSection?.classList.remove('hidden');
}

function toggleMobileNav(forceState) {
  if (!els.siteNav || !els.mobileNavToggleBtn) return;
  const next = typeof forceState === 'boolean' ? forceState : !els.siteNav.classList.contains('is-mobile-open');
  els.siteNav.classList.toggle('is-mobile-open', next);
  els.mobileNavToggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
  if (next) toggleHeaderAccountMenu(false);
}

function toggleHeaderAccountMenu(forceState) {
  if (!els.headerAccountMenu || !els.headerAuthBtn) return;
  const isOpen = !els.headerAccountMenu.classList.contains('hidden');
  const next = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (next && !state.currentUser) return;
  els.headerAccountMenu.classList.toggle('hidden', !next);
  els.headerAuthBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
  if (next) toggleMobileNav(false);
}

function openChessArenaView(opts = {}) {
  toggleMobileNav(false);
  toggleHeaderAccountMenu(false);
  if (state.activeGameId) {
    closePlayer();
  }
  els.navLinks.forEach((btn) => btn.classList.remove('is-active'));
  els.openChessArenaBtn?.classList.add('is-active');
  els.mainShell?.classList.add('is-chess-active');
  els.accountHero?.classList.add('hidden');
  els.featuredSection?.classList.add('hidden');
  els.curatedLanesSection?.classList.add('hidden');
  els.categoriesHubSection?.classList.add('hidden');
  els.catalogSection?.classList.add('hidden');
  chessArena?.open(opts);
  els.chessArenaSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeChessArenaView() {
  if (!chessArena?.isOpen?.()) return;
  chessArena.close();
  els.openChessArenaBtn?.classList.remove('is-active');
  els.mainShell?.classList.remove('is-chess-active');
  els.accountHero?.classList.remove('hidden');
  els.featuredSection?.classList.remove('hidden');
  els.curatedLanesSection?.classList.remove('hidden');
  els.categoriesHubSection?.classList.remove('hidden');
  els.catalogSection?.classList.remove('hidden');
}

function setActiveView(view, opts = {}) {
  toggleMobileNav(false);
  toggleHeaderAccountMenu(false);
  closeChessArenaView();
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

function resetPasswordInputVisibility(inputEl, toggleBtn) {
  if (inputEl) inputEl.type = 'password';
  if (toggleBtn) {
    toggleBtn.textContent = 'Show';
    toggleBtn.setAttribute('aria-pressed', 'false');
  }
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
    ? 'Create your account with a unique username, email, and password.'
    : 'Enter your username or email and password to restore your saved profile.';
  if (els.authUsernameLabel) els.authUsernameLabel.textContent = isSignup ? 'Username' : 'Username or Email';
  els.authUsernameInput.placeholder = isSignup ? 'e.g. player_one (3-24 chars)' : 'Username or you@example.com';
  els.authEmailRow?.classList.toggle('hidden', !isSignup);
  els.authConfirmRow.classList.toggle('hidden', !isSignup);
  els.authPasswordInput.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
  els.authPasswordInput.placeholder = isSignup ? 'At least 6 characters' : 'Enter your password';
  els.authSubmitBtn.textContent = isSignup ? 'Create Account' : 'Log In';
  els.authError.classList.add('hidden');
  resetPasswordInputVisibility(els.authPasswordInput, els.toggleAuthPasswordBtn);
  resetPasswordInputVisibility(els.authConfirmInput, els.toggleAuthConfirmBtn);

  els.heroTabLogin.classList.toggle('is-active', !isSignup);
  els.heroTabLogin.setAttribute('aria-selected', !isSignup ? 'true' : 'false');
  els.heroTabSignup.classList.toggle('is-active', isSignup);
  els.heroTabSignup.setAttribute('aria-selected', isSignup ? 'true' : 'false');
  els.heroAuthTitle.textContent = isSignup ? 'Create an Account' : 'Log In to Your Account';
  els.heroAuthSubtitle.textContent = isSignup
    ? 'Register with a username, email, and password to save your profile.'
    : 'Sign in with your username or email to load your saved profile.';
  if (els.heroUsernameLabel) els.heroUsernameLabel.textContent = isSignup ? 'Username' : 'Username or Email';
  els.heroUsernameInput.placeholder = isSignup ? 'e.g. player_one (3-24 chars)' : 'Username or you@example.com';
  els.heroEmailRow?.classList.toggle('hidden', !isSignup);
  els.heroConfirmRow.classList.toggle('hidden', !isSignup);
  els.heroPasswordInput.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
  els.heroPasswordInput.placeholder = isSignup ? 'At least 6 characters' : 'Enter your password';
  els.heroAuthSubmitBtn.textContent = isSignup ? 'Create Account' : 'Log In';
  els.heroAuthError.classList.add('hidden');
  resetPasswordInputVisibility(els.heroPasswordInput, els.toggleHeroPasswordBtn);
  resetPasswordInputVisibility(els.heroConfirmInput, els.toggleHeroConfirmBtn);
}

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function processAuthSubmission({
  usernameInput,
  emailInput,
  passwordInput,
  confirmInput,
  submitBtn,
  errorEl,
  onSuccess,
}) {
  errorEl.classList.add('hidden');
  const rawIdentifier = usernameInput.value.trim();
  const password = passwordInput.value;
  const isSignup = state.authMode === 'signup';

  if (isSignup) {
    if (!USERNAME_RE.test(rawIdentifier)) {
      errorEl.textContent = 'Username must be 3-24 characters using letters, numbers, _ or -.';
      errorEl.classList.remove('hidden');
      usernameInput.focus();
      return;
    }
    const email = (emailInput?.value || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      errorEl.textContent = 'Please enter a valid email address (for example: player@example.com).';
      errorEl.classList.remove('hidden');
      emailInput?.focus();
      return;
    }
    if (password.length < 6) {
      errorEl.textContent = 'Password must be at least 6 characters long.';
      errorEl.classList.remove('hidden');
      passwordInput.focus();
      return;
    }
    if (password.length > 128) {
      errorEl.textContent = 'Password cannot exceed 128 characters.';
      errorEl.classList.remove('hidden');
      passwordInput.focus();
      return;
    }
    if (password !== confirmInput.value) {
      errorEl.textContent = 'Passwords do not match. Please re-enter the same password.';
      errorEl.classList.remove('hidden');
      confirmInput.focus();
      return;
    }
  } else {
    if (!rawIdentifier) {
      errorEl.textContent = 'Please enter your username or email address.';
      errorEl.classList.remove('hidden');
      usernameInput.focus();
      return;
    }
    if (!password) {
      errorEl.textContent = 'Please enter your password.';
      errorEl.classList.remove('hidden');
      passwordInput.focus();
      return;
    }
  }

  const prevLabel = submitBtn.textContent;
  submitBtn.disabled = true;
  submitBtn.textContent = isSignup ? 'Creating account...' : 'Signing in...';

  try {
    const endpoint = isSignup ? '/api/auth/signup' : '/api/auth/login';
    const payload = isSignup
      ? {
          username: rawIdentifier,
          email: (emailInput?.value || '').trim(),
          password,
          confirmPassword: confirmInput.value,
          favorites: Array.from(state.favorites),
          recent: [...state.recent],
        }
      : {
          identifier: rawIdentifier,
          password,
        };

    const res = await authFetch(endpoint, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await res.json().catch(() => ({})) : {};
    if (!res.ok && !isJson) {
      errorEl.textContent = 'Accounts require the live backend server. Games still work in guest mode here.';
      errorEl.classList.remove('hidden');
      return;
    }
    if (!res.ok || !data?.ok || !data?.user?.username) {
      errorEl.textContent = data?.error || (isSignup ? 'Unable to create account.' : 'Invalid username, email, or password.');
      errorEl.classList.remove('hidden');
      return;
    }

    authSessionToken = typeof data.token === 'string' ? data.token : null;
    state.currentUser = data.user.username;
    state.siteState.userStatus = data.userStatus || null;
    mergeServerAccount(data.user, { overwriteLists: true });
    loadUserData();
    onSuccess();
    syncFavoriteActiveButton();
    renderGamesGrid();
    chessArena?.onAuthChanged?.();
    await fetchDirectoryPlayers();
    await refreshSiteState(false);
  } catch {
    errorEl.textContent = 'Unable to reach the authentication server. Please try again.';
    errorEl.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = prevLabel;
  }
}

function openAuthModal(mode = 'login', customIntro = null) {
  toggleMobileNav(false);
  toggleHeaderAccountMenu(false);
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
  resetPasswordInputVisibility(els.authPasswordInput, els.toggleAuthPasswordBtn);
  resetPasswordInputVisibility(els.authConfirmInput, els.toggleAuthConfirmBtn);
}

async function logoutAccount() {
  toggleMobileNav(false);
  toggleHeaderAccountMenu(false);
  try {
    await authFetch('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
  } catch {
    // Ignore network error during sign out
  }
  authSessionToken = null;
  state.currentUser = null;
  state.siteState.userStatus = null;
  try {
    localStorage.removeItem(LEGACY_STORAGE_SESSION);
  } catch {
    // Ignore storage errors
  }
  closeProfileModal();
  discord?.closeWorkspace?.();
  loadUserData();
  syncFavoriteActiveButton();
  renderGamesGrid();
  renderSiteRestrictions();
  chessArena?.onAuthChanged?.();
  await refreshSiteState(false);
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

async function updateUserAvatar(avatarDataUrl) {
  if (!state.currentUser) return;
  const accounts = getAccounts();
  const key = state.currentUser.toLowerCase();
  const account = ensureAccountShape(accounts[key], state.currentUser);
  if (!account) return;
  const nextAvatar = avatarDataUrl || DEFAULT_FAVICON;
  account.avatar = nextAvatar;
  accounts[key] = account;
  saveAccounts(accounts);
  els.profileAvatarPreview.src = account.avatar;
  renderAvatarPresets(account.avatar, account.username);
  syncAccountUI();
  discord?.refreshIfOpen?.();
  els.profileError.classList.add('hidden');
  els.profileSuccess.textContent = 'Profile picture updated.';
  els.profileSuccess.classList.remove('hidden');

  try {
    const res = await authFetch('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify({ avatar: nextAvatar }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.user) {
      mergeServerAccount(data.user, { overwriteLists: false });
    }
  } catch {
    // Keep local update if offline
  }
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
    fetchDirectoryPlayers().then(() => {
      if (!els.profileModal.classList.contains('hidden')) renderFriendsPanel();
    });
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
  if (els.profileEmailInput) els.profileEmailInput.value = account.email || '';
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

function clearDynamicUtilitiesDom() {
  if (els.utilitiesUnlockedSlot) {
    els.utilitiesUnlockedSlot.innerHTML = '';
    els.utilitiesUnlockedSlot.classList.add('hidden');
  }
  if (els.panicScreenSlot) {
    els.panicScreenSlot.innerHTML = '';
  }
  els.doneUtilitiesBtn = null;
  els.lockUtilitiesBtn = null;
  els.cloakPresetBtns = [];
  els.resetCloakBtn = null;
  els.customCloakTitleInput = null;
  els.applyCustomCloakBtn = null;
  els.togglePanicKeyBtn = null;
  els.launchPanicFromModalBtn = null;
  els.exportBackupBtn = null;
  els.importBackupInput = null;
  els.downloadLabeledCodeBtn = null;
  els.downloadSingleHtmlBtn = null;
  els.utilityStatusError = null;
  els.utilityStatusSuccess = null;
  els.panicScreen = null;
  els.exitPanicBtn = null;
}

function showUtilitiesGateView() {
  els.utilitiesUnlockBurst?.classList.add('hidden');
  els.utilitiesUnlockedSlot?.classList.add('hidden');
  els.utilitiesGateView?.classList.remove('hidden');
  els.utilitiesGateError?.classList.add('hidden');
  els.utilitiesCodeFieldWrap?.classList.remove('is-invalid');
  if (els.utilitiesCodeInput) {
    els.utilitiesCodeInput.value = '';
    els.utilitiesCodeInput.type = 'password';
  }
  if (els.toggleUtilitiesCodeBtn) {
    els.toggleUtilitiesCodeBtn.textContent = 'Show';
    els.toggleUtilitiesCodeBtn.setAttribute('aria-pressed', 'false');
  }
}

function bindDynamicUtilitiesDom() {
  const slot = els.utilitiesUnlockedSlot;
  const panicSlot = els.panicScreenSlot;
  if (!slot || !panicSlot) return;

  els.doneUtilitiesBtn = slot.querySelector('#doneUtilitiesBtn');
  els.lockUtilitiesBtn = slot.querySelector('#lockUtilitiesBtn');
  els.cloakPresetBtns = Array.from(slot.querySelectorAll('#cloakPresets [data-cloak]'));
  els.resetCloakBtn = slot.querySelector('#resetCloakBtn');
  els.customCloakTitleInput = slot.querySelector('#customCloakTitleInput');
  els.applyCustomCloakBtn = slot.querySelector('#applyCustomCloakBtn');
  els.togglePanicKeyBtn = slot.querySelector('#togglePanicKeyBtn');
  els.launchPanicFromModalBtn = slot.querySelector('#launchPanicFromModalBtn');
  els.exportBackupBtn = slot.querySelector('#exportBackupBtn');
  els.importBackupInput = slot.querySelector('#importBackupInput');
  els.downloadLabeledCodeBtn = slot.querySelector('#downloadLabeledCodeBtn');
  els.downloadSingleHtmlBtn = slot.querySelector('#downloadSingleHtmlBtn');
  els.utilityStatusError = slot.querySelector('#utilityStatusError');
  els.utilityStatusSuccess = slot.querySelector('#utilityStatusSuccess');

  els.panicScreen = panicSlot.querySelector('#panicScreen');
  els.exitPanicBtn = panicSlot.querySelector('#exitPanicBtn');

  els.doneUtilitiesBtn?.addEventListener('click', closeUtilitiesModal);
  els.lockUtilitiesBtn?.addEventListener('click', () => lockUtilities({ reopenGate: true }));

  els.cloakPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!isUtilitiesUnlocked()) {
        openUtilitiesModal();
        return;
      }
      const cloakId = btn.dataset.cloak;
      if (!CLOAK_PRESETS[cloakId]) return;
      state.utilities.cloakId = cloakId;
      state.utilities.customTitle = '';
      saveJson(STORAGE_UTILS, state.utilities);
      applyTabCloak();
    });
  });

  els.applyCustomCloakBtn?.addEventListener('click', () => {
    if (!isUtilitiesUnlocked()) {
      openUtilitiesModal();
      return;
    }
    state.utilities.customTitle = els.customCloakTitleInput?.value.trim() || '';
    saveJson(STORAGE_UTILS, state.utilities);
    applyTabCloak();
  });

  els.resetCloakBtn?.addEventListener('click', () => {
    if (!isUtilitiesUnlocked()) {
      openUtilitiesModal();
      return;
    }
    state.utilities.cloakId = 'default';
    state.utilities.customTitle = '';
    saveJson(STORAGE_UTILS, state.utilities);
    applyTabCloak();
  });

  els.togglePanicKeyBtn?.addEventListener('click', () => {
    if (!isUtilitiesUnlocked()) {
      openUtilitiesModal();
      return;
    }
    state.utilities.panicEnabled = !state.utilities.panicEnabled;
    saveJson(STORAGE_UTILS, state.utilities);
    applyTabCloak();
  });

  els.launchPanicFromModalBtn?.addEventListener('click', () => togglePanicScreen(true));
  els.exitPanicBtn?.addEventListener('click', () => togglePanicScreen(false));
  els.exportBackupBtn?.addEventListener('click', exportBackupJson);
  els.importBackupInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) importBackupFile(file);
  });
  els.downloadLabeledCodeBtn?.addEventListener('click', downloadLabeledSiteCode);
  els.downloadSingleHtmlBtn?.addEventListener('click', downloadSingleFileHtml);
}

async function lockUtilities({ reopenGate = false } = {}) {
  const token = utilitiesSessionToken;
  utilitiesSessionToken = null;
  state.isPanicOpen = false;
  clearDynamicUtilitiesDom();
  applyTabCloak();

  if (token) {
    fetch('/api/utilities/lock', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }

  if (reopenGate) {
    showUtilitiesGateView();
    els.utilitiesModal.classList.remove('hidden');
    els.utilitiesCodeInput?.focus();
  }
}

async function hydrateUtilitiesPanelFromServer() {
  if (!isUtilitiesUnlocked()) return false;
  const res = await fetch('/api/utilities/panel', {
    headers: { Authorization: `Bearer ${utilitiesSessionToken}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    await lockUtilities({ reopenGate: false });
    return false;
  }
  const data = await res.json();
  if (!data?.ok || typeof data.panelHtml !== 'string') {
    await lockUtilities({ reopenGate: false });
    return false;
  }
  if (els.utilitiesUnlockedSlot) {
    els.utilitiesUnlockedSlot.innerHTML = data.panelHtml;
  }
  if (els.panicScreenSlot && typeof data.panicHtml === 'string') {
    els.panicScreenSlot.innerHTML = data.panicHtml;
  }
  bindDynamicUtilitiesDom();
  applyTabCloak();
  return true;
}

function triggerGateErrorAnimation(message) {
  if (els.utilitiesGateError) {
    els.utilitiesGateError.textContent = message;
    els.utilitiesGateError.classList.remove('hidden');
  }
  els.utilitiesCodeFieldWrap?.classList.add('is-invalid');
  if (els.utilitiesModalCard) {
    els.utilitiesModalCard.classList.remove('is-error-flash');
    void els.utilitiesModalCard.offsetWidth;
    els.utilitiesModalCard.classList.add('is-error-flash');
  }
  if (els.utilitiesCodeInput) {
    els.utilitiesCodeInput.focus();
    els.utilitiesCodeInput.select();
  }
}

async function submitUtilitiesAccessCode(e) {
  e.preventDefault();
  if (!els.utilitiesCodeInput || !els.utilitiesUnlockBtn) return;

  const submittedCode = els.utilitiesCodeInput.value;
  if (!submittedCode) {
    triggerGateErrorAnimation('Please enter the access code.');
    return;
  }

  const prevLabel = els.utilitiesUnlockBtn.textContent;
  els.utilitiesUnlockBtn.disabled = true;
  els.utilitiesUnlockBtn.textContent = 'Verifying...';
  els.utilitiesGateError?.classList.add('hidden');
  els.utilitiesCodeFieldWrap?.classList.remove('is-invalid');

  try {
    const res = await fetch('/api/utilities/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: submittedCode }),
      cache: 'no-store',
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok || typeof data.token !== 'string') {
      triggerGateErrorAnimation(
        data?.error || 'Access denied. Incorrect code — check uppercase and lowercase characters.'
      );
      return;
    }

    utilitiesSessionToken = data.token;
    const hydrated = await hydrateUtilitiesPanelFromServer();
    if (!hydrated) {
      triggerGateErrorAnimation('Unable to initialize Utilities session. Please try again.');
      return;
    }

    els.utilitiesCodeInput.value = '';
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      els.utilitiesGateView?.classList.add('hidden');
      els.utilitiesUnlockBurst?.classList.add('hidden');
      els.utilitiesUnlockedSlot?.classList.remove('hidden');
      return;
    }

    els.utilitiesGateView?.classList.add('hidden');
    els.utilitiesUnlockBurst?.classList.remove('hidden');
    if (els.utilitiesModalCard) {
      els.utilitiesModalCard.classList.remove('is-unlock-flash');
      void els.utilitiesModalCard.offsetWidth;
      els.utilitiesModalCard.classList.add('is-unlock-flash');
    }

    window.setTimeout(() => {
      els.utilitiesUnlockBurst?.classList.add('hidden');
      if (isUtilitiesUnlocked()) {
        els.utilitiesUnlockedSlot?.classList.remove('hidden');
      } else {
        showUtilitiesGateView();
      }
    }, 580);
  } catch {
    triggerGateErrorAnimation('Verification request failed. Please try again.');
  } finally {
    els.utilitiesUnlockBtn.disabled = false;
    els.utilitiesUnlockBtn.textContent = prevLabel;
  }
}

async function openUtilitiesModal() {
  els.utilitiesModal.classList.remove('hidden');

  if (isUtilitiesUnlocked()) {
    try {
      const statusRes = await fetch('/api/utilities/status', {
        headers: { Authorization: `Bearer ${utilitiesSessionToken}` },
        cache: 'no-store',
      });
      const statusData = statusRes.ok ? await statusRes.json() : { unlocked: false };
      if (statusData?.unlocked) {
        if (!els.utilitiesUnlockedSlot?.children.length) {
          const ok = await hydrateUtilitiesPanelFromServer();
          if (!ok) {
            showUtilitiesGateView();
            els.utilitiesCodeInput?.focus();
            return;
          }
        }
        els.utilitiesGateView?.classList.add('hidden');
        els.utilitiesUnlockBurst?.classList.add('hidden');
        els.utilitiesUnlockedSlot?.classList.remove('hidden');
        els.utilityStatusError?.classList.add('hidden');
        els.utilityStatusSuccess?.classList.add('hidden');
        applyTabCloak();
        return;
      }
    } catch {
      // Fall through to locked state
    }
    await lockUtilities({ reopenGate: false });
  }

  clearDynamicUtilitiesDom();
  showUtilitiesGateView();
  els.utilitiesCodeInput?.focus();
}

function closeUtilitiesModal() {
  els.utilitiesModal.classList.add('hidden');
  els.utilityStatusError?.classList.add('hidden');
  els.utilityStatusSuccess?.classList.add('hidden');
  els.utilitiesGateError?.classList.add('hidden');
  els.utilitiesCodeFieldWrap?.classList.remove('is-invalid');
  if (els.utilitiesCodeInput) {
    els.utilitiesCodeInput.value = '';
  }
}

function exportBackupJson() {
  if (!isUtilitiesUnlocked()) {
    openUtilitiesModal();
    return;
  }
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

  if (els.utilityStatusError) els.utilityStatusError.classList.add('hidden');
  if (els.utilityStatusSuccess) {
    els.utilityStatusSuccess.textContent = 'Backup file exported.';
    els.utilityStatusSuccess.classList.remove('hidden');
  }
}

async function importBackupFile(file) {
  if (!isUtilitiesUnlocked()) {
    openUtilitiesModal();
    return;
  }
  els.utilityStatusError?.classList.add('hidden');
  els.utilityStatusSuccess?.classList.add('hidden');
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

    if (els.utilityStatusSuccess) {
      els.utilityStatusSuccess.textContent = 'Backup restored successfully.';
      els.utilityStatusSuccess.classList.remove('hidden');
    }
  } catch {
    if (els.utilityStatusError) {
      els.utilityStatusError.textContent = 'Could not read that backup file. Make sure it is a valid ChickenDuck JSON backup.';
      els.utilityStatusError.classList.remove('hidden');
    }
  } finally {
    if (els.importBackupInput) els.importBackupInput.value = '';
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
  if (!isUtilitiesUnlocked()) {
    openUtilitiesModal();
    throw new Error('Utilities access verification required.');
  }

  const res = await fetch('/api/utilities/site-source', {
    headers: { Authorization: `Bearer ${utilitiesSessionToken}` },
    cache: 'no-store',
  });

  if (res.status === 401) {
    await lockUtilities({ reopenGate: true });
    throw new Error('Utilities access expired. Please re-enter the access code.');
  }
  if (!res.ok) {
    throw new Error('Unable to load protected site source bundle.');
  }
  const bundle = await res.json();
  if (!bundle || !Array.isArray(bundle.files) || bundle.files.length === 0) {
    throw new Error('Site source bundle is empty.');
  }
  return bundle.files;
}

async function downloadLabeledSiteCode() {
  if (!isUtilitiesUnlocked() || !els.downloadLabeledCodeBtn) {
    openUtilitiesModal();
    return;
  }
  els.utilityStatusError?.classList.add('hidden');
  els.utilityStatusSuccess?.classList.add('hidden');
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
  if (!isUtilitiesUnlocked() || !els.downloadSingleHtmlBtn) {
    openUtilitiesModal();
    return;
  }
  els.utilityStatusError?.classList.add('hidden');
  els.utilityStatusSuccess?.classList.add('hidden');
  const prevText = els.downloadSingleHtmlBtn.textContent;
  els.downloadSingleHtmlBtn.disabled = true;
  els.downloadSingleHtmlBtn.textContent = 'Bundling...';

  try {
    const files = await fetchSiteSourceFiles();
    const byPath = new Map(files.map((f) => [f.path, f.content]));
    let html = byPath.get('index.html');
    const css = byPath.get('src/styles.css');
    const arenaJs = byPath.get('src/arenaFx.js') || '';
    const adminJs = byPath.get('src/admin.js') || '';
    const mainJs = byPath.get('src/main.js');
    const msgJs = byPath.get('src/messaging.js');
    const gamesJson = byPath.get('games.json');

    if (!html || !css || !mainJs || !msgJs) {
      throw new Error('Missing core HTML/CSS/JS source files for single-file export.');
    }

    const safeCss = css.replace(/<\/style>/gi, '<\\/style>');
    const cleanArenaJs = arenaJs
      .replace(/^export\s+function\s+observeReveals/m, 'function observeReveals')
      .replace(/^export\s+function\s+initArenaDecorations/m, 'function initArenaDecorations');
    const cleanAdminJs = adminJs.replace(/^export\s+function\s+createAdminModule/m, 'function createAdminModule');
    const cleanMsgJs = msgJs
      .replace(/^export\s+const\s+STORAGE_DISCORD/m, 'const STORAGE_DISCORD')
      .replace(/^export\s+function\s+createDiscordModule/m, 'function createDiscordModule');
    const cleanMainJs = mainJs
      .replace(/^\s*import\s*\{\s*createDiscordModule\s*\}\s*from\s*['"]\.\/messaging\.js['"];\s*\n?/m, '')
      .replace(/^\s*import\s*\{\s*createAdminModule\s*\}\s*from\s*['"]\.\/admin\.js['"];\s*\n?/m, '')
      .replace(/^\s*import\s*\{\s*initArenaDecorations\s*,\s*observeReveals\s*\}\s*from\s*['"]\.\/arenaFx\.js['"];\s*\n?/m, '');

    const combinedJs = [
      '/* ==========================================================================',
      '   [PART 1] GAMES CATALOG DATA (games.json)',
      '   ========================================================================== */',
      `const INLINE_GAMES_CATALOG = ${gamesJson ? gamesJson.trim() : '{"games": []}'};`,
      '',
      '/* ==========================================================================',
      '   [PART 2] ESPORTS VISUALS, PARALLAX & SCROLL ANIMATIONS (src/arenaFx.js)',
      '   ========================================================================== */',
      cleanArenaJs,
      '',
      '/* ==========================================================================',
      '   [PART 3] ADMIN COMMAND CENTER (src/admin.js)',
      '   ========================================================================== */',
      cleanAdminJs,
      '',
      '/* ==========================================================================',
      '   [PART 4] DISCORD-STYLE MESSAGING & GROUPS (src/messaging.js)',
      '   ========================================================================== */',
      cleanMsgJs,
      '',
      '/* ==========================================================================',
      '   [PART 5] MAIN APPLICATION, ACCOUNTS & UTILITIES (src/main.js)',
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

function bindPasswordToggle(btn, input) {
  btn?.addEventListener('click', () => {
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? 'Hide' : 'Show';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
  });
}

function bindEvents() {
  els.brandHome.addEventListener('click', (e) => {
    e.preventDefault();
    setActiveView('all', { resetSearch: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  els.mobileNavToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMobileNav();
  });

  els.siteNav?.querySelectorAll('a, button').forEach((item) => {
    if (!item.dataset.view) {
      item.addEventListener('click', () => toggleMobileNav(false));
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 1120) {
      toggleMobileNav(false);
    }
  });

  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Node)) return;
    if (
      els.headerAccountMenu &&
      !els.headerAccountMenu.classList.contains('hidden') &&
      !els.headerAccountWrap?.contains(target)
    ) {
      toggleHeaderAccountMenu(false);
    }
    if (
      els.siteNav?.classList.contains('is-mobile-open') &&
      !els.siteNav.contains(target) &&
      !els.mobileNavToggleBtn?.contains(target)
    ) {
      toggleMobileNav(false);
    }
  });

  els.heroPlayFeaturedBtn?.addEventListener('click', () => {
    const allGames = getAllGames();
    if (!allGames.length) {
      openAddModal();
      return;
    }
    const target = allGames.find((g) => g.featured) || allGames[0];
    launchGame(target.id);
  });

  els.heroExploreBtn?.addEventListener('click', () => {
    const dest = els.featuredSection && !els.featuredSection.classList.contains('hidden')
      ? els.featuredSection
      : els.catalogSection;
    dest?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  els.headerAuthBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.currentUser) {
      toggleHeaderAccountMenu();
    } else {
      openAuthModal('login');
    }
  });

  els.menuProfileBtn?.addEventListener('click', () => {
    toggleHeaderAccountMenu(false);
    openProfileModal('profile');
  });
  els.menuMessagesBtn?.addEventListener('click', () => {
    toggleHeaderAccountMenu(false);
    discord?.openWorkspace();
  });
  els.menuRecentBtn?.addEventListener('click', () => setActiveView('recent', { scroll: true }));
  els.menuFavoritesBtn?.addEventListener('click', () => setActiveView('favorites', { scroll: true }));
  els.menuChessBtn?.addEventListener('click', () => openChessArenaView({ tab: 'hub' }));
  els.menuLogoutBtn?.addEventListener('click', () => logoutAccount());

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
      await updateUserAvatar(compressed);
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

  els.profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.profileError.classList.add('hidden');
    els.profileSuccess.classList.add('hidden');
    if (!state.currentUser) return;

    const displayName = els.profileDisplayNameInput.value.trim();
    const email = (els.profileEmailInput?.value || '').trim().toLowerCase();
    const bio = els.profileBioInput.value.trim();
    if (displayName.length > 30) {
      els.profileError.textContent = 'Display name must be 30 characters or fewer.';
      els.profileError.classList.remove('hidden');
      return;
    }
    if (email && !EMAIL_RE.test(email)) {
      els.profileError.textContent = 'Please enter a valid email address.';
      els.profileError.classList.remove('hidden');
      return;
    }

    const submitBtn = els.profileForm.querySelector('button[type="submit"]');
    const prevLabel = submitBtn?.textContent || 'Save Profile';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';
    }

    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: displayName || state.currentUser,
          email: email || undefined,
          bio,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        els.profileError.textContent = data.error || 'Unable to save profile changes.';
        els.profileError.classList.remove('hidden');
        return;
      }

      if (data.user) {
        mergeServerAccount(data.user, { overwriteLists: false });
      }
      syncAccountUI();
      discord?.refreshIfOpen?.();
      els.profileSuccess.textContent = 'Profile saved.';
      els.profileSuccess.classList.remove('hidden');
    } catch {
      els.profileError.textContent = 'Network error while saving profile. Please try again.';
      els.profileError.classList.remove('hidden');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = prevLabel;
      }
    }
  });

  els.addFriendForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sendFriendRequest(els.friendUsernameInput.value);
  });

  bindPasswordToggle(els.toggleHeroPasswordBtn, els.heroPasswordInput);
  bindPasswordToggle(els.toggleHeroConfirmBtn, els.heroConfirmInput);
  bindPasswordToggle(els.toggleAuthPasswordBtn, els.authPasswordInput);
  bindPasswordToggle(els.toggleAuthConfirmBtn, els.authConfirmInput);

  els.heroTabLogin.addEventListener('click', () => setAuthMode('login'));
  els.heroTabSignup.addEventListener('click', () => setAuthMode('signup'));
  els.heroAuthForm.addEventListener('submit', (e) => {
    e.preventDefault();
    processAuthSubmission({
      usernameInput: els.heroUsernameInput,
      emailInput: els.heroEmailInput,
      passwordInput: els.heroPasswordInput,
      confirmInput: els.heroConfirmInput,
      submitBtn: els.heroAuthSubmitBtn,
      errorEl: els.heroAuthError,
      onSuccess: () => {
        els.heroAuthForm.reset();
        els.heroAuthError.classList.add('hidden');
      },
    });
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
    processAuthSubmission({
      usernameInput: els.authUsernameInput,
      emailInput: els.authEmailInput,
      passwordInput: els.authPasswordInput,
      confirmInput: els.authConfirmInput,
      submitBtn: els.authSubmitBtn,
      errorEl: els.authError,
      onSuccess: closeAuthModal,
    });
  });

  els.backToLibraryBtn.addEventListener('click', closePlayer);

  els.favoriteActiveBtn.addEventListener('click', () => {
    if (state.activeGameId) toggleFavorite(state.activeGameId);
  });

  els.reloadFrameBtn.addEventListener('click', () => {
    const iframe = els.iframeContainer.querySelector('iframe');
    if (iframe) {
      showPlayerLoading(els.playerTitle.textContent);
      iframe.addEventListener('load', () => hidePlayerLoading(), { once: true });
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
  els.utilitiesModal.addEventListener('click', (e) => {
    if (e.target === els.utilitiesModal) closeUtilitiesModal();
  });
  els.utilitiesGateForm?.addEventListener('submit', submitUtilitiesAccessCode);
  els.toggleUtilitiesCodeBtn?.addEventListener('click', () => {
    if (!els.utilitiesCodeInput || !els.toggleUtilitiesCodeBtn) return;
    const nextReveal = els.utilitiesCodeInput.type === 'password';
    els.utilitiesCodeInput.type = nextReveal ? 'text' : 'password';
    els.toggleUtilitiesCodeBtn.textContent = nextReveal ? 'Hide' : 'Show';
    els.toggleUtilitiesCodeBtn.setAttribute('aria-pressed', nextReveal ? 'true' : 'false');
  });
  els.utilitiesCodeInput?.addEventListener('input', () => {
    els.utilitiesGateError?.classList.add('hidden');
    els.utilitiesCodeFieldWrap?.classList.remove('is-invalid');
  });
  els.footerDownloadCodeBtn.addEventListener('click', openUtilitiesModal);

  els.openMessagesBtn.addEventListener('click', () => discord?.openWorkspace());
  els.heroOpenMessagesBtn.addEventListener('click', () => discord?.openWorkspace());
  els.toolbarMessagesBtn.addEventListener('click', () => discord?.openWorkspace());
  els.footerMessagesBtn.addEventListener('click', () => discord?.openWorkspace());

  els.openChessArenaBtn?.addEventListener('click', () => openChessArenaView({ tab: 'hub' }));
  els.heroOpenChessBtn?.addEventListener('click', () => openChessArenaView({ tab: 'hub' }));
  els.footerChessBtn?.addEventListener('click', () => openChessArenaView({ tab: 'hub' }));

  els.openAdminBtn?.addEventListener('click', () => admin?.openPortal());
  els.footerAdminBtn?.addEventListener('click', () => admin?.openPortal());
  els.maintenanceAdminBtn?.addEventListener('click', () => admin?.openPortal());
  els.maintenanceRefreshBtn?.addEventListener('click', () => refreshSiteState(false));
  els.restrictionLogoutBtn?.addEventListener('click', () => logoutAccount());
  els.banAppealForm?.addEventListener('submit', submitBanAppealForm);

  els.openReportModalBtn?.addEventListener('click', () => openReportModal('GAME', ''));
  els.footerReportBtn?.addEventListener('click', () => openReportModal('OTHER', ''));
  els.reportActiveGameBtn?.addEventListener('click', () => {
    const g = getAllGames().find((item) => item.id === state.activeGameId);
    openReportModal('GAME', g ? g.title : '');
  });
  els.closeReportModalBtn?.addEventListener('click', closeReportModal);
  els.cancelReportBtn?.addEventListener('click', closeReportModal);
  els.reportModal?.addEventListener('click', (e) => {
    if (e.target === els.reportModal) closeReportModal();
  });
  els.reportForm?.addEventListener('submit', submitReportForm);

  window.addEventListener('hashchange', handlePortalUrlNavigation);
  window.addEventListener('popstate', handlePortalUrlNavigation);

  window.addEventListener('keydown', (e) => {
    const target = e.target;
    const isTyping =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (
      !isTyping &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key === '`' &&
      state.utilities.panicEnabled &&
      isUtilitiesUnlocked()
    ) {
      e.preventDefault();
      togglePanicScreen();
      return;
    }

    if (e.key === 'Escape') {
      if (els.headerAccountMenu && !els.headerAccountMenu.classList.contains('hidden')) {
        toggleHeaderAccountMenu(false);
        return;
      }
      if (els.siteNav?.classList.contains('is-mobile-open')) {
        toggleMobileNav(false);
        return;
      }
      if (admin?.handleEscape()) return;
      if (state.isPanicOpen) togglePanicScreen(false);
      else if (discord?.handleEscape()) return;
      else if (els.reportModal && !els.reportModal.classList.contains('hidden')) closeReportModal();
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

function handlePortalUrlNavigation() {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const wantsUtilities =
    path === '/utilities' ||
    path.endsWith('/utilities') ||
    hash === '#utilities' ||
    params.has('utilities');

  const wantsAdmin =
    path === '/admin' ||
    path.endsWith('/admin') ||
    hash === '#admin' ||
    params.has('admin');

  const chessRoom = params.get('chessRoom');
  const chessMatch = params.get('chessMatch');
  const wantsChess = path === '/chess' || path.endsWith('/chess') || hash === '#chess' || Boolean(chessRoom) || Boolean(chessMatch);

  if (wantsUtilities) {
    openUtilitiesModal();
  } else if (wantsAdmin) {
    admin?.openPortal();
  } else if (wantsChess) {
    openChessArenaView({
      roomCode: chessRoom || undefined,
      matchId: chessMatch || undefined,
      tab: 'hub',
    });
  }
}

async function restoreAuthenticatedUserSession() {
  try {
    const res = await authFetch('/api/auth/session');
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    if (data?.authenticated && data.user?.username) {
      authSessionToken = typeof data.token === 'string' ? data.token : null;
      state.currentUser = data.user.username;
      state.siteState.userStatus = data.userStatus || null;
      mergeServerAccount(data.user, { overwriteLists: true });
      loadUserData();
    } else {
      authSessionToken = null;
      state.currentUser = null;
    }
  } catch {
    // Keep guest state if server unreachable
  }
}

function renderSiteAnnouncements() {
  const bar = els.siteAnnouncementBar;
  if (!bar) return;
  const list = state.siteState.announcements || [];
  if (list.length === 0) {
    bar.innerHTML = '';
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  bar.innerHTML = list
    .slice(0, 3)
    .map(
      (a) => `
      <div class="site-announcement-pill sev-${escapeHtml(String(a.severity || 'INFO').toLowerCase())}">
        <span class="ann-badge">${escapeHtml(a.severity || 'INFO')}</span>
        <strong>${escapeHtml(a.title)}:</strong>
        <span>${escapeHtml(a.body)}</span>
      </div>
    `
    )
    .join('');
}

function renderSiteRestrictions() {
  const maint = state.siteState.maintenanceMode;
  const staffBypass = Boolean(state.siteState.isStaffBypass || admin?.isAuthenticated?.());

  if (els.maintenanceOverlay) {
    const showMaint = Boolean(maint?.enabled) && !staffBypass;
    els.maintenanceOverlay.classList.toggle('hidden', !showMaint);
    if (showMaint && els.maintenanceMessageText) {
      els.maintenanceMessageText.textContent =
        maint.message || 'Scheduled server maintenance is currently underway. Normal gameplay will resume shortly.';
    }
  }

  const u = state.siteState.userStatus;
  if (els.accountRestrictionOverlay) {
    const isRestricted = Boolean(state.currentUser && u && (u.status === 'BANNED' || u.status === 'SUSPENDED'));
    els.accountRestrictionOverlay.classList.toggle('hidden', !isRestricted);
    if (isRestricted) {
      const isBan = u.status === 'BANNED';
      els.restrictionHeading.textContent = isBan ? 'Account Banned' : 'Account Temporarily Suspended';
      const ban = u.activeBan;
      const expiryLine = isBan
        ? ban?.ban_type === 'PERMANENT' || !ban?.expires_at
          ? 'Permanent Ban'
          : `Temporary Ban until ${new Date(ban.expires_at).toLocaleString()}`
        : `Suspended until ${u.suspendedUntil ? new Date(u.suspendedUntil).toLocaleString() : 'further notice'}`;

      els.restrictionMetaBox.innerHTML = `
        <p><strong>Account:</strong> @${escapeHtml(u.username)}</p>
        <p><strong>Enforcement:</strong> ${escapeHtml(expiryLine)}</p>
        <p><strong>Reason:</strong> ${escapeHtml(ban?.reason || 'Moderation policy enforcement')}</p>
        ${ban?.moderator_username ? `<p><strong>Issued By:</strong> ${escapeHtml(ban.moderator_username)}</p>` : ''}
      `;

      const appeal = u.latestAppeal;
      const allowAppeals = state.siteState.globalSettings?.allowBanAppeals !== false;
      if (isBan && allowAppeals && (!appeal || (ban && appeal.ban_id !== ban.id))) {
        els.restrictionAppealSection?.classList.remove('hidden');
        els.restrictionAppealStatusBox?.classList.add('hidden');
      } else {
        els.restrictionAppealSection?.classList.add('hidden');
        if (appeal && els.restrictionAppealStatusBox) {
          els.restrictionAppealStatusBox.classList.remove('hidden');
          els.restrictionAppealStatusBox.innerHTML = `
            <p><strong>Appeal Status:</strong> ${escapeHtml(appeal.status)}</p>
            ${appeal.review_note ? `<p><strong>Staff Note:</strong> ${escapeHtml(appeal.review_note)}</p>` : ''}
          `;
        } else {
          els.restrictionAppealStatusBox?.classList.add('hidden');
        }
      }
    }
  }
}

async function refreshSiteState(trackVisit = false) {
  try {
    const q = new URLSearchParams();
    if (trackVisit) q.set('trackVisit', '1');
    const res = await fetch(`/api/site/state?${q.toString()}`, {
      credentials: 'same-origin',
      headers: {
        ...getUserAuthHeaders(),
        ...(admin?.getAuthHeaders?.() || {}),
      },
      cache: 'no-store',
    });
    if (!res.ok) return;
    const data = await res.json();
    const prevDisabled = JSON.stringify(state.siteState.disabledGameIds || []);
    state.siteState = {
      maintenanceMode: data.maintenanceMode || { enabled: false, message: '' },
      globalSettings: data.globalSettings || state.siteState.globalSettings,
      announcements: Array.isArray(data.announcements) ? data.announcements : [],
      disabledGameIds: Array.isArray(data.disabledGameIds) ? data.disabledGameIds : [],
      userStatus: data.userStatus || null,
      isStaffBypass: Boolean(data.isStaffBypass),
    };
    renderSiteAnnouncements();
    renderSiteRestrictions();
    if (JSON.stringify(state.siteState.disabledGameIds) !== prevDisabled) {
      renderGamesGrid();
      syncAccountUI();
    }
  } catch {
    // Ignore transient network failures
  }
}

function openReportModal(defaultType = 'GAME', defaultRef = '') {
  if (!els.reportModal) return;
  els.reportForm?.reset();
  els.reportFormError?.classList.add('hidden');
  els.reportFormSuccess?.classList.add('hidden');
  if (els.reportTargetTypeInput) els.reportTargetTypeInput.value = defaultType;
  if (els.reportTargetRefInput && defaultRef) els.reportTargetRefInput.value = defaultRef;
  els.reportModal.classList.remove('hidden');
  els.reportTargetRefInput?.focus();
}

function closeReportModal() {
  els.reportModal?.classList.add('hidden');
}

async function submitReportForm(e) {
  e.preventDefault();
  els.reportFormError?.classList.add('hidden');
  els.reportFormSuccess?.classList.add('hidden');
  try {
    const res = await authFetch('/api/site/reports', {
      method: 'POST',
      body: JSON.stringify({
        reporterUsername: state.currentUser || 'Guest',
        targetType: els.reportTargetTypeInput?.value || 'OTHER',
        targetRef: els.reportTargetRefInput?.value.trim() || '',
        reason: els.reportReasonInput?.value.trim() || '',
        details: els.reportDetailsInput?.value.trim() || '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || 'Unable to submit report.');
    }
    els.reportFormSuccess.textContent = `Report ${data.id} submitted to moderation staff.`;
    els.reportFormSuccess.classList.remove('hidden');
    els.reportForm.reset();
  } catch (err) {
    els.reportFormError.textContent = err.message;
    els.reportFormError.classList.remove('hidden');
  }
}

async function submitBanAppealForm(e) {
  e.preventDefault();
  els.banAppealError?.classList.add('hidden');
  els.banAppealSuccess?.classList.add('hidden');
  try {
    const res = await authFetch('/api/site/appeals', {
      method: 'POST',
      body: JSON.stringify({
        username: state.currentUser || '',
        message: els.banAppealMessageInput?.value.trim() || '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || 'Unable to submit appeal.');
    }
    els.banAppealSuccess.textContent = `Appeal ${data.id} submitted for review.`;
    els.banAppealSuccess.classList.remove('hidden');
    els.banAppealMessageInput.value = '';
    await refreshSiteState(false);
  } catch (err) {
    els.banAppealError.textContent = err.message;
    els.banAppealError.classList.remove('hidden');
  }
}

function getChatRestrictionReason() {
  if (state.siteState.globalSettings?.chatEnabled === false) {
    return 'Chat is currently disabled by server settings.';
  }
  const u = state.siteState.userStatus;
  if (u && u.status === 'MUTED') {
    const until = u.mutedUntil ? new Date(u.mutedUntil).toLocaleTimeString() : 'later';
    return `You are muted until ${until}.`;
  }
  if (u && (u.status === 'BANNED' || u.status === 'SUSPENDED')) {
    return `Your account is ${u.status.toLowerCase()}.`;
  }
  return '';
}

async function init() {
  sanitizeLegacyAccountsStorage();
  state.customGames = readJson(STORAGE_CUSTOM, []);
  state.requests = readJson(STORAGE_REQUESTS, []);
  const savedUtils = readJson(STORAGE_UTILS, null);
  if (savedUtils && typeof savedUtils === 'object') {
    state.utilities = { ...state.utilities, ...savedUtils };
  }
  loadUserData();
  applyTabCloak();
  applyAspectRatio(state.utilities.aspectRatio);
  admin = createAdminModule({
    escapeHtml,
    onSiteStateChanged: () => refreshSiteState(false),
  });
  chessArena = createChessArenaModule({
    containerEl: els.chessArenaSection,
    escapeHtml,
    defaultAvatar: DEFAULT_FAVICON,
    getCurrentUser: () => state.currentUser,
    getCurrentAccount,
    getAccounts,
    openAuthModal,
    getChatRestrictionReason,
    onBackToLibrary: () => setActiveView('all'),
  });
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
    getChatRestrictionReason,
  });
  bindEvents();
  initArenaDecorations();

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
  observeReveals(document);

  await Promise.all([
    restoreAuthenticatedUserSession(),
    admin?.restoreSession?.(),
  ]);

  handlePortalUrlNavigation();
  await refreshSiteState(true);
  if (state.currentUser) {
    fetchDirectoryPlayers();
  }

  window.setInterval(() => {
    if (state.currentUser) {
      authFetch('/api/site/heartbeat', {
        method: 'POST',
        body: JSON.stringify({}),
      }).catch(() => {});
    }
    refreshSiteState(false);
  }, 45000);

  renderGamesGrid();
  chessArena?.onAuthChanged?.();
  observeReveals(document);
}

init();
