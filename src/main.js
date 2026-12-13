import './styles.css';

const STORAGE_FAVS = 'arcadedeck_favorites';
const STORAGE_RECENT = 'arcadedeck_recent';
const STORAGE_CUSTOM = 'arcadedeck_custom_games';

const state = {
  catalog: [],
  customGames: [],
  favorites: new Set(readJson(STORAGE_FAVS, [])),
  recent: readJson(STORAGE_RECENT, []),
  activeView: 'all',
  activeCategory: 'All',
  searchQuery: '',
  activeGameId: null,
};

const els = {
  brandHome: document.getElementById('brandHome'),
  navLinks: Array.from(document.querySelectorAll('.nav-link[data-view]')),
  openAddModalBtn: document.getElementById('openAddModalBtn'),
  footerAddGameBtn: document.getElementById('footerAddGameBtn'),
  randomGameBtn: document.getElementById('randomGameBtn'),
  heroSpotlight: document.getElementById('heroSpotlight'),
  heroPlayBtn: document.getElementById('heroPlayBtn'),
  viewJsonBtn: document.getElementById('viewJsonBtn'),
  playerStage: document.getElementById('playerStage'),
  backToLibraryBtn: document.getElementById('backToLibraryBtn'),
  playerTitle: document.getElementById('playerTitle'),
  playerSubtitle: document.getElementById('playerSubtitle'),
  playerDescription: document.getElementById('playerDescription'),
  playerSourceNote: document.getElementById('playerSourceNote'),
  iframeContainer: document.getElementById('iframeContainer'),
  favoriteActiveBtn: document.getElementById('favoriteActiveBtn'),
  reloadFrameBtn: document.getElementById('reloadFrameBtn'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),
  categoryTabs: Array.from(document.querySelectorAll('.tab-btn[data-category]')),
  searchInput: document.getElementById('searchInput'),
  catalogHeading: document.getElementById('catalogHeading'),
  catalogCount: document.getElementById('catalogCount'),
  gamesGrid: document.getElementById('gamesGrid'),
  emptyState: document.getElementById('emptyState'),
  resetFiltersBtn: document.getElementById('resetFiltersBtn'),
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

function getAllGames() {
  return [...state.catalog, ...state.customGames];
}

function sanitizeGameUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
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
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  return iframe;
}

function createInlineCoverSvg(theme, title) {
  if (theme === 'minesweeper') {
    return `
      <svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(title)} cover">
        <rect width="400" height="300" fill="#131b24"/>
        <g transform="translate(86, 36)">
          <rect x="0" y="0" width="52" height="52" rx="6" fill="#222e3c" stroke="#334155"/>
          <rect x="58" y="0" width="52" height="52" rx="6" fill="#161f29" stroke="#253240"/>
          <rect x="116" y="0" width="52" height="52" rx="6" fill="#161f29" stroke="#253240"/>
          <rect x="174" y="0" width="52" height="52" rx="6" fill="#222e3c" stroke="#334155"/>
          <rect x="0" y="58" width="52" height="52" rx="6" fill="#161f29" stroke="#253240"/>
          <rect x="58" y="58" width="52" height="52" rx="6" fill="#161f29" stroke="#253240"/>
          <rect x="116" y="58" width="52" height="52" rx="6" fill="#7f1d1d" stroke="#ef4444"/>
          <rect x="174" y="58" width="52" height="52" rx="6" fill="#161f29" stroke="#253240"/>
          <rect x="0" y="116" width="52" height="52" rx="6" fill="#222e3c" stroke="#334155"/>
          <rect x="58" y="116" width="52" height="52" rx="6" fill="#161f29" stroke="#253240"/>
          <rect x="116" y="116" width="52" height="52" rx="6" fill="#161f29" stroke="#253240"/>
          <rect x="174" y="116" width="52" height="52" rx="6" fill="#222e3c" stroke="#334155"/>
          <rect x="0" y="174" width="52" height="52" rx="6" fill="#222e3c" stroke="#334155"/>
          <rect x="58" y="174" width="52" height="52" rx="6" fill="#222e3c" stroke="#334155"/>
          <rect x="116" y="174" width="52" height="52" rx="6" fill="#161f29" stroke="#253240"/>
          <rect x="174" y="174" width="52" height="52" rx="6" fill="#222e3c" stroke="#334155"/>
          <text x="84" y="34" text-anchor="middle" fill="#38bdf8" font-size="22" font-weight="700" font-family="monospace">1</text>
          <text x="142" y="34" text-anchor="middle" fill="#34d399" font-size="22" font-weight="700" font-family="monospace">2</text>
          <text x="84" y="92" text-anchor="middle" fill="#f87171" font-size="22" font-weight="700" font-family="monospace">3</text>
          <circle cx="142" cy="84" r="11" fill="#ef4444"/>
          <path d="M22 128 L22 154 M22 128 L38 136 L22 143" stroke="#f59e0b" stroke-width="3" fill="#f59e0b"/>
        </g>
      </svg>
    `;
  }

  return `
    <svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(title)} cover">
      <rect width="400" height="300" fill="#121a23"/>
      <rect x="0" y="254" width="400" height="46" fill="#1b2633"/>
      <rect x="190" y="0" width="58" height="106" fill="#2d3b4b" stroke="#475569" stroke-width="2"/>
      <rect x="190" y="182" width="58" height="72" fill="#2d3b4b" stroke="#475569" stroke-width="2"/>
      <rect x="305" y="0" width="58" height="136" fill="#2d3b4b" stroke="#475569" stroke-width="2"/>
      <rect x="305" y="212" width="58" height="42" fill="#2d3b4b" stroke="#475569" stroke-width="2"/>
      <circle cx="118" cy="144" r="18" fill="#f59e0b"/>
      <circle cx="124" cy="139" r="5" fill="#fef3c7"/>
      <circle cx="126" cy="139" r="2.2" fill="#0f1419"/>
      <polygon points="134,142 148,147 134,152" fill="#ea580c"/>
    </svg>
  `;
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
  const games = getFilteredGames();
  updateCatalogHeading();
  els.catalogCount.textContent = `${games.length} ${games.length === 1 ? 'game' : 'games'}`;
  els.gamesGrid.innerHTML = '';

  if (games.length === 0) {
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
    } else if (game.svgTheme) {
      thumb.innerHTML = createInlineCoverSvg(game.svgTheme, game.title);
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
  saveJson(STORAGE_FAVS, Array.from(state.favorites));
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
  state.recent = [gameId, ...state.recent.filter((id) => id !== gameId)].slice(0, 12);
  saveJson(STORAGE_RECENT, state.recent);
}

function launchGame(gameId) {
  const game = getAllGames().find((g) => g.id === gameId);
  if (!game) return;

  const iframeEl = buildIframeElementFromJson(game.iframe, game.title);
  if (!iframeEl) return;

  state.activeGameId = game.id;
  recordRecent(game.id);

  els.playerTitle.textContent = game.title;
  els.playerSubtitle.textContent = `${game.category} · ${game.controls}`;
  els.playerDescription.textContent = game.description;
  els.playerSourceNote.textContent = `iframe src: ${iframeEl.getAttribute('src')}`;

  els.iframeContainer.innerHTML = '';
  els.iframeContainer.appendChild(iframeEl);

  syncFavoriteActiveButton();
  els.heroSpotlight.classList.add('hidden');
  els.playerStage.classList.remove('hidden');
  els.playerStage.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closePlayer() {
  state.activeGameId = null;
  els.playerStage.classList.remove('is-expanded');
  els.fullscreenBtn.textContent = 'Fullscreen';
  els.playerStage.classList.add('hidden');
  els.iframeContainer.innerHTML = '';
  els.heroSpotlight.classList.remove('hidden');
}

function setActiveView(view) {
  state.activeView = view;
  els.navLinks.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === view);
  });
  if (state.activeGameId) {
    closePlayer();
  }
  renderGamesGrid();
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

function bindEvents() {
  els.brandHome.addEventListener('click', (e) => {
    e.preventDefault();
    setActiveView('all');
    setActiveCategory('All');
    els.searchInput.value = '';
    state.searchQuery = '';
    renderGamesGrid();
  });

  els.navLinks.forEach((btn) => {
    btn.addEventListener('click', () => setActiveView(btn.dataset.view));
  });

  els.categoryTabs.forEach((btn) => {
    btn.addEventListener('click', () => setActiveCategory(btn.dataset.category));
  });

  els.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderGamesGrid();
  });

  els.resetFiltersBtn.addEventListener('click', () => {
    state.activeView = 'all';
    state.activeCategory = 'All';
    state.searchQuery = '';
    els.searchInput.value = '';
    setActiveView('all');
    setActiveCategory('All');
  });

  els.heroPlayBtn.addEventListener('click', () => {
    const featured = getAllGames().find((g) => g.featured) || getAllGames()[0];
    if (featured) launchGame(featured.id);
  });

  els.randomGameBtn.addEventListener('click', () => {
    const games = getAllGames();
    if (!games.length) return;
    const pool = games.filter((g) => g.id !== state.activeGameId);
    const pick = (pool.length ? pool : games)[Math.floor(Math.random() * (pool.length ? pool.length : games.length))];
    launchGame(pick.id);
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

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.addModal.classList.contains('hidden')) closeAddModal();
      else if (!els.jsonModal.classList.contains('hidden')) closeJsonModal();
      else if (els.playerStage.classList.contains('is-expanded')) {
        els.playerStage.classList.remove('is-expanded');
        els.fullscreenBtn.textContent = 'Fullscreen';
      }
    }
  });
}

async function init() {
  state.customGames = readJson(STORAGE_CUSTOM, []);
  bindEvents();

  try {
    const response = await fetch('/games.json');
    if (!response.ok) throw new Error('Failed to load games.json');
    const data = await response.json();
    state.catalog = Array.isArray(data.games) ? data.games : [];
  } catch (err) {
    els.catalogCount.textContent = 'Error loading games.json';
    console.error(err);
  }

  renderGamesGrid();
}

init();
