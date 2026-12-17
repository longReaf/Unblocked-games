export function createAdminModule(deps) {
  const { escapeHtml, onSiteStateChanged } = deps;

  let adminToken = null;
  let adminSession = null;
  let isOpen = false;
  let activeSection = 'overview';
  let notifOpen = false;
  let pollTimerId = null;

  const uiState = {
    userSearch: '',
    userStatus: '',
    selectedUserDetail: null,
    banSearch: '',
    banFilter: 'active',
    reportFilter: 'PENDING',
    logSearch: '',
  };

  const els = {
    overlay: document.getElementById('adminPortalOverlay'),
    gateView: document.getElementById('adminGateView'),
    closePortalBtn: document.getElementById('closeAdminPortalBtn'),
    authTabOwner: document.getElementById('adminAuthTabOwner'),
    authTabStaff: document.getElementById('adminAuthTabStaff'),
    ownerLoginForm: document.getElementById('ownerLoginForm'),
    ownerCodeFieldWrap: document.getElementById('ownerCodeFieldWrap'),
    ownerCodeInput: document.getElementById('ownerCodeInput'),
    toggleOwnerCodeBtn: document.getElementById('toggleOwnerCodeBtn'),
    ownerGateError: document.getElementById('ownerGateError'),
    ownerLoginSubmitBtn: document.getElementById('ownerLoginSubmitBtn'),
    staffLoginForm: document.getElementById('staffLoginForm'),
    staffUsernameInput: document.getElementById('staffUsernameInput'),
    staffPasswordInput: document.getElementById('staffPasswordInput'),
    toggleStaffPasswordBtn: document.getElementById('toggleStaffPasswordBtn'),
    staffGateError: document.getElementById('staffGateError'),
    staffLoginSubmitBtn: document.getElementById('staffLoginSubmitBtn'),
    unlockBurst: document.getElementById('adminUnlockBurst'),
    unlockRankLabel: document.getElementById('adminUnlockRankLabel'),
    workspaceSlot: document.getElementById('adminWorkspaceSlot'),
    confirmModal: document.getElementById('adminConfirmModal'),
    confirmTitle: document.getElementById('adminConfirmTitle'),
    confirmMessage: document.getElementById('adminConfirmMessage'),
    confirmReasonWrap: document.getElementById('adminConfirmReasonWrap'),
    confirmReasonLabel: document.getElementById('adminConfirmReasonLabel'),
    confirmReasonInput: document.getElementById('adminConfirmReasonInput'),
    confirmCloseBtn: document.getElementById('adminConfirmCloseBtn'),
    confirmCancelBtn: document.getElementById('adminConfirmCancelBtn'),
    confirmProceedBtn: document.getElementById('adminConfirmProceedBtn'),
  };

  let mobileNavOpen = false;

  function getAuthHeaders() {
    return adminToken ? { Authorization: `Bearer ${adminToken}` } : {};
  }

  function isAuthenticated() {
    return Boolean(adminSession);
  }

  function rankLabel(rank) {
    if (rank === 'OWNER') return 'OWNER';
    if (rank === 'HEAD_ADMIN') return 'HEAD ADMIN';
    return 'ADMIN';
  }

  function rankBadgeHtml(rank) {
    const cls = rank === 'OWNER' ? 'rank-owner' : rank === 'HEAD_ADMIN' ? 'rank-head-admin' : 'rank-admin';
    return `<span class="admin-rank-badge ${cls}">${escapeHtml(rankLabel(rank))}</span>`;
  }

  function statusBadgeHtml(status) {
    const s = String(status || 'ACTIVE').toUpperCase();
    return `<span class="admin-status-badge status-${escapeHtml(s.toLowerCase())}">${escapeHtml(s)}</span>`;
  }

  function formatDateTime(ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '—';
    }
  }

  function formatUptime(secs) {
    const s = Math.max(0, Number(secs) || 0);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    return `${hrs}h ${mins}m ${rem}s`;
  }

  function handleLockedSession(message) {
    adminToken = null;
    adminSession = null;
    stopSessionPolling();
    if (els.workspaceSlot) {
      els.workspaceSlot.innerHTML = '';
      els.workspaceSlot.classList.add('hidden');
    }
    if (els.unlockBurst) els.unlockBurst.classList.add('hidden');
    if (els.gateView) els.gateView.classList.remove('hidden');
    if (message && els.ownerGateError) {
      els.ownerGateError.textContent = message;
      els.ownerGateError.classList.remove('hidden');
    }
  }

  async function apiFetch(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'ChickenDuck',
        ...getAuthHeaders(),
        ...(options.headers || {}),
      },
      cache: 'no-store',
    });

    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.includes('/login/')) {
      handleLockedSession(data.error || 'Session expired or access revoked. Please authenticate again.');
      throw new Error(data.error || 'Session expired');
    }
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function openConfirmDialog({ title, message, needReason = false, reasonLabel = 'Reason', defaultReason = '', proceedText = 'Confirm' }) {
    return new Promise((resolve) => {
      if (!els.confirmModal) {
        resolve({ confirmed: false, reason: '' });
        return;
      }
      els.confirmTitle.textContent = title || 'Confirm Action';
      els.confirmMessage.textContent = message || 'Are you sure you want to proceed?';
      els.confirmProceedBtn.textContent = proceedText;
      els.confirmReasonWrap.classList.toggle('hidden', !needReason);
      els.confirmReasonLabel.textContent = reasonLabel;
      els.confirmReasonInput.value = defaultReason;
      els.confirmModal.classList.remove('hidden');

      if (needReason) {
        window.setTimeout(() => els.confirmReasonInput.focus(), 40);
      }

      const cleanup = (confirmed) => {
        els.confirmModal.classList.add('hidden');
        els.confirmCloseBtn.removeEventListener('click', onCancel);
        els.confirmCancelBtn.removeEventListener('click', onCancel);
        els.confirmProceedBtn.removeEventListener('click', onConfirm);
        els.confirmModal.removeEventListener('click', onBackdrop);
        resolve({
          confirmed,
          reason: els.confirmReasonInput.value.trim(),
        });
      };

      const onCancel = () => cleanup(false);
      const onConfirm = () => cleanup(true);
      const onBackdrop = (e) => {
        if (e.target === els.confirmModal) cleanup(false);
      };

      els.confirmCloseBtn.addEventListener('click', onCancel);
      els.confirmCancelBtn.addEventListener('click', onCancel);
      els.confirmProceedBtn.addEventListener('click', onConfirm);
      els.confirmModal.addEventListener('click', onBackdrop);
    });
  }

  function setAuthTab(tab) {
    const isOwner = tab === 'owner';
    els.authTabOwner?.classList.toggle('is-active', isOwner);
    els.authTabOwner?.setAttribute('aria-selected', isOwner ? 'true' : 'false');
    els.authTabStaff?.classList.toggle('is-active', !isOwner);
    els.authTabStaff?.setAttribute('aria-selected', !isOwner ? 'true' : 'false');
    els.ownerLoginForm?.classList.toggle('hidden', !isOwner);
    els.staffLoginForm?.classList.toggle('hidden', isOwner);
    els.ownerGateError?.classList.add('hidden');
    els.staffGateError?.classList.add('hidden');
    if (isOwner) els.ownerCodeInput?.focus();
    else els.staffUsernameInput?.focus();
  }

  function triggerGateError(errorEl, wrapEl, msg) {
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.classList.remove('hidden');
    }
    if (wrapEl) {
      wrapEl.classList.remove('is-shake');
      void wrapEl.offsetWidth;
      wrapEl.classList.add('is-shake');
    }
  }

  function getNavSections() {
    if (!adminSession) return [];
    const rank = adminSession.rank;
    const p = adminSession.permissions || {};
    const sections = [{ id: 'overview', label: 'Dashboard' }];

    if (rank === 'OWNER' || p.canViewUsers) {
      sections.push({ id: 'users', label: 'User Management' });
    }
    sections.push({ id: 'bans', label: 'Bans & Appeals' });

    if (rank === 'OWNER' || (rank === 'HEAD_ADMIN' && p.canManageAdmins)) {
      sections.push({ id: 'staff', label: 'Staff Management' });
    }
    if (rank === 'OWNER' || p.canReviewReports) {
      sections.push({ id: 'reports', label: 'Reports' });
    }
    if (rank === 'OWNER' || p.canPublishAnnouncements) {
      sections.push({ id: 'announcements', label: 'Announcements' });
    }
    if (rank === 'OWNER' || p.canViewAnalytics) {
      sections.push({ id: 'analytics', label: 'Analytics' });
    }
    if (
      rank === 'OWNER' ||
      (rank === 'HEAD_ADMIN' && adminSession.dashboardConfig?.rankFeatures?.HEAD_ADMIN?.serverHealth) ||
      (rank === 'ADMIN' && adminSession.dashboardConfig?.rankFeatures?.ADMIN?.serverHealth)
    ) {
      sections.push({ id: 'server', label: 'Server Health' });
    }
    if (rank === 'OWNER' || p.canViewStaffActivity) {
      sections.push({ id: 'staff-activity', label: 'Staff Activity' });
    }
    if (rank === 'OWNER') {
      sections.push({ id: 'logs', label: 'Security Logs' });
      sections.push({ id: 'settings', label: 'Global Settings' });
      sections.push({ id: 'customization', label: 'Dashboard Setup' });
    }
    return sections;
  }

  function buildTrafficSvg(series) {
    if (!Array.isArray(series) || series.length === 0) {
      return '<p class="admin-empty-hint">Traffic history will appear as visitors browse and play games.</p>';
    }
    const width = 560;
    const height = 190;
    const padX = 28;
    const padY = 22;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const maxVal = Math.max(
      5,
      ...series.map((d) => Math.max(d.visits || 0, d.game_launches || 0, d.moderation_actions || 0))
    );

    const pts = (key) =>
      series.map((d, idx) => {
        const x = series.length === 1 ? width / 2 : padX + (idx / (series.length - 1)) * innerW;
        const y = padY + innerH - ((Number(d[key]) || 0) / maxVal) * innerH;
        return [x, y, Number(d[key]) || 0, d.day_key];
      });

    const visitPts = pts('visits');
    const launchPts = pts('game_launches');
    const toPolyline = (arr) => arr.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const areaPath =
      visitPts.length > 0
        ? `M ${visitPts[0][0].toFixed(1)} ${(height - padY).toFixed(1)} ` +
          visitPts.map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') +
          ` L ${visitPts[visitPts.length - 1][0].toFixed(1)} ${(height - padY).toFixed(1)} Z`
        : '';

    return `
      <svg class="admin-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Visits and Game Launches Chart">
        <defs>
          <linearGradient id="cdTrafficFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ff2446" stop-opacity="0.38" />
            <stop offset="100%" stop-color="#ff2446" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        <line x1="${padX}" y1="${height - padY}" x2="${width - padX}" y2="${height - padY}" stroke="rgba(255,255,255,0.12)" stroke-width="1" />
        <line x1="${padX}" y1="${padY}" x2="${width - padX}" y2="${padY}" stroke="rgba(255,255,255,0.06)" stroke-dasharray="4 4" stroke-width="1" />
        ${areaPath ? `<path d="${areaPath}" fill="url(#cdTrafficFill)" />` : ''}
        <polyline fill="none" stroke="#ff2847" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${toPolyline(visitPts)}" />
        <polyline fill="none" stroke="#d9deec" stroke-width="2.2" stroke-dasharray="5 4" stroke-linecap="round" stroke-linejoin="round" points="${toPolyline(launchPts)}" />
        ${visitPts
          .map(
            (p) =>
              `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.8" fill="#ff2847" stroke="#0b0b10" stroke-width="1.5"><title>${escapeHtml(p[3])}: ${p[2]} visits</title></circle>`
          )
          .join('')}
        ${launchPts
          .map(
            (p) =>
              `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="#e6eaf5" stroke="#0b0b10" stroke-width="1.2"><title>${escapeHtml(p[3])}: ${p[2]} game launches</title></circle>`
          )
          .join('')}
      </svg>
      <div class="admin-chart-legend">
        <span><i class="legend-dot dot-crimson"></i> Daily Visits</span>
        <span><i class="legend-dot dot-chrome"></i> Game Launches</span>
      </div>
    `;
  }

  function buildTopGamesBars(games) {
    if (!Array.isArray(games) || games.length === 0) {
      return '<p class="admin-empty-hint">No game play telemetry recorded yet.</p>';
    }
    const maxPlays = Math.max(1, ...games.map((g) => Number(g.plays) || 0));
    return `
      <div class="admin-bars-stack">
        ${games
          .map((g) => {
            const pct = Math.round(((Number(g.plays) || 0) / maxPlays) * 100);
            return `
              <div class="admin-bar-row">
                <div class="admin-bar-meta">
                  <span>${escapeHtml(g.title)}${g.is_disabled ? ' <em>(Disabled)</em>' : ''}</span>
                  <strong>${Number(g.plays) || 0} plays</strong>
                </div>
                <div class="admin-bar-track">
                  <div class="admin-bar-fill" style="width:${Math.max(4, pct)}%"></div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderShellLayout() {
    if (!adminSession || !els.workspaceSlot) return;
    const sections = getNavSections();
    if (!sections.some((s) => s.id === activeSection)) {
      activeSection = 'overview';
    }
    const isCompact = adminSession.dashboardConfig?.layoutDensity === 'compact';
    els.workspaceSlot.classList.toggle('is-compact', isCompact);
    els.workspaceSlot.classList.toggle('is-mobile-nav-open', mobileNavOpen);

    const unread = Number(adminSession.unreadNotifications) || 0;

    els.workspaceSlot.innerHTML = `
      <aside class="admin-sidebar" id="adminSidebar" aria-label="Administration Navigation">
        <div class="admin-brand-block">
          <div class="admin-sidebar-head-row">
            <div class="admin-brand-kicker">ChickenDuck Server OS</div>
            <button type="button" class="btn-ghost btn-xs admin-mobile-close-btn" id="adminMobileNavCloseBtn" aria-label="Close navigation menu">Close</button>
          </div>
          <h2 class="admin-brand-title">Command Center</h2>
          <div class="admin-identity-card">
            ${rankBadgeHtml(adminSession.rank)}
            <div class="admin-identity-name">${escapeHtml(adminSession.displayName || adminSession.username)}</div>
            <div class="admin-identity-sub">@${escapeHtml(adminSession.username)}</div>
          </div>
        </div>

        <nav class="admin-nav-list" id="adminNavList">
          ${sections
            .map(
              (s) => `
              <button type="button" class="admin-nav-item ${s.id === activeSection ? 'is-active' : ''}" data-admin-section="${s.id}">
                <span>${escapeHtml(s.label)}</span>
              </button>
            `
            )
            .join('')}
        </nav>

        <div class="admin-sidebar-footer">
          <button type="button" class="btn-secondary btn-full" id="adminBackToSiteBtn">Return to Site</button>
          <button type="button" class="btn-ghost btn-full admin-logout-btn" id="adminSignOutBtn">Lock &amp; Sign Out</button>
        </div>
      </aside>

      <div class="admin-main-col">
        <header class="admin-topbar">
          <div class="admin-topbar-left">
            <button
              type="button"
              class="btn-secondary btn-xs admin-mobile-nav-btn"
              id="adminMobileNavToggleBtn"
              aria-label="Open admin navigation"
              aria-expanded="${mobileNavOpen ? 'true' : 'false'}"
              aria-controls="adminSidebar"
            >
              ☰ Menu
            </button>
            <div>
              <p class="admin-topbar-kicker">${escapeHtml(rankLabel(adminSession.rank))} WORKSPACE</p>
              <h1 class="admin-topbar-title" id="adminViewTitle">Dashboard</h1>
            </div>
          </div>

          <div class="admin-topbar-actions">
            <button type="button" class="btn-secondary" id="adminRefreshBtn">Refresh</button>
            <div class="admin-notif-wrap">
              <button type="button" class="btn-secondary admin-notif-btn" id="adminNotifToggleBtn">
                Alerts ${unread > 0 ? `<span class="admin-notif-count">${unread}</span>` : ''}
              </button>
              <div class="admin-notif-drawer hidden" id="adminNotifDrawer"></div>
            </div>
          </div>
        </header>

        <div class="admin-status-banner hidden" id="adminToastBanner"></div>
        <section class="admin-content-area" id="adminContentArea">
          <div class="admin-loading-state">Loading administrative telemetry...</div>
        </section>
      </div>
    `;

    els.workspaceSlot.querySelectorAll('[data-admin-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSection = btn.dataset.adminSection;
        notifOpen = false;
        mobileNavOpen = false;
        renderShellLayout();
        loadActiveSection();
      });
    });

    document.getElementById('adminMobileNavToggleBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      mobileNavOpen = !mobileNavOpen;
      els.workspaceSlot.classList.toggle('is-mobile-nav-open', mobileNavOpen);
      e.currentTarget.setAttribute('aria-expanded', mobileNavOpen ? 'true' : 'false');
    });
    document.getElementById('adminMobileNavCloseBtn')?.addEventListener('click', () => {
      mobileNavOpen = false;
      els.workspaceSlot.classList.remove('is-mobile-nav-open');
    });

    document.getElementById('adminBackToSiteBtn')?.addEventListener('click', () => closePortal());
    document.getElementById('adminSignOutBtn')?.addEventListener('click', () => signOut());
    document.getElementById('adminRefreshBtn')?.addEventListener('click', () => loadActiveSection());
    document.getElementById('adminNotifToggleBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleNotificationsDrawer();
    });
  }

  function showToast(msg, isError = false) {
    const el = document.getElementById('adminToastBanner');
    if (!el) return;
    el.textContent = msg;
    el.className = `admin-status-banner ${isError ? 'is-error' : 'is-success'}`;
    window.clearTimeout(el._timer);
    el._timer = window.setTimeout(() => el.classList.add('hidden'), 4200);
  }

  async function toggleNotificationsDrawer() {
    const drawer = document.getElementById('adminNotifDrawer');
    if (!drawer) return;
    notifOpen = !notifOpen;
    if (!notifOpen) {
      drawer.classList.add('hidden');
      return;
    }
    drawer.classList.remove('hidden');
    drawer.innerHTML = '<p class="admin-empty-hint">Loading notifications...</p>';
    try {
      const data = await apiFetch('/api/admin/notifications');
      const items = data.notifications || [];
      drawer.innerHTML = `
        <div class="admin-notif-head">
          <strong>Staff Notifications</strong>
          <button type="button" class="footer-link-btn" id="adminMarkAllReadBtn">Mark All Read</button>
        </div>
        <div class="admin-notif-list">
          ${
            items.length === 0
              ? '<p class="admin-empty-hint">No notifications yet.</p>'
              : items
                  .map(
                    (n) => `
                  <div class="admin-notif-item ${n.is_read ? '' : 'is-unread'}">
                    <div class="admin-notif-title">${escapeHtml(n.title)}</div>
                    <div class="admin-notif-msg">${escapeHtml(n.message)}</div>
                    <div class="admin-notif-time">${escapeHtml(n.category)} · ${formatDateTime(n.created_at)}</div>
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      `;
      document.getElementById('adminMarkAllReadBtn')?.addEventListener('click', async () => {
        await apiFetch('/api/admin/notifications/read', { method: 'POST', body: JSON.stringify({}) });
        adminSession.unreadNotifications = 0;
        notifOpen = false;
        renderShellLayout();
        loadActiveSection();
      });
    } catch (err) {
      drawer.innerHTML = `<p class="admin-empty-hint">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadActiveSection() {
    const container = document.getElementById('adminContentArea');
    const titleEl = document.getElementById('adminViewTitle');
    if (!container || !adminSession) return;

    const labels = {
      overview: `${rankLabel(adminSession.rank)} Dashboard`,
      users: 'User Management',
      bans: 'Ban Management & Appeals',
      staff: 'Staff Hierarchy & Permissions',
      reports: 'Report Queue',
      announcements: 'Site Announcements',
      analytics: 'Traffic & Game Analytics',
      server: 'Server Health & Maintenance',
      'staff-activity': 'Staff Activity & Audit',
      logs: 'Security Audit Logs',
      settings: 'Global Site Settings',
      customization: 'Dashboard & Rank Setup',
    };
    if (titleEl) titleEl.textContent = labels[activeSection] || 'Dashboard';

    container.innerHTML = '<div class="admin-loading-state">Loading live server data...</div>';

    try {
      if (activeSection === 'overview') await renderOverview(container);
      else if (activeSection === 'users') await renderUsersSection(container);
      else if (activeSection === 'bans') await renderBansSection(container);
      else if (activeSection === 'staff') await renderStaffSection(container);
      else if (activeSection === 'reports') await renderReportsSection(container);
      else if (activeSection === 'announcements') await renderAnnouncementsSection(container);
      else if (activeSection === 'analytics') await renderAnalyticsSection(container);
      else if (activeSection === 'server') await renderServerSection(container);
      else if (activeSection === 'staff-activity') await renderStaffActivitySection(container);
      else if (activeSection === 'logs') await renderSecurityLogsSection(container);
      else if (activeSection === 'settings') await renderGlobalSettingsSection(container);
      else if (activeSection === 'customization') await renderCustomizationSection(container);
    } catch (err) {
      container.innerHTML = `<div class="admin-panel-card"><p class="form-error">${escapeHtml(err.message)}</p></div>`;
    }
  }

  // =========================================================
  // 1. OVERVIEW DASHBOARD (Tailored per Rank)
  // =========================================================
  async function renderOverview(container) {
    const data = await apiFetch('/api/admin/overview');
    const { stats, serverHealth, recentStaffActivity, recentLogs, topGames, dailySeries } = data;
    const dashCfg = adminSession.dashboardConfig || {};
    const isOwner = adminSession.rank === 'OWNER';

    container.innerHTML = `
      <div class="admin-kpi-grid">
        <div class="admin-kpi-card"><span class="kpi-label">Total Users</span><strong class="kpi-value">${stats.totalUsers}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Online Now</span><strong class="kpi-value">${stats.onlineUsers}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Active Staff</span><strong class="kpi-value">${stats.activeStaff}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Banned Users</span><strong class="kpi-value">${stats.bannedUsers}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Pending Reports</span><strong class="kpi-value">${stats.pendingReports}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Ban Appeals</span><strong class="kpi-value">${stats.pendingAppeals}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Moderation Today</span><strong class="kpi-value">${stats.moderationActionsToday}</strong></div>
        <div class="admin-kpi-card">
          <span class="kpi-label">Server Status</span>
          <strong class="kpi-value kpi-status-${serverHealth.status === 'OPERATIONAL' ? 'ok' : 'warn'}">${escapeHtml(serverHealth.status)}</strong>
        </div>
      </div>

      <div class="admin-two-col">
        ${
          dashCfg.showTrafficChart !== false
            ? `<section class="admin-panel-card">
                <div class="admin-panel-head"><h3>Traffic &amp; Game Launches</h3><span>${stats.visitsToday} visits · ${stats.gameLaunchesToday} launches today</span></div>
                ${buildTrafficSvg(dailySeries)}
              </section>`
            : ''
        }
        ${
          dashCfg.showTopGamesChart !== false
            ? `<section class="admin-panel-card">
                <div class="admin-panel-head"><h3>Most Played Games</h3><span>Live server counter</span></div>
                ${buildTopGamesBars(topGames)}
              </section>`
            : ''
        }
      </div>

      <div class="admin-two-col">
        ${
          dashCfg.showStaffActivity !== false
            ? `<section class="admin-panel-card">
                <div class="admin-panel-head"><h3>Recent Administrative Actions</h3><span>Live feed</span></div>
                <div class="admin-feed-list">
                  ${
                    recentStaffActivity.length === 0
                      ? '<p class="admin-empty-hint">No staff actions recorded yet.</p>'
                      : recentStaffActivity
                          .map(
                            (a) => `
                            <div class="admin-feed-row">
                              <div>${rankBadgeHtml(a.staff_rank)} <strong>${escapeHtml(a.staff_username)}</strong> — ${escapeHtml(a.summary)}</div>
                              <time>${formatDateTime(a.created_at)}</time>
                            </div>
                          `
                          )
                          .join('')
                  }
                </div>
              </section>`
            : ''
        }

        ${
          isOwner && dashCfg.showRecentLogs !== false
            ? `<section class="admin-panel-card">
                <div class="admin-panel-head"><h3>Owner Security Audit Feed</h3><span>Latest events</span></div>
                <div class="admin-feed-list">
                  ${
                    recentLogs.length === 0
                      ? '<p class="admin-empty-hint">No security events logged yet.</p>'
                      : recentLogs
                          .map(
                            (l) => `
                            <div class="admin-feed-row">
                              <div><code>${escapeHtml(l.action)}</code> <strong>${escapeHtml(l.actor_username)}</strong> → ${escapeHtml(l.target_ref)}</div>
                              <time>${formatDateTime(l.created_at)}</time>
                            </div>
                          `
                          )
                          .join('')
                  }
                </div>
              </section>`
            : `<section class="admin-panel-card">
                <div class="admin-panel-head"><h3>Moderation &amp; Runtime Pulse</h3><span>Server telemetry</span></div>
                <div class="admin-stat-list">
                  <div class="admin-stat-row"><span>Muted Accounts</span><strong>${stats.mutedUsers}</strong></div>
                  <div class="admin-stat-row"><span>Suspended Accounts</span><strong>${stats.suspendedUsers}</strong></div>
                  <div class="admin-stat-row"><span>Server Uptime</span><strong>${formatUptime(serverHealth.uptimeSeconds)}</strong></div>
                  <div class="admin-stat-row"><span>Memory RSS</span><strong>${serverHealth.memoryRssMb} MB</strong></div>
                </div>
              </section>`
        }
      </div>
    `;
  }

  // =========================================================
  // 2. USER MANAGEMENT
  // =========================================================
  async function renderUsersSection(container) {
    const q = new URLSearchParams();
    if (uiState.userSearch) q.set('search', uiState.userSearch);
    if (uiState.userStatus) q.set('status', uiState.userStatus);
    const data = await apiFetch(`/api/admin/users?${q.toString()}`);
    const users = data.users || [];
    const p = adminSession.permissions || {};

    container.innerHTML = `
      <section class="admin-panel-card">
        <div class="admin-filter-bar">
          <input id="adminUserSearchInput" type="search" class="search-input" placeholder="Search username, display name, or ID..." value="${escapeHtml(uiState.userSearch)}" />
          <select id="adminUserStatusSelect" class="admin-select">
            <option value="">All Statuses</option>
            <option value="ACTIVE" ${uiState.userStatus === 'ACTIVE' ? 'selected' : ''}>Active</option>
            <option value="MUTED" ${uiState.userStatus === 'MUTED' ? 'selected' : ''}>Muted</option>
            <option value="SUSPENDED" ${uiState.userStatus === 'SUSPENDED' ? 'selected' : ''}>Suspended</option>
            <option value="BANNED" ${uiState.userStatus === 'BANNED' ? 'selected' : ''}>Banned</option>
          </select>
          <button type="button" class="btn-secondary" id="adminUserFilterBtn">Search</button>
        </div>

        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role / Status</th>
                <th>Activity</th>
                <th>Warnings</th>
                <th>Moderation Controls</th>
              </tr>
            </thead>
            <tbody>
              ${
                users.length === 0
                  ? '<tr><td colspan="5" class="admin-empty-cell">No matching registered users found.</td></tr>'
                  : users
                      .map(
                        (u) => `
                        <tr>
                          <td>
                            <div class="admin-user-cell">
                              <strong>${escapeHtml(u.display_name || u.username)}</strong>
                              <small>@${escapeHtml(u.username)}${u.email ? ` · ${escapeHtml(u.email)}` : ''} · <code>${escapeHtml(u.id)}</code></small>
                            </div>
                          </td>
                          <td>
                            <div class="admin-badge-stack">
                              ${u.role !== 'USER' ? rankBadgeHtml(u.role) : '<span class="admin-user-role">PLAYER</span>'}
                              ${statusBadgeHtml(u.status)}
                              ${u.is_online ? '<span class="admin-online-pill">ONLINE</span>' : ''}
                            </div>
                          </td>
                          <td>
                            <small>${u.games_played} plays · Last active ${formatDateTime(u.last_active_at)}</small>
                          </td>
                          <td><strong>${u.warnings_count || 0}</strong></td>
                          <td>
                            <div class="admin-action-cluster">
                              <button type="button" class="btn-ghost btn-xs" data-user-inspect="${escapeHtml(u.id)}">Details</button>
                              ${p.canWarn ? `<button type="button" class="btn-secondary btn-xs" data-mod-action="WARN" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.username)}">Warn</button>` : ''}
                              ${p.canMute && u.status !== 'MUTED' ? `<button type="button" class="btn-secondary btn-xs" data-mod-action="MUTE" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.username)}">Mute</button>` : ''}
                              ${p.canMute && u.status === 'MUTED' ? `<button type="button" class="btn-secondary btn-xs" data-mod-action="UNMUTE" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.username)}">Unmute</button>` : ''}
                              ${p.canSuspend && u.status !== 'SUSPENDED' ? `<button type="button" class="btn-secondary btn-xs" data-mod-action="SUSPEND" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.username)}">Suspend</button>` : ''}
                              ${p.canTemporaryBan && u.status !== 'BANNED' ? `<button type="button" class="btn-secondary btn-xs btn-warn-red" data-mod-action="TEMP_BAN" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.username)}">Temp Ban</button>` : ''}
                              ${p.canPermanentBan && u.status !== 'BANNED' ? `<button type="button" class="btn-primary btn-xs" data-mod-action="PERM_BAN" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.username)}">Perm Ban</button>` : ''}
                              ${p.canUnban && (u.status === 'BANNED' || u.status === 'SUSPENDED') ? `<button type="button" class="btn-secondary btn-xs" data-mod-action="UNBAN" data-user-id="${escapeHtml(u.id)}" data-user-name="${escapeHtml(u.username)}">Unban</button>` : ''}
                            </div>
                          </td>
                        </tr>
                      `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </section>
      <div id="adminUserDetailSlot"></div>
    `;

    const applySearch = () => {
      uiState.userSearch = document.getElementById('adminUserSearchInput')?.value.trim() || '';
      uiState.userStatus = document.getElementById('adminUserStatusSelect')?.value || '';
      loadActiveSection();
    };
    document.getElementById('adminUserFilterBtn')?.addEventListener('click', applySearch);
    document.getElementById('adminUserStatusSelect')?.addEventListener('change', applySearch);
    document.getElementById('adminUserSearchInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') applySearch();
    });

    container.querySelectorAll('[data-user-inspect]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const detailSlot = document.getElementById('adminUserDetailSlot');
        if (!detailSlot) return;
        const d = await apiFetch(`/api/admin/users/${btn.dataset.userInspect}`);
        const u = d.user;
        detailSlot.innerHTML = `
          <section class="admin-panel-card admin-detail-panel">
            <div class="admin-panel-head">
              <h3>Profile Inspector: ${escapeHtml(u.display_name)} (@${escapeHtml(u.username)})</h3>
              <button type="button" class="btn-ghost btn-xs" id="closeUserDetailBtn">Close</button>
            </div>
            <div class="admin-detail-grid">
              <div><strong>User ID:</strong> <code>${escapeHtml(u.id)}</code></div>
              <div><strong>Email:</strong> ${escapeHtml(u.email || 'Not set')}</div>
              <div><strong>Joined:</strong> ${formatDateTime(u.created_at)}</div>
              <div><strong>Last Active:</strong> ${formatDateTime(u.last_active_at)}</div>
              <div><strong>Games Played:</strong> ${u.games_played}</div>
              <div><strong>Status:</strong> ${statusBadgeHtml(u.status)}</div>
              <div><strong>Bio:</strong> ${escapeHtml(u.bio || 'None')}</div>
            </div>
            <div class="admin-two-col">
              <div>
                <h4 class="admin-sub-heading">Warnings (${d.warnings.length})</h4>
                ${d.warnings.length ? d.warnings.map((w) => `<div class="admin-feed-row"><span>${escapeHtml(w.reason)} <em>(${escapeHtml(w.moderator_username)})</em></span><time>${formatDateTime(w.created_at)}</time></div>`).join('') : '<p class="admin-empty-hint">No warnings issued.</p>'}
              </div>
              <div>
                <h4 class="admin-sub-heading">Ban History (${d.bans.length})</h4>
                ${d.bans.length ? d.bans.map((b) => `<div class="admin-feed-row"><span><strong>${escapeHtml(b.ban_type)}</strong>: ${escapeHtml(b.reason)}</span><time>${formatDateTime(b.created_at)}</time></div>`).join('') : '<p class="admin-empty-hint">No bans recorded.</p>'}
              </div>
            </div>
          </section>
        `;
        document.getElementById('closeUserDetailBtn')?.addEventListener('click', () => {
          detailSlot.innerHTML = '';
        });
      });
    });

    container.querySelectorAll('[data-mod-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.modAction;
        const userId = btn.dataset.userId;
        const username = btn.dataset.userName;
        let durationMinutes = 60;

        if (['MUTE', 'SUSPEND', 'TEMP_BAN'].includes(action)) {
          const picked = await openConfirmDialog({
            title: `${action.replace('_', ' ')} — @${username}`,
            message: 'Enter duration in minutes below (leave default or adjust):',
            needReason: true,
            reasonLabel: 'Duration (minutes) & Reason — e.g. 60 | Rule violation',
            defaultReason: action === 'MUTE' ? '30 | Chat spam' : action === 'SUSPEND' ? '120 | Account review' : '1440 | Repeated infractions',
            proceedText: 'Apply Action',
          });
          if (!picked.confirmed) return;
          const parts = picked.reason.split('|');
          const parsedMins = parseInt(parts[0], 10);
          durationMinutes = Number.isFinite(parsedMins) && parsedMins > 0 ? parsedMins : 60;
          const reason = (parts[1] || picked.reason || 'Policy enforcement').trim();
          await apiFetch(`/api/admin/users/${userId}/moderate`, {
            method: 'POST',
            body: JSON.stringify({ action, durationMinutes, reason }),
          });
        } else {
          const picked = await openConfirmDialog({
            title: `${action.replace('_', ' ')} — @${username}`,
            message: `Confirm ${action.toLowerCase().replace('_', ' ')} for @${username}?`,
            needReason: true,
            reasonLabel: 'Reason / Audit Note',
            defaultReason: action === 'UNBAN' ? 'Ban lifted by staff' : 'Community guidelines enforcement',
            proceedText: action === 'PERM_BAN' ? 'Issue Permanent Ban' : 'Confirm',
          });
          if (!picked.confirmed) return;
          await apiFetch(`/api/admin/users/${userId}/moderate`, {
            method: 'POST',
            body: JSON.stringify({ action, reason: picked.reason || 'Staff action' }),
          });
        }

        showToast(`Applied ${action} to @${username}.`);
        await onSiteStateChanged?.();
        loadActiveSection();
      });
    });
  }

  // =========================================================
  // 3. BAN MANAGEMENT & BAN APPEALS
  // =========================================================
  async function renderBansSection(container) {
    const q = new URLSearchParams();
    if (uiState.banSearch) q.set('search', uiState.banSearch);
    if (uiState.banFilter) q.set('filter', uiState.banFilter);
    const data = await apiFetch(`/api/admin/bans?${q.toString()}`);
    const bans = data.bans || [];
    const appeals = data.appeals || [];
    const p = adminSession.permissions || {};

    container.innerHTML = `
      <section class="admin-panel-card">
        <div class="admin-panel-head"><h3>Ban Records &amp; History</h3><span>${bans.length} records</span></div>
        <div class="admin-filter-bar">
          <input id="adminBanSearchInput" type="search" class="search-input" placeholder="Search username, moderator, or reason..." value="${escapeHtml(uiState.banSearch)}" />
          <select id="adminBanFilterSelect" class="admin-select">
            <option value="active" ${uiState.banFilter === 'active' ? 'selected' : ''}>Active Bans</option>
            <option value="history" ${uiState.banFilter === 'history' ? 'selected' : ''}>Ban History</option>
            <option value="all" ${uiState.banFilter === 'all' ? 'selected' : ''}>All Bans</option>
          </select>
          <button type="button" class="btn-secondary" id="adminBanFilterBtn">Filter</button>
        </div>

        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Type</th>
                <th>Reason</th>
                <th>Issued By</th>
                <th>Timestamps / Expiry</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${
                bans.length === 0
                  ? '<tr><td colspan="6" class="admin-empty-cell">No ban records match this filter.</td></tr>'
                  : bans
                      .map(
                        (b) => `
                        <tr>
                          <td><strong>@${escapeHtml(b.username)}</strong><br><small><code>${escapeHtml(b.id)}</code></small></td>
                          <td>${statusBadgeHtml(b.ban_type)} ${b.is_active ? '<span class="admin-online-pill">ACTIVE</span>' : '<span class="admin-user-role">LIFTED</span>'}</td>
                          <td>${escapeHtml(b.reason)}</td>
                          <td>${rankBadgeHtml(b.moderator_rank)} <small>${escapeHtml(b.moderator_username)}</small></td>
                          <td>
                            <small>Issued: ${formatDateTime(b.created_at)}<br>
                            ${b.ban_type === 'PERMANENT' ? 'Expires: Never' : `Expires: ${formatDateTime(b.expires_at)}`}</small>
                          </td>
                          <td>
                            ${
                              b.is_active && p.canUnban
                                ? `<button type="button" class="btn-secondary btn-xs" data-unban-id="${escapeHtml(b.id)}" data-unban-user="${escapeHtml(b.username)}">Unban</button>`
                                : `<small>${escapeHtml(b.unbanned_by ? `By ${b.unbanned_by}` : '—')}</small>`
                            }
                          </td>
                        </tr>
                      `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="admin-panel-card">
        <div class="admin-panel-head"><h3>Ban Appeals Queue</h3><span>${appeals.filter((a) => a.status === 'PENDING').length} pending</span></div>
        <div class="admin-cards-stack">
          ${
            appeals.length === 0
              ? '<p class="admin-empty-hint">No ban appeals submitted yet.</p>'
              : appeals
                  .map(
                    (a) => `
                    <div class="admin-appeal-card">
                      <div class="admin-appeal-top">
                        <div>
                          <strong>@${escapeHtml(a.username)}</strong> · <code>${escapeHtml(a.ban_id)}</code> · ${statusBadgeHtml(a.status)}
                        </div>
                        <time>${formatDateTime(a.created_at)}</time>
                      </div>
                      <p class="admin-appeal-msg">${escapeHtml(a.message)}</p>
                      ${
                        a.status === 'PENDING'
                          ? `<div class="admin-action-cluster">
                              ${p.canUnban ? `<button type="button" class="btn-primary btn-xs" data-appeal-review="APPROVED" data-appeal-id="${escapeHtml(a.id)}">Approve &amp; Unban</button>` : ''}
                              ${p.canReviewReports ? `<button type="button" class="btn-secondary btn-xs" data-appeal-review="REJECTED" data-appeal-id="${escapeHtml(a.id)}">Reject Appeal</button>` : ''}
                            </div>`
                          : `<p class="admin-appeal-note">Reviewed by ${escapeHtml(a.reviewed_by || 'Staff')}: ${escapeHtml(a.review_note || 'No note')}</p>`
                      }
                    </div>
                  `
                  )
                  .join('')
          }
        </div>
      </section>
    `;

    const applyBanSearch = () => {
      uiState.banSearch = document.getElementById('adminBanSearchInput')?.value.trim() || '';
      uiState.banFilter = document.getElementById('adminBanFilterSelect')?.value || 'active';
      loadActiveSection();
    };
    document.getElementById('adminBanFilterBtn')?.addEventListener('click', applyBanSearch);
    document.getElementById('adminBanFilterSelect')?.addEventListener('change', applyBanSearch);

    container.querySelectorAll('[data-unban-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const picked = await openConfirmDialog({
          title: `Unban @${btn.dataset.unbanUser}`,
          message: 'Restore full access for this user immediately?',
          needReason: true,
          reasonLabel: 'Unban Reason',
          defaultReason: 'Ban lifted after review',
          proceedText: 'Unban User',
        });
        if (!picked.confirmed) return;
        await apiFetch('/api/admin/bans/unban', {
          method: 'POST',
          body: JSON.stringify({ banId: btn.dataset.unbanId, reason: picked.reason }),
        });
        showToast(`Unbanned @${btn.dataset.unbanUser}.`);
        await onSiteStateChanged?.();
        loadActiveSection();
      });
    });

    container.querySelectorAll('[data-appeal-review]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const decision = btn.dataset.appealReview;
        const picked = await openConfirmDialog({
          title: `${decision === 'APPROVED' ? 'Approve' : 'Reject'} Ban Appeal`,
          message: decision === 'APPROVED' ? 'Approving will immediately unban this account.' : 'Reject this user’s ban appeal?',
          needReason: true,
          reasonLabel: 'Moderation Review Note',
          defaultReason: decision === 'APPROVED' ? 'Appeal accepted' : 'Ban upheld per policy',
          proceedText: decision === 'APPROVED' ? 'Approve & Unban' : 'Reject',
        });
        if (!picked.confirmed) return;
        await apiFetch(`/api/admin/appeals/${btn.dataset.appealId}/review`, {
          method: 'POST',
          body: JSON.stringify({ decision, note: picked.reason }),
        });
        showToast(`Appeal marked ${decision}.`);
        await onSiteStateChanged?.();
        loadActiveSection();
      });
    });
  }

  // =========================================================
  // 4. STAFF MANAGEMENT (OWNER + AUTHORIZED HEAD ADMIN)
  // =========================================================
  async function renderStaffSection(container) {
    const data = await apiFetch('/api/admin/staff');
    const staff = data.staff || [];
    const isOwner = adminSession.rank === 'OWNER';

    container.innerHTML = `
      <section class="admin-panel-card">
        <div class="admin-panel-head">
          <h3>Create &amp; Assign Staff Account</h3>
          <span>${isOwner ? 'Owner Authority: Head Admins & Admins' : 'Authorized Head Admin: Regular Admins Only'}</span>
        </div>
        <form id="adminCreateStaffForm" class="admin-grid-form">
          <div class="form-row">
            <label for="newStaffUsername">Username</label>
            <input id="newStaffUsername" type="text" required minlength="3" maxlength="32" placeholder="e.g. mod_alex" />
          </div>
          <div class="form-row">
            <label for="newStaffDisplay">Display Name</label>
            <input id="newStaffDisplay" type="text" maxlength="40" placeholder="e.g. Alex (Mod)" />
          </div>
          <div class="form-row">
            <label for="newStaffPassword">Password</label>
            <input id="newStaffPassword" type="password" required minlength="6" maxlength="64" placeholder="At least 6 characters" />
          </div>
          <div class="form-row">
            <label for="newStaffRank">Assigned Rank</label>
            <select id="newStaffRank">
              <option value="ADMIN">ADMIN</option>
              ${isOwner ? '<option value="HEAD_ADMIN">HEAD ADMIN</option>' : ''}
            </select>
          </div>
          <div class="admin-form-actions">
            <button type="submit" class="btn-primary btn-cta-crimson">Create Staff Account</button>
          </div>
        </form>
      </section>

      <section class="admin-panel-card">
        <div class="admin-panel-head"><h3>Active Staff Roster</h3><span>${staff.length} accounts</span></div>
        <div class="admin-cards-stack">
          ${staff
            .map((s) => {
              const canEdit = s.rank !== 'OWNER' && (isOwner || (adminSession.permissions.canManageAdmins && s.rank === 'ADMIN'));
              return `
                <div class="admin-staff-card">
                  <div class="admin-staff-top">
                    <div>
                      ${rankBadgeHtml(s.rank)}
                      <strong>${escapeHtml(s.displayName)}</strong>
                      <small>@${escapeHtml(s.username)} · Assigned by ${escapeHtml(s.assignedBy)}</small>
                    </div>
                    <div class="admin-action-cluster">
                      ${s.isActive ? '<span class="admin-online-pill">ACTIVE</span>' : '<span class="admin-status-badge status-banned">REVOKED</span>'}
                      ${
                        canEdit && isOwner
                          ? `<button type="button" class="btn-secondary btn-xs" data-staff-toggle-rank="${escapeHtml(s.id)}" data-current-rank="${escapeHtml(s.rank)}">${s.rank === 'ADMIN' ? 'Promote to Head Admin' : 'Demote to Admin'}</button>`
                          : ''
                      }
                      ${
                        canEdit
                          ? `<button type="button" class="btn-secondary btn-xs" data-staff-toggle-active="${escapeHtml(s.id)}" data-next-active="${s.isActive ? 'false' : 'true'}">${s.isActive ? 'Revoke Access' : 'Restore Access'}</button>`
                          : ''
                      }
                      ${
                        canEdit
                          ? `<button type="button" class="btn-primary btn-xs" data-staff-remove="${escapeHtml(s.id)}" data-staff-name="${escapeHtml(s.username)}">Remove</button>`
                          : ''
                      }
                    </div>
                  </div>
                  ${
                    canEdit
                      ? `<div class="admin-perm-grid" data-perm-staff="${escapeHtml(s.id)}">
                          ${[
                            ['canWarn', 'Warn'],
                            ['canMute', 'Mute'],
                            ['canSuspend', 'Suspend'],
                            ['canTemporaryBan', 'Temp Ban'],
                            ['canPermanentBan', 'Perm Ban'],
                            ['canUnban', 'Unban'],
                            ['canReviewReports', 'Reports'],
                            ['canRemoveContent', 'Remove Content'],
                            ['canPublishAnnouncements', 'Announcements'],
                            ['canViewAnalytics', 'Analytics'],
                            ...(isOwner && s.rank === 'HEAD_ADMIN'
                              ? [
                                  ['canManageAdmins', 'Manage Admins'],
                                  ['canManageServer', 'Server Maint.'],
                                  ['canViewStaffActivity', 'Staff Activity'],
                                ]
                              : []),
                          ]
                            .map(
                              ([key, lbl]) => `
                              <label class="admin-perm-pill">
                                <input type="checkbox" data-perm-key="${key}" ${s.permissions[key] ? 'checked' : ''} />
                                <span>${lbl}</span>
                              </label>
                            `
                            )
                            .join('')}
                        </div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `;

    document.getElementById('adminCreateStaffForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/admin/staff', {
          method: 'POST',
          body: JSON.stringify({
            username: document.getElementById('newStaffUsername').value.trim(),
            displayName: document.getElementById('newStaffDisplay').value.trim(),
            password: document.getElementById('newStaffPassword').value,
            rank: document.getElementById('newStaffRank').value,
          }),
        });
        showToast('Staff account created successfully.');
        loadActiveSection();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    container.querySelectorAll('[data-staff-toggle-rank]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextRank = btn.dataset.currentRank === 'ADMIN' ? 'HEAD_ADMIN' : 'ADMIN';
        const picked = await openConfirmDialog({
          title: 'Change Staff Rank',
          message: `Change this staff member's rank to ${nextRank.replace('_', ' ')}?`,
          proceedText: 'Update Rank',
        });
        if (!picked.confirmed) return;
        await apiFetch(`/api/admin/staff/${btn.dataset.staffToggleRank}`, {
          method: 'PATCH',
          body: JSON.stringify({ rank: nextRank }),
        });
        showToast(`Rank updated to ${nextRank}.`);
        loadActiveSection();
      });
    });

    container.querySelectorAll('[data-staff-toggle-active]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextActive = btn.dataset.nextActive === 'true';
        await apiFetch(`/api/admin/staff/${btn.dataset.staffToggleActive}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: nextActive }),
        });
        showToast(nextActive ? 'Staff access restored.' : 'Staff access revoked immediately.');
        loadActiveSection();
      });
    });

    container.querySelectorAll('[data-staff-remove]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const picked = await openConfirmDialog({
          title: `Remove Staff: @${btn.dataset.staffName}`,
          message: 'Permanently delete this staff account and revoke all admin access?',
          proceedText: 'Remove Staff',
        });
        if (!picked.confirmed) return;
        await apiFetch(`/api/admin/staff/${btn.dataset.staffRemove}`, { method: 'DELETE' });
        showToast(`Removed @${btn.dataset.staffName}.`);
        loadActiveSection();
      });
    });

    container.querySelectorAll('[data-perm-staff]').forEach((grid) => {
      grid.addEventListener('change', async (e) => {
        const cb = e.target;
        if (!cb || !cb.dataset.permKey) return;
        try {
          await apiFetch(`/api/admin/staff/${grid.dataset.permStaff}`, {
            method: 'PATCH',
            body: JSON.stringify({ permissions: { [cb.dataset.permKey]: cb.checked } }),
          });
          showToast('Permission updated.');
        } catch (err) {
          cb.checked = !cb.checked;
          showToast(err.message, true);
        }
      });
    });
  }

  // =========================================================
  // 5. REPORT MANAGEMENT
  // =========================================================
  async function renderReportsSection(container) {
    const q = new URLSearchParams();
    if (uiState.reportFilter && uiState.reportFilter !== 'ALL') q.set('status', uiState.reportFilter);
    const data = await apiFetch(`/api/admin/reports?${q.toString()}`);
    const reports = data.reports || [];
    const p = adminSession.permissions || {};
    const isOwner = adminSession.rank === 'OWNER';

    container.innerHTML = `
      <section class="admin-panel-card">
        <div class="admin-filter-bar">
          <select id="adminReportFilterSelect" class="admin-select">
            <option value="PENDING" ${uiState.reportFilter === 'PENDING' ? 'selected' : ''}>Pending Reports</option>
            <option value="RESOLVED" ${uiState.reportFilter === 'RESOLVED' ? 'selected' : ''}>Resolved</option>
            <option value="REJECTED" ${uiState.reportFilter === 'REJECTED' ? 'selected' : ''}>Rejected</option>
            <option value="ALL" ${uiState.reportFilter === 'ALL' ? 'selected' : ''}>All Reports</option>
          </select>
        </div>
        <div class="admin-cards-stack">
          ${
            reports.length === 0
              ? '<p class="admin-empty-hint">No reports matching this status.</p>'
              : reports
                  .map(
                    (r) => `
                    <div class="admin-appeal-card">
                      <div class="admin-appeal-top">
                        <div>
                          <span class="admin-user-role">${escapeHtml(r.target_type)}</span>
                          <strong>${escapeHtml(r.target_ref)}</strong> · Reported by @${escapeHtml(r.reporter_username)} · ${statusBadgeHtml(r.status)}
                        </div>
                        <time>${formatDateTime(r.created_at)}</time>
                      </div>
                      <p class="admin-appeal-msg"><strong>${escapeHtml(r.reason)}</strong>${r.details ? `<br>${escapeHtml(r.details)}` : ''}</p>
                      <div class="admin-report-controls">
                        <input type="text" class="admin-note-input" id="rptNote-${escapeHtml(r.id)}" value="${escapeHtml(r.moderator_notes || '')}" placeholder="Internal moderation notes..." />
                        <div class="admin-action-cluster">
                          <button type="button" class="btn-primary btn-xs" data-rpt-status="RESOLVED" data-rpt-id="${escapeHtml(r.id)}">Resolve</button>
                          <button type="button" class="btn-secondary btn-xs" data-rpt-status="REJECTED" data-rpt-id="${escapeHtml(r.id)}">Reject</button>
                          ${
                            p.canRemoveContent && r.target_type === 'GAME'
                              ? `<button type="button" class="btn-secondary btn-xs btn-warn-red" data-rpt-disable="${escapeHtml(r.target_ref)}" data-rpt-id="${escapeHtml(r.id)}">Disable Game &amp; Resolve</button>`
                              : ''
                          }
                          ${isOwner ? `<button type="button" class="btn-ghost btn-xs" data-rpt-delete="${escapeHtml(r.id)}">Delete</button>` : ''}
                        </div>
                      </div>
                    </div>
                  `
                  )
                  .join('')
          }
        </div>
      </section>
    `;

    document.getElementById('adminReportFilterSelect')?.addEventListener('change', (e) => {
      uiState.reportFilter = e.target.value;
      loadActiveSection();
    });

    container.querySelectorAll('[data-rpt-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const note = document.getElementById(`rptNote-${btn.dataset.rptId}`)?.value.trim() || '';
        await apiFetch(`/api/admin/reports/${btn.dataset.rptId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: btn.dataset.rptStatus, moderatorNotes: note }),
        });
        showToast(`Report updated to ${btn.dataset.rptStatus}.`);
        loadActiveSection();
      });
    });

    container.querySelectorAll('[data-rpt-disable]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slug = btn.dataset.rptDisable.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
        const picked = await openConfirmDialog({
          title: 'Remove / Disable Reported Game',
          message: `Disable game "${btn.dataset.rptDisable}" across the website and mark report resolved?`,
          proceedText: 'Disable & Resolve',
        });
        if (!picked.confirmed) return;
        const note = document.getElementById(`rptNote-${btn.dataset.rptId}`)?.value.trim() || 'Removed by moderation review';
        await apiFetch(`/api/admin/reports/${btn.dataset.rptId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'RESOLVED', moderatorNotes: note, disableGameId: slug }),
        });
        showToast('Game disabled and report resolved.');
        await onSiteStateChanged?.();
        loadActiveSection();
      });
    });

    container.querySelectorAll('[data-rpt-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const picked = await openConfirmDialog({
          title: 'Delete Report Record',
          message: 'Permanently delete this report record?',
          proceedText: 'Delete',
        });
        if (!picked.confirmed) return;
        await apiFetch(`/api/admin/reports/${btn.dataset.rptDelete}`, { method: 'DELETE' });
        showToast('Report deleted.');
        loadActiveSection();
      });
    });
  }

  // =========================================================
  // 6. ANNOUNCEMENTS SYSTEM
  // =========================================================
  async function renderAnnouncementsSection(container) {
    const data = await apiFetch('/api/admin/announcements');
    const items = data.announcements || [];
    const canPublish = adminSession.rank === 'OWNER' || adminSession.permissions.canPublishAnnouncements;

    container.innerHTML = `
      ${
        canPublish
          ? `<section class="admin-panel-card">
              <div class="admin-panel-head"><h3>Publish Live Announcement</h3><span>Displayed on the public gaming website</span></div>
              <form id="adminAnnounceForm" class="modal-form">
                <div class="form-split">
                  <div class="form-row">
                    <label for="annTitleInput">Announcement Title</label>
                    <input id="annTitleInput" type="text" required maxlength="80" placeholder="e.g. Weekend Tournament Live!" />
                  </div>
                  <div class="form-row">
                    <label for="annSeveritySelect">Badge Style</label>
                    <select id="annSeveritySelect">
                      <option value="INFO">INFO</option>
                      <option value="EVENT">EVENT</option>
                      <option value="ALERT">ALERT (Urgent)</option>
                    </select>
                  </div>
                </div>
                <div class="form-row">
                  <label for="annBodyInput">Message</label>
                  <textarea id="annBodyInput" rows="2" required maxlength="320" placeholder="Write the announcement shown to players..."></textarea>
                </div>
                <label class="dc-toggle-row">
                  <span><strong>Pin to Top</strong><small>Keep pinned above normal announcements</small></span>
                  <input id="annPinnedCheckbox" type="checkbox" checked />
                </label>
                <div class="admin-form-actions">
                  <button type="submit" class="btn-primary btn-cta-crimson">Publish Announcement</button>
                </div>
              </form>
            </section>`
          : ''
      }

      <section class="admin-panel-card">
        <div class="admin-panel-head"><h3>Published Announcements</h3><span>${items.length} total</span></div>
        <div class="admin-cards-stack">
          ${
            items.length === 0
              ? '<p class="admin-empty-hint">No announcements published yet.</p>'
              : items
                  .map(
                    (a) => `
                    <div class="admin-appeal-card">
                      <div class="admin-appeal-top">
                        <div>
                          <span class="admin-status-badge status-${escapeHtml(a.severity.toLowerCase())}">${escapeHtml(a.severity)}</span>
                          ${a.pinned ? '<span class="admin-online-pill">PINNED</span>' : ''}
                          <strong>${escapeHtml(a.title)}</strong>
                        </div>
                        <time>${formatDateTime(a.created_at)}</time>
                      </div>
                      <p class="admin-appeal-msg">${escapeHtml(a.body)}</p>
                      <div class="admin-action-cluster">
                        <small>By ${escapeHtml(a.author_username)} (${escapeHtml(a.author_rank)})</small>
                        ${
                          canPublish
                            ? `<button type="button" class="btn-secondary btn-xs" data-ann-toggle="${escapeHtml(a.id)}" data-ann-active="${a.is_active ? 'false' : 'true'}">${a.is_active ? 'Hide' : 'Show'}</button>
                               <button type="button" class="btn-primary btn-xs" data-ann-del="${escapeHtml(a.id)}">Delete</button>`
                            : ''
                        }
                      </div>
                    </div>
                  `
                  )
                  .join('')
          }
        </div>
      </section>
    `;

    document.getElementById('adminAnnounceForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: document.getElementById('annTitleInput').value.trim(),
          body: document.getElementById('annBodyInput').value.trim(),
          severity: document.getElementById('annSeveritySelect').value,
          pinned: document.getElementById('annPinnedCheckbox').checked,
        }),
      });
      showToast('Announcement published live to website.');
      await onSiteStateChanged?.();
      loadActiveSection();
    });

    container.querySelectorAll('[data-ann-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await apiFetch(`/api/admin/announcements/${btn.dataset.annToggle}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: btn.dataset.annActive === 'true' }),
        });
        await onSiteStateChanged?.();
        loadActiveSection();
      });
    });

    container.querySelectorAll('[data-ann-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await apiFetch(`/api/admin/announcements/${btn.dataset.annDel}`, { method: 'DELETE' });
        showToast('Announcement deleted.');
        await onSiteStateChanged?.();
        loadActiveSection();
      });
    });
  }

  // =========================================================
  // 7. ANALYTICS
  // =========================================================
  async function renderAnalyticsSection(container) {
    const data = await apiFetch('/api/admin/analytics');
    const daily = data.dailySeries || [];
    const totalVisits = daily.reduce((s, d) => s + (Number(d.visits) || 0), 0);
    const totalLaunches = daily.reduce((s, d) => s + (Number(d.game_launches) || 0), 0);
    const totalNewUsers = daily.reduce((s, d) => s + (Number(d.new_users) || 0), 0);
    const totalMods = daily.reduce((s, d) => s + (Number(d.moderation_actions) || 0), 0);

    container.innerHTML = `
      <div class="admin-kpi-grid">
        <div class="admin-kpi-card"><span class="kpi-label">14-Day Visits</span><strong class="kpi-value">${totalVisits}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Game Launches</span><strong class="kpi-value">${totalLaunches}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">New Signups</span><strong class="kpi-value">${totalNewUsers}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Mod Actions</span><strong class="kpi-value">${totalMods}</strong></div>
      </div>
      <div class="admin-two-col">
        <section class="admin-panel-card">
          <div class="admin-panel-head"><h3>Daily Traffic &amp; Launches Trend</h3><span>Last ${daily.length} days</span></div>
          ${buildTrafficSvg(daily)}
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head"><h3>Top Played Catalog Games</h3><span>All-time launches</span></div>
          ${buildTopGamesBars(data.topGames || [])}
        </section>
      </div>
      <div class="admin-two-col">
        <section class="admin-panel-card">
          <div class="admin-panel-head"><h3>Account Status Distribution</h3><span>Registered users</span></div>
          <div class="admin-stat-list">
            ${(data.userBreakdown || []).map((r) => `<div class="admin-stat-row"><span>${statusBadgeHtml(r.status)}</span><strong>${r.count}</strong></div>`).join('') || '<p class="admin-empty-hint">No registered users yet.</p>'}
          </div>
        </section>
        <section class="admin-panel-card">
          <div class="admin-panel-head"><h3>Ban Breakdown</h3><span>By duration type</span></div>
          <div class="admin-stat-list">
            ${(data.banBreakdown || []).map((r) => `<div class="admin-stat-row"><span>${statusBadgeHtml(r.ban_type)}</span><strong>${r.count}</strong></div>`).join('') || '<p class="admin-empty-hint">No bans issued yet.</p>'}
          </div>
        </section>
      </div>
    `;
  }

  // =========================================================
  // 8. SERVER MANAGEMENT
  // =========================================================
  async function renderServerSection(container) {
    const data = await apiFetch('/api/admin/server');
    const { server, maintenanceMode, errors } = data;
    const canToggleMaint = adminSession.rank === 'OWNER' || adminSession.permissions.canManageServer;

    container.innerHTML = `
      <div class="admin-kpi-grid">
        <div class="admin-kpi-card"><span class="kpi-label">Runtime Status</span><strong class="kpi-value kpi-status-${server.status === 'OPERATIONAL' ? 'ok' : 'warn'}">${escapeHtml(server.status)}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Uptime</span><strong class="kpi-value">${formatUptime(server.uptimeSeconds)}</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Memory RSS</span><strong class="kpi-value">${server.memoryRssMb} MB</strong></div>
        <div class="admin-kpi-card"><span class="kpi-label">Node Runtime</span><strong class="kpi-value">${escapeHtml(server.nodeVersion)}</strong></div>
      </div>

      <section class="admin-panel-card">
        <div class="admin-panel-head"><h3>Maintenance Mode Control</h3><span>Restricts non-staff access across website</span></div>
        <form id="adminMaintForm" class="modal-form">
          <label class="dc-toggle-row">
            <span>
              <strong>Enable Maintenance Mode</strong>
              <small>When enabled, players see the maintenance notice until turned off.</small>
            </span>
            <input id="adminMaintToggle" type="checkbox" ${maintenanceMode.enabled ? 'checked' : ''} ${canToggleMaint ? '' : 'disabled'} />
          </label>
          <div class="form-row">
            <label for="adminMaintMsgInput">Maintenance Message</label>
            <input id="adminMaintMsgInput" type="text" maxlength="240" value="${escapeHtml(maintenanceMode.message || '')}" ${canToggleMaint ? '' : 'disabled'} />
          </div>
          ${
            canToggleMaint
              ? `<div class="admin-form-actions"><button type="submit" class="btn-primary btn-cta-crimson">Save Maintenance State</button></div>`
              : '<p class="admin-empty-hint">Read-only view: Only the Owner or authorized staff can change maintenance settings.</p>'
          }
        </form>
      </section>

      <section class="admin-panel-card">
        <div class="admin-panel-head">
          <h3>Server Error Logs (${errors.length})</h3>
          ${adminSession.rank === 'OWNER' && errors.length > 0 ? '<button type="button" class="btn-ghost btn-xs" id="adminClearErrorsBtn">Clear Errors</button>' : ''}
        </div>
        <div class="admin-feed-list">
          ${
            errors.length === 0
              ? '<p class="admin-empty-hint">Zero runtime errors recorded.</p>'
              : errors.map((e) => `<div class="admin-feed-row"><div><code>${escapeHtml(e.route)}</code> ${escapeHtml(e.message)}</div><time>${formatDateTime(e.created_at)}</time></div>`).join('')
          }
        </div>
      </section>
    `;

    document.getElementById('adminMaintForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const enabled = document.getElementById('adminMaintToggle').checked;
      const message = document.getElementById('adminMaintMsgInput').value.trim();
      const picked = await openConfirmDialog({
        title: enabled ? 'Enable Maintenance Mode?' : 'Disable Maintenance Mode?',
        message: enabled ? 'Players will be locked out of games until maintenance is disabled.' : 'Normal player access will be restored immediately.',
        proceedText: 'Apply',
      });
      if (!picked.confirmed) return;
      await apiFetch('/api/admin/server/maintenance', {
        method: 'POST',
        body: JSON.stringify({ enabled, message }),
      });
      showToast(enabled ? 'Maintenance mode enabled.' : 'Maintenance mode disabled.');
      await onSiteStateChanged?.();
      loadActiveSection();
    });

    document.getElementById('adminClearErrorsBtn')?.addEventListener('click', async () => {
      await apiFetch('/api/admin/server/clear-errors', { method: 'POST', body: JSON.stringify({}) });
      showToast('Server error log cleared.');
      loadActiveSection();
    });
  }

  // =========================================================
  // 9. SECURITY LOGS (OWNER ONLY)
  // =========================================================
  async function renderSecurityLogsSection(container) {
    const q = new URLSearchParams();
    if (uiState.logSearch) q.set('search', uiState.logSearch);
    const data = await apiFetch(`/api/admin/logs?${q.toString()}`);
    const logs = data.logs || [];

    container.innerHTML = `
      <section class="admin-panel-card">
        <div class="admin-filter-bar">
          <input id="adminLogSearchInput" type="search" class="search-input" placeholder="Search actor, action, target, or details..." value="${escapeHtml(uiState.logSearch)}" />
          <button type="button" class="btn-secondary" id="adminLogSearchBtn">Search Logs</button>
        </div>
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details &amp; IP</th>
              </tr>
            </thead>
            <tbody>
              ${
                logs.length === 0
                  ? '<tr><td colspan="5" class="admin-empty-cell">No security log entries found.</td></tr>'
                  : logs
                      .map(
                        (l) => `
                        <tr>
                          <td><small>${formatDateTime(l.created_at)}</small></td>
                          <td>${escapeHtml(l.actor_username)} <small>(${escapeHtml(l.actor_rank)})</small></td>
                          <td><code>${escapeHtml(l.action)}</code></td>
                          <td><small>${escapeHtml(l.target_type)}: ${escapeHtml(l.target_ref)}</small></td>
                          <td><small>${escapeHtml(l.details)}${l.ip ? ` · IP ${escapeHtml(l.ip)}` : ''}</small></td>
                        </tr>
                      `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </section>
    `;

    const doLogSearch = () => {
      uiState.logSearch = document.getElementById('adminLogSearchInput')?.value.trim() || '';
      loadActiveSection();
    };
    document.getElementById('adminLogSearchBtn')?.addEventListener('click', doLogSearch);
    document.getElementById('adminLogSearchInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doLogSearch();
    });
  }

  // =========================================================
  // 10. STAFF ACTIVITY & LOGIN HISTORY
  // =========================================================
  async function renderStaffActivitySection(container) {
    const data = await apiFetch('/api/admin/staff-activity');
    const isOwner = adminSession.rank === 'OWNER';

    container.innerHTML = `
      <div class="admin-two-col">
        <section class="admin-panel-card">
          <div class="admin-panel-head"><h3>Staff Moderation Summary</h3><span>Action totals</span></div>
          <div class="admin-stat-list">
            ${(data.summaryByStaff || [])
              .map(
                (s) => `
                <div class="admin-stat-row">
                  <span>${rankBadgeHtml(s.staff_rank)} <strong>${escapeHtml(s.staff_username)}</strong></span>
                  <strong>${s.actions_count} actions · ${formatDateTime(s.last_action_at)}</strong>
                </div>
              `
              )
              .join('') || '<p class="admin-empty-hint">No staff actions recorded.</p>'}
          </div>
        </section>

        <section class="admin-panel-card">
          <div class="admin-panel-head"><h3>Staff Login History</h3><span>Last session timestamp</span></div>
          <div class="admin-stat-list">
            ${(data.logins || [])
              .map(
                (l) => `
                <div class="admin-stat-row">
                  <span>${rankBadgeHtml(l.rank)} @${escapeHtml(l.username)}</span>
                  <div>
                    <small>${formatDateTime(l.last_login_at)}</small>
                    ${isOwner && l.rank !== 'OWNER' && l.is_active ? ` <button type="button" class="btn-secondary btn-xs" data-quick-revoke="${escapeHtml(l.id)}">Revoke</button>` : ''}
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </section>
      </div>

      <section class="admin-panel-card">
        <div class="admin-panel-head"><h3>Recent Staff Actions Log</h3><span>Chronological</span></div>
        <div class="admin-feed-list">
          ${(data.activities || [])
            .map((a) => `<div class="admin-feed-row"><div>${rankBadgeHtml(a.staff_rank)} <strong>${escapeHtml(a.staff_username)}</strong> — ${escapeHtml(a.summary)}</div><time>${formatDateTime(a.created_at)}</time></div>`)
            .join('') || '<p class="admin-empty-hint">No activity recorded yet.</p>'}
        </div>
      </section>
    `;

    container.querySelectorAll('[data-quick-revoke]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await apiFetch(`/api/admin/staff/${btn.dataset.quickRevoke}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: false }),
        });
        showToast('Staff access revoked.');
        loadActiveSection();
      });
    });
  }

  // =========================================================
  // 11. GLOBAL SETTINGS (OWNER ONLY)
  // =========================================================
  async function renderGlobalSettingsSection(container) {
    const data = await apiFetch('/api/admin/settings');
    const gs = data.globalSettings;
    const games = data.games || [];

    container.innerHTML = `
      <form id="adminGlobalSettingsForm" class="admin-panel-card modal-form">
        <div class="admin-panel-head"><h3>Website Access &amp; Safety Toggles</h3><span>Owner Master Controls</span></div>
        <label class="dc-toggle-row">
          <span><strong>Allow New Account Registration</strong><small>Turn off to freeze new player signups.</small></span>
          <input id="gsRegOpen" type="checkbox" ${gs.registrationOpen ? 'checked' : ''} />
        </label>
        <label class="dc-toggle-row">
          <span><strong>Allow Guest Play</strong><small>Require account sign-in before launching games when disabled.</small></span>
          <input id="gsGuestPlay" type="checkbox" ${gs.guestPlayAllowed ? 'checked' : ''} />
        </label>
        <label class="dc-toggle-row">
          <span><strong>Enable Player Messaging &amp; Chat</strong><small>Globally toggle sending messages inside ChickenDuck Messages.</small></span>
          <input id="gsChatEnabled" type="checkbox" ${gs.chatEnabled ? 'checked' : ''} />
        </label>
        <label class="dc-toggle-row">
          <span><strong>Accept User Moderation Reports</strong><small>Allow players to submit issue/player reports.</small></span>
          <input id="gsReportsEnabled" type="checkbox" ${gs.reportsEnabled ? 'checked' : ''} />
        </label>
        <label class="dc-toggle-row">
          <span><strong>Accept Ban Appeals</strong><small>Allow banned users to submit ban appeals for review.</small></span>
          <input id="gsBanAppeals" type="checkbox" ${gs.allowBanAppeals ? 'checked' : ''} />
        </label>

        <div class="admin-panel-head" style="margin-top:12px;"><h3>Game Availability Control</h3><span>Enable or disable individual catalog games</span></div>
        <div class="admin-games-toggle-grid">
          ${games
            .map(
              (g) => `
              <label class="dc-toggle-row">
                <span><strong>${escapeHtml(g.title)}</strong><small>${g.plays} plays</small></span>
                <input type="checkbox" data-game-enabled="${escapeHtml(g.game_id)}" ${g.is_disabled ? '' : 'checked'} />
              </label>
            `
            )
            .join('')}
        </div>

        <div class="admin-form-actions">
          <button type="submit" class="btn-primary btn-cta-crimson">Save Global Settings</button>
        </div>
      </form>
    `;

    document.getElementById('adminGlobalSettingsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const gameToggles = Array.from(container.querySelectorAll('[data-game-enabled]')).map((cb) => ({
        gameId: cb.dataset.gameEnabled,
        isDisabled: !cb.checked,
      }));
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          globalSettings: {
            registrationOpen: document.getElementById('gsRegOpen').checked,
            guestPlayAllowed: document.getElementById('gsGuestPlay').checked,
            chatEnabled: document.getElementById('gsChatEnabled').checked,
            reportsEnabled: document.getElementById('gsReportsEnabled').checked,
            allowBanAppeals: document.getElementById('gsBanAppeals').checked,
          },
          gameToggles,
        }),
      });
      showToast('Global settings saved and synced live.');
      await onSiteStateChanged?.();
      loadActiveSection();
    });
  }

  // =========================================================
  // 12. ADMIN DASHBOARD CUSTOMIZATION (OWNER ONLY)
  // =========================================================
  async function renderCustomizationSection(container) {
    const data = await apiFetch('/api/admin/customization');
    const cfg = data.dashboardConfig;

    container.innerHTML = `
      <form id="adminCustomizeForm" class="admin-panel-card modal-form">
        <div class="admin-panel-head"><h3>Dashboard Widgets &amp; Layout</h3><span>Customize staff workspace presentation</span></div>
        <div class="form-row">
          <label for="custDensitySelect">Table &amp; Card Density</label>
          <select id="custDensitySelect">
            <option value="comfortable" ${cfg.layoutDensity === 'comfortable' ? 'selected' : ''}>Comfortable (Spacious)</option>
            <option value="compact" ${cfg.layoutDensity === 'compact' ? 'selected' : ''}>Compact (High Density)</option>
          </select>
        </div>
        <label class="dc-toggle-row">
          <span><strong>Show Traffic &amp; Launch Chart Widget</strong></span>
          <input id="custTraffic" type="checkbox" ${cfg.showTrafficChart ? 'checked' : ''} />
        </label>
        <label class="dc-toggle-row">
          <span><strong>Show Most Played Games Chart</strong></span>
          <input id="custTopGames" type="checkbox" ${cfg.showTopGamesChart ? 'checked' : ''} />
        </label>
        <label class="dc-toggle-row">
          <span><strong>Show Staff Activity Widget</strong></span>
          <input id="custStaffAct" type="checkbox" ${cfg.showStaffActivity ? 'checked' : ''} />
        </label>
        <label class="dc-toggle-row">
          <span><strong>Show Owner Security Audit Preview</strong></span>
          <input id="custRecentLogs" type="checkbox" ${cfg.showRecentLogs ? 'checked' : ''} />
        </label>

        <div class="admin-two-col" style="margin-top:8px;">
          <div class="admin-sub-box">
            <h4 class="admin-sub-heading">Head Admin Accessible Modules</h4>
            <label class="dc-toggle-row"><span>Analytics Tab</span><input id="haAnalytics" type="checkbox" ${cfg.rankFeatures.HEAD_ADMIN.analytics ? 'checked' : ''} /></label>
            <label class="dc-toggle-row"><span>Announcements Tab</span><input id="haAnnouncements" type="checkbox" ${cfg.rankFeatures.HEAD_ADMIN.announcements ? 'checked' : ''} /></label>
            <label class="dc-toggle-row"><span>Server Health Tab</span><input id="haServer" type="checkbox" ${cfg.rankFeatures.HEAD_ADMIN.serverHealth ? 'checked' : ''} /></label>
            <label class="dc-toggle-row"><span>Staff Activity Tab</span><input id="haStaff" type="checkbox" ${cfg.rankFeatures.HEAD_ADMIN.staffActivity ? 'checked' : ''} /></label>
          </div>
          <div class="admin-sub-box">
            <h4 class="admin-sub-heading">Regular Admin Accessible Modules</h4>
            <label class="dc-toggle-row"><span>Analytics Tab</span><input id="adAnalytics" type="checkbox" ${cfg.rankFeatures.ADMIN.analytics ? 'checked' : ''} /></label>
            <label class="dc-toggle-row"><span>Announcements Tab</span><input id="adAnnouncements" type="checkbox" ${cfg.rankFeatures.ADMIN.announcements ? 'checked' : ''} /></label>
            <label class="dc-toggle-row"><span>Server Health Tab</span><input id="adServer" type="checkbox" ${cfg.rankFeatures.ADMIN.serverHealth ? 'checked' : ''} /></label>
          </div>
        </div>

        <div class="admin-form-actions">
          <button type="submit" class="btn-primary btn-cta-crimson">Apply Dashboard Customization</button>
        </div>
      </form>
    `;

    document.getElementById('adminCustomizeForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nextCfg = {
        layoutDensity: document.getElementById('custDensitySelect').value,
        showTrafficChart: document.getElementById('custTraffic').checked,
        showTopGamesChart: document.getElementById('custTopGames').checked,
        showStaffActivity: document.getElementById('custStaffAct').checked,
        showRecentLogs: document.getElementById('custRecentLogs').checked,
        rankFeatures: {
          HEAD_ADMIN: {
            analytics: document.getElementById('haAnalytics').checked,
            announcements: document.getElementById('haAnnouncements').checked,
            serverHealth: document.getElementById('haServer').checked,
            staffActivity: document.getElementById('haStaff').checked,
          },
          ADMIN: {
            analytics: document.getElementById('adAnalytics').checked,
            announcements: document.getElementById('adAnnouncements').checked,
            serverHealth: document.getElementById('adServer').checked,
          },
        },
      };
      const res = await apiFetch('/api/admin/customization', {
        method: 'PUT',
        body: JSON.stringify({ dashboardConfig: nextCfg }),
      });
      adminSession.dashboardConfig = res.dashboardConfig;
      showToast('Dashboard customization applied.');
      renderShellLayout();
      loadActiveSection();
    });
  }

  function startSessionPolling() {
    stopSessionPolling();
    pollTimerId = window.setInterval(async () => {
      if (!isAuthenticated()) return;
      try {
        const res = await apiFetch('/api/admin/session');
        adminSession = { ...adminSession, ...res.session };
        const badgeBtn = document.getElementById('adminNotifToggleBtn');
        if (badgeBtn) {
          const unread = Number(adminSession.unreadNotifications) || 0;
          badgeBtn.innerHTML = `Alerts ${unread > 0 ? `<span class="admin-notif-count">${unread}</span>` : ''}`;
        }
      } catch {
        // Locked by 401 handler
      }
    }, 25000);
  }

  function stopSessionPolling() {
    if (pollTimerId) {
      window.clearInterval(pollTimerId);
      pollTimerId = null;
    }
  }

  async function completeAuthSuccess(res) {
    adminToken = res.token;
    adminSession = res.session;
    activeSection = 'overview';
    if (els.gateView) els.gateView.classList.add('hidden');
    if (els.unlockRankLabel) els.unlockRankLabel.textContent = `${rankLabel(adminSession.rank)} CLEARANCE VERIFIED`;
    if (els.unlockBurst) els.unlockBurst.classList.remove('hidden');

    await new Promise((r) => window.setTimeout(r, 680));
    if (els.unlockBurst) els.unlockBurst.classList.add('hidden');
    if (els.workspaceSlot) els.workspaceSlot.classList.remove('hidden');

    renderShellLayout();
    startSessionPolling();
    await loadActiveSection();
    await onSiteStateChanged?.();
  }

  async function restoreSession() {
    try {
      const res = await fetch('/api/admin/session/status', {
        credentials: 'same-origin',
        headers: {
          'X-Requested-With': 'ChickenDuck',
          ...getAuthHeaders(),
        },
        cache: 'no-store',
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => ({}));
      if (data?.authenticated && data.session) {
        adminToken = typeof data.token === 'string' ? data.token : null;
        adminSession = data.session;
        startSessionPolling();
        return true;
      }
      adminToken = null;
      adminSession = null;
      return false;
    } catch {
      return false;
    }
  }

  async function signOut() {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ChickenDuck',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({}),
      });
    } catch {
      // Ignore network errors during logout
    }
    mobileNavOpen = false;
    notifOpen = false;
    handleLockedSession('');
    await onSiteStateChanged?.();
  }

  function openPortal() {
    isOpen = true;
    els.overlay?.classList.remove('hidden');
    if (isAuthenticated()) {
      els.gateView?.classList.add('hidden');
      els.workspaceSlot?.classList.remove('hidden');
      renderShellLayout();
      loadActiveSection();
    } else {
      handleLockedSession('');
      setAuthTab('owner');
    }
  }

  function closePortal() {
    isOpen = false;
    mobileNavOpen = false;
    notifOpen = false;
    els.overlay?.classList.add('hidden');
  }

  function bindEvents() {
    els.closePortalBtn?.addEventListener('click', closePortal);
    els.authTabOwner?.addEventListener('click', () => setAuthTab('owner'));
    els.authTabStaff?.addEventListener('click', () => setAuthTab('staff'));

    document.addEventListener('click', (e) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (notifOpen) {
        const drawer = document.getElementById('adminNotifDrawer');
        const toggleBtn = document.getElementById('adminNotifToggleBtn');
        if (drawer && !drawer.contains(target) && !toggleBtn?.contains(target)) {
          notifOpen = false;
          drawer.classList.add('hidden');
        }
      }
      if (mobileNavOpen) {
        const sidebar = document.getElementById('adminSidebar');
        const toggleBtn = document.getElementById('adminMobileNavToggleBtn');
        if (sidebar && !sidebar.contains(target) && !toggleBtn?.contains(target)) {
          mobileNavOpen = false;
          els.workspaceSlot?.classList.remove('is-mobile-nav-open');
        }
      }
    });

    els.toggleOwnerCodeBtn?.addEventListener('click', () => {
      if (!els.ownerCodeInput) return;
      const show = els.ownerCodeInput.type === 'password';
      els.ownerCodeInput.type = show ? 'text' : 'password';
      els.toggleOwnerCodeBtn.textContent = show ? 'Hide' : 'Show';
      els.toggleOwnerCodeBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });

    els.toggleStaffPasswordBtn?.addEventListener('click', () => {
      if (!els.staffPasswordInput) return;
      const show = els.staffPasswordInput.type === 'password';
      els.staffPasswordInput.type = show ? 'text' : 'password';
      els.toggleStaffPasswordBtn.textContent = show ? 'Hide' : 'Show';
      els.toggleStaffPasswordBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });

    els.ownerLoginForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.ownerGateError?.classList.add('hidden');
      els.ownerLoginSubmitBtn.disabled = true;
      els.ownerLoginSubmitBtn.textContent = 'Verifying...';
      try {
        const code = els.ownerCodeInput.value;
        const res = await apiFetch('/api/admin/login/owner', {
          method: 'POST',
          body: JSON.stringify({ code }),
        });
        els.ownerCodeInput.value = '';
        await completeAuthSuccess(res);
      } catch (err) {
        triggerGateError(els.ownerGateError, els.ownerCodeFieldWrap, err.message);
      } finally {
        els.ownerLoginSubmitBtn.disabled = false;
        els.ownerLoginSubmitBtn.textContent = 'Authenticate Owner';
      }
    });

    els.staffLoginForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.staffGateError?.classList.add('hidden');
      els.staffLoginSubmitBtn.disabled = true;
      els.staffLoginSubmitBtn.textContent = 'Verifying...';
      try {
        const username = els.staffUsernameInput.value.trim();
        const password = els.staffPasswordInput.value;
        const res = await apiFetch('/api/admin/login/staff', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        els.staffPasswordInput.value = '';
        await completeAuthSuccess(res);
      } catch (err) {
        triggerGateError(els.staffGateError, els.staffLoginForm, err.message);
      } finally {
        els.staffLoginSubmitBtn.disabled = false;
        els.staffLoginSubmitBtn.textContent = 'Authenticate Staff';
      }
    });
  }

  bindEvents();

  return {
    openPortal,
    closePortal,
    restoreSession,
    isOpen: () => isOpen,
    isAuthenticated,
    getAuthHeaders,
    handleEscape: () => {
      if (!els.confirmModal?.classList.contains('hidden')) {
        els.confirmCancelBtn?.click();
        return true;
      }
      if (notifOpen) {
        notifOpen = false;
        document.getElementById('adminNotifDrawer')?.classList.add('hidden');
        return true;
      }
      if (mobileNavOpen) {
        mobileNavOpen = false;
        els.workspaceSlot?.classList.remove('is-mobile-nav-open');
        return true;
      }
      if (isOpen) {
        closePortal();
        return true;
      }
      return false;
    },
  };
}
