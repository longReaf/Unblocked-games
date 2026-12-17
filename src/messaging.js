export const STORAGE_DISCORD = 'arcadedeck_discord_v1';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '🎮', '👀', '👏', '😮', '✅', '🚀', '😎', '🤝'];

function makeGroupSvg(bg, fg, label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${bg}"/><text x="32" y="42" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="28" fill="${fg}">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function createDiscordModule(deps) {
  const {
    defaultAvatar,
    getAccounts,
    saveAccounts,
    ensureAccountShape,
    getCurrentUser,
    getAllGames,
    compressImage,
    escapeHtml,
    openAuthModal,
    openProfileModal,
    launchGame,
    logoutAccount,
    syncAccountUI,
  } = deps;

  const dcState = {
    isOpen: false,
    mode: 'dm', // 'dm' | 'group'
    activeContextId: null,
    activeGroupId: null,
    activeChannelId: null,
    showMembers: true,
    showPinned: false,
    replyToId: null,
    editingMessageId: null,
    pendingAttachmentImage: null,
    pendingSharedGameId: null,
    newGroupPfp: defaultAvatar,
    editGroupPfp: defaultAvatar,
    settingsAvatar: defaultAvatar,
    dmFilter: '',
    messageSearch: '',
    activeSettingsTab: 'account',
    reactingToMessageId: null,
  };

  const dom = {
    discordModal: document.getElementById('discordModal'),
    dcAppShell: document.getElementById('dcAppShell'),
    dcDmHomeBtn: document.getElementById('dcDmHomeBtn'),
    dcServerList: document.getElementById('dcServerList'),
    dcAddServerBtn: document.getElementById('dcAddServerBtn'),
    dcSidebarTitle: document.getElementById('dcSidebarTitle'),
    dcGroupSettingsBtn: document.getElementById('dcGroupSettingsBtn'),
    dcDmSidebarSection: document.getElementById('dcDmSidebarSection'),
    dcChannelSidebarSection: document.getElementById('dcChannelSidebarSection'),
    dcDmFilterInput: document.getElementById('dcDmFilterInput'),
    dcNewGroupDmBtn: document.getElementById('dcNewGroupDmBtn'),
    dcDmList: document.getElementById('dcDmList'),
    dcGroupTopicText: document.getElementById('dcGroupTopicText'),
    dcCreateChannelBtn: document.getElementById('dcCreateChannelBtn'),
    dcChannelList: document.getElementById('dcChannelList'),
    dcUserBarIdentity: document.getElementById('dcUserBarIdentity'),
    dcUserBarAvatar: document.getElementById('dcUserBarAvatar'),
    dcUserBarStatusDot: document.getElementById('dcUserBarStatusDot'),
    dcUserBarName: document.getElementById('dcUserBarName'),
    dcUserBarSub: document.getElementById('dcUserBarSub'),
    dcUserSettingsBtn: document.getElementById('dcUserSettingsBtn'),
    dcMobileSidebarBtn: document.getElementById('dcMobileSidebarBtn'),
    dcChatHeaderPrefix: document.getElementById('dcChatHeaderPrefix'),
    dcChatHeaderAvatar: document.getElementById('dcChatHeaderAvatar'),
    dcChatHeaderTitle: document.getElementById('dcChatHeaderTitle'),
    dcChatHeaderTopic: document.getElementById('dcChatHeaderTopic'),
    dcPinnedBtn: document.getElementById('dcPinnedBtn'),
    dcMemberListToggleBtn: document.getElementById('dcMemberListToggleBtn'),
    dcMessageSearchInput: document.getElementById('dcMessageSearchInput'),
    dcCloseWorkspaceBtn: document.getElementById('dcCloseWorkspaceBtn'),
    dcPinnedDrawer: document.getElementById('dcPinnedDrawer'),
    dcClosePinnedBtn: document.getElementById('dcClosePinnedBtn'),
    dcPinnedList: document.getElementById('dcPinnedList'),
    dcMessagesScroll: document.getElementById('dcMessagesScroll'),
    dcChannelWelcome: document.getElementById('dcChannelWelcome'),
    dcMessageList: document.getElementById('dcMessageList'),
    dcReplyBar: document.getElementById('dcReplyBar'),
    dcReplyTargetText: document.getElementById('dcReplyTargetText'),
    dcCancelReplyBtn: document.getElementById('dcCancelReplyBtn'),
    dcPendingAttachmentBar: document.getElementById('dcPendingAttachmentBar'),
    dcPendingAttachmentLabel: document.getElementById('dcPendingAttachmentLabel'),
    dcRemoveAttachmentBtn: document.getElementById('dcRemoveAttachmentBtn'),
    dcEmojiPicker: document.getElementById('dcEmojiPicker'),
    dcAttachPopover: document.getElementById('dcAttachPopover'),
    dcImageUploadInput: document.getElementById('dcImageUploadInput'),
    dcGameShareList: document.getElementById('dcGameShareList'),
    dcComposerForm: document.getElementById('dcComposerForm'),
    dcAttachBtn: document.getElementById('dcAttachBtn'),
    dcMessageInput: document.getElementById('dcMessageInput'),
    dcEmojiBtn: document.getElementById('dcEmojiBtn'),
    dcSendBtn: document.getElementById('dcSendBtn'),
    dcMembersSidebar: document.getElementById('dcMembersSidebar'),
    dcGroupCreateModal: document.getElementById('dcGroupCreateModal'),
    dcCloseGroupCreateBtn: document.getElementById('dcCloseGroupCreateBtn'),
    dcGroupModeCreateBtn: document.getElementById('dcGroupModeCreateBtn'),
    dcGroupModeJoinBtn: document.getElementById('dcGroupModeJoinBtn'),
    dcGroupCreateForm: document.getElementById('dcGroupCreateForm'),
    dcGroupJoinForm: document.getElementById('dcGroupJoinForm'),
    dcNewGroupPfpPreview: document.getElementById('dcNewGroupPfpPreview'),
    dcNewGroupPfpInput: document.getElementById('dcNewGroupPfpInput'),
    dcNewGroupPfpPresets: document.getElementById('dcNewGroupPfpPresets'),
    dcNewGroupNameInput: document.getElementById('dcNewGroupNameInput'),
    dcNewGroupKindSelect: document.getElementById('dcNewGroupKindSelect'),
    dcNewGroupTopicInput: document.getElementById('dcNewGroupTopicInput'),
    dcGroupFriendsChecklist: document.getElementById('dcGroupFriendsChecklist'),
    dcGroupCreateError: document.getElementById('dcGroupCreateError'),
    dcCancelGroupCreateBtn: document.getElementById('dcCancelGroupCreateBtn'),
    dcJoinInviteCodeInput: document.getElementById('dcJoinInviteCodeInput'),
    dcGroupJoinError: document.getElementById('dcGroupJoinError'),
    dcCancelGroupJoinBtn: document.getElementById('dcCancelGroupJoinBtn'),
    dcGroupSettingsModal: document.getElementById('dcGroupSettingsModal'),
    dcCloseGroupSettingsBtn: document.getElementById('dcCloseGroupSettingsBtn'),
    dcGroupSettingsForm: document.getElementById('dcGroupSettingsForm'),
    dcEditGroupPfpPreview: document.getElementById('dcEditGroupPfpPreview'),
    dcEditGroupPfpInput: document.getElementById('dcEditGroupPfpInput'),
    dcResetGroupPfpBtn: document.getElementById('dcResetGroupPfpBtn'),
    dcEditGroupPfpPresets: document.getElementById('dcEditGroupPfpPresets'),
    dcEditGroupNameInput: document.getElementById('dcEditGroupNameInput'),
    dcGroupInviteCodeReadonly: document.getElementById('dcGroupInviteCodeReadonly'),
    dcCopyInviteCodeBtn: document.getElementById('dcCopyInviteCodeBtn'),
    dcEditGroupTopicInput: document.getElementById('dcEditGroupTopicInput'),
    dcManageChannelsSection: document.getElementById('dcManageChannelsSection'),
    dcAddChannelInput: document.getElementById('dcAddChannelInput'),
    dcAddChannelSettingsBtn: document.getElementById('dcAddChannelSettingsBtn'),
    dcSettingsChannelsList: document.getElementById('dcSettingsChannelsList'),
    dcSettingsInviteFriendsList: document.getElementById('dcSettingsInviteFriendsList'),
    dcGroupSettingsError: document.getElementById('dcGroupSettingsError'),
    dcGroupSettingsSuccess: document.getElementById('dcGroupSettingsSuccess'),
    dcLeaveOrDeleteGroupBtn: document.getElementById('dcLeaveOrDeleteGroupBtn'),
    dcUserSettingsModal: document.getElementById('dcUserSettingsModal'),
    dcSettingsTabs: Array.from(document.querySelectorAll('.dc-settings-tab[data-settings-tab]')),
    dcSettingsLogoutBtn: document.getElementById('dcSettingsLogoutBtn'),
    dcUserSettingsHeading: document.getElementById('dcUserSettingsHeading'),
    dcCloseUserSettingsBtn: document.getElementById('dcCloseUserSettingsBtn'),
    dcSettingsForm: document.getElementById('dcSettingsForm'),
    dcSettingsTabAccount: document.getElementById('dcSettingsTabAccount'),
    dcSettingsTabAppearance: document.getElementById('dcSettingsTabAppearance'),
    dcSettingsTabPrivacy: document.getElementById('dcSettingsTabPrivacy'),
    dcSettingsAvatarPreview: document.getElementById('dcSettingsAvatarPreview'),
    dcSettingsAvatarInput: document.getElementById('dcSettingsAvatarInput'),
    dcSettingsDisplayName: document.getElementById('dcSettingsDisplayName'),
    dcSettingsStatusSelect: document.getElementById('dcSettingsStatusSelect'),
    dcSettingsCustomStatus: document.getElementById('dcSettingsCustomStatus'),
    dcSettingsBio: document.getElementById('dcSettingsBio'),
    dcSettingsDensitySelect: document.getElementById('dcSettingsDensitySelect'),
    dcSettingsFontSizeSelect: document.getElementById('dcSettingsFontSizeSelect'),
    dcSettingsTimeFormatSelect: document.getElementById('dcSettingsTimeFormatSelect'),
    dcSettingsEnterSend: document.getElementById('dcSettingsEnterSend'),
    dcSettingsAllowGroupDms: document.getElementById('dcSettingsAllowGroupDms'),
    dcSettingsShowUnread: document.getElementById('dcSettingsShowUnread'),
    dcSettingsError: document.getElementById('dcSettingsError'),
    dcSettingsSuccess: document.getElementById('dcSettingsSuccess'),
    dcSettingsCancelBtn: document.getElementById('dcSettingsCancelBtn'),
  };

  function readStore() {
    try {
      const raw = localStorage.getItem(STORAGE_DISCORD);
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        groups: Array.isArray(parsed?.groups) ? parsed.groups : [],
        messagesByContext: parsed?.messagesByContext && typeof parsed.messagesByContext === 'object' ? parsed.messagesByContext : {},
        readCursors: parsed?.readCursors && typeof parsed.readCursors === 'object' ? parsed.readCursors : {},
      };
    } catch {
      return { groups: [], messagesByContext: {}, readCursors: {} };
    }
  }

  function saveStore(store) {
    try {
      localStorage.setItem(STORAGE_DISCORD, JSON.stringify(store));
    } catch {
      // Ignore storage quota errors
    }
  }

  function getPrefs(account) {
    const p = account?.discordPrefs && typeof account.discordPrefs === 'object' ? account.discordPrefs : {};
    return {
      density: p.density === 'compact' ? 'compact' : 'cozy',
      fontSize: ['14', '15', '16'].includes(String(p.fontSize)) ? String(p.fontSize) : '15',
      timeFormat: p.timeFormat === '24h' ? '24h' : '12h',
      enterToSend: p.enterToSend !== false,
      allowGroupDms: p.allowGroupDms !== false,
      showUnread: p.showUnread !== false,
    };
  }

  function getStatusLabel(status) {
    if (status === 'idle') return 'Idle';
    if (status === 'dnd') return 'Do Not Disturb';
    if (status === 'invisible') return 'Invisible';
    return 'Online';
  }

  function getAccountInfo(key) {
    const accounts = getAccounts();
    const raw = accounts[key];
    if (!raw) return null;
    const acc = ensureAccountShape(raw, key);
    return {
      ...acc,
      key,
      status: ['online', 'idle', 'dnd', 'invisible'].includes(raw.status) ? raw.status : 'online',
      customStatus: typeof raw.customStatus === 'string' ? raw.customStatus : '',
      discordPrefs: getPrefs(raw),
    };
  }

  function getMe() {
    const u = getCurrentUser();
    if (!u) return null;
    return getAccountInfo(u.toLowerCase());
  }

  function getDmContextId(keyA, keyB) {
    return `dm:${[keyA, keyB].sort().join('|')}`;
  }

  function getGroupChannelContextId(groupId, channelId) {
    return `ch:${groupId}:${channelId}`;
  }

  function markContextRead(store, userKey, contextId) {
    if (!userKey || !contextId) return;
    if (!store.readCursors[userKey]) store.readCursors[userKey] = {};
    store.readCursors[userKey][contextId] = Date.now();
    saveStore(store);
  }

  function getUnreadCount(store, me, contextId) {
    if (!me || !me.discordPrefs.showUnread || !contextId) return 0;
    const msgs = store.messagesByContext[contextId] || [];
    const lastRead = store.readCursors?.[me.key]?.[contextId] || 0;
    return msgs.filter((m) => m.authorKey !== me.key && m.createdAt > lastRead).length;
  }

  function getGroupUnreadCount(store, me, group) {
    if (!me || !me.discordPrefs.showUnread || !group) return 0;
    let total = 0;
    for (const ch of group.channels || []) {
      total += getUnreadCount(store, me, getGroupChannelContextId(group.id, ch.id));
    }
    return total;
  }

  function getAllDmPartners(store, me) {
    const partnerKeys = new Set(me.friends);
    const groupContacts = new Set();
    for (const g of store.groups) {
      if (Array.isArray(g.members) && g.members.includes(me.key)) {
        for (const m of g.members) {
          if (m !== me.key) groupContacts.add(m);
        }
      }
    }
    for (const k of groupContacts) {
      const info = getAccountInfo(k);
      if (info && info.discordPrefs.allowGroupDms) {
        partnerKeys.add(k);
      }
    }
    for (const ctxId of Object.keys(store.messagesByContext)) {
      if (ctxId.startsWith('dm:')) {
        const parts = ctxId.slice(3).split('|');
        if (parts.includes(me.key) && (store.messagesByContext[ctxId] || []).length > 0) {
          const other = parts[0] === me.key ? parts[1] : parts[0];
          if (other) partnerKeys.add(other);
        }
      }
    }
    return Array.from(partnerKeys)
      .map((k) => getAccountInfo(k))
      .filter(Boolean);
  }

  function getUserGroups(store, me) {
    return store.groups.filter((g) => Array.isArray(g.members) && g.members.includes(me.key));
  }

  function formatTime(ts, formatMode) {
    const d = new Date(ts);
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: formatMode !== '24h',
    });
  }

  function formatFullTimestamp(ts, formatMode) {
    const d = new Date(ts);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const timeStr = formatTime(ts, formatMode);
    if (sameDay) return `Today at ${timeStr}`;
    return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} ${timeStr}`;
  }

  function formatDateDivider(ts) {
    return new Date(ts).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }

  function getGroupPfpPresets(name) {
    const letter = (name || 'G').trim().charAt(0).toUpperCase() || 'G';
    return [
      { label: 'ChickenDuck', src: defaultAvatar },
      { label: 'Amber', src: makeGroupSvg('#f59e0b', '#0f1419', letter) },
      { label: 'Blue', src: makeGroupSvg('#2563eb', '#ffffff', letter) },
      { label: 'Emerald', src: makeGroupSvg('#059669', '#ffffff', letter) },
      { label: 'Rose', src: makeGroupSvg('#e11d48', '#ffffff', letter) },
      { label: 'Violet', src: makeGroupSvg('#7c3aed', '#ffffff', letter) },
    ];
  }

  function renderPfpPresetRow(containerEl, currentSrc, name, onPick) {
    containerEl.innerHTML = '';
    for (const preset of getGroupPfpPresets(name)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `avatar-preset-btn${currentSrc === preset.src ? ' is-selected' : ''}`;
      btn.setAttribute('aria-label', `Select ${preset.label} picture`);
      const img = document.createElement('img');
      img.src = preset.src;
      img.alt = '';
      btn.appendChild(img);
      btn.addEventListener('click', () => onPick(preset.src));
      containerEl.appendChild(btn);
    }
  }

  function compressChatImage(file, maxSize = 640) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            reject(new Error('Canvas unavailable'));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL('image/jpeg', 0.84));
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Invalid image'));
      };
      img.src = url;
    });
  }

  function applyAppearancePrefs(me) {
    const prefs = me.discordPrefs;
    dom.dcAppShell.classList.toggle('is-compact', prefs.density === 'compact');
    dom.dcAppShell.style.setProperty('--dc-font-size', `${prefs.fontSize}px`);
    dom.dcAppShell.classList.toggle('no-members', !dcState.showMembers);
    dom.dcMemberListToggleBtn.classList.toggle('is-active', dcState.showMembers);
    dom.dcPinnedBtn.classList.toggle('is-active', dcState.showPinned);
  }

  function ensureActiveSelection(store, me) {
    const userGroups = getUserGroups(store, me);
    const serverGroups = userGroups.filter((g) => g.kind !== 'groupdm');
    const groupDms = userGroups.filter((g) => g.kind === 'groupdm');
    const dmPartners = getAllDmPartners(store, me);

    if (dcState.mode === 'group') {
      const activeGroup = serverGroups.find((g) => g.id === dcState.activeGroupId);
      if (activeGroup) {
        const ch = (activeGroup.channels || []).find((c) => c.id === dcState.activeChannelId) || activeGroup.channels?.[0];
        if (ch) {
          dcState.activeChannelId = ch.id;
          dcState.activeContextId = getGroupChannelContextId(activeGroup.id, ch.id);
          return;
        }
      }
      dcState.mode = 'dm';
      dcState.activeGroupId = null;
      dcState.activeChannelId = null;
    }

    if (dcState.activeContextId) {
      if (dcState.activeContextId.startsWith('dm:')) {
        const parts = dcState.activeContextId.slice(3).split('|');
        const otherKey = parts[0] === me.key ? parts[1] : parts[0];
        if (dmPartners.some((p) => p.key === otherKey)) return;
      } else if (dcState.activeContextId.startsWith('ch:')) {
        const gid = dcState.activeContextId.split(':')[1];
        if (groupDms.some((g) => g.id === gid)) return;
      }
    }

    if (dmPartners.length > 0) {
      dcState.activeContextId = getDmContextId(me.key, dmPartners[0].key);
    } else if (groupDms.length > 0 && groupDms[0].channels?.[0]) {
      dcState.activeContextId = getGroupChannelContextId(groupDms[0].id, groupDms[0].channels[0].id);
    } else {
      dcState.activeContextId = null;
    }
  }

  function renderServerRail(store, me) {
    const userGroups = getUserGroups(store, me);
    const serverGroups = userGroups.filter((g) => g.kind !== 'groupdm');

    dom.dcDmHomeBtn.classList.toggle('is-active', dcState.mode === 'dm');
    dom.dcServerList.innerHTML = '';

    for (const group of serverGroups) {
      const wrap = document.createElement('div');
      const isActive = dcState.mode === 'group' && dcState.activeGroupId === group.id;
      wrap.className = `dc-rail-item${isActive ? ' is-active' : ''}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dc-rail-btn${isActive ? ' is-active' : ''}`;
      btn.title = group.name;
      btn.setAttribute('aria-label', group.name);

      const img = document.createElement('img');
      img.src = group.pfp || defaultAvatar;
      img.alt = group.name;
      img.setAttribute('referrerpolicy', 'no-referrer');
      btn.appendChild(img);

      btn.addEventListener('click', () => {
        dcState.mode = 'group';
        dcState.activeGroupId = group.id;
        dcState.activeChannelId = group.channels?.[0]?.id || null;
        dcState.activeContextId = dcState.activeChannelId ? getGroupChannelContextId(group.id, dcState.activeChannelId) : null;
        dcState.replyToId = null;
        dcState.showPinned = false;
        dcState.messageSearch = '';
        dom.dcMessageSearchInput.value = '';
        dom.dcAppShell.classList.remove('mobile-sidebar-open');
        renderAll();
      });

      wrap.appendChild(btn);

      const unread = getGroupUnreadCount(store, me, group);
      if (unread > 0 && !isActive) {
        const pip = document.createElement('span');
        pip.className = 'dc-unread-pip';
        pip.textContent = unread > 99 ? '99+' : String(unread);
        wrap.appendChild(pip);
      }

      dom.dcServerList.appendChild(wrap);
    }
  }

  function renderSidebar(store, me) {
    dom.dcUserBarAvatar.src = me.avatar;
    dom.dcUserBarStatusDot.className = `dc-status-dot status-${me.status}`;
    dom.dcUserBarName.textContent = me.displayName;
    dom.dcUserBarSub.textContent = me.customStatus || getStatusLabel(me.status);

    const userGroups = getUserGroups(store, me);
    const serverGroups = userGroups.filter((g) => g.kind !== 'groupdm');
    const groupDms = userGroups.filter((g) => g.kind === 'groupdm');

    if (dcState.mode === 'group') {
      const group = serverGroups.find((g) => g.id === dcState.activeGroupId);
      if (!group) return;
      dom.dcSidebarTitle.textContent = group.name;
      dom.dcGroupSettingsBtn.classList.remove('hidden');
      dom.dcDmSidebarSection.classList.add('hidden');
      dom.dcChannelSidebarSection.classList.remove('hidden');

      if (group.topic) {
        dom.dcGroupTopicText.textContent = group.topic;
        dom.dcGroupTopicText.classList.remove('hidden');
      } else {
        dom.dcGroupTopicText.classList.add('hidden');
      }

      dom.dcChannelList.innerHTML = '';
      for (const ch of group.channels || []) {
        const ctxId = getGroupChannelContextId(group.id, ch.id);
        const isActive = dcState.activeContextId === ctxId;
        const unread = isActive ? 0 : getUnreadCount(store, me, ctxId);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `dc-nav-item${isActive ? ' is-active' : ''}${unread > 0 ? ' has-unread' : ''}`;

        const main = document.createElement('span');
        main.className = 'dc-nav-item-main';
        const hash = document.createElement('span');
        hash.className = 'dc-channel-hash';
        hash.textContent = '#';
        const label = document.createElement('span');
        label.className = 'dc-nav-item-label';
        label.textContent = ch.name;
        main.appendChild(hash);
        main.appendChild(label);
        btn.appendChild(main);

        if (unread > 0) {
          const count = document.createElement('span');
          count.className = 'dc-unread-count';
          count.textContent = String(unread);
          btn.appendChild(count);
        }

        btn.addEventListener('click', () => {
          dcState.activeChannelId = ch.id;
          dcState.activeContextId = ctxId;
          dcState.replyToId = null;
          dcState.showPinned = false;
          dom.dcAppShell.classList.remove('mobile-sidebar-open');
          renderAll();
        });

        dom.dcChannelList.appendChild(btn);
      }
      return;
    }

    dom.dcSidebarTitle.textContent = 'Direct Messages';
    dom.dcGroupSettingsBtn.classList.add('hidden');
    dom.dcChannelSidebarSection.classList.add('hidden');
    dom.dcDmSidebarSection.classList.remove('hidden');
    dom.dcDmList.innerHTML = '';

    const query = dcState.dmFilter.trim().toLowerCase();
    const partners = getAllDmPartners(store, me).filter((p) => {
      if (!query) return true;
      return p.displayName.toLowerCase().includes(query) || p.username.toLowerCase().includes(query);
    });
    const filteredGroupDms = groupDms.filter((g) => !query || g.name.toLowerCase().includes(query));

    for (const g of filteredGroupDms) {
      const chId = g.channels?.[0]?.id || 'main';
      const ctxId = getGroupChannelContextId(g.id, chId);
      const isActive = dcState.activeContextId === ctxId;
      const unread = isActive ? 0 : getUnreadCount(store, me, ctxId);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dc-nav-item${isActive ? ' is-active' : ''}${unread > 0 ? ' has-unread' : ''}`;

      const main = document.createElement('span');
      main.className = 'dc-nav-item-main';
      const img = document.createElement('img');
      img.className = 'dc-avatar-sm';
      img.src = g.pfp || defaultAvatar;
      img.alt = '';
      const textWrap = document.createElement('span');
      textWrap.className = 'dc-nav-item-text';
      const label = document.createElement('span');
      label.className = 'dc-nav-item-label';
      label.textContent = g.name;
      const sub = document.createElement('span');
      sub.className = 'dc-nav-item-sub';
      sub.textContent = `${(g.members || []).length} members · Group DM`;
      textWrap.appendChild(label);
      textWrap.appendChild(sub);
      main.appendChild(img);
      main.appendChild(textWrap);
      btn.appendChild(main);

      if (unread > 0) {
        const count = document.createElement('span');
        count.className = 'dc-unread-count';
        count.textContent = String(unread);
        btn.appendChild(count);
      }

      btn.addEventListener('click', () => {
        dcState.activeContextId = ctxId;
        dcState.activeGroupId = g.id;
        dcState.replyToId = null;
        dcState.showPinned = false;
        dom.dcAppShell.classList.remove('mobile-sidebar-open');
        renderAll();
      });

      dom.dcDmList.appendChild(btn);
    }

    for (const partner of partners) {
      const ctxId = getDmContextId(me.key, partner.key);
      const isActive = dcState.activeContextId === ctxId;
      const unread = isActive ? 0 : getUnreadCount(store, me, ctxId);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dc-nav-item${isActive ? ' is-active' : ''}${unread > 0 ? ' has-unread' : ''}`;

      const main = document.createElement('span');
      main.className = 'dc-nav-item-main';

      const avatarWrap = document.createElement('span');
      avatarWrap.className = 'dc-avatar-wrap';
      const img = document.createElement('img');
      img.className = 'dc-avatar-sm';
      img.src = partner.avatar;
      img.alt = '';
      const dot = document.createElement('span');
      dot.className = `dc-status-dot status-${partner.status}`;
      avatarWrap.appendChild(img);
      avatarWrap.appendChild(dot);

      const textWrap = document.createElement('span');
      textWrap.className = 'dc-nav-item-text';
      const label = document.createElement('span');
      label.className = 'dc-nav-item-label';
      label.textContent = partner.displayName;
      const sub = document.createElement('span');
      sub.className = 'dc-nav-item-sub';
      sub.textContent = partner.customStatus || `@${partner.username}`;
      textWrap.appendChild(label);
      textWrap.appendChild(sub);

      main.appendChild(avatarWrap);
      main.appendChild(textWrap);
      btn.appendChild(main);

      if (unread > 0) {
        const count = document.createElement('span');
        count.className = 'dc-unread-count';
        count.textContent = String(unread);
        btn.appendChild(count);
      }

      btn.addEventListener('click', () => {
        dcState.activeContextId = ctxId;
        dcState.activeGroupId = null;
        dcState.replyToId = null;
        dcState.showPinned = false;
        dom.dcAppShell.classList.remove('mobile-sidebar-open');
        renderAll();
      });

      dom.dcDmList.appendChild(btn);
    }

    if (!partners.length && !filteredGroupDms.length) {
      const empty = document.createElement('p');
      empty.className = 'request-empty';
      empty.style.padding = '8px 10px';
      empty.textContent = query ? 'No matching conversations.' : 'Add friends or create a group to start chatting.';
      dom.dcDmList.appendChild(empty);
    }
  }

  function getActiveContextMeta(store, me) {
    if (!dcState.activeContextId) return null;
    if (dcState.activeContextId.startsWith('dm:')) {
      const parts = dcState.activeContextId.slice(3).split('|');
      const partnerKey = parts[0] === me.key ? parts[1] : parts[0];
      const partner = getAccountInfo(partnerKey);
      if (!partner) return null;
      return {
        kind: 'dm',
        contextId: dcState.activeContextId,
        partner,
        title: partner.displayName,
        topic: `@${partner.username} · ${getStatusLabel(partner.status)}`,
        avatar: partner.avatar,
      };
    }

    if (dcState.activeContextId.startsWith('ch:')) {
      const [, groupId, channelId] = dcState.activeContextId.split(':');
      const group = store.groups.find((g) => g.id === groupId);
      if (!group) return null;
      const channel = (group.channels || []).find((c) => c.id === channelId) || group.channels?.[0];
      return {
        kind: group.kind === 'groupdm' ? 'groupdm' : 'channel',
        contextId: dcState.activeContextId,
        group,
        channel,
        title: group.kind === 'groupdm' ? group.name : channel?.name || 'general',
        topic: group.kind === 'groupdm' ? `${(group.members || []).length} members` : group.topic || '',
        avatar: group.pfp || defaultAvatar,
      };
    }
    return null;
  }

  function renderChatArea(store, me) {
    const meta = getActiveContextMeta(store, me);
    if (!meta) {
      dom.dcChatHeaderPrefix.textContent = '@';
      dom.dcChatHeaderPrefix.classList.remove('hidden');
      dom.dcChatHeaderAvatar.classList.add('hidden');
      dom.dcChatHeaderTitle.textContent = 'Direct Messages';
      dom.dcChatHeaderTopic.classList.add('hidden');
      dom.dcGroupSettingsBtn.classList.add('hidden');
      dom.dcMessageInput.disabled = true;
      dom.dcSendBtn.disabled = true;
      dom.dcMessageInput.placeholder = 'Add a friend or create a group (+) to start messaging...';

      dom.dcChannelWelcome.innerHTML = `
        <h3>Welcome to ChickenDuck Messages</h3>
        <p>Add friends from your profile or click <strong>+</strong> on the left rail to create a Group with its own picture and channels.</p>
        <div class="utility-actions">
          <button type="button" class="btn-primary" id="dcEmptyAddGroupBtn">Create a Group</button>
          <button type="button" class="btn-secondary" id="dcEmptyFriendsBtn">Open Friends</button>
        </div>
      `;
      document.getElementById('dcEmptyAddGroupBtn')?.addEventListener('click', () => openGroupCreateModal('create'));
      document.getElementById('dcEmptyFriendsBtn')?.addEventListener('click', () => openProfileModal('friends'));
      dom.dcMessageList.innerHTML = '';
      dom.dcPinnedDrawer.classList.add('hidden');
      return;
    }

    dom.dcMessageInput.disabled = false;
    dom.dcSendBtn.disabled = false;
    markContextRead(store, me.key, meta.contextId);

    if (meta.kind === 'channel') {
      dom.dcChatHeaderPrefix.textContent = '#';
      dom.dcChatHeaderPrefix.classList.remove('hidden');
      dom.dcChatHeaderAvatar.classList.add('hidden');
      dom.dcChatHeaderTitle.textContent = meta.title;
      dom.dcMessageInput.placeholder = `Message #${meta.title}`;
      dom.dcChannelWelcome.innerHTML = `
        <h3>Welcome to #${escapeHtml(meta.title)}</h3>
        <p>${escapeHtml(meta.group.topic || `This is the start of the #${meta.title} channel in ${meta.group.name}.`)}</p>
      `;
    } else {
      dom.dcChatHeaderPrefix.classList.add('hidden');
      dom.dcChatHeaderAvatar.src = meta.avatar;
      dom.dcChatHeaderAvatar.classList.remove('hidden');
      dom.dcChatHeaderTitle.textContent = meta.title;
      dom.dcMessageInput.placeholder = meta.kind === 'groupdm' ? `Message ${meta.title}` : `Message @${meta.partner.username}`;
      if (meta.kind === 'groupdm') {
        dom.dcGroupSettingsBtn.classList.remove('hidden');
        dom.dcSidebarTitle.textContent = 'Direct Messages';
        dom.dcChannelWelcome.innerHTML = `
          <div class="hero-profile-row">
            <img class="profile-avatar profile-avatar-md" src="${escapeHtml(meta.avatar)}" alt="" referrerpolicy="no-referrer" />
            <div>
              <h3>${escapeHtml(meta.title)}</h3>
              <p>Welcome to your group conversation. Click the gear icon next to ${escapeHtml(meta.title)} or open Group Settings to update the group PFP.</p>
            </div>
          </div>
          <div><button type="button" class="btn-secondary" id="dcInlineGroupSettingsBtn">Group Settings &amp; PFP</button></div>
        `;
        document.getElementById('dcInlineGroupSettingsBtn')?.addEventListener('click', () => openGroupSettingsModal(meta.group.id));
      } else {
        dom.dcGroupSettingsBtn.classList.add('hidden');
        dom.dcChannelWelcome.innerHTML = `
          <div class="hero-profile-row">
            <img class="profile-avatar profile-avatar-md" src="${escapeHtml(meta.avatar)}" alt="" referrerpolicy="no-referrer" />
            <div>
              <h3>${escapeHtml(meta.title)}</h3>
              <p>This is the beginning of your direct message history with <strong>@${escapeHtml(meta.partner.username)}</strong>.</p>
            </div>
          </div>
        `;
      }
    }

    if (meta.topic) {
      dom.dcChatHeaderTopic.textContent = meta.topic;
      dom.dcChatHeaderTopic.classList.remove('hidden');
    } else {
      dom.dcChatHeaderTopic.classList.add('hidden');
    }

    const allMsgs = store.messagesByContext[meta.contextId] || [];
    const searchQ = dcState.messageSearch.trim().toLowerCase();
    const visibleMsgs = searchQ
      ? allMsgs.filter((m) => (m.text || '').toLowerCase().includes(searchQ))
      : allMsgs;

    renderPinnedDrawer(store, me, meta, allMsgs);
    renderMessageFeed(store, me, meta, visibleMsgs, allMsgs);
  }

  function renderPinnedDrawer(store, me, meta, allMsgs) {
    const pinned = allMsgs.filter((m) => m.pinned);
    dom.dcPinnedBtn.textContent = pinned.length ? `Pins (${pinned.length})` : 'Pins';
    dom.dcPinnedDrawer.classList.toggle('hidden', !dcState.showPinned);
    if (!dcState.showPinned) return;

    dom.dcPinnedList.innerHTML = '';
    if (!pinned.length) {
      const empty = document.createElement('p');
      empty.className = 'request-empty';
      empty.textContent = 'No pinned messages yet. Hover any message and click Pin.';
      dom.dcPinnedList.appendChild(empty);
      return;
    }

    for (const msg of pinned) {
      const author = getAccountInfo(msg.authorKey);
      const item = document.createElement('div');
      item.className = 'dc-pinned-item';

      const head = document.createElement('div');
      head.className = 'dc-msg-header';
      const name = document.createElement('strong');
      name.textContent = author?.displayName || msg.authorKey;
      const time = document.createElement('span');
      time.className = 'dc-msg-time';
      time.textContent = formatFullTimestamp(msg.createdAt, me.discordPrefs.timeFormat);
      head.appendChild(name);
      head.appendChild(time);

      const text = document.createElement('p');
      text.className = 'dc-msg-text';
      text.textContent = msg.text || (msg.attachmentImage ? '[Image]' : '[Shared Game]');

      const actions = document.createElement('div');
      actions.className = 'friend-row-actions';
      const unpinBtn = document.createElement('button');
      unpinBtn.type = 'button';
      unpinBtn.className = 'footer-link-btn';
      unpinBtn.textContent = 'Unpin';
      unpinBtn.addEventListener('click', () => togglePinMessage(meta.contextId, msg.id));
      actions.appendChild(unpinBtn);

      item.appendChild(head);
      item.appendChild(text);
      item.appendChild(actions);
      dom.dcPinnedList.appendChild(item);
    }
  }

  function renderMessageFeed(store, me, meta, visibleMsgs, allMsgs) {
    dom.dcMessageList.innerHTML = '';
    const msgById = new Map(allMsgs.map((m) => [m.id, m]));
    const gameById = new Map(getAllGames().map((g) => [g.id, g]));
    let lastDay = '';
    let prevAuthor = null;
    let prevTs = 0;

    for (const msg of visibleMsgs) {
      const dayLabel = formatDateDivider(msg.createdAt);
      if (dayLabel !== lastDay) {
        lastDay = dayLabel;
        prevAuthor = null;
        const div = document.createElement('div');
        div.className = 'dc-date-divider';
        div.textContent = dayLabel;
        dom.dcMessageList.appendChild(div);
      }

      const isGroupStart =
        Boolean(msg.replyToId) ||
        msg.authorKey !== prevAuthor ||
        msg.createdAt - prevTs > 5 * 60 * 1000;
      prevAuthor = msg.authorKey;
      prevTs = msg.createdAt;

      const author = getAccountInfo(msg.authorKey) || {
        username: msg.authorKey,
        displayName: msg.authorKey,
        avatar: defaultAvatar,
      };

      const row = document.createElement('div');
      row.className = `dc-message-row${isGroupStart ? ' is-group-start' : ''}`;
      row.id = `dc-msg-${msg.id}`;

      const gutter = document.createElement('div');
      gutter.className = 'dc-msg-gutter';
      if (isGroupStart && me.discordPrefs.density !== 'compact') {
        const av = document.createElement('img');
        av.className = 'dc-avatar-msg';
        av.src = author.avatar;
        av.alt = `${author.displayName} avatar`;
        av.setAttribute('referrerpolicy', 'no-referrer');
        gutter.appendChild(av);
      } else {
        const hoverTime = document.createElement('span');
        hoverTime.className = 'dc-msg-hover-time';
        hoverTime.textContent = formatTime(msg.createdAt, me.discordPrefs.timeFormat);
        gutter.appendChild(hoverTime);
      }

      const body = document.createElement('div');
      body.className = 'dc-msg-body';

      if (msg.replyToId) {
        const parent = msgById.get(msg.replyToId);
        const ref = document.createElement('div');
        ref.className = 'dc-msg-reply-ref';
        if (parent) {
          const pAuthor = getAccountInfo(parent.authorKey);
          ref.textContent = `Replying to ${pAuthor?.displayName || parent.authorKey}: ${(parent.text || '[Attachment]').slice(0, 60)}`;
          ref.addEventListener('click', () => {
            const targetEl = document.getElementById(`dc-msg-${parent.id}`);
            if (targetEl) {
              targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              targetEl.classList.add('is-highlighted');
              window.setTimeout(() => targetEl.classList.remove('is-highlighted'), 1400);
            }
          });
        } else {
          ref.textContent = 'Replying to deleted message';
        }
        body.appendChild(ref);
      }

      if (isGroupStart || me.discordPrefs.density === 'compact') {
        const head = document.createElement('div');
        head.className = 'dc-msg-header';
        const authorEl = document.createElement('span');
        authorEl.className = 'dc-msg-author';
        authorEl.textContent = author.displayName;
        const timeEl = document.createElement('span');
        timeEl.className = 'dc-msg-time';
        timeEl.textContent = formatFullTimestamp(msg.createdAt, me.discordPrefs.timeFormat);
        head.appendChild(authorEl);
        head.appendChild(timeEl);
        body.appendChild(head);
      }

      if (dcState.editingMessageId === msg.id) {
        const editWrap = document.createElement('div');
        editWrap.className = 'dc-edit-inline';
        const ta = document.createElement('textarea');
        ta.rows = 2;
        ta.value = msg.text || '';
        const btns = document.createElement('div');
        btns.className = 'friend-row-actions';
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn-primary';
        saveBtn.textContent = 'Save';
        saveBtn.addEventListener('click', () => saveEditedMessage(meta.contextId, msg.id, ta.value));
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn-ghost';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
          dcState.editingMessageId = null;
          renderAll();
        });
        btns.appendChild(cancelBtn);
        btns.appendChild(saveBtn);
        editWrap.appendChild(ta);
        editWrap.appendChild(btns);
        body.appendChild(editWrap);
      } else if (msg.text) {
        const p = document.createElement('p');
        p.className = 'dc-msg-text';
        p.textContent = msg.text;
        if (msg.editedAt) {
          const ed = document.createElement('span');
          ed.className = 'dc-msg-edited';
          ed.textContent = '(edited)';
          p.appendChild(ed);
        }
        body.appendChild(p);
      }

      if (msg.attachmentImage) {
        const img = document.createElement('img');
        img.className = 'dc-msg-image';
        img.src = msg.attachmentImage;
        img.alt = 'Shared image';
        img.setAttribute('referrerpolicy', 'no-referrer');
        body.appendChild(img);
      }

      if (msg.sharedGameId) {
        const game = gameById.get(msg.sharedGameId);
        if (game) {
          const card = document.createElement('div');
          card.className = 'dc-msg-game-card';
          const info = document.createElement('div');
          const title = document.createElement('strong');
          title.textContent = game.title;
          const cat = document.createElement('div');
          cat.className = 'dc-nav-item-sub';
          cat.textContent = `${game.category} · ${game.controls}`;
          info.appendChild(title);
          info.appendChild(cat);

          const playBtn = document.createElement('button');
          playBtn.type = 'button';
          playBtn.className = 'btn-primary';
          playBtn.textContent = 'Play';
          playBtn.addEventListener('click', () => {
            closeWorkspace();
            launchGame(game.id);
          });
          card.appendChild(info);
          card.appendChild(playBtn);
          body.appendChild(card);
        }
      }

      const reactions = msg.reactions && typeof msg.reactions === 'object' ? msg.reactions : {};
      const activeReactionEntries = Object.entries(reactions).filter(([, users]) => Array.isArray(users) && users.length > 0);
      if (activeReactionEntries.length > 0) {
        const rxRow = document.createElement('div');
        rxRow.className = 'dc-msg-reactions';
        for (const [emoji, users] of activeReactionEntries) {
          const rxBtn = document.createElement('button');
          rxBtn.type = 'button';
          rxBtn.className = `dc-reaction-btn${users.includes(me.key) ? ' is-reacted' : ''}`;
          rxBtn.textContent = `${emoji} ${users.length}`;
          rxBtn.addEventListener('click', () => toggleReaction(meta.contextId, msg.id, emoji));
          rxRow.appendChild(rxBtn);
        }
        body.appendChild(rxRow);
      }

      const actions = document.createElement('div');
      actions.className = 'dc-msg-actions';

      for (const quick of ['👍', '😂', '🔥']) {
        const rBtn = document.createElement('button');
        rBtn.type = 'button';
        rBtn.className = 'dc-msg-action-btn';
        rBtn.textContent = quick;
        rBtn.title = `React with ${quick}`;
        rBtn.addEventListener('click', () => toggleReaction(meta.contextId, msg.id, quick));
        actions.appendChild(rBtn);
      }

      const replyBtn = document.createElement('button');
      replyBtn.type = 'button';
      replyBtn.className = 'dc-msg-action-btn';
      replyBtn.textContent = 'Reply';
      replyBtn.addEventListener('click', () => {
        dcState.replyToId = msg.id;
        dom.dcReplyTargetText.textContent = `Replying to ${author.displayName}`;
        dom.dcReplyBar.classList.remove('hidden');
        dom.dcMessageInput.focus();
      });
      actions.appendChild(replyBtn);

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'dc-msg-action-btn';
      pinBtn.textContent = msg.pinned ? 'Unpin' : 'Pin';
      pinBtn.addEventListener('click', () => togglePinMessage(meta.contextId, msg.id));
      actions.appendChild(pinBtn);

      const canDelete = msg.authorKey === me.key || meta.group?.owner === me.key;
      if (msg.authorKey === me.key) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'dc-msg-action-btn';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => {
          dcState.editingMessageId = msg.id;
          renderAll();
        });
        actions.appendChild(editBtn);
      }

      if (canDelete) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'dc-msg-action-btn is-danger';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => deleteMessage(meta.contextId, msg.id));
        actions.appendChild(delBtn);
      }

      row.appendChild(gutter);
      row.appendChild(body);
      row.appendChild(actions);
      dom.dcMessageList.appendChild(row);
    }

    dom.dcMessagesScroll.scrollTop = dom.dcMessagesScroll.scrollHeight;
  }

  function renderMembersSidebar(store, me) {
    dom.dcMembersSidebar.innerHTML = '';
    const meta = getActiveContextMeta(store, me);
    if (!meta) return;

    if (meta.kind === 'dm') {
      const p = meta.partner;
      const sharedGroups = getUserGroups(store, me).filter((g) => (g.members || []).includes(p.key));
      const card = document.createElement('div');
      card.className = 'dc-dm-profile-card';
      card.innerHTML = `
        <div class="dc-dm-profile-banner"></div>
        <div class="dc-avatar-wrap" style="width:60px;">
          <img class="profile-avatar profile-avatar-md" src="${escapeHtml(p.avatar)}" alt="" referrerpolicy="no-referrer" />
          <span class="dc-status-dot status-${escapeHtml(p.status)}" aria-hidden="true"></span>
        </div>
        <div>
          <h3 class="requests-title">${escapeHtml(p.displayName)}</h3>
          <p class="friend-detail-meta">@${escapeHtml(p.username)} · ${escapeHtml(getStatusLabel(p.status))}</p>
        </div>
        <p class="friend-detail-bio">${escapeHtml(p.bio || 'No bio added yet.')}</p>
        <p class="friend-detail-meta">${p.recent.length} games played · ${sharedGroups.length} mutual groups</p>
      `;
      dom.dcMembersSidebar.appendChild(card);
      return;
    }

    const group = meta.group;
    const ownerInfo = getAccountInfo(group.owner);
    const otherMembers = (group.members || [])
      .filter((k) => k !== group.owner)
      .map((k) => getAccountInfo(k))
      .filter(Boolean);

    if (ownerInfo) {
      const title = document.createElement('p');
      title.className = 'dc-members-group-title';
      title.textContent = 'Group Owner — 1';
      dom.dcMembersSidebar.appendChild(title);
      dom.dcMembersSidebar.appendChild(buildMemberRow(ownerInfo, me));
    }

    const membersTitle = document.createElement('p');
    membersTitle.className = 'dc-members-group-title';
    membersTitle.textContent = `Members — ${otherMembers.length}`;
    dom.dcMembersSidebar.appendChild(membersTitle);
    if (!otherMembers.length) {
      const note = document.createElement('p');
      note.className = 'request-empty';
      note.textContent = 'Invite friends inside Group Settings.';
      dom.dcMembersSidebar.appendChild(note);
    } else {
      for (const m of otherMembers) {
        dom.dcMembersSidebar.appendChild(buildMemberRow(m, me));
      }
    }
  }

  function buildMemberRow(member, me) {
    const row = document.createElement('div');
    row.className = 'dc-member-row';
    if (member.key !== me.key) {
      row.style.cursor = 'pointer';
      row.title = `Message ${member.displayName}`;
      row.addEventListener('click', () => {
        dcState.mode = 'dm';
        dcState.activeGroupId = null;
        dcState.activeChannelId = null;
        dcState.activeContextId = getDmContextId(me.key, member.key);
        renderAll();
      });
    }

    const wrap = document.createElement('span');
    wrap.className = 'dc-avatar-wrap';
    const img = document.createElement('img');
    img.className = 'dc-avatar-sm';
    img.src = member.avatar;
    img.alt = '';
    const dot = document.createElement('span');
    dot.className = `dc-status-dot status-${member.status}`;
    wrap.appendChild(img);
    wrap.appendChild(dot);

    const text = document.createElement('div');
    text.className = 'dc-nav-item-text';
    const name = document.createElement('span');
    name.className = 'dc-nav-item-label';
    name.textContent = member.displayName;
    const sub = document.createElement('span');
    sub.className = 'dc-nav-item-sub';
    sub.textContent = member.customStatus || getStatusLabel(member.status);
    text.appendChild(name);
    text.appendChild(sub);

    row.appendChild(wrap);
    row.appendChild(text);
    return row;
  }

  function renderAll() {
    const me = getMe();
    if (!me || !dcState.isOpen) return;
    const store = readStore();
    ensureActiveSelection(store, me);
    applyAppearancePrefs(me);
    renderServerRail(store, me);
    renderSidebar(store, me);
    renderChatArea(store, me);
    renderMembersSidebar(store, me);
  }

  function sendMessage() {
    const me = getMe();
    if (!me || !dcState.activeContextId) return;
    const chatBlockedReason = deps.getChatRestrictionReason?.();
    if (chatBlockedReason) {
      dom.dcMessageInput.value = '';
      dom.dcMessageInput.placeholder = chatBlockedReason;
      return;
    }
    const text = dom.dcMessageInput.value.trim();
    if (!text && !dcState.pendingAttachmentImage && !dcState.pendingSharedGameId) return;

    const store = readStore();
    if (!store.messagesByContext[dcState.activeContextId]) {
      store.messagesByContext[dcState.activeContextId] = [];
    }

    const msg = {
      id: `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      authorKey: me.key,
      text,
      createdAt: Date.now(),
      replyToId: dcState.replyToId || null,
      attachmentImage: dcState.pendingAttachmentImage || null,
      sharedGameId: dcState.pendingSharedGameId || null,
      reactions: {},
      pinned: false,
    };

    store.messagesByContext[dcState.activeContextId].push(msg);
    markContextRead(store, me.key, dcState.activeContextId);

    dom.dcMessageInput.value = '';
    dcState.replyToId = null;
    dcState.pendingAttachmentImage = null;
    dcState.pendingSharedGameId = null;
    dom.dcReplyBar.classList.add('hidden');
    dom.dcPendingAttachmentBar.classList.add('hidden');
    dom.dcEmojiPicker.classList.add('hidden');
    dom.dcAttachPopover.classList.add('hidden');

    renderAll();
  }

  function toggleReaction(contextId, messageId, emoji) {
    const me = getMe();
    if (!me) return;
    const store = readStore();
    const list = store.messagesByContext[contextId] || [];
    const target = list.find((m) => m.id === messageId);
    if (!target) return;
    if (!target.reactions) target.reactions = {};
    const users = Array.isArray(target.reactions[emoji]) ? target.reactions[emoji] : [];
    if (users.includes(me.key)) {
      target.reactions[emoji] = users.filter((u) => u !== me.key);
    } else {
      target.reactions[emoji] = [...users, me.key];
    }
    saveStore(store);
    renderAll();
  }

  function togglePinMessage(contextId, messageId) {
    const store = readStore();
    const list = store.messagesByContext[contextId] || [];
    const target = list.find((m) => m.id === messageId);
    if (!target) return;
    target.pinned = !target.pinned;
    saveStore(store);
    renderAll();
  }

  function saveEditedMessage(contextId, messageId, nextText) {
    const trimmed = (nextText || '').trim();
    if (!trimmed) return;
    const store = readStore();
    const list = store.messagesByContext[contextId] || [];
    const target = list.find((m) => m.id === messageId);
    if (!target) return;
    target.text = trimmed;
    target.editedAt = Date.now();
    dcState.editingMessageId = null;
    saveStore(store);
    renderAll();
  }

  function deleteMessage(contextId, messageId) {
    const store = readStore();
    const list = store.messagesByContext[contextId] || [];
    store.messagesByContext[contextId] = list.filter((m) => m.id !== messageId);
    saveStore(store);
    renderAll();
  }

  function renderEmojiPicker() {
    dom.dcEmojiPicker.innerHTML = '';
    for (const emoji of QUICK_EMOJIS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dc-emoji-choice';
      btn.textContent = emoji;
      btn.addEventListener('click', () => {
        dom.dcMessageInput.value += emoji;
        dom.dcEmojiPicker.classList.add('hidden');
        dom.dcMessageInput.focus();
      });
      dom.dcEmojiPicker.appendChild(btn);
    }
  }

  function renderGameShareList() {
    dom.dcGameShareList.innerHTML = '';
    const games = getAllGames();
    if (!games.length) {
      const empty = document.createElement('p');
      empty.className = 'request-empty';
      empty.style.padding = '4px 10px';
      empty.textContent = 'No games in catalog.';
      dom.dcGameShareList.appendChild(empty);
      return;
    }
    for (const g of games) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dc-popover-item';
      btn.textContent = `Play ${g.title}`;
      btn.addEventListener('click', () => {
        dcState.pendingSharedGameId = g.id;
        dom.dcPendingAttachmentLabel.textContent = `Sharing game: ${g.title}`;
        dom.dcPendingAttachmentBar.classList.remove('hidden');
        dom.dcAttachPopover.classList.add('hidden');
        dom.dcMessageInput.focus();
      });
      dom.dcGameShareList.appendChild(btn);
    }
  }

  function setGroupCreateMode(mode) {
    const isJoin = mode === 'join';
    dom.dcGroupModeCreateBtn.classList.toggle('is-active', !isJoin);
    dom.dcGroupModeCreateBtn.setAttribute('aria-selected', !isJoin ? 'true' : 'false');
    dom.dcGroupModeJoinBtn.classList.toggle('is-active', isJoin);
    dom.dcGroupModeJoinBtn.setAttribute('aria-selected', isJoin ? 'true' : 'false');
    dom.dcGroupCreateForm.classList.toggle('hidden', isJoin);
    dom.dcGroupJoinForm.classList.toggle('hidden', !isJoin);
    dom.dcGroupCreateError.classList.add('hidden');
    dom.dcGroupJoinError.classList.add('hidden');
  }

  function openGroupCreateModal(defaultTab = 'create', defaultKind = 'server') {
    const me = getMe();
    if (!me) return;
    dcState.newGroupPfp = defaultAvatar;
    dom.dcGroupCreateForm.reset();
    dom.dcGroupJoinForm.reset();
    dom.dcNewGroupKindSelect.value = defaultKind;
    dom.dcNewGroupPfpPreview.src = dcState.newGroupPfp;
    const refreshNewPresets = () => {
      renderPfpPresetRow(
        dom.dcNewGroupPfpPresets,
        dcState.newGroupPfp,
        dom.dcNewGroupNameInput.value || 'Group',
        (src) => {
          dcState.newGroupPfp = src;
          dom.dcNewGroupPfpPreview.src = src;
          refreshNewPresets();
        }
      );
    };
    refreshNewPresets();

    dom.dcGroupFriendsChecklist.innerHTML = '';
    if (!me.friends.length) {
      const empty = document.createElement('p');
      empty.className = 'request-empty';
      empty.textContent = 'No friends added yet. You can invite members later via invite code.';
      dom.dcGroupFriendsChecklist.appendChild(empty);
    } else {
      for (const fKey of me.friends) {
        const f = getAccountInfo(fKey);
        if (!f) continue;
        const lbl = document.createElement('label');
        lbl.className = 'dc-checklist-item';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = fKey;
        const txt = document.createElement('span');
        txt.textContent = `${f.displayName} (@${f.username})`;
        lbl.appendChild(cb);
        lbl.appendChild(txt);
        dom.dcGroupFriendsChecklist.appendChild(lbl);
      }
    }

    setGroupCreateMode(defaultTab);
    dom.dcGroupCreateModal.classList.remove('hidden');
    if (defaultTab === 'join') dom.dcJoinInviteCodeInput.focus();
    else dom.dcNewGroupNameInput.focus();
  }

  function closeGroupCreateModal() {
    dom.dcGroupCreateModal.classList.add('hidden');
  }

  function openGroupSettingsModal(groupId, focusAddChannel = false) {
    const me = getMe();
    const store = readStore();
    const group = store.groups.find((g) => g.id === (groupId || dcState.activeGroupId));
    if (!me || !group) return;

    dcState.activeGroupId = group.id;
    dcState.editGroupPfp = group.pfp || defaultAvatar;
    dom.dcEditGroupPfpPreview.src = dcState.editGroupPfp;
    dom.dcEditGroupNameInput.value = group.name;
    dom.dcGroupInviteCodeReadonly.value = group.inviteCode;
    dom.dcEditGroupTopicInput.value = group.topic || '';
    dom.dcGroupSettingsError.classList.add('hidden');
    dom.dcGroupSettingsSuccess.classList.add('hidden');
    dom.dcLeaveOrDeleteGroupBtn.textContent = group.owner === me.key ? 'Delete Group' : 'Leave Group';

    const refreshEditPresets = () => {
      renderPfpPresetRow(dom.dcEditGroupPfpPresets, dcState.editGroupPfp, dom.dcEditGroupNameInput.value || group.name, (src) => {
        dcState.editGroupPfp = src;
        dom.dcEditGroupPfpPreview.src = src;
        refreshEditPresets();
      });
    };
    refreshEditPresets();

    dom.dcManageChannelsSection.classList.toggle('hidden', group.kind === 'groupdm');
    renderSettingsChannelsList(group);
    renderSettingsInviteFriends(group, me);

    dom.dcGroupSettingsModal.classList.remove('hidden');
    if (focusAddChannel && group.kind !== 'groupdm') {
      dom.dcAddChannelInput.focus();
    }
  }

  function renderSettingsChannelsList(group) {
    dom.dcSettingsChannelsList.innerHTML = '';
    for (const ch of group.channels || []) {
      const row = document.createElement('div');
      row.className = 'request-item';
      const title = document.createElement('span');
      title.className = 'request-item-title';
      title.textContent = `# ${ch.name}`;
      row.appendChild(title);

      if ((group.channels || []).length > 1) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'footer-link-btn';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => {
          const store = readStore();
          const targetGroup = store.groups.find((g) => g.id === group.id);
          if (!targetGroup || targetGroup.channels.length <= 1) return;
          targetGroup.channels = targetGroup.channels.filter((c) => c.id !== ch.id);
          saveStore(store);
          renderSettingsChannelsList(targetGroup);
          renderAll();
        });
        row.appendChild(delBtn);
      }
      dom.dcSettingsChannelsList.appendChild(row);
    }
  }

  function renderSettingsInviteFriends(group, me) {
    dom.dcSettingsInviteFriendsList.innerHTML = '';
    const invitable = me.friends
      .filter((k) => !(group.members || []).includes(k))
      .map((k) => getAccountInfo(k))
      .filter(Boolean);

    if (!invitable.length) {
      const empty = document.createElement('p');
      empty.className = 'request-empty';
      empty.textContent = 'All your current friends are already in this group.';
      dom.dcSettingsInviteFriendsList.appendChild(empty);
      return;
    }

    for (const f of invitable) {
      const row = document.createElement('div');
      row.className = 'request-item';
      const name = document.createElement('span');
      name.className = 'request-item-title';
      name.textContent = `${f.displayName} (@${f.username})`;
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn-secondary';
      addBtn.textContent = 'Add';
      addBtn.addEventListener('click', () => {
        const store = readStore();
        const targetGroup = store.groups.find((g) => g.id === group.id);
        if (!targetGroup) return;
        if (!targetGroup.members.includes(f.key)) targetGroup.members.push(f.key);
        saveStore(store);
        renderSettingsInviteFriends(targetGroup, me);
        renderAll();
      });
      row.appendChild(name);
      row.appendChild(addBtn);
      dom.dcSettingsInviteFriendsList.appendChild(row);
    }
  }

  function closeGroupSettingsModal() {
    dom.dcGroupSettingsModal.classList.add('hidden');
  }

  function setSettingsTab(tab) {
    dcState.activeSettingsTab = tab;
    dom.dcSettingsTabs.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.settingsTab === tab);
    });
    const labels = {
      account: 'My Account',
      appearance: 'Appearance',
      privacy: 'Chat & Privacy',
    };
    dom.dcUserSettingsHeading.textContent = labels[tab] || 'Settings';
    dom.dcSettingsTabAccount.classList.toggle('hidden', tab !== 'account');
    dom.dcSettingsTabAppearance.classList.toggle('hidden', tab !== 'appearance');
    dom.dcSettingsTabPrivacy.classList.toggle('hidden', tab !== 'privacy');
  }

  function openUserSettingsModal() {
    const me = getMe();
    if (!me) return;
    dcState.settingsAvatar = me.avatar;
    dom.dcSettingsAvatarPreview.src = me.avatar;
    dom.dcSettingsDisplayName.value = me.displayName;
    dom.dcSettingsStatusSelect.value = me.status;
    dom.dcSettingsCustomStatus.value = me.customStatus;
    dom.dcSettingsBio.value = me.bio;
    dom.dcSettingsDensitySelect.value = me.discordPrefs.density;
    dom.dcSettingsFontSizeSelect.value = me.discordPrefs.fontSize;
    dom.dcSettingsTimeFormatSelect.value = me.discordPrefs.timeFormat;
    dom.dcSettingsEnterSend.checked = me.discordPrefs.enterToSend;
    dom.dcSettingsAllowGroupDms.checked = me.discordPrefs.allowGroupDms;
    dom.dcSettingsShowUnread.checked = me.discordPrefs.showUnread;
    dom.dcSettingsError.classList.add('hidden');
    dom.dcSettingsSuccess.classList.add('hidden');
    setSettingsTab('account');
    dom.dcUserSettingsModal.classList.remove('hidden');
  }

  function closeUserSettingsModal() {
    dom.dcUserSettingsModal.classList.add('hidden');
  }

  function openWorkspace(opts = {}) {
    const me = getMe();
    if (!me) {
      openAuthModal('login', 'Sign in or create an account to open ChickenDuck Messages.');
      return;
    }
    if (opts.dmTargetKey) {
      dcState.mode = 'dm';
      dcState.activeGroupId = null;
      dcState.activeChannelId = null;
      dcState.activeContextId = getDmContextId(me.key, opts.dmTargetKey.toLowerCase());
    }
    dcState.isOpen = true;
    dom.discordModal.classList.remove('hidden');
    renderEmojiPicker();
    renderGameShareList();
    renderAll();
    dom.dcMessageInput.focus();
  }

  function closeWorkspace() {
    dcState.isOpen = false;
    closeGroupCreateModal();
    closeGroupSettingsModal();
    closeUserSettingsModal();
    dom.dcEmojiPicker.classList.add('hidden');
    dom.dcAttachPopover.classList.add('hidden');
    dom.discordModal.classList.add('hidden');
  }

  function bindEvents() {
    dom.dcDmHomeBtn.addEventListener('click', () => {
      dcState.mode = 'dm';
      dcState.activeGroupId = null;
      dcState.activeChannelId = null;
      dcState.activeContextId = null;
      dcState.showPinned = false;
      dom.dcAppShell.classList.remove('mobile-sidebar-open');
      renderAll();
    });

    dom.dcAddServerBtn.addEventListener('click', () => openGroupCreateModal('create', 'server'));
    dom.dcNewGroupDmBtn.addEventListener('click', () => openGroupCreateModal('create', 'groupdm'));
    dom.dcCreateChannelBtn.addEventListener('click', () => openGroupSettingsModal(dcState.activeGroupId, true));
    dom.dcGroupSettingsBtn.addEventListener('click', () => openGroupSettingsModal(dcState.activeGroupId, false));

    dom.dcDmFilterInput.addEventListener('input', (e) => {
      dcState.dmFilter = e.target.value;
      const me = getMe();
      if (me) renderSidebar(readStore(), me);
    });

    dom.dcMessageSearchInput.addEventListener('input', (e) => {
      dcState.messageSearch = e.target.value;
      const me = getMe();
      if (me) renderChatArea(readStore(), me);
    });

    dom.dcMobileSidebarBtn.addEventListener('click', () => {
      dom.dcAppShell.classList.toggle('mobile-sidebar-open');
    });

    dom.dcMemberListToggleBtn.addEventListener('click', () => {
      dcState.showMembers = !dcState.showMembers;
      const me = getMe();
      if (me) applyAppearancePrefs(me);
    });

    dom.dcPinnedBtn.addEventListener('click', () => {
      dcState.showPinned = !dcState.showPinned;
      const me = getMe();
      if (me) renderAll();
    });

    dom.dcClosePinnedBtn.addEventListener('click', () => {
      dcState.showPinned = false;
      const me = getMe();
      if (me) renderAll();
    });

    dom.dcCloseWorkspaceBtn.addEventListener('click', closeWorkspace);
    dom.discordModal.addEventListener('click', (e) => {
      if (e.target === dom.discordModal) closeWorkspace();
    });

    dom.dcUserSettingsBtn.addEventListener('click', openUserSettingsModal);
    dom.dcUserBarIdentity.addEventListener('click', openUserSettingsModal);
    dom.dcUserBarIdentity.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openUserSettingsModal();
      }
    });

    dom.dcCancelReplyBtn.addEventListener('click', () => {
      dcState.replyToId = null;
      dom.dcReplyBar.classList.add('hidden');
    });

    dom.dcRemoveAttachmentBtn.addEventListener('click', () => {
      dcState.pendingAttachmentImage = null;
      dcState.pendingSharedGameId = null;
      dom.dcPendingAttachmentBar.classList.add('hidden');
    });

    dom.dcEmojiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.dcAttachPopover.classList.add('hidden');
      dom.dcEmojiPicker.classList.toggle('hidden');
    });

    dom.dcAttachBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.dcEmojiPicker.classList.add('hidden');
      renderGameShareList();
      dom.dcAttachPopover.classList.toggle('hidden');
    });

    dom.dcAppShell.addEventListener('click', (e) => {
      if (!dom.dcEmojiPicker.contains(e.target) && e.target !== dom.dcEmojiBtn) {
        dom.dcEmojiPicker.classList.add('hidden');
      }
      if (!dom.dcAttachPopover.contains(e.target) && e.target !== dom.dcAttachBtn) {
        dom.dcAttachPopover.classList.add('hidden');
      }
    });

    dom.dcImageUploadInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      dom.dcImageUploadInput.value = '';
      if (!file || !file.type.startsWith('image/')) return;
      try {
        dcState.pendingAttachmentImage = await compressChatImage(file, 640);
        dom.dcPendingAttachmentLabel.textContent = `Image attached: ${file.name}`;
        dom.dcPendingAttachmentBar.classList.remove('hidden');
        dom.dcAttachPopover.classList.add('hidden');
        dom.dcMessageInput.focus();
      } catch {
        // Ignore broken image selection
      }
    });

    dom.dcComposerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendMessage();
    });

    dom.dcMessageInput.addEventListener('keydown', (e) => {
      const me = getMe();
      const enterSends = me ? me.discordPrefs.enterToSend : true;
      if (e.key === 'Enter' && ((enterSends && !e.shiftKey) || (!enterSends && (e.ctrlKey || e.metaKey)))) {
        e.preventDefault();
        sendMessage();
      }
    });

    // Group create / join modal
    dom.dcCloseGroupCreateBtn.addEventListener('click', closeGroupCreateModal);
    dom.dcCancelGroupCreateBtn.addEventListener('click', closeGroupCreateModal);
    dom.dcCancelGroupJoinBtn.addEventListener('click', closeGroupCreateModal);
    dom.dcGroupCreateModal.addEventListener('click', (e) => {
      if (e.target === dom.dcGroupCreateModal) closeGroupCreateModal();
    });
    dom.dcGroupModeCreateBtn.addEventListener('click', () => setGroupCreateMode('create'));
    dom.dcGroupModeJoinBtn.addEventListener('click', () => setGroupCreateMode('join'));

    dom.dcNewGroupPfpInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      dom.dcNewGroupPfpInput.value = '';
      if (!file || !file.type.startsWith('image/')) return;
      try {
        dcState.newGroupPfp = await compressImage(file);
        dom.dcNewGroupPfpPreview.src = dcState.newGroupPfp;
        dom.dcNewGroupPfpPresets.querySelectorAll('.avatar-preset-btn').forEach((b) => b.classList.remove('is-selected'));
      } catch {
        // Ignore invalid image
      }
    });

    dom.dcGroupCreateForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const me = getMe();
      if (!me) return;
      const name = dom.dcNewGroupNameInput.value.trim();
      if (!name) {
        dom.dcGroupCreateError.textContent = 'Please enter a group name.';
        dom.dcGroupCreateError.classList.remove('hidden');
        return;
      }

      const kind = dom.dcNewGroupKindSelect.value === 'groupdm' ? 'groupdm' : 'server';
      const topic = dom.dcNewGroupTopicInput.value.trim();
      const selectedFriends = Array.from(dom.dcGroupFriendsChecklist.querySelectorAll('input[type="checkbox"]:checked')).map((el) => el.value);
      const members = Array.from(new Set([me.key, ...selectedFriends]));
      const groupId = `grp-${Date.now().toString(36)}`;
      const inviteCode = `CD-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const channels = kind === 'groupdm'
        ? [{ id: 'chat', name: 'chat' }]
        : [
            { id: 'general', name: 'general' },
            { id: 'gaming', name: 'gaming' },
          ];

      const newGroup = {
        id: groupId,
        name,
        kind,
        pfp: dcState.newGroupPfp || defaultAvatar,
        topic,
        owner: me.key,
        members,
        inviteCode,
        channels,
        createdAt: Date.now(),
      };

      const store = readStore();
      store.groups.push(newGroup);
      saveStore(store);

      closeGroupCreateModal();
      dcState.mode = kind === 'groupdm' ? 'dm' : 'group';
      dcState.activeGroupId = newGroup.id;
      dcState.activeChannelId = channels[0].id;
      dcState.activeContextId = getGroupChannelContextId(newGroup.id, channels[0].id);
      renderAll();
    });

    dom.dcGroupJoinForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const me = getMe();
      if (!me) return;
      const code = dom.dcJoinInviteCodeInput.value.trim().toUpperCase();
      const store = readStore();
      const target = store.groups.find((g) => (g.inviteCode || '').toUpperCase() === code);
      if (!target) {
        dom.dcGroupJoinError.textContent = 'No group found with that invite code.';
        dom.dcGroupJoinError.classList.remove('hidden');
        return;
      }
      if (!target.members.includes(me.key)) {
        target.members.push(me.key);
        saveStore(store);
      }
      closeGroupCreateModal();
      dcState.mode = target.kind === 'groupdm' ? 'dm' : 'group';
      dcState.activeGroupId = target.id;
      dcState.activeChannelId = target.channels?.[0]?.id || null;
      dcState.activeContextId = dcState.activeChannelId ? getGroupChannelContextId(target.id, dcState.activeChannelId) : null;
      renderAll();
    });

    // Group settings modal
    dom.dcCloseGroupSettingsBtn.addEventListener('click', closeGroupSettingsModal);
    dom.dcGroupSettingsModal.addEventListener('click', (e) => {
      if (e.target === dom.dcGroupSettingsModal) closeGroupSettingsModal();
    });

    dom.dcEditGroupPfpInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      dom.dcEditGroupPfpInput.value = '';
      if (!file || !file.type.startsWith('image/')) return;
      try {
        dcState.editGroupPfp = await compressImage(file);
        dom.dcEditGroupPfpPreview.src = dcState.editGroupPfp;
        dom.dcEditGroupPfpPresets.querySelectorAll('.avatar-preset-btn').forEach((b) => b.classList.remove('is-selected'));
      } catch {
        dom.dcGroupSettingsError.textContent = 'Could not read that image.';
        dom.dcGroupSettingsError.classList.remove('hidden');
      }
    });

    dom.dcResetGroupPfpBtn.addEventListener('click', () => {
      dcState.editGroupPfp = defaultAvatar;
      dom.dcEditGroupPfpPreview.src = defaultAvatar;
      const refreshAfterReset = () => {
        renderPfpPresetRow(
          dom.dcEditGroupPfpPresets,
          dcState.editGroupPfp,
          dom.dcEditGroupNameInput.value || 'Group',
          (src) => {
            dcState.editGroupPfp = src;
            dom.dcEditGroupPfpPreview.src = src;
            refreshAfterReset();
          }
        );
      };
      refreshAfterReset();
    });

    dom.dcCopyInviteCodeBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(dom.dcGroupInviteCodeReadonly.value);
        dom.dcCopyInviteCodeBtn.textContent = 'Copied';
        window.setTimeout(() => {
          dom.dcCopyInviteCodeBtn.textContent = 'Copy';
        }, 1400);
      } catch {
        // Ignore clipboard errors
      }
    });

    dom.dcAddChannelSettingsBtn.addEventListener('click', () => {
      dom.dcGroupSettingsError.classList.add('hidden');
      const rawName = dom.dcAddChannelInput.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/(^-|-$)/g, '');
      if (!rawName) {
        dom.dcGroupSettingsError.textContent = 'Enter a channel name using letters, numbers, or dashes.';
        dom.dcGroupSettingsError.classList.remove('hidden');
        return;
      }
      const store = readStore();
      const group = store.groups.find((g) => g.id === dcState.activeGroupId);
      if (!group) return;
      if ((group.channels || []).some((c) => c.name === rawName)) {
        dom.dcGroupSettingsError.textContent = 'A channel with that name already exists.';
        dom.dcGroupSettingsError.classList.remove('hidden');
        return;
      }
      const newCh = { id: `ch-${Date.now().toString(36)}`, name: rawName };
      group.channels.push(newCh);
      saveStore(store);
      dom.dcAddChannelInput.value = '';
      renderSettingsChannelsList(group);
      renderAll();
    });

    dom.dcLeaveOrDeleteGroupBtn.addEventListener('click', () => {
      const me = getMe();
      if (!me) return;
      const store = readStore();
      const idx = store.groups.findIndex((g) => g.id === dcState.activeGroupId);
      if (idx === -1) return;
      const group = store.groups[idx];
      if (group.owner === me.key) {
        for (const ch of group.channels || []) {
          delete store.messagesByContext[getGroupChannelContextId(group.id, ch.id)];
        }
        store.groups.splice(idx, 1);
      } else {
        group.members = group.members.filter((m) => m !== me.key);
      }
      saveStore(store);
      closeGroupSettingsModal();
      dcState.mode = 'dm';
      dcState.activeGroupId = null;
      dcState.activeChannelId = null;
      dcState.activeContextId = null;
      renderAll();
    });

    dom.dcGroupSettingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      dom.dcGroupSettingsError.classList.add('hidden');
      dom.dcGroupSettingsSuccess.classList.add('hidden');
      const name = dom.dcEditGroupNameInput.value.trim();
      if (!name) {
        dom.dcGroupSettingsError.textContent = 'Group name cannot be empty.';
        dom.dcGroupSettingsError.classList.remove('hidden');
        return;
      }
      const store = readStore();
      const group = store.groups.find((g) => g.id === dcState.activeGroupId);
      if (!group) return;
      group.name = name;
      group.topic = dom.dcEditGroupTopicInput.value.trim();
      group.pfp = dcState.editGroupPfp || defaultAvatar;
      saveStore(store);
      dom.dcGroupSettingsSuccess.textContent = 'Group updated.';
      dom.dcGroupSettingsSuccess.classList.remove('hidden');
      renderAll();
    });

    // Discord 2-pane User Settings modal
    dom.dcCloseUserSettingsBtn.addEventListener('click', closeUserSettingsModal);
    dom.dcSettingsCancelBtn.addEventListener('click', closeUserSettingsModal);
    dom.dcUserSettingsModal.addEventListener('click', (e) => {
      if (e.target === dom.dcUserSettingsModal) closeUserSettingsModal();
    });
    dom.dcSettingsTabs.forEach((btn) => {
      btn.addEventListener('click', () => setSettingsTab(btn.dataset.settingsTab));
    });
    dom.dcSettingsLogoutBtn.addEventListener('click', () => {
      closeUserSettingsModal();
      closeWorkspace();
      logoutAccount();
    });

    dom.dcSettingsAvatarInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      dom.dcSettingsAvatarInput.value = '';
      if (!file || !file.type.startsWith('image/')) return;
      try {
        dcState.settingsAvatar = await compressImage(file);
        dom.dcSettingsAvatarPreview.src = dcState.settingsAvatar;
      } catch {
        dom.dcSettingsError.textContent = 'Could not read that avatar image.';
        dom.dcSettingsError.classList.remove('hidden');
      }
    });

    dom.dcSettingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const me = getMe();
      if (!me) return;
      const accounts = getAccounts();
      const shaped = ensureAccountShape(accounts[me.key], me.username);
      if (!shaped) return;

      const displayName = dom.dcSettingsDisplayName.value.trim();
      shaped.displayName = displayName || shaped.username;
      shaped.avatar = dcState.settingsAvatar || shaped.avatar;
      shaped.bio = dom.dcSettingsBio.value.trim();
      shaped.status = dom.dcSettingsStatusSelect.value;
      shaped.customStatus = dom.dcSettingsCustomStatus.value.trim();
      shaped.discordPrefs = {
        density: dom.dcSettingsDensitySelect.value === 'compact' ? 'compact' : 'cozy',
        fontSize: dom.dcSettingsFontSizeSelect.value,
        timeFormat: dom.dcSettingsTimeFormatSelect.value === '24h' ? '24h' : '12h',
        enterToSend: dom.dcSettingsEnterSend.checked,
        allowGroupDms: dom.dcSettingsAllowGroupDms.checked,
        showUnread: dom.dcSettingsShowUnread.checked,
      };
      accounts[me.key] = shaped;
      saveAccounts(accounts);
      syncAccountUI();
      renderAll();
      dom.dcSettingsSuccess.textContent = 'Settings saved.';
      dom.dcSettingsSuccess.classList.remove('hidden');
    });

    // Cross-tab real-time sync for messages & groups
    window.addEventListener('storage', (e) => {
      if ((e.key === STORAGE_DISCORD || e.key === 'arcadedeck_accounts') && dcState.isOpen) {
        renderAll();
      }
    });
  }

  bindEvents();

  return {
    openWorkspace,
    closeWorkspace,
    openUserSettingsModal,
    refreshIfOpen: () => {
      if (dcState.isOpen) renderAll();
    },
    hasOpenModal: () =>
      !dom.dcUserSettingsModal.classList.contains('hidden') ||
      !dom.dcGroupSettingsModal.classList.contains('hidden') ||
      !dom.dcGroupCreateModal.classList.contains('hidden') ||
      dcState.isOpen,
    handleEscape: () => {
      if (!dom.dcUserSettingsModal.classList.contains('hidden')) {
        closeUserSettingsModal();
        return true;
      }
      if (!dom.dcGroupSettingsModal.classList.contains('hidden')) {
        closeGroupSettingsModal();
        return true;
      }
      if (!dom.dcGroupCreateModal.classList.contains('hidden')) {
        closeGroupCreateModal();
        return true;
      }
      if (!dom.dcEmojiPicker.classList.contains('hidden')) {
        dom.dcEmojiPicker.classList.add('hidden');
        return true;
      }
      if (!dom.dcAttachPopover.classList.contains('hidden')) {
        dom.dcAttachPopover.classList.add('hidden');
        return true;
      }
      if (dom.dcAppShell.classList.contains('mobile-sidebar-open')) {
        dom.dcAppShell.classList.remove('mobile-sidebar-open');
        return true;
      }
      if (dcState.isOpen) {
        closeWorkspace();
        return true;
      }
      return false;
    },
    getExportPayload: () => readStore(),
    importPayload: (payload) => {
      if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
        saveStore({
          groups: Array.isArray(payload.groups) ? payload.groups : [],
          messagesByContext:
            payload.messagesByContext && typeof payload.messagesByContext === 'object' ? payload.messagesByContext : {},
          readCursors: payload.readCursors && typeof payload.readCursors === 'object' ? payload.readCursors : {},
        });
        if (dcState.isOpen) renderAll();
      }
    },
  };
}
