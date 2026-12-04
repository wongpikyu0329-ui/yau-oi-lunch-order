(() => {
  'use strict';

  const PAYMENT_METHODS = ['FPS', 'PayMe', '現金'];
  const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];
  const ADMIN_STORAGE_KEY = 'yau_oi_admin_pin_v1';

  const appState = {
    restaurants: [],
    serverState: {
      version: 0,
      activeMealId: '',
      meals: [],
    },
    viewingMealId: '',
    activeTab: 'order',
    filter: 'all',

    // Admin Mode (負責人模式)
    isAdmin: false,
    adminPin: '',

    // Standard mode draft (Mamma Mia / 仙桃居)
    selectedMainId: '',
    selectedSubOptions: {},
    selectedDrinkId: '',

    // Multi-card mode draft (薩利亞 Saizeriya)
    multiCardItems: {}, // { [itemId]: qty }
    multiCardSurcharges: {}, // { [surchargeId]: qty }

    // Yau Oi Market mode draft (友愛街市)
    marketSelections: {}, // { dumpling?, shreddedBento?, coldNoodle?, twoDishRice? }
    marketModalKey: '', // 'dumpling' | 'shreddedBento' | 'coldNoodle' | 'twoDishRice'
    marketModalDraft: null,

    editingOrderId: null,
    pendingDeleteAction: null,
    isSubmitting: false,

    // Step-2 Sub-Option Sheet draft (仙桃居)
    subOptionDraftMainId: '',
    subOptionDraftChoices: {},

    // New Meal Modal draft
    newMealSelectedRestaurantId: '',
  };

  let eventSource = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  const el = {
    restaurantSubtitle: $('restaurantSubtitle'),
    restaurantName: $('restaurantName'),
    syncStatus: $('syncStatus'),

    sessionDisplayBar: $('sessionDisplayBar'),
    lunchDateDisplay: $('lunchDateDisplay'),
    groupNameDisplay: $('groupNameDisplay'),
    openSessionEditBtn: $('openSessionEditBtn'),
    openNewMealBtn: $('openNewMealBtn'),
    openHistoryBtn: $('openHistoryBtn'),
    historyCountBadge: $('historyCountBadge'),

    sessionEditorForm: $('sessionEditorForm'),
    editorLockedRestaurant: $('editorLockedRestaurant'),
    groupNameInput: $('groupNameInput'),
    lunchDateInput: $('lunchDateInput'),
    cancelSessionEditBtn: $('cancelSessionEditBtn'),
    saveSessionBtn: $('saveSessionBtn'),

    historyViewingBanner: $('historyViewingBanner'),
    backToActiveMealBtn: $('backToActiveMealBtn'),

    paidAmountDisplay: $('paidAmountDisplay'),
    paidCountDisplay: $('paidCountDisplay'),
    unpaidAmountDisplay: $('unpaidAmountDisplay'),
    unpaidCountDisplay: $('unpaidCountDisplay'),
    totalAmountDisplay: $('totalAmountDisplay'),
    totalCountDisplay: $('totalCountDisplay'),
    unpaidNamesBar: $('unpaidNamesBar'),
    unpaidNamesPrefix: $('unpaidNamesPrefix'),
    unpaidNamesText: $('unpaidNamesText'),

    tabOrderBtn: $('tabOrderBtn'),
    tabListBtn: $('tabListBtn'),
    tabOrderCount: $('tabOrderCount'),
    orderPanel: $('orderPanel'),
    listPanel: $('listPanel'),

    editModeBanner: $('editModeBanner'),
    editModeTarget: $('editModeTarget'),
    cancelEditOrderBtn: $('cancelEditOrderBtn'),
    submitSuccessBanner: $('submitSuccessBanner'),
    submitSuccessTitle: $('submitSuccessTitle'),
    submitSuccessDetail: $('submitSuccessDetail'),
    goToOrdersBtn: $('goToOrdersBtn'),

    orderForm: $('orderForm'),
    customerNameInput: $('customerNameInput'),
    restaurantNoticeBanner: $('restaurantNoticeBanner'),
    mainSectionCard: $('mainSectionCard'),
    mainSectionTitle: $('mainSectionTitle'),
    mainSectionHint: $('mainSectionHint'),
    mainMenuList: $('mainMenuList'),
    drinkSectionCard: $('drinkSectionCard'),
    drinkSectionTitle: $('drinkSectionTitle'),
    drinkSectionHint: $('drinkSectionHint'),
    drinkMenuList: $('drinkMenuList'),
    customMenuContainer: $('customMenuContainer'),
    orderNoteInput: $('orderNoteInput'),
    quickNotesList: $('quickNotesList'),
    liveTotalPrice: $('liveTotalPrice'),
    liveBreakdownText: $('liveBreakdownText'),
    submitOrderBtn: $('submitOrderBtn'),

    filterAllBtn: $('filterAllBtn'),
    filterUnpaidBtn: $('filterUnpaidBtn'),
    filterAllCount: $('filterAllCount'),
    filterUnpaidCount: $('filterUnpaidCount'),
    copySummaryBtn: $('copySummaryBtn'),
    ordersContainer: $('ordersContainer'),
    addAnotherOrderBtn: $('addAnotherOrderBtn'),

    subOptionModal: $('subOptionModal'),
    subOptionTitle: $('subOptionTitle'),
    subOptionGroupsContainer: $('subOptionGroupsContainer'),
    subOptionLivePrice: $('subOptionLivePrice'),
    closeSubOptionBtn: $('closeSubOptionBtn'),
    confirmSubOptionBtn: $('confirmSubOptionBtn'),

    marketModal: $('marketModal'),
    marketModalEyebrow: $('marketModalEyebrow'),
    marketModalTitle: $('marketModalTitle'),
    marketModalBody: $('marketModalBody'),
    marketModalPrice: $('marketModalPrice'),
    closeMarketModalBtn: $('closeMarketModalBtn'),
    removeMarketItemBtn: $('removeMarketItemBtn'),
    confirmMarketModalBtn: $('confirmMarketModalBtn'),

    newMealModal: $('newMealModal'),
    newMealForm: $('newMealForm'),
    newMealRestaurantList: $('newMealRestaurantList'),
    newMealGroupInput: $('newMealGroupInput'),
    newMealDateInput: $('newMealDateInput'),
    closeNewMealBtn: $('closeNewMealBtn'),
    cancelNewMealBtn: $('cancelNewMealBtn'),
    confirmNewMealBtn: $('confirmNewMealBtn'),

    historyModal: $('historyModal'),
    historyToolbar: $('historyToolbar'),
    historyOldCountHint: $('historyOldCountHint'),
    clearAllHistoryBtn: $('clearAllHistoryBtn'),
    historyListContainer: $('historyListContainer'),
    closeHistoryBtn: $('closeHistoryBtn'),

    deleteModal: $('deleteModal'),
    deleteModalTitle: $('deleteModalTitle'),
    deleteModalDesc: $('deleteModalDesc'),
    cancelDeleteBtn: $('cancelDeleteBtn'),
    confirmDeleteBtn: $('confirmDeleteBtn'),

    adminToggleBtn: $('adminToggleBtn'),
    adminModal: $('adminModal'),
    adminLoginForm: $('adminLoginForm'),
    adminPinInput: $('adminPinInput'),
    cancelAdminBtn: $('cancelAdminBtn'),
    confirmAdminBtn: $('confirmAdminBtn'),

    toast: $('toast'),
  };

  function getTodayHK() {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Hong_Kong',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function getRestaurantById(id) {
    return appState.restaurants.find((r) => r.id === id) || appState.restaurants[0] || null;
  }

  function getCurrentMeal() {
    const meals = appState.serverState.meals || [];
    return (
      meals.find((m) => m.id === appState.viewingMealId) ||
      meals.find((m) => m.id === appState.serverState.activeMealId) ||
      meals[0] ||
      null
    );
  }

  function getCurrentRestaurant() {
    const meal = getCurrentMeal();
    return meal ? getRestaurantById(meal.restaurantId) : appState.restaurants[0] || null;
  }

  function formatDateZh(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '未設定日期';
    const [y, m, d] = isoDate.split('-').map(Number);
    const weekday = WEEKDAYS_ZH[new Date(y, m - 1, d).getDay()];
    return `${m}月${d}日（${weekday}）`;
  }

  function formatDateFullZh(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '未設定日期';
    const [y, m, d] = isoDate.split('-').map(Number);
    const weekday = WEEKDAYS_ZH[new Date(y, m - 1, d).getDay()];
    return `${y}年${m}月${d}日（${weekday}）`;
  }

  function showToast(message, isError = false) {
    el.toast.textContent = message;
    el.toast.classList.toggle('is-error', isError);
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2600);
  }

  async function apiRequest(url, options = {}) {
    const extraHeaders = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (appState.adminPin && !extraHeaders['X-Admin-Pin']) {
      extraHeaders['X-Admin-Pin'] = appState.adminPin;
    }

    const res = await fetch(url, {
      ...options,
      headers: extraHeaders,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && url !== '/api/admin/verify' && appState.isAdmin) {
        lockAdminMode(false);
      }
      throw new Error(data.error || `操作失敗（${res.status}）`);
    }
    return data;
  }

  function saveAdminPinLocal(pin) {
    try {
      if (pin) localStorage.setItem(ADMIN_STORAGE_KEY, pin);
      else localStorage.removeItem(ADMIN_STORAGE_KEY);
    } catch {}
  }

  function loadAdminPinLocal() {
    try {
      return localStorage.getItem(ADMIN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  }

  function openAdminModal() {
    el.adminPinInput.value = '';
    el.adminModal.hidden = false;
    setTimeout(() => el.adminPinInput.focus(), 40);
  }

  function closeAdminModal() {
    el.adminModal.hidden = true;
    el.adminPinInput.value = '';
  }

  function lockAdminMode(notify = true) {
    appState.isAdmin = false;
    appState.adminPin = '';
    saveAdminPinLocal('');
    closeSessionEditor();
    closeNewMealModal();
    if (appState.editingOrderId) exitEditMode(true);
    renderAll();
    if (!el.historyModal.hidden) renderHistoryList();
    if (notify) showToast('已鎖定負責人模式');
  }

  async function verifyAndUnlockAdmin(pin, silent = false) {
    const clean = (pin || '').trim();
    if (!clean) return false;
    try {
      await apiRequest('/api/admin/verify', {
        method: 'POST',
        body: JSON.stringify({ pin: clean }),
      });
      appState.isAdmin = true;
      appState.adminPin = clean;
      saveAdminPinLocal(clean);
      closeAdminModal();
      renderAll();
      if (!el.historyModal.hidden) renderHistoryList();
      if (!silent) showToast('已解鎖負責人模式');
      return true;
    } catch (err) {
      saveAdminPinLocal('');
      if (!silent) showToast(err.message || '負責人密碼不正確', true);
      return false;
    }
  }

  function setSyncBadge(status) {
    el.syncStatus.classList.remove('is-online', 'is-offline');
    if (status === 'online') {
      el.syncStatus.textContent = '即時同步';
      el.syncStatus.classList.add('is-online');
    } else if (status === 'offline') {
      el.syncStatus.textContent = '重新連線中…';
      el.syncStatus.classList.add('is-offline');
    } else {
      el.syncStatus.textContent = '連線中…';
    }
  }

  function applyRestaurantTheme(restaurant) {
    if (!restaurant || !restaurant.theme) return;
    const t = restaurant.theme;
    const root = document.documentElement.style;
    root.setProperty('--bg-paper', t.pageBg);
    root.setProperty('--bg-card', t.cardBg);
    root.setProperty('--bg-soft', t.softBg);
    root.setProperty('--bg-hover', t.hoverBg);
    root.setProperty('--ink-primary', t.inkPrimary);
    root.setProperty('--ink-secondary', t.inkSecondary);
    root.setProperty('--ink-muted', t.inkMuted);
    root.setProperty('--border-subtle', t.borderSubtle);
    root.setProperty('--border-strong', t.borderStrong);
    root.setProperty('--accent', t.accent);
    root.setProperty('--accent-hover', t.accentHover);
    root.setProperty('--accent-soft', t.accentSoft);
    root.setProperty('--accent-border', t.accentBorder);
    root.setProperty('--accent-ink', t.accentInk);
  }

  function setActiveTab(tab) {
    appState.activeTab = tab;
    const isOrder = tab === 'order';
    el.tabOrderBtn.classList.toggle('is-active', isOrder);
    el.tabListBtn.classList.toggle('is-active', !isOrder);
    el.tabOrderBtn.setAttribute('aria-selected', String(isOrder));
    el.tabListBtn.setAttribute('aria-selected', String(!isOrder));
    el.orderPanel.classList.toggle('is-visible', isOrder);
    el.listPanel.classList.toggle('is-visible', !isOrder);
  }

  function clearOrderFormDraft() {
    appState.selectedMainId = '';
    appState.selectedSubOptions = {};
    appState.selectedDrinkId = '';
    appState.multiCardItems = {};
    appState.multiCardSurcharges = {};
    appState.marketSelections = {};
    appState.editingOrderId = null;
    el.editModeBanner.hidden = true;
    el.customerNameInput.value = '';
    el.orderNoteInput.value = '';
  }

  function applyServerState(nextState) {
    if (!nextState) return;
    const prevActiveMealId = appState.serverState.activeMealId;
    const wasFollowingActive = !appState.viewingMealId || appState.viewingMealId === prevActiveMealId;

    appState.serverState = nextState;

    const viewingDeleted =
      appState.viewingMealId && !nextState.meals.some((m) => m.id === appState.viewingMealId);

    if (wasFollowingActive || viewingDeleted) {
      if ((prevActiveMealId && prevActiveMealId !== nextState.activeMealId) || viewingDeleted) {
        clearOrderFormDraft();
        el.submitSuccessBanner.hidden = true;
      }
      appState.viewingMealId = nextState.activeMealId;
      if (viewingDeleted && prevActiveMealId) {
        showToast('呢份舊餐記錄已被刪除，已返回目前點餐');
      }
    }

    const meal = getCurrentMeal();
    if (
      appState.editingOrderId &&
      (!meal || !meal.orders.some((o) => o.id === appState.editingOrderId))
    ) {
      exitEditMode(true);
      showToast('你正在修改嘅訂單已被刪除', true);
    }

    renderAll();
    if (!el.historyModal.hidden) {
      renderHistoryList();
    }
  }

  /* ===========================
     Calculation Helpers (All 3 Order Modes)
     =========================== */
  function computeDishSelection(dish, subOptionsMap) {
    if (!dish) return { price: 0, labels: [], isComplete: false };
    const groups = Array.isArray(dish.optionGroups) ? dish.optionGroups : [];
    let delta = 0;
    const labels = [];
    let isComplete = true;

    for (const group of groups) {
      const chosenId = subOptionsMap?.[group.id] || '';
      const choice = (group.choices || []).find((c) => c.id === chosenId);
      if (choice) {
        delta += Number(choice.priceDelta) || 0;
        labels.push(choice.label);
      } else if (group.required !== false) {
        isComplete = false;
      }
    }

    return {
      price: (Number(dish.price) || 0) + delta,
      labels,
      isComplete,
    };
  }

  function computeMultiCardDraft(restaurant) {
    const picked = [];
    let total = 0;
    for (const cat of restaurant.categories || []) {
      for (const item of cat.items || []) {
        const qty = Number(appState.multiCardItems[item.id]) || 0;
        if (qty > 0) {
          const lineTotal = item.price * qty;
          total += lineTotal;
          picked.push({
            id: item.id,
            name: item.name,
            qty,
            lineTotal,
            label: qty > 1 ? `${item.name} ×${qty}` : item.name,
          });
        }
      }
    }
    const surcharges = [];
    for (const sc of restaurant.surcharges || []) {
      const qty = Number(appState.multiCardSurcharges[sc.id]) || 0;
      if (qty > 0) {
        const lineTotal = sc.price * qty;
        total += lineTotal;
        surcharges.push({
          id: sc.id,
          name: sc.name,
          qty,
          lineTotal,
          label: `${sc.name} ×${qty}`,
        });
      }
    }
    return { picked, surcharges, total };
  }

  function computeMarketItem(restaurant, key, draft) {
    const cfg = restaurant.marketConfig;
    if (!cfg || !draft) return { valid: false, price: 0, summary: '', reason: '' };

    if (key === 'dumpling') {
      const dCfg = cfg.dumpling;
      const valid = dCfg.flavors.includes(draft.flavor) && (Number(draft.packs) || 0) >= 1;
      const packs = Math.max(1, Number(draft.packs) || 1);
      const sausages = Math.max(0, Number(draft.sausages) || 0);
      const price = packs * dCfg.unitPrice + sausages * dCfg.sausagePrice;
      const parts = [`${draft.flavor || '未揀口味'} ${packs}份(${packs * dCfg.piecesPerPack}隻)`];
      if (draft.sauces && draft.sauces.length) parts.push(`醬：${draft.sauces.join('、')}`);
      if (sausages > 0) parts.push(`台灣腸 ×${sausages}`);
      return { valid, price, summary: parts.join('｜'), reason: valid ? '' : '請先揀口味' };
    }

    if (key === 'shreddedBento') {
      const bCfg = cfg.shreddedBento;
      const baseOk = bCfg.bases.includes(draft.base);
      const sauceObj = bCfg.sauces.find((s) => s.id === draft.sauceId) || null;
      const step3Mode = draft.step3Mode === 'tasty2' ? 'tasty2' : 'royal1';
      const step3Ok =
        step3Mode === 'royal1'
          ? bCfg.royalMains.includes(draft.royalMain)
          : Array.isArray(draft.tastyPick) && draft.tastyPick.length === 2;
      const valid = baseOk && Boolean(sauceObj) && step3Ok;
      const extraNoodle = draft.base === '撈麵' && Boolean(draft.extraNoodle);
      const royalAddons = Array.isArray(draft.royalAddons) ? draft.royalAddons : [];
      const tastyAddons = Array.isArray(draft.tastyAddons) ? draft.tastyAddons : [];
      const price =
        bCfg.basePrice +
        (extraNoodle ? bCfg.extraNoodlePrice : 0) +
        (sauceObj ? Number(sauceObj.priceDelta) || 0 : 0) +
        royalAddons.length * bCfg.royalAddonPrice +
        tastyAddons.length * bCfg.tastyAddonPrice;

      const parts = [];
      if (baseOk) parts.push(extraNoodle ? `${draft.base}(加底)` : draft.base);
      if (sauceObj) parts.push(sauceObj.label);
      if (step3Ok) {
        parts.push(step3Mode === 'royal1' ? draft.royalMain : `惹味2選：${draft.tastyPick.join('+')}`);
      }
      if (royalAddons.length) parts.push(`加皇牌：${royalAddons.join('+')}`);
      if (tastyAddons.length) parts.push(`加惹味：${tastyAddons.join('+')}`);

      let reason = '';
      if (!baseOk) reason = '請揀第一步主食';
      else if (!sauceObj) reason = '請揀第二步醬汁';
      else if (!step3Ok) reason = step3Mode === 'royal1' ? '請揀第三步主菜' : '請揀啱 2 款惹味之選';

      return { valid, price, summary: parts.join('・'), reason };
    }

    if (key === 'coldNoodle') {
      const cCfg = cfg.coldNoodle;
      const sauceObj = cCfg.sauces.find((s) => s.id === draft.sauceId) || null;
      const valid = Boolean(sauceObj);
      const price = cCfg.basePrice + (sauceObj ? Number(sauceObj.priceDelta) || 0 : 0);
      return {
        valid,
        price,
        summary: sauceObj ? sauceObj.label : '',
        reason: valid ? '' : '請揀一款醬汁',
      };
    }

    if (key === 'twoDishRice') {
      const rCfg = cfg.twoDishRice;
      const preset = Array.isArray(draft.dishes) ? draft.dishes : [];
      const customRaw = Array.isArray(draft.customDishes) ? draft.customDishes : [];
      const customFilled = customRaw.map((s) => (s || '').trim()).filter(Boolean);
      const slotsCount = preset.length + customRaw.length;
      const allFilled = customRaw.every((s) => (s || '').trim().length > 0);
      const valid = slotsCount === rCfg.requiredCount && allFilled && preset.length + customFilled.length === rCfg.requiredCount;
      const combined = [...preset, ...customFilled];
      let reason = '';
      if (slotsCount < rCfg.requiredCount) reason = `仲差 ${rCfg.requiredCount - slotsCount} 款餸`;
      else if (slotsCount > rCfg.requiredCount) reason = `最多只可揀 ${rCfg.requiredCount} 款餸`;
      else if (!allFilled) reason = '請填寫「其他」嘅餸名';
      return { valid, price: rCfg.price, summary: combined.join(' ＋ '), reason };
    }

    return { valid: false, price: 0, summary: '', reason: '' };
  }

  function computeMarketTotals(restaurant) {
    const keys = ['dumpling', 'shreddedBento', 'coldNoodle', 'twoDishRice'];
    const labels = {
      dumpling: '餃子',
      shreddedBento: '手撕便當',
      coldNoodle: '涼拌雞絲粉皮',
      twoDishRice: '兩餸飯',
    };
    let total = 0;
    const picked = [];
    for (const k of keys) {
      const sel = appState.marketSelections[k];
      if (sel && sel.enabled) {
        const res = computeMarketItem(restaurant, k, sel);
        total += res.price;
        picked.push({ key: k, label: `${labels[k]} $${res.price}`, summary: res.summary, price: res.price });
      }
    }
    return { picked, total };
  }

  function splitNoteTokens(text) {
    return text
      .split(/[、,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function getUnpaidPeopleSummary(unpaidOrders) {
    const counts = new Map();
    for (const order of unpaidOrders) {
      counts.set(order.name, (counts.get(order.name) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => (count > 1 ? `${name}（${count}份）` : name));
  }

  /* ===========================
     Rendering Functions
     =========================== */
  function renderHeader() {
    const meal = getCurrentMeal();
    const restaurant = getCurrentRestaurant();
    if (!meal || !restaurant) return;

    applyRestaurantTheme(restaurant);

    el.restaurantName.textContent = restaurant.name;
    el.restaurantSubtitle.textContent = restaurant.subtitle || '今日鎖定餐廳';
    el.lunchDateDisplay.textContent = formatDateZh(meal.lunchDate);
    el.groupNameDisplay.textContent = meal.groupName;
    el.historyCountBadge.textContent = String((appState.serverState.meals || []).length);
    document.title = '友愛午餐網頁';

    el.openSessionEditBtn.hidden = !appState.isAdmin;
    el.openNewMealBtn.hidden = !appState.isAdmin;
    el.adminToggleBtn.textContent = appState.isAdmin ? '🔓 負責人' : '🔒 負責人';
    el.adminToggleBtn.classList.toggle('is-admin-unlocked', appState.isAdmin);
    if (!appState.isAdmin) {
      el.sessionEditorForm.hidden = true;
      el.sessionDisplayBar.hidden = false;
    }

    const isViewingOldMeal = meal.id !== appState.serverState.activeMealId;
    el.historyViewingBanner.hidden = !isViewingOldMeal;
  }

  function renderSummary() {
    const meal = getCurrentMeal();
    const orders = meal ? meal.orders : [];
    let paidSum = 0;
    let unpaidSum = 0;
    let paidCount = 0;
    const unpaidOrders = [];

    for (const order of orders) {
      const amt = Number(order.total) || 0;
      if (order.paid) {
        paidSum += amt;
        paidCount += 1;
      } else {
        unpaidSum += amt;
        unpaidOrders.push(order);
      }
    }

    const totalSum = paidSum + unpaidSum;
    const unpaidCount = unpaidOrders.length;

    el.paidAmountDisplay.textContent = `$${paidSum}`;
    el.paidCountDisplay.textContent = `${paidCount} 單`;
    el.unpaidAmountDisplay.textContent = `$${unpaidSum}`;
    el.unpaidCountDisplay.textContent = `${unpaidCount} 單`;
    el.totalAmountDisplay.textContent = `$${totalSum}`;
    el.totalCountDisplay.textContent = `${orders.length} 單`;

    el.tabOrderCount.textContent = String(orders.length);
    el.filterAllCount.textContent = `(${orders.length})`;
    el.filterUnpaidCount.textContent = `(${unpaidCount})`;
    el.copySummaryBtn.disabled = orders.length === 0;

    el.unpaidNamesBar.classList.remove('has-unpaid', 'all-paid');
    if (orders.length === 0) {
      el.unpaidNamesPrefix.textContent = '狀態：';
      el.unpaidNamesText.textContent = '暫時未有訂單，快啲落第一張單啦！';
    } else if (unpaidCount === 0) {
      el.unpaidNamesBar.classList.add('all-paid');
      el.unpaidNamesPrefix.textContent = '收款完成：';
      el.unpaidNamesText.textContent = '全部已付清 ✓';
    } else {
      el.unpaidNamesBar.classList.add('has-unpaid');
      el.unpaidNamesPrefix.textContent = `仲爭（${unpaidCount}）：`;
      el.unpaidNamesText.textContent = getUnpaidPeopleSummary(unpaidOrders).join('、');
    }
  }

  function renderSaizeriyaMenu(restaurant) {
    el.customMenuContainer.innerHTML = '';

    // Category Quick Jump Strip
    const jumpBar = document.createElement('div');
    jumpBar.className = 'cat-jump-bar';
    for (const cat of restaurant.categories || []) {
      const pickedInCat = (cat.items || []).reduce(
        (acc, it) => acc + (Number(appState.multiCardItems[it.id]) || 0),
        0
      );
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `cat-jump-pill${pickedInCat > 0 ? ' has-picked' : ''}`;
      pill.textContent = pickedInCat > 0 ? `${cat.label} (${pickedInCat})` : cat.label;
      pill.addEventListener('click', () => {
        const target = document.getElementById(`sz-cat-${cat.id}`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      jumpBar.appendChild(pill);
    }
    el.customMenuContainer.appendChild(jumpBar);

    // Categories
    for (const cat of restaurant.categories || []) {
      const section = document.createElement('div');
      section.className = 'section-card';
      section.id = `sz-cat-${cat.id}`;

      const heading = document.createElement('div');
      heading.className = 'section-heading';
      const title = document.createElement('h2');
      title.className = 'section-title';
      title.textContent = cat.label;
      const badge = document.createElement('span');
      badge.className = 'section-badge';
      badge.textContent = cat.hint || '';
      heading.append(title, badge);
      section.appendChild(heading);

      if (cat.infoOnly) {
        const info = document.createElement('div');
        info.className = 'info-only-box';
        info.textContent = cat.infoOnly;
        section.appendChild(info);
      } else {
        const grid = document.createElement('div');
        grid.className = 'dish-card-grid';

        for (const item of cat.items || []) {
          const qty = Number(appState.multiCardItems[item.id]) || 0;
          const isSelected = qty > 0;

          const card = document.createElement('div');
          card.className = `dish-card${isSelected ? ' is-selected' : ''}`;
          card.setAttribute('role', 'button');
          card.tabIndex = 0;

          const top = document.createElement('div');
          top.className = 'dish-card-top';
          const nameSpan = document.createElement('span');
          nameSpan.className = 'dish-name';
          nameSpan.textContent = item.name;
          const check = document.createElement('span');
          check.className = 'dish-check';
          check.textContent = '✓';
          top.append(nameSpan, check);
          card.appendChild(top);

          const bottom = document.createElement('div');
          bottom.className = 'dish-card-bottom';
          const priceSpan = document.createElement('span');
          priceSpan.className = 'dish-price';
          priceSpan.textContent = `$${item.price}`;
          bottom.appendChild(priceSpan);

          if (isSelected) {
            const stepper = document.createElement('div');
            stepper.className = 'qty-stepper';

            const minusBtn = document.createElement('button');
            minusBtn.type = 'button';
            minusBtn.className = 'qty-btn';
            minusBtn.textContent = '−';
            minusBtn.setAttribute('aria-label', `減少 ${item.name}`);
            minusBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              if (qty <= 1) delete appState.multiCardItems[item.id];
              else appState.multiCardItems[item.id] = qty - 1;
              renderMenuOptions();
              renderLiveTotal();
            });

            const val = document.createElement('span');
            val.className = 'qty-val';
            val.textContent = String(qty);

            const plusBtn = document.createElement('button');
            plusBtn.type = 'button';
            plusBtn.className = 'qty-btn';
            plusBtn.textContent = '+';
            plusBtn.setAttribute('aria-label', `增加 ${item.name}`);
            plusBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              appState.multiCardItems[item.id] = Math.min(20, qty + 1);
              renderMenuOptions();
              renderLiveTotal();
            });

            stepper.append(minusBtn, val, plusBtn);
            bottom.appendChild(stepper);
          }

          card.appendChild(bottom);

          const toggleItem = () => {
            if (isSelected) delete appState.multiCardItems[item.id];
            else appState.multiCardItems[item.id] = 1;
            renderMenuOptions();
            renderLiveTotal();
          };
          card.addEventListener('click', toggleItem);
          card.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleItem();
            }
          });

          grid.appendChild(card);
        }

        section.appendChild(grid);
      }

      el.customMenuContainer.appendChild(section);
    }

    // Optional Surcharges (外賣包裝 $1/個, 外賣餐具 $1/套 — default unchecked)
    if (Array.isArray(restaurant.surcharges) && restaurant.surcharges.length > 0) {
      const scSection = document.createElement('div');
      scSection.className = 'section-card';
      scSection.innerHTML = `
        <div class="section-heading">
          <h2 class="section-title">可選附加費</h2>
          <span class="section-badge">預設唔揀</span>
        </div>
      `;
      const grid = document.createElement('div');
      grid.className = 'dish-card-grid';

      for (const sc of restaurant.surcharges) {
        const qty = Number(appState.multiCardSurcharges[sc.id]) || 0;
        const isSelected = qty > 0;

        const card = document.createElement('div');
        card.className = `dish-card${isSelected ? ' is-selected' : ''}`;
        card.setAttribute('role', 'button');
        card.tabIndex = 0;

        const top = document.createElement('div');
        top.className = 'dish-card-top';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'dish-name';
        nameSpan.textContent = sc.name;
        const check = document.createElement('span');
        check.className = 'dish-check';
        check.textContent = '✓';
        top.append(nameSpan, check);

        const bottom = document.createElement('div');
        bottom.className = 'dish-card-bottom';
        const priceSpan = document.createElement('span');
        priceSpan.className = 'dish-price';
        priceSpan.textContent = `$${sc.price}/${sc.unit || '個'}`;
        bottom.appendChild(priceSpan);

        if (isSelected) {
          const stepper = document.createElement('div');
          stepper.className = 'qty-stepper';
          const minus = document.createElement('button');
          minus.type = 'button';
          minus.className = 'qty-btn';
          minus.textContent = '−';
          minus.addEventListener('click', (e) => {
            e.stopPropagation();
            if (qty <= 1) delete appState.multiCardSurcharges[sc.id];
            else appState.multiCardSurcharges[sc.id] = qty - 1;
            renderMenuOptions();
            renderLiveTotal();
          });
          const val = document.createElement('span');
          val.className = 'qty-val';
          val.textContent = String(qty);
          const plus = document.createElement('button');
          plus.type = 'button';
          plus.className = 'qty-btn';
          plus.textContent = '+';
          plus.addEventListener('click', (e) => {
            e.stopPropagation();
            appState.multiCardSurcharges[sc.id] = Math.min(20, qty + 1);
            renderMenuOptions();
            renderLiveTotal();
          });
          stepper.append(minus, val, plus);
          bottom.appendChild(stepper);
        }

        card.append(top, bottom);
        const toggleSc = () => {
          if (isSelected) delete appState.multiCardSurcharges[sc.id];
          else appState.multiCardSurcharges[sc.id] = 1;
          renderMenuOptions();
          renderLiveTotal();
        };
        card.addEventListener('click', toggleSc);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleSc();
          }
        });
        grid.appendChild(card);
      }

      scSection.appendChild(grid);
      el.customMenuContainer.appendChild(scSection);
    }
  }

  function renderYauOiMarketMenu(restaurant) {
    el.customMenuContainer.innerHTML = '';

    const sections = [
      {
        title: '1. 餃子',
        badge: '$10 / 6隻',
        cards: [
          {
            key: 'dumpling',
            name: '餃子（白菜餃／韭菜餃／雙拼）',
            subtitle: '每份6隻 $10，可多份・多選醬汁・可加台灣腸 $7/條',
            defaultPrice: '$10/6隻',
          },
        ],
      },
      {
        title: '2. 添寶手撕雞',
        badge: '$38 起',
        cards: [
          {
            key: 'shreddedBento',
            code: 'a',
            name: '手撕便當（送飲品）',
            subtitle: '分三步揀：撈麵/飯 → 醬汁 → 主菜或惹味2款（可追加）',
            defaultPrice: '$38',
          },
          {
            key: 'coldNoodle',
            code: 'b',
            name: '涼拌雞絲粉皮',
            subtitle: '醬汁4選1，改WASABI醬／黑松露醬另加 $10',
            defaultPrice: '$38',
          },
        ],
      },
      {
        title: '3. 兩餸飯',
        badge: '任選2款餸',
        cards: [
          {
            key: 'twoDishRice',
            name: '兩餸飯',
            subtitle: '17款餸任選剛好2款（名單以外可用「其他」自填）',
            defaultPrice: '$32',
          },
        ],
      },
    ];

    for (const sec of sections) {
      const secEl = document.createElement('div');
      secEl.className = 'section-card';
      secEl.innerHTML = `
        <div class="section-heading">
          <h2 class="section-title">${sec.title}</h2>
          <span class="section-badge">${sec.badge}</span>
        </div>
      `;

      const grid = document.createElement('div');
      grid.className = 'dish-card-grid';

      for (const c of sec.cards) {
        const currentSel = appState.marketSelections[c.key];
        const isSelected = Boolean(currentSel && currentSel.enabled);
        const calc = isSelected ? computeMarketItem(restaurant, c.key, currentSel) : null;

        const card = document.createElement('div');
        card.className = `dish-card${isSelected ? ' is-selected' : ''}`;
        card.setAttribute('role', 'button');
        card.tabIndex = 0;

        const top = document.createElement('div');
        top.className = 'dish-card-top';
        const titleGroup = document.createElement('div');
        titleGroup.className = 'dish-title-group';
        if (c.code) {
          const codeEl = document.createElement('span');
          codeEl.className = 'dish-code';
          codeEl.textContent = c.code;
          titleGroup.appendChild(codeEl);
        }
        const nameSpan = document.createElement('span');
        nameSpan.className = 'dish-name';
        nameSpan.textContent = c.name;
        titleGroup.appendChild(nameSpan);

        const check = document.createElement('span');
        check.className = 'dish-check';
        check.textContent = '✓';
        top.append(titleGroup, check);
        card.appendChild(top);

        const sub = document.createElement('p');
        sub.className = 'dish-subtitle';
        sub.textContent = c.subtitle;
        card.appendChild(sub);

        if (isSelected && calc && calc.summary) {
          const chosen = document.createElement('div');
          chosen.className = 'dish-chosen-combo';
          chosen.textContent = `已揀：${calc.summary}`;
          card.appendChild(chosen);
        }

        const bottom = document.createElement('div');
        bottom.className = 'dish-card-bottom';
        const priceSpan = document.createElement('span');
        priceSpan.className = 'dish-price';
        priceSpan.textContent = isSelected && calc ? `$${calc.price}` : c.defaultPrice;
        bottom.appendChild(priceSpan);

        const rightActions = document.createElement('div');
        rightActions.className = 'market-card-actions';

        if (isSelected) {
          const clearBtn = document.createElement('button');
          clearBtn.type = 'button';
          clearBtn.className = 'btn-card-clear';
          clearBtn.textContent = '取消';
          clearBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            delete appState.marketSelections[c.key];
            renderMenuOptions();
            renderLiveTotal();
          });
          rightActions.appendChild(clearBtn);
        }

        const hint = document.createElement('span');
        hint.className = 'dish-step-hint';
        hint.textContent = isSelected ? '修改配搭' : '點入揀選 →';
        rightActions.appendChild(hint);

        bottom.appendChild(rightActions);
        card.appendChild(bottom);

        const openCfg = () => openMarketModal(c.key);
        card.addEventListener('click', openCfg);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openCfg();
          }
        });

        grid.appendChild(card);
      }

      secEl.appendChild(grid);
      el.customMenuContainer.appendChild(secEl);
    }
  }

  function renderMenuOptions() {
    const restaurant = getCurrentRestaurant();
    if (!restaurant) return;

    // Show restaurant-specific notice banner if defined (e.g. Saizeriya 30min wait)
    if (restaurant.notice) {
      el.restaurantNoticeBanner.textContent = restaurant.notice;
      el.restaurantNoticeBanner.hidden = false;
    } else {
      el.restaurantNoticeBanner.hidden = true;
    }

    const orderMode = restaurant.orderMode || 'standard';

    if (orderMode === 'multi-card') {
      el.mainSectionCard.hidden = true;
      el.drinkSectionCard.hidden = true;
      el.customMenuContainer.hidden = false;
      renderSaizeriyaMenu(restaurant);
    } else if (orderMode === 'yau-oi-market') {
      el.mainSectionCard.hidden = true;
      el.drinkSectionCard.hidden = true;
      el.customMenuContainer.hidden = false;
      renderYauOiMarketMenu(restaurant);
    } else {
      el.mainSectionCard.hidden = false;
      el.customMenuContainer.hidden = true;
      el.mainSectionTitle.textContent = restaurant.mainSectionLabel || '精選主食';
      el.mainSectionHint.textContent = restaurant.mainHint || '必揀一款';

      // Standard Card-Style Mains Grid (Mamma Mia / 仙桃居)
      el.mainMenuList.innerHTML = '';
      for (const item of restaurant.mains || []) {
        const hasSubOptions = Array.isArray(item.optionGroups) && item.optionGroups.length > 0;
        const isSelected = appState.selectedMainId === item.id;
        const computed = isSelected ? computeDishSelection(item, appState.selectedSubOptions) : null;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'dish-card';
        card.setAttribute('role', 'radio');
        card.setAttribute('aria-checked', String(isSelected));
        if (isSelected) card.classList.add('is-selected');

        const top = document.createElement('div');
        top.className = 'dish-card-top';

        const titleGroup = document.createElement('div');
        titleGroup.className = 'dish-title-group';
        if (item.code) {
          const codeBadge = document.createElement('span');
          codeBadge.className = 'dish-code';
          codeBadge.textContent = item.code;
          titleGroup.appendChild(codeBadge);
        }
        const nameSpan = document.createElement('span');
        nameSpan.className = 'dish-name';
        nameSpan.textContent = item.name;
        titleGroup.appendChild(nameSpan);

        const check = document.createElement('span');
        check.className = 'dish-check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';

        top.append(titleGroup, check);
        card.appendChild(top);

        if (item.subtitle) {
          const sub = document.createElement('p');
          sub.className = 'dish-subtitle';
          sub.textContent = item.subtitle;
          card.appendChild(sub);
        }

        if (isSelected && hasSubOptions && computed.labels.length > 0) {
          const chosenBox = document.createElement('div');
          chosenBox.className = 'dish-chosen-combo';
          chosenBox.textContent = `已揀：${computed.labels.join('・')}`;
          card.appendChild(chosenBox);
        }

        const bottom = document.createElement('div');
        bottom.className = 'dish-card-bottom';

        const priceSpan = document.createElement('span');
        priceSpan.className = 'dish-price';
        if (isSelected && computed && computed.isComplete) {
          priceSpan.textContent = `$${computed.price}`;
        } else {
          priceSpan.textContent = item.displayPrice || `$${item.price}`;
        }
        bottom.appendChild(priceSpan);

        if (hasSubOptions) {
          const hint = document.createElement('span');
          hint.className = 'dish-step-hint';
          hint.textContent = isSelected ? '改配搭' : '揀配搭 →';
          bottom.appendChild(hint);
        }

        card.appendChild(bottom);

        card.addEventListener('click', () => {
          if (hasSubOptions) {
            openSubOptionSheet(item);
          } else {
            appState.selectedMainId = item.id;
            appState.selectedSubOptions = {};
            renderMenuOptions();
            renderLiveTotal();
          }
        });

        el.mainMenuList.appendChild(card);
      }

      // Drinks Card Grid
      const drinks = Array.isArray(restaurant.drinks) ? restaurant.drinks : [];
      if (drinks.length === 0) {
        el.drinkSectionCard.hidden = true;
        appState.selectedDrinkId = '';
      } else {
        el.drinkSectionCard.hidden = false;
        el.drinkSectionTitle.textContent = restaurant.drinkSectionLabel || '加配飲品';
        el.drinkSectionHint.textContent = restaurant.drinkHint || '可選一款，或唔加';

        el.drinkMenuList.innerHTML = '';
        const drinkItems = [{ id: '', name: '唔要飲品', price: 0, isNone: true }, ...drinks];

        for (const drink of drinkItems) {
          const isSelected = appState.selectedDrinkId === drink.id;
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'dish-card drink-card';
          if (drink.isNone) card.classList.add('is-none');
          if (isSelected) card.classList.add('is-selected');
          card.setAttribute('role', 'radio');
          card.setAttribute('aria-checked', String(isSelected));

          const top = document.createElement('div');
          top.className = 'dish-card-top';

          const nameSpan = document.createElement('span');
          nameSpan.className = 'dish-name';
          nameSpan.textContent = drink.name;

          const check = document.createElement('span');
          check.className = 'dish-check';
          check.setAttribute('aria-hidden', 'true');
          check.textContent = '✓';

          top.append(nameSpan, check);

          const bottom = document.createElement('div');
          bottom.className = 'dish-card-bottom';
          const priceSpan = document.createElement('span');
          priceSpan.className = 'dish-price';
          priceSpan.textContent = drink.isNone ? '$0' : `+$${drink.price}`;
          bottom.appendChild(priceSpan);

          card.append(top, bottom);
          card.addEventListener('click', () => {
            appState.selectedDrinkId =
              !drink.isNone && appState.selectedDrinkId === drink.id ? '' : drink.id;
            renderMenuOptions();
            renderLiveTotal();
          });

          el.drinkMenuList.appendChild(card);
        }
      }
    }

    // Quick Note Chips
    const quickNotes = Array.isArray(restaurant.quickNotes) ? restaurant.quickNotes : [];
    const currentTokens = splitNoteTokens(el.orderNoteInput.value);
    el.quickNotesList.innerHTML = '';
    for (const label of quickNotes) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'note-chip';
      if (currentTokens.includes(label)) chip.classList.add('is-active');
      chip.textContent = label;
      chip.addEventListener('click', () => {
        const next = splitNoteTokens(el.orderNoteInput.value);
        const idx = next.indexOf(label);
        if (idx >= 0) next.splice(idx, 1);
        else next.push(label);
        el.orderNoteInput.value = next.join('、');
        renderMenuOptions();
      });
      el.quickNotesList.appendChild(chip);
    }
  }

  function renderLiveTotal() {
    const restaurant = getCurrentRestaurant();
    if (!restaurant) return;
    const orderMode = restaurant.orderMode || 'standard';

    if (orderMode === 'multi-card') {
      const calc = computeMultiCardDraft(restaurant);
      el.liveTotalPrice.textContent = `$${calc.total}`;
      if (calc.picked.length === 0) {
        el.liveBreakdownText.textContent = '請點選餐點卡片（可多選）';
      } else {
        const parts = [...calc.picked.map((p) => p.label), ...calc.surcharges.map((s) => s.label)];
        el.liveBreakdownText.textContent = parts.join(' ＋ ');
      }
    } else if (orderMode === 'yau-oi-market') {
      const calc = computeMarketTotals(restaurant);
      el.liveTotalPrice.textContent = `$${calc.total}`;
      if (calc.picked.length === 0) {
        el.liveBreakdownText.textContent = '請點入揀選餃子、添寶手撕雞或兩餸飯';
      } else {
        el.liveBreakdownText.textContent = calc.picked.map((p) => p.label).join(' ＋ ');
      }
    } else {
      const main = (restaurant.mains || []).find((m) => m.id === appState.selectedMainId) || null;
      const drink = (restaurant.drinks || []).find((d) => d.id === appState.selectedDrinkId) || null;
      const dishCalc = computeDishSelection(main, appState.selectedSubOptions);
      const total = dishCalc.price + (drink ? Number(drink.price) : 0);

      el.liveTotalPrice.textContent = `$${total}`;
      if (!main) {
        el.liveBreakdownText.textContent = `請先揀一款${restaurant.mainSectionLabel || '主食'}`;
      } else {
        const prefix = main.code ? `${main.code}. ` : '';
        const comboText = dishCalc.labels.length ? `（${dishCalc.labels.join('・')}）` : '';
        const mainSummary = `${prefix}${main.name}${comboText} $${dishCalc.price}`;
        el.liveBreakdownText.textContent = drink
          ? `${mainSummary} ＋ ${drink.name} +$${drink.price}`
          : mainSummary;
      }
    }

    el.submitOrderBtn.textContent = appState.editingOrderId ? '儲存修改' : '確認落單';
  }

  function renderOrdersList() {
    const meal = getCurrentMeal();
    const allOrders = meal ? meal.orders : [];
    const filtered =
      appState.filter === 'unpaid' ? allOrders.filter((o) => !o.paid) : allOrders;

    el.filterAllBtn.classList.toggle('is-active', appState.filter === 'all');
    el.filterUnpaidBtn.classList.toggle('is-active', appState.filter === 'unpaid');

    el.ordersContainer.innerHTML = '';

    if (allOrders.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <p class="empty-title">呢一餐仲未有人落單</p>
        <p class="empty-desc">喺「點餐落單」填名揀好餐點，提交後所有人部手機都會即刻睇到。</p>
      `;
      el.ordersContainer.appendChild(empty);
      return;
    }

    if (filtered.length === 0 && appState.filter === 'unpaid') {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <p class="empty-title">全部單都已經付款 ✓</p>
        <p class="empty-desc">目前冇未付款嘅訂單，撳「全部」可以睇返所有紀錄。</p>
      `;
      el.ordersContainer.appendChild(empty);
      return;
    }

    filtered.forEach((order) => {
      const originalIndex = allOrders.findIndex((o) => o.id === order.id) + 1;
      const card = document.createElement('article');
      card.className = 'order-card';
      if (order.paid) card.classList.add('is-paid');
      if (appState.editingOrderId === order.id) card.classList.add('is-editing');

      const head = document.createElement('div');
      head.className = 'order-card-head';

      const person = document.createElement('div');
      person.className = 'order-person';
      const idxSpan = document.createElement('span');
      idxSpan.className = 'order-index';
      idxSpan.textContent = `#${originalIndex}`;
      const nameEl = document.createElement('h3');
      nameEl.className = 'order-name';
      nameEl.textContent = order.name;
      person.append(idxSpan, nameEl);

      const rightHead = document.createElement('div');
      rightHead.className = 'order-right-head';
      const totalEl = document.createElement('span');
      totalEl.className = 'order-total';
      totalEl.textContent = `$${order.total}`;

      if (appState.isAdmin) {
        const paidBtn = document.createElement('button');
        paidBtn.type = 'button';
        paidBtn.className = `btn-paid-toggle ${order.paid ? 'is-paid' : 'is-unpaid'}`;
        paidBtn.textContent = order.paid ? '已付 ✓' : '未付';
        paidBtn.setAttribute('aria-pressed', String(Boolean(order.paid)));
        paidBtn.addEventListener('click', () => handleTogglePaid(order));
        rightHead.append(totalEl, paidBtn);
      } else {
        const paidTag = document.createElement('span');
        paidTag.className = `paid-status-readonly ${order.paid ? 'is-paid' : 'is-unpaid'}`;
        paidTag.textContent = order.paid ? '已付 ✓' : '未付';
        rightHead.append(totalEl, paidTag);
      }
      head.append(person, rightHead);

      const itemsWrap = document.createElement('div');
      itemsWrap.className = 'order-items';

      if (Array.isArray(order.lineItems) && order.lineItems.length > 0) {
        for (const li of order.lineItems) {
          const line = document.createElement('div');
          line.className = `order-line${li.isSurcharge ? ' is-drink' : ''}`;
          const nSpan = document.createElement('span');
          nSpan.className = 'order-line-name';
          nSpan.textContent = li.qty > 1 ? `${li.name} ×${li.qty}` : li.name;
          const pSpan = document.createElement('span');
          pSpan.className = 'order-line-price';
          pSpan.textContent = `$${li.lineTotal}`;
          line.append(nSpan, pSpan);
          itemsWrap.appendChild(line);
        }
      } else {
        const mainLine = document.createElement('div');
        mainLine.className = 'order-line';
        const mainNameSpan = document.createElement('span');
        mainNameSpan.className = 'order-line-name';
        mainNameSpan.textContent = order.mainName;
        const mainPriceSpan = document.createElement('span');
        mainPriceSpan.className = 'order-line-price';
        mainPriceSpan.textContent = `$${order.mainPrice}`;
        mainLine.append(mainNameSpan, mainPriceSpan);
        itemsWrap.appendChild(mainLine);

        if (order.drinkName) {
          const drinkLine = document.createElement('div');
          drinkLine.className = 'order-line is-drink';
          const drinkNameSpan = document.createElement('span');
          drinkNameSpan.className = 'order-line-name';
          drinkNameSpan.textContent = `＋ ${order.drinkName}`;
          const drinkPriceSpan = document.createElement('span');
          drinkPriceSpan.className = 'order-line-price';
          drinkPriceSpan.textContent = `+$${order.drinkPrice}`;
          drinkLine.append(drinkNameSpan, drinkPriceSpan);
          itemsWrap.appendChild(drinkLine);
        }
      }

      if (order.note) {
        const noteEl = document.createElement('div');
        noteEl.className = 'order-note-line';
        noteEl.textContent = `備註：${order.note}`;
        itemsWrap.appendChild(noteEl);
      }

      if (appState.isAdmin) {
        const foot = document.createElement('div');
        foot.className = 'order-card-foot';

        const pmGroup = document.createElement('div');
        pmGroup.className = 'payment-methods';
        const pmLabel = document.createElement('span');
        pmLabel.className = 'pm-label';
        pmLabel.textContent = '方式';
        pmGroup.appendChild(pmLabel);

        for (const method of PAYMENT_METHODS) {
          const pmBtn = document.createElement('button');
          pmBtn.type = 'button';
          pmBtn.className = 'pm-pill';
          const isSelected = order.paymentMethod === method;
          if (isSelected) pmBtn.classList.add('is-selected');
          pmBtn.setAttribute('aria-pressed', String(isSelected));
          pmBtn.textContent = method;
          pmBtn.addEventListener('click', () => handleSelectPaymentMethod(order, method));
          pmGroup.appendChild(pmBtn);
        }

        const actions = document.createElement('div');
        actions.className = 'order-actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn-card-action';
        editBtn.textContent = '修改';
        editBtn.addEventListener('click', () => enterEditMode(order));

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'btn-card-action is-delete';
        deleteBtn.textContent = '刪除';
        deleteBtn.addEventListener('click', () => openDeleteModal(order));

        actions.append(editBtn, deleteBtn);
        foot.append(pmGroup, actions);
        card.append(head, itemsWrap, foot);
      } else {
        if (order.paymentMethod) {
          const foot = document.createElement('div');
          foot.className = 'order-card-foot';
          const pmTag = document.createElement('span');
          pmTag.className = 'pm-readonly-tag';
          pmTag.textContent = `付款方式：${order.paymentMethod}`;
          foot.appendChild(pmTag);
          card.append(head, itemsWrap, foot);
        } else {
          card.append(head, itemsWrap);
        }
      }
      el.ordersContainer.appendChild(card);
    });
  }

  function renderAll() {
    renderHeader();
    renderSummary();
    renderMenuOptions();
    renderLiveTotal();
    renderOrdersList();
  }

  /* ===========================
     Step-2 Sub-Option Sheet (仙桃居)
     =========================== */
  function openSubOptionSheet(dish) {
    appState.subOptionDraftMainId = dish.id;
    appState.subOptionDraftChoices =
      appState.selectedMainId === dish.id ? { ...appState.selectedSubOptions } : {};

    const prefix = dish.code ? `${dish.code}. ` : '';
    el.subOptionTitle.textContent = `${prefix}${dish.name}`;
    renderSubOptionSheetBody(dish);
    el.subOptionModal.hidden = false;
  }

  function renderSubOptionSheetBody(dish) {
    el.subOptionGroupsContainer.innerHTML = '';
    const groups = Array.isArray(dish.optionGroups) ? dish.optionGroups : [];

    for (const group of groups) {
      const wrap = document.createElement('div');
      wrap.className = 'sub-group';

      const heading = document.createElement('h4');
      heading.className = 'sub-group-title';
      heading.textContent = group.label;
      wrap.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'sub-choice-grid';

      for (const choice of group.choices || []) {
        const isSelected = appState.subOptionDraftChoices[group.id] === choice.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sub-choice-btn';
        if (isSelected) btn.classList.add('is-selected');

        const labelSpan = document.createElement('span');
        labelSpan.textContent = choice.label;

        const right = document.createElement('span');
        right.className = 'sub-choice-right';

        if (Number(choice.priceDelta) > 0) {
          const deltaSpan = document.createElement('span');
          deltaSpan.className = 'sub-choice-delta';
          deltaSpan.textContent = `+$${choice.priceDelta}`;
          right.appendChild(deltaSpan);
        }

        const check = document.createElement('span');
        check.className = 'sub-choice-check';
        check.textContent = '✓';
        right.appendChild(check);

        btn.append(labelSpan, right);
        btn.addEventListener('click', () => {
          appState.subOptionDraftChoices[group.id] = choice.id;
          renderSubOptionSheetBody(dish);
        });

        grid.appendChild(btn);
      }

      wrap.appendChild(grid);
      el.subOptionGroupsContainer.appendChild(wrap);
    }

    const calc = computeDishSelection(dish, appState.subOptionDraftChoices);
    el.subOptionLivePrice.textContent = `$${calc.price}`;
    el.confirmSubOptionBtn.disabled = !calc.isComplete;
    el.confirmSubOptionBtn.textContent = calc.isComplete ? `確認配搭（$${calc.price}）` : '請先揀齊配搭';
  }

  function closeSubOptionSheet() {
    el.subOptionModal.hidden = true;
    appState.subOptionDraftMainId = '';
    appState.subOptionDraftChoices = {};
  }

  function confirmSubOptionSheet() {
    const restaurant = getCurrentRestaurant();
    const dish = restaurant?.mains.find((m) => m.id === appState.subOptionDraftMainId);
    if (!dish) return;
    const calc = computeDishSelection(dish, appState.subOptionDraftChoices);
    if (!calc.isComplete) {
      showToast('請先揀齊配搭選項', true);
      return;
    }
    appState.selectedMainId = dish.id;
    appState.selectedSubOptions = { ...appState.subOptionDraftChoices };
    closeSubOptionSheet();
    renderMenuOptions();
    renderLiveTotal();
  }

  /* ===========================
     Yau Oi Market Configurator Sheet
     =========================== */
  function createDefaultMarketDraft(key) {
    if (key === 'dumpling') {
      return { enabled: true, flavor: '', packs: 1, sauces: [], sausages: 0 };
    }
    if (key === 'shreddedBento') {
      return {
        enabled: true,
        base: '',
        extraNoodle: false,
        sauceId: '',
        step3Mode: 'royal1',
        royalMain: '',
        tastyPick: [],
        royalAddons: [],
        tastyAddons: [],
      };
    }
    if (key === 'coldNoodle') {
      return { enabled: true, sauceId: '' };
    }
    if (key === 'twoDishRice') {
      return { enabled: true, dishes: [], customDishes: [] };
    }
    return {};
  }

  function openMarketModal(key) {
    const existing = appState.marketSelections[key];
    appState.marketModalKey = key;
    appState.marketModalDraft = existing
      ? JSON.parse(JSON.stringify(existing))
      : createDefaultMarketDraft(key);

    const titles = {
      dumpling: ['友愛街市 · 1. 餃子', '餃子 $10/6隻'],
      shreddedBento: ['友愛街市 · 2a. 添寶手撕雞', '手撕便當 $38（送飲品）'],
      coldNoodle: ['友愛街市 · 2b. 添寶手撕雞', '涼拌雞絲粉皮 $38'],
      twoDishRice: ['友愛街市 · 3. 兩餸飯', '兩餸飯 $32（任選2款）'],
    };
    const [eyebrow, title] = titles[key] || ['友愛街市', '配搭選擇'];
    el.marketModalEyebrow.textContent = eyebrow;
    el.marketModalTitle.textContent = title;
    el.removeMarketItemBtn.hidden = !(existing && existing.enabled);

    renderMarketModalBody();
    el.marketModal.hidden = false;
  }

  function closeMarketModal() {
    el.marketModal.hidden = true;
    appState.marketModalKey = '';
    appState.marketModalDraft = null;
  }

  function updateMarketModalFooter() {
    const rest = getCurrentRestaurant();
    const calc = computeMarketItem(rest, appState.marketModalKey, appState.marketModalDraft);
    el.marketModalPrice.textContent = `$${calc.price}`;
    el.confirmMarketModalBtn.disabled = !calc.valid;
    el.confirmMarketModalBtn.textContent = calc.valid ? `確認（$${calc.price}）` : calc.reason || '請完成必選項目';
  }

  function renderMarketModalBody() {
    const rest = getCurrentRestaurant();
    const cfg = rest.marketConfig;
    const key = appState.marketModalKey;
    const d = appState.marketModalDraft;
    el.marketModalBody.innerHTML = '';

    if (key === 'dumpling') {
      const dCfg = cfg.dumpling;

      // 1. 口味三選一
      const s1 = document.createElement('div');
      s1.className = 'step-block';
      s1.innerHTML = `<div class="step-heading"><h4 class="step-title">1. 揀口味（三選一）</h4><span class="step-badge${d.flavor ? ' is-done' : ''}">${d.flavor ? '已揀 ✓' : '必揀'}</span></div>`;
      const g1 = document.createElement('div');
      g1.className = 'sub-choice-grid';
      for (const fl of dCfg.flavors) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sub-choice-btn${d.flavor === fl ? ' is-selected' : ''}`;
        btn.innerHTML = `<span>${fl}</span><span class="sub-choice-check">✓</span>`;
        btn.addEventListener('click', () => {
          d.flavor = fl;
          renderMarketModalBody();
        });
        g1.appendChild(btn);
      }
      s1.appendChild(g1);
      el.marketModalBody.appendChild(s1);

      // 2. 份量（每份6隻 $10）
      const s2 = document.createElement('div');
      s2.className = 'step-block';
      s2.innerHTML = `<div class="step-heading"><h4 class="step-title">2. 份量（6隻/份，$10）</h4><span class="step-badge is-done">$${d.packs * dCfg.unitPrice}</span></div>`;
      const row2 = document.createElement('div');
      row2.className = 'stepper-row';
      row2.innerHTML = `<div class="stepper-row-info"><span class="stepper-row-title">${d.packs} 份（${d.packs * dCfg.piecesPerPack} 隻）</span><span class="stepper-row-sub">以 6 隻為單位，可揀多份</span></div>`;
      const st2 = document.createElement('div');
      st2.className = 'qty-stepper-lg';
      const m2 = document.createElement('button');
      m2.type = 'button';
      m2.className = 'qty-btn';
      m2.textContent = '−';
      m2.addEventListener('click', () => {
        d.packs = Math.max(1, d.packs - 1);
        renderMarketModalBody();
      });
      const v2 = document.createElement('span');
      v2.className = 'qty-val';
      v2.textContent = `${d.packs} 份`;
      const p2 = document.createElement('button');
      p2.type = 'button';
      p2.className = 'qty-btn';
      p2.textContent = '+';
      p2.addEventListener('click', () => {
        d.packs = Math.min(20, d.packs + 1);
        renderMarketModalBody();
      });
      st2.append(m2, v2, p2);
      row2.appendChild(st2);
      s2.appendChild(row2);
      el.marketModalBody.appendChild(s2);

      // 3. 醬汁多選
      const s3 = document.createElement('div');
      s3.className = 'step-block';
      s3.innerHTML = `<div class="step-heading"><h4 class="step-title">3. 醬汁（可多選）</h4><span class="step-badge">可唔揀</span></div>`;
      const g3 = document.createElement('div');
      g3.className = 'multi-chip-grid';
      for (const sc of dCfg.sauces) {
        const sel = d.sauces.includes(sc);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `multi-chip-btn${sel ? ' is-selected' : ''}`;
        btn.innerHTML = `<span>${sc}</span><span class="multi-chip-check">✓</span>`;
        btn.addEventListener('click', () => {
          if (sel) d.sauces = d.sauces.filter((x) => x !== sc);
          else d.sauces.push(sc);
          renderMarketModalBody();
        });
        g3.appendChild(btn);
      }
      s3.appendChild(g3);
      el.marketModalBody.appendChild(s3);

      // 4. 可加台灣腸 $7/條
      const s4 = document.createElement('div');
      s4.className = 'step-block';
      s4.innerHTML = `<div class="step-heading"><h4 class="step-title">4. 加配${dCfg.sausageName}（$${dCfg.sausagePrice}/條）</h4><span class="step-badge">${d.sausages > 0 ? `+$${d.sausages * dCfg.sausagePrice}` : '可選'}</span></div>`;
      const row4 = document.createElement('div');
      row4.className = 'stepper-row';
      row4.innerHTML = `<div class="stepper-row-info"><span class="stepper-row-title">${dCfg.sausageName}</span><span class="stepper-row-sub">$${dCfg.sausagePrice} / 條</span></div>`;
      const st4 = document.createElement('div');
      st4.className = 'qty-stepper-lg';
      const m4 = document.createElement('button');
      m4.type = 'button';
      m4.className = 'qty-btn';
      m4.textContent = '−';
      m4.addEventListener('click', () => {
        d.sausages = Math.max(0, d.sausages - 1);
        renderMarketModalBody();
      });
      const v4 = document.createElement('span');
      v4.className = 'qty-val';
      v4.textContent = `${d.sausages} 條`;
      const p4 = document.createElement('button');
      p4.type = 'button';
      p4.className = 'qty-btn';
      p4.textContent = '+';
      p4.addEventListener('click', () => {
        d.sausages = Math.min(20, d.sausages + 1);
        renderMarketModalBody();
      });
      st4.append(m4, v4, p4);
      row4.appendChild(st4);
      s4.appendChild(row4);
      el.marketModalBody.appendChild(s4);
    }

    if (key === 'shreddedBento') {
      const bCfg = cfg.shreddedBento;

      // 第一步：主食
      const s1 = document.createElement('div');
      s1.className = 'step-block';
      s1.innerHTML = `<div class="step-heading"><h4 class="step-title">第一步：主食</h4><span class="step-badge${d.base ? ' is-done' : ''}">${d.base ? '已揀 ✓' : '必揀'}</span></div>`;
      const g1 = document.createElement('div');
      g1.className = 'multi-chip-grid';
      for (const base of bCfg.bases) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `multi-chip-btn${d.base === base ? ' is-selected' : ''}`;
        btn.innerHTML = `<span>${base}</span><span class="multi-chip-check">✓</span>`;
        btn.addEventListener('click', () => {
          d.base = base;
          if (base !== '撈麵') d.extraNoodle = false;
          renderMarketModalBody();
        });
        g1.appendChild(btn);
      }
      s1.appendChild(g1);

      if (d.base === '撈麵') {
        const addNoodleBtn = document.createElement('button');
        addNoodleBtn.type = 'button';
        addNoodleBtn.className = `toggle-addon-bar${d.extraNoodle ? ' is-selected' : ''}`;
        addNoodleBtn.innerHTML = `<span>麵加底（+$${bCfg.extraNoodlePrice}）</span><span class="multi-chip-check">✓</span>`;
        addNoodleBtn.addEventListener('click', () => {
          d.extraNoodle = !d.extraNoodle;
          renderMarketModalBody();
        });
        s1.appendChild(addNoodleBtn);
      }
      el.marketModalBody.appendChild(s1);

      // 第二步：醬汁（7選1）
      const s2 = document.createElement('div');
      s2.className = 'step-block';
      s2.innerHTML = `<div class="step-heading"><h4 class="step-title">第二步：醬汁（7選1）</h4><span class="step-badge${d.sauceId ? ' is-done' : ''}">${d.sauceId ? '已揀 ✓' : '必揀'}</span></div>`;
      const g2 = document.createElement('div');
      g2.className = 'multi-chip-grid';
      for (const sc of bCfg.sauces) {
        const sel = d.sauceId === sc.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `multi-chip-btn${sel ? ' is-selected' : ''}`;
        btn.innerHTML = `<span>${sc.label}${sc.priceDelta > 0 ? ` +$${sc.priceDelta}` : ''}</span><span class="multi-chip-check">✓</span>`;
        btn.addEventListener('click', () => {
          d.sauceId = sc.id;
          renderMarketModalBody();
        });
        g2.appendChild(btn);
      }
      s2.appendChild(g2);
      el.marketModalBody.appendChild(s2);

      // 第三步：主菜（涼拌雞脾）或 改揀惹味之選任選2款
      const s3 = document.createElement('div');
      s3.className = 'step-block';
      const step3Done =
        d.step3Mode === 'royal1' ? Boolean(d.royalMain) : d.tastyPick.length === 2;
      s3.innerHTML = `<div class="step-heading"><h4 class="step-title">第三步：主菜 或 惹味2選</h4><span class="step-badge${step3Done ? ' is-done' : ''}">${step3Done ? '已揀 ✓' : d.step3Mode === 'tasty2' ? `已揀 ${d.tastyPick.length}/2 款` : '必揀'}</span></div>`;

      const modeTabs = document.createElement('div');
      modeTabs.className = 'step-mode-tabs';
      const tabRoyal = document.createElement('button');
      tabRoyal.type = 'button';
      tabRoyal.className = `step-mode-btn${d.step3Mode === 'royal1' ? ' is-active' : ''}`;
      tabRoyal.textContent = '主菜（涼拌雞脾）選1';
      tabRoyal.addEventListener('click', () => {
        d.step3Mode = 'royal1';
        renderMarketModalBody();
      });
      const tabTasty = document.createElement('button');
      tabTasty.type = 'button';
      tabTasty.className = `step-mode-btn${d.step3Mode === 'tasty2' ? ' is-active' : ''}`;
      tabTasty.textContent = '唔揀主菜・改揀惹味2款';
      tabTasty.addEventListener('click', () => {
        d.step3Mode = 'tasty2';
        renderMarketModalBody();
      });
      modeTabs.append(tabRoyal, tabTasty);
      s3.appendChild(modeTabs);

      const g3 = document.createElement('div');
      g3.className = 'multi-chip-grid';
      if (d.step3Mode === 'royal1') {
        for (const item of bCfg.royalMains) {
          const sel = d.royalMain === item;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `multi-chip-btn${sel ? ' is-selected' : ''}`;
          btn.innerHTML = `<span>${item}</span><span class="multi-chip-check">✓</span>`;
          btn.addEventListener('click', () => {
            d.royalMain = item;
            renderMarketModalBody();
          });
          g3.appendChild(btn);
        }
      } else {
        for (const item of bCfg.tastyItems) {
          const sel = d.tastyPick.includes(item);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `multi-chip-btn${sel ? ' is-selected' : ''}`;
          btn.disabled = !sel && d.tastyPick.length >= 2;
          btn.innerHTML = `<span>${item}</span><span class="multi-chip-check">✓</span>`;
          btn.addEventListener('click', () => {
            if (sel) d.tastyPick = d.tastyPick.filter((x) => x !== item);
            else if (d.tastyPick.length < 2) d.tastyPick.push(item);
            renderMarketModalBody();
          });
          g3.appendChild(btn);
        }
      }
      s3.appendChild(g3);
      el.marketModalBody.appendChild(s3);

      // 額外追加：添寶皇牌 +$13
      const s4 = document.createElement('div');
      s4.className = 'step-block';
      s4.innerHTML = `<div class="step-heading"><h4 class="step-title">額外追加：添寶皇牌（每款 +$${bCfg.royalAddonPrice}）</h4><span class="step-badge">${d.royalAddons.length ? `已加 ${d.royalAddons.length} 款` : '可選'}</span></div>`;
      const g4 = document.createElement('div');
      g4.className = 'multi-chip-grid';
      for (const item of bCfg.royalMains) {
        const sel = d.royalAddons.includes(item);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `multi-chip-btn${sel ? ' is-selected' : ''}`;
        btn.innerHTML = `<span>${item} +$${bCfg.royalAddonPrice}</span><span class="multi-chip-check">✓</span>`;
        btn.addEventListener('click', () => {
          if (sel) d.royalAddons = d.royalAddons.filter((x) => x !== item);
          else d.royalAddons.push(item);
          renderMarketModalBody();
        });
        g4.appendChild(btn);
      }
      s4.appendChild(g4);
      el.marketModalBody.appendChild(s4);

      // 額外追加：惹味之選 +$9
      const s5 = document.createElement('div');
      s5.className = 'step-block';
      s5.innerHTML = `<div class="step-heading"><h4 class="step-title">額外追加：惹味之選（每款 +$${bCfg.tastyAddonPrice}）</h4><span class="step-badge">${d.tastyAddons.length ? `已加 ${d.tastyAddons.length} 款` : '可選'}</span></div>`;
      const g5 = document.createElement('div');
      g5.className = 'multi-chip-grid';
      for (const item of bCfg.tastyItems) {
        const sel = d.tastyAddons.includes(item);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `multi-chip-btn${sel ? ' is-selected' : ''}`;
        btn.innerHTML = `<span>${item} +$${bCfg.tastyAddonPrice}</span><span class="multi-chip-check">✓</span>`;
        btn.addEventListener('click', () => {
          if (sel) d.tastyAddons = d.tastyAddons.filter((x) => x !== item);
          else d.tastyAddons.push(item);
          renderMarketModalBody();
        });
        g5.appendChild(btn);
      }
      s5.appendChild(g5);
      el.marketModalBody.appendChild(s5);
    }

    if (key === 'coldNoodle') {
      const cCfg = cfg.coldNoodle;
      const s1 = document.createElement('div');
      s1.className = 'step-block';
      s1.innerHTML = `<div class="step-heading"><h4 class="step-title">揀醬汁（必揀一款）</h4><span class="step-badge${d.sauceId ? ' is-done' : ''}">${d.sauceId ? '已揀 ✓' : '必揀'}</span></div>`;
      const g1 = document.createElement('div');
      g1.className = 'sub-choice-grid';
      for (const sc of cCfg.sauces) {
        const sel = d.sauceId === sc.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sub-choice-btn${sel ? ' is-selected' : ''}`;
        btn.innerHTML = `
          <span>${sc.label}</span>
          <span class="sub-choice-right">
            ${sc.priceDelta > 0 ? `<span class="sub-choice-delta">+$${sc.priceDelta}</span>` : '<span class="sub-choice-delta">免費</span>'}
            <span class="sub-choice-check">✓</span>
          </span>
        `;
        btn.addEventListener('click', () => {
          d.sauceId = sc.id;
          renderMarketModalBody();
        });
        g1.appendChild(btn);
      }
      s1.appendChild(g1);
      el.marketModalBody.appendChild(s1);
    }

    if (key === 'twoDishRice') {
      const rCfg = cfg.twoDishRice;
      const totalSlots = d.dishes.length + d.customDishes.length;
      const reachedMax = totalSlots >= rCfg.requiredCount;

      const s1 = document.createElement('div');
      s1.className = 'step-block';
      s1.innerHTML = `<div class="step-heading"><h4 class="step-title">任選 2 款餸（唔可以多過 2 款）</h4><span class="step-badge${totalSlots === 2 ? ' is-done' : ''}">已揀 ${totalSlots} / 2 款</span></div>`;

      const g1 = document.createElement('div');
      g1.className = 'multi-chip-grid';
      for (const dish of rCfg.dishes) {
        const sel = d.dishes.includes(dish);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `multi-chip-btn${sel ? ' is-selected' : ''}`;
        btn.disabled = !sel && reachedMax;
        btn.innerHTML = `<span>${dish}</span><span class="multi-chip-check">✓</span>`;
        btn.addEventListener('click', () => {
          if (sel) d.dishes = d.dishes.filter((x) => x !== dish);
          else if (d.dishes.length + d.customDishes.length < rCfg.requiredCount) d.dishes.push(dish);
          renderMarketModalBody();
        });
        g1.appendChild(btn);
      }
      s1.appendChild(g1);
      el.marketModalBody.appendChild(s1);

      // 「其他」自填餸（總數仍只可以係 2 款）
      const s2 = document.createElement('div');
      s2.className = 'step-block';
      s2.innerHTML = `<div class="step-heading"><h4 class="step-title">名單以外？用「其他」自填</h4><span class="step-badge">連同上面共限 2 款</span></div>`;

      d.customDishes.forEach((val, idx) => {
        const row = document.createElement('div');
        row.className = 'custom-dish-row';
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.maxLength = 30;
        inp.value = val;
        inp.placeholder = `輸入第 ${d.dishes.length + idx + 1} 款餸名稱…`;
        inp.addEventListener('input', () => {
          d.customDishes[idx] = inp.value;
          updateMarketModalFooter();
        });
        const rem = document.createElement('button');
        rem.type = 'button';
        rem.className = 'btn-remove-mini';
        rem.textContent = '移除';
        rem.addEventListener('click', () => {
          d.customDishes.splice(idx, 1);
          renderMarketModalBody();
        });
        row.append(inp, rem);
        s2.appendChild(row);
      });

      const addOtherBtn = document.createElement('button');
      addOtherBtn.type = 'button';
      addOtherBtn.className = 'btn-add-other';
      addOtherBtn.disabled = reachedMax;
      addOtherBtn.textContent = reachedMax
        ? '已揀滿 2 款（如需自填「其他」，請先取消上面一款）'
        : '＋ 加一款「其他」自填餸';
      addOtherBtn.addEventListener('click', () => {
        if (d.dishes.length + d.customDishes.length < rCfg.requiredCount) {
          d.customDishes.push('');
          renderMarketModalBody();
        }
      });
      s2.appendChild(addOtherBtn);
      el.marketModalBody.appendChild(s2);
    }

    updateMarketModalFooter();
  }

  function confirmMarketModal() {
    const rest = getCurrentRestaurant();
    const calc = computeMarketItem(rest, appState.marketModalKey, appState.marketModalDraft);
    if (!calc.valid) {
      showToast(calc.reason || '請完成必選項目', true);
      return;
    }
    const saved = JSON.parse(JSON.stringify(appState.marketModalDraft));
    if (appState.marketModalKey === 'twoDishRice') {
      saved.customDishes = saved.customDishes.map((s) => s.trim()).filter(Boolean);
    }
    saved.enabled = true;
    appState.marketSelections[appState.marketModalKey] = saved;
    closeMarketModal();
    renderMenuOptions();
    renderLiveTotal();
  }

  function removeMarketModalItem() {
    if (appState.marketModalKey) {
      delete appState.marketSelections[appState.marketModalKey];
    }
    closeMarketModal();
    renderMenuOptions();
    renderLiveTotal();
  }

  /* ===========================
     Organizer: Start New Meal & History
     =========================== */
  function describeRestaurantForPicker(r) {
    if (r.orderMode === 'multi-card') {
      const count = (r.categories || []).reduce((acc, c) => acc + (c.items?.length || 0), 0);
      return `${r.subtitle || ''} · ${count} 款菜式 · 可多選＋附加費`;
    }
    if (r.orderMode === 'yau-oi-market') {
      return r.subtitle || '餃子 · 添寶手撕雞 · 兩餸飯';
    }
    return `${r.subtitle || ''} · ${r.mains.length} 款主食${r.drinks?.length ? ` · ${r.drinks.length} 款飲品` : ' · 冇加配飲品'}`;
  }

  function openNewMealModal() {
    const currentMeal = getCurrentMeal();
    appState.newMealSelectedRestaurantId =
      currentMeal?.restaurantId || appState.restaurants[0]?.id || '';
    el.newMealGroupInput.value = currentMeal?.groupName || '團隊午餐';
    el.newMealDateInput.value = getTodayHK();
    renderNewMealRestaurantOptions();
    el.newMealModal.hidden = false;
  }

  function renderNewMealRestaurantOptions() {
    el.newMealRestaurantList.innerHTML = '';
    for (const r of appState.restaurants) {
      const isSelected = appState.newMealSelectedRestaurantId === r.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'restaurant-pick-card';
      if (isSelected) {
        btn.style.borderColor = r.theme?.accent || 'var(--accent)';
        btn.style.backgroundColor = r.theme?.accentSoft || 'var(--accent-soft)';
      }

      const left = document.createElement('div');
      left.className = 'restaurant-pick-left';

      const swatch = document.createElement('span');
      swatch.className = 'restaurant-swatch';
      swatch.style.backgroundColor = r.theme?.accent || '#b84225';

      const info = document.createElement('div');
      const nameSpan = document.createElement('span');
      nameSpan.className = 'restaurant-pick-name';
      nameSpan.textContent = r.name;
      const subSpan = document.createElement('span');
      subSpan.className = 'restaurant-pick-sub';
      subSpan.textContent = describeRestaurantForPicker(r);
      info.append(nameSpan, subSpan);
      left.append(swatch, info);

      const check = document.createElement('span');
      check.className = 'dish-check';
      check.textContent = '✓';
      if (isSelected) {
        check.style.borderColor = r.theme?.accent || 'var(--accent)';
        check.style.backgroundColor = r.theme?.accent || 'var(--accent)';
        check.style.color = '#ffffff';
      }

      btn.append(left, check);
      btn.addEventListener('click', () => {
        appState.newMealSelectedRestaurantId = r.id;
        renderNewMealRestaurantOptions();
      });

      el.newMealRestaurantList.appendChild(btn);
    }
  }

  function closeNewMealModal() {
    el.newMealModal.hidden = true;
  }

  async function handleCreateNewMeal(event) {
    event.preventDefault();
    const restaurantId = appState.newMealSelectedRestaurantId;
    const groupName = el.newMealGroupInput.value.trim();
    const lunchDate = el.newMealDateInput.value;

    if (!restaurantId) {
      showToast('請先揀一間餐廳', true);
      return;
    }
    if (!groupName || !lunchDate) {
      showToast('請填寫組別名稱同日期', true);
      return;
    }

    el.confirmNewMealBtn.disabled = true;
    try {
      const data = await apiRequest('/api/meals', {
        method: 'POST',
        body: JSON.stringify({ restaurantId, groupName, lunchDate }),
      });
      closeNewMealModal();
      clearOrderFormDraft();
      el.submitSuccessBanner.hidden = true;
      appState.viewingMealId = data.meal.id;
      appState.filter = 'all';
      applyServerState(data.state);
      setActiveTab('order');
      showToast(`已開新一餐：${data.meal.restaurantName}（舊餐已保留喺歷史記錄）`);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      el.confirmNewMealBtn.disabled = false;
    }
  }

  function openHistoryModal() {
    renderHistoryList();
    el.historyModal.hidden = false;
  }

  function closeHistoryModal() {
    el.historyModal.hidden = true;
  }

  function renderHistoryList() {
    const meals = appState.serverState.meals || [];
    const currentMeal = getCurrentMeal();
    const oldMeals = meals.filter((m) => m.id !== appState.serverState.activeMealId);

    if (appState.isAdmin && oldMeals.length > 0) {
      el.historyToolbar.hidden = false;
      el.historyOldCountHint.textContent = `共有 ${oldMeals.length} 份舊餐記錄`;
    } else {
      el.historyToolbar.hidden = true;
    }

    el.historyListContainer.innerHTML = '';

    for (const meal of meals) {
      const rest = getRestaurantById(meal.restaurantId);
      const isActive = meal.id === appState.serverState.activeMealId;
      const isViewing = currentMeal && meal.id === currentMeal.id;

      let totalSum = 0;
      let paidSum = 0;
      let unpaidCount = 0;
      for (const o of meal.orders || []) {
        totalSum += Number(o.total) || 0;
        if (o.paid) paidSum += Number(o.total) || 0;
        else unpaidCount += 1;
      }

      const card = document.createElement('div');
      card.className = 'history-card';
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      if (isViewing) card.classList.add('is-current');

      const top = document.createElement('div');
      top.className = 'history-card-top';

      const restWrap = document.createElement('div');
      restWrap.className = 'history-rest-wrap';
      const dot = document.createElement('span');
      dot.className = 'history-dot';
      dot.style.backgroundColor = rest?.theme?.accent || '#b84225';
      const rName = document.createElement('span');
      rName.className = 'history-rest-name';
      rName.textContent = meal.restaurantName;
      restWrap.append(dot, rName);

      const tag = document.createElement('span');
      tag.className = `history-tag ${isActive ? 'is-active-tag' : ''}`;
      tag.textContent = isActive ? '目前點餐中' : '歷史餐次';

      top.append(restWrap, tag);

      const meta = document.createElement('div');
      meta.className = 'history-meta';
      meta.textContent = `${formatDateFullZh(meal.lunchDate)} · ${meal.groupName}`;

      const foot = document.createElement('div');
      foot.className = 'history-card-foot';

      const stats = document.createElement('div');
      stats.className = 'history-stats';
      stats.innerHTML = `
        <span>共 ${meal.orders.length} 單（$${totalSum}）</span>
        <span class="stat-paid">已收 $${paidSum}</span>
        ${unpaidCount > 0 ? `<span class="stat-unpaid">未付 ${unpaidCount} 單</span>` : '<span class="stat-paid">全部付清</span>'}
      `;
      foot.appendChild(stats);

      if (appState.isAdmin && !isActive) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-delete-history-meal';
        delBtn.textContent = '刪除';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openDeleteHistoryMealModal(meal, totalSum);
        });
        foot.appendChild(delBtn);
      }

      card.append(top, meta, foot);
      const openMeal = () => {
        appState.viewingMealId = meal.id;
        appState.filter = 'all';
        clearOrderFormDraft();
        el.submitSuccessBanner.hidden = true;
        closeHistoryModal();
        renderAll();
        if (!isActive && window.innerWidth < 960) {
          setActiveTab('list');
        }
      };
      card.addEventListener('click', openMeal);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openMeal();
        }
      });

      el.historyListContainer.appendChild(card);
    }
  }

  /* ===========================
     Edit Current Meal Date / Group Name
     =========================== */
  function openSessionEditor() {
    const meal = getCurrentMeal();
    if (!meal) return;
    el.editorLockedRestaurant.textContent = meal.restaurantName;
    el.groupNameInput.value = meal.groupName;
    el.lunchDateInput.value = meal.lunchDate;
    el.sessionDisplayBar.hidden = true;
    el.sessionEditorForm.hidden = false;
    el.groupNameInput.focus();
  }

  function closeSessionEditor() {
    el.sessionEditorForm.hidden = true;
    el.sessionDisplayBar.hidden = false;
  }

  async function handleSaveSession(event) {
    event.preventDefault();
    const meal = getCurrentMeal();
    if (!meal) return;

    const groupName = el.groupNameInput.value.trim();
    const lunchDate = el.lunchDateInput.value;
    if (!groupName || !lunchDate) {
      showToast('請輸入組別名稱同日期', true);
      return;
    }

    el.saveSessionBtn.disabled = true;
    try {
      const data = await apiRequest(`/api/meals/${encodeURIComponent(meal.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ groupName, lunchDate }),
      });
      applyServerState(data.state);
      closeSessionEditor();
      showToast('已更新午餐日期與組別名稱');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      el.saveSessionBtn.disabled = false;
    }
  }

  /* ===========================
     Order CRUD
     =========================== */
  function enterEditMode(order) {
    clearOrderFormDraft();
    appState.editingOrderId = order.id;
    el.customerNameInput.value = order.name;
    el.orderNoteInput.value = order.note || '';

    const rest = getCurrentRestaurant();
    const mode = rest?.orderMode || 'standard';

    if (mode === 'multi-card') {
      for (const s of order.selections || []) {
        appState.multiCardItems[s.itemId] = s.qty;
      }
      for (const sc of order.surcharges || []) {
        appState.multiCardSurcharges[sc.id] = sc.qty;
      }
    } else if (mode === 'yau-oi-market') {
      appState.marketSelections = order.marketSelections
        ? JSON.parse(JSON.stringify(order.marketSelections))
        : {};
    } else {
      appState.selectedMainId = order.mainId;
      appState.selectedSubOptions = order.subOptions ? { ...order.subOptions } : {};
      appState.selectedDrinkId = order.drinkId || '';
    }

    el.submitSuccessBanner.hidden = true;
    el.editModeTarget.textContent = `${order.name}（$${order.total}）`;
    el.editModeBanner.hidden = false;

    setActiveTab('order');
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function exitEditMode(clearFields = true) {
    if (clearFields) {
      clearOrderFormDraft();
    } else {
      appState.editingOrderId = null;
      el.editModeBanner.hidden = true;
    }
    renderAll();
  }

  async function handleOrderSubmit(event) {
    event.preventDefault();
    if (appState.isSubmitting) return;

    const meal = getCurrentMeal();
    const restaurant = getCurrentRestaurant();
    if (!meal || !restaurant) return;

    const name = el.customerNameInput.value.trim();
    const note = el.orderNoteInput.value.trim();

    el.customerNameInput.classList.remove('is-invalid');
    if (!name) {
      el.customerNameInput.classList.add('is-invalid');
      el.customerNameInput.focus();
      showToast('請先填寫你嘅名字', true);
      return;
    }

    const orderMode = restaurant.orderMode || 'standard';
    let payload = { restaurantId: meal.restaurantId, name, note };

    if (orderMode === 'multi-card') {
      const calc = computeMultiCardDraft(restaurant);
      if (calc.picked.length === 0) {
        showToast('請至少揀一款餐點', true);
        return;
      }
      payload.selections = calc.picked.map((p) => ({ itemId: p.id, qty: p.qty }));
      payload.surcharges = calc.surcharges.map((s) => ({ id: s.id, qty: s.qty }));
    } else if (orderMode === 'yau-oi-market') {
      const calc = computeMarketTotals(restaurant);
      if (calc.picked.length === 0) {
        showToast('請先揀選至少一款餐點', true);
        return;
      }
      payload.marketSelections = appState.marketSelections;
    } else {
      const mainItem = (restaurant.mains || []).find((m) => m.id === appState.selectedMainId);
      if (!mainItem) {
        showToast(`請先揀一款${restaurant.mainSectionLabel || '主食'}`, true);
        el.mainMenuList.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const calc = computeDishSelection(mainItem, appState.selectedSubOptions);
      if (!calc.isComplete) {
        openSubOptionSheet(mainItem);
        showToast('請先完成配搭選擇', true);
        return;
      }
      payload.mainId = mainItem.id;
      payload.subOptions = appState.selectedSubOptions;
      payload.drinkId = appState.selectedDrinkId;
    }

    const isEditing = Boolean(appState.editingOrderId);
    appState.isSubmitting = true;
    el.submitOrderBtn.disabled = true;

    try {
      if (isEditing) {
        const data = await apiRequest(
          `/api/meals/${encodeURIComponent(meal.id)}/orders/${encodeURIComponent(appState.editingOrderId)}`,
          { method: 'PATCH', body: JSON.stringify(payload) }
        );
        exitEditMode(true);
        applyServerState(data.state);
        showToast(`已更新「${data.order.name}」嘅訂單（$${data.order.total}）`);
        if (window.innerWidth < 960) setActiveTab('list');
      } else {
        const data = await apiRequest(`/api/meals/${encodeURIComponent(meal.id)}/orders`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        clearOrderFormDraft();
        applyServerState(data.state);
        el.submitSuccessTitle.textContent = `落單成功：${data.order.name}（$${data.order.total}）`;
        el.submitSuccessDetail.textContent = `${data.order.mainName}${data.order.drinkName ? ` ＋ ${data.order.drinkName}` : ''}，可以繼續加下一張單。`;
        el.submitSuccessBanner.hidden = false;
        showToast(`已提交「${data.order.name}」嘅訂單！`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      appState.isSubmitting = false;
      el.submitOrderBtn.disabled = false;
    }
  }

  async function handleTogglePaid(order) {
    const meal = getCurrentMeal();
    if (!meal) return;
    try {
      const data = await apiRequest(
        `/api/meals/${encodeURIComponent(meal.id)}/orders/${encodeURIComponent(order.id)}`,
        { method: 'PATCH', body: JSON.stringify({ paid: !order.paid }) }
      );
      applyServerState(data.state);
      showToast(data.order.paid ? `${order.name} 已標記為「已付」` : `${order.name} 已改回「未付」`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleSelectPaymentMethod(order, method) {
    const meal = getCurrentMeal();
    if (!meal) return;
    const nextMethod = order.paymentMethod === method ? '' : method;
    try {
      const data = await apiRequest(
        `/api/meals/${encodeURIComponent(meal.id)}/orders/${encodeURIComponent(order.id)}`,
        { method: 'PATCH', body: JSON.stringify({ paymentMethod: nextMethod }) }
      );
      applyServerState(data.state);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function openDeleteModal(order) {
    appState.pendingDeleteAction = { type: 'order', orderId: order.id };
    el.deleteModalTitle.textContent = '確定刪除訂單？';
    const drinkText = order.drinkName ? ` ＋ ${order.drinkName}` : '';
    el.deleteModalDesc.textContent = `確定要刪除「${order.name}」嘅訂單（${order.mainName}${drinkText}，$${order.total}）？刪除後冇得還原，所有人嘅訂單列表都會即時移除。`;
    el.cancelDeleteBtn.textContent = '保留訂單';
    el.confirmDeleteBtn.textContent = '確定刪除';
    el.deleteModal.hidden = false;
  }

  function openDeleteHistoryMealModal(meal, totalSum) {
    appState.pendingDeleteAction = { type: 'historyMeal', mealId: meal.id };
    el.deleteModalTitle.textContent = '確定刪除呢份歷史紀錄？';
    el.deleteModalDesc.textContent = `將會永久刪除「${meal.restaurantName}｜${formatDateFullZh(meal.lunchDate)} · ${meal.groupName}」（共 ${meal.orders.length} 單，$${totalSum}）。刪除後冇得還原，共用後台會一併移除。`;
    el.cancelDeleteBtn.textContent = '保留記錄';
    el.confirmDeleteBtn.textContent = '確定刪除';
    el.deleteModal.hidden = false;
  }

  function openClearAllHistoryModal() {
    const oldMeals = (appState.serverState.meals || []).filter(
      (m) => m.id !== appState.serverState.activeMealId
    );
    if (oldMeals.length === 0) {
      showToast('目前冇舊餐歷史記錄需要清除');
      return;
    }
    const oldOrdersCount = oldMeals.reduce((acc, m) => acc + (m.orders?.length || 0), 0);
    appState.pendingDeleteAction = { type: 'clearHistory' };
    el.deleteModalTitle.textContent = '確定清除全部歷史紀錄？';
    el.deleteModalDesc.textContent = `將會永久清除全部 ${oldMeals.length} 份舊餐記錄（共 ${oldOrdersCount} 張訂單），刪咗冇得還原，而且會喺共用後台一併清除（目前點餐中嘅呢一餐會保留）。`;
    el.cancelDeleteBtn.textContent = '保留記錄';
    el.confirmDeleteBtn.textContent = '確定全部清除';
    el.deleteModal.hidden = false;
  }

  function closeDeleteModal() {
    appState.pendingDeleteAction = null;
    el.deleteModal.hidden = true;
  }

  async function confirmDeleteOrder() {
    const action = appState.pendingDeleteAction;
    if (!action) return;

    el.confirmDeleteBtn.disabled = true;
    try {
      if (action.type === 'order') {
        const meal = getCurrentMeal();
        if (!meal) return;
        const data = await apiRequest(
          `/api/meals/${encodeURIComponent(meal.id)}/orders/${encodeURIComponent(action.orderId)}`,
          { method: 'DELETE' }
        );
        closeDeleteModal();
        if (appState.editingOrderId === action.orderId) exitEditMode(true);
        applyServerState(data.state);
        showToast(`已刪除「${data.removed.name}」嘅訂單`);
      } else if (action.type === 'historyMeal') {
        const data = await apiRequest(
          `/api/meals/${encodeURIComponent(action.mealId)}`,
          { method: 'DELETE' }
        );
        closeDeleteModal();
        if (appState.viewingMealId === action.mealId) {
          appState.viewingMealId = data.state.activeMealId;
          clearOrderFormDraft();
        }
        applyServerState(data.state);
        showToast(`已刪除歷史記錄：${data.removed.restaurantName}`);
      } else if (action.type === 'clearHistory') {
        const data = await apiRequest('/api/meals/history', { method: 'DELETE' });
        closeDeleteModal();
        appState.viewingMealId = data.state.activeMealId;
        applyServerState(data.state);
        showToast(`已清除全部 ${data.removedCount} 份歷史記錄`);
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      el.confirmDeleteBtn.disabled = false;
    }
  }

  /* ===========================
     WhatsApp Summary Copy (Supports All 4 Restaurants)
     =========================== */
  function buildWhatsAppSummary() {
    const meal = getCurrentMeal();
    if (!meal) return '';
    const orders = meal.orders || [];

    const mainMap = new Map();
    const extraMap = new Map();
    let totalAmount = 0;
    let paidAmount = 0;
    let paidCount = 0;
    const unpaidOrders = [];

    for (const order of orders) {
      totalAmount += Number(order.total) || 0;
      if (order.paid) {
        paidAmount += Number(order.total) || 0;
        paidCount += 1;
      } else {
        unpaidOrders.push(order);
      }

      if (Array.isArray(order.lineItems) && order.lineItems.length > 0) {
        for (const li of order.lineItems) {
          const targetMap = li.isSurcharge ? extraMap : mainMap;
          if (!targetMap.has(li.name)) targetMap.set(li.name, { count: 0, notes: [] });
          const entry = targetMap.get(li.name);
          entry.count += Number(li.qty) || 1;
          if (!li.isSurcharge && order.note && !entry.notes.includes(`${order.note}（${order.name}）`)) {
            entry.notes.push(`${order.note}（${order.name}）`);
          }
        }
      } else {
        if (!mainMap.has(order.mainName)) mainMap.set(order.mainName, { count: 0, notes: [] });
        const mEntry = mainMap.get(order.mainName);
        mEntry.count += 1;
        if (order.note) mEntry.notes.push(`${order.note}（${order.name}）`);
        if (order.drinkName) {
          if (!extraMap.has(order.drinkName)) extraMap.set(order.drinkName, { count: 0, notes: [] });
          extraMap.get(order.drinkName).count += 1;
        }
      }
    }

    const lines = [];
    lines.push(`🍱 ${meal.restaurantName}｜午餐總單`);
    lines.push(`📅 ${formatDateFullZh(meal.lunchDate)}｜${meal.groupName}`);
    lines.push('');

    lines.push(`【菜式匯總】（共 ${orders.length} 單）`);
    for (const [dishName, info] of mainMap.entries()) {
      lines.push(`・${dishName} × ${info.count}`);
      if (info.notes.length > 0) {
        lines.push(`  └ 備註：${info.notes.join('；')}`);
      }
    }

    if (extraMap.size > 0) {
      lines.push('— 飲品／附加項 —');
      for (const [extraName, info] of extraMap.entries()) {
        lines.push(`・${extraName} × ${info.count}`);
      }
    }

    lines.push('');
    lines.push('【每人明細】');
    orders.forEach((order, i) => {
      const itemDesc =
        Array.isArray(order.lineItems) && order.lineItems.length > 0
          ? order.lineItems.map((li) => li.summaryLabel || li.name).join(' ＋ ')
          : order.drinkName
            ? `${order.mainName} + ${order.drinkName}`
            : order.mainName;
      const notePart = order.note ? `（備註：${order.note}）` : '';
      const payStatus = order.paid
        ? order.paymentMethod
          ? `已付・${order.paymentMethod}`
          : '已付'
        : order.paymentMethod
          ? `未付・${order.paymentMethod}`
          : '未付';
      lines.push(`${i + 1}. ${order.name}｜${itemDesc}${notePart} $${order.total} [${payStatus}]`);
    });

    const unpaidAmount = totalAmount - paidAmount;
    lines.push('');
    lines.push(`💰 總數：$${totalAmount}（${orders.length} 單）`);
    lines.push(`✅ 已收：$${paidAmount}（${paidCount} 單）`);
    if (unpaidOrders.length === 0) {
      lines.push('🎉 全部已付清！');
    } else {
      lines.push(`⏳ 未收：$${unpaidAmount}（${unpaidOrders.length} 單：${getUnpaidPeopleSummary(unpaidOrders).join('、')}）`);
    }

    return lines.join('\n');
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    document.body.removeChild(ta);
    return ok;
  }

  async function handleCopySummary() {
    const meal = getCurrentMeal();
    if (!meal || meal.orders.length === 0) {
      showToast('暫時未有訂單可以複製', true);
      return;
    }
    const ok = await copyTextToClipboard(buildWhatsAppSummary());
    showToast(ok ? '已複製總單，可直接貼去 WhatsApp！' : '複製失敗，請手動選取', !ok);
  }

  /* ===========================
     SSE & Lifecycle
     =========================== */
  function connectEvents() {
    if (eventSource) eventSource.close();
    eventSource = new EventSource('/api/events');
    eventSource.addEventListener('open', () => setSyncBadge('online'));
    eventSource.addEventListener('state', (event) => {
      setSyncBadge('online');
      try {
        applyServerState(JSON.parse(event.data));
      } catch {}
    });
    eventSource.addEventListener('error', () => setSyncBadge('offline'));
  }

  async function refreshStateQuietly() {
    try {
      const nextState = await apiRequest('/api/state');
      applyServerState(nextState);
    } catch {}
  }

  function bindEvents() {
    el.openSessionEditBtn.addEventListener('click', openSessionEditor);
    el.cancelSessionEditBtn.addEventListener('click', closeSessionEditor);
    el.sessionEditorForm.addEventListener('submit', handleSaveSession);

    el.openNewMealBtn.addEventListener('click', openNewMealModal);
    el.closeNewMealBtn.addEventListener('click', closeNewMealModal);
    el.cancelNewMealBtn.addEventListener('click', closeNewMealModal);
    el.newMealForm.addEventListener('submit', handleCreateNewMeal);
    el.newMealModal.addEventListener('click', (e) => {
      if (e.target === el.newMealModal) closeNewMealModal();
    });

    el.openHistoryBtn.addEventListener('click', openHistoryModal);
    el.closeHistoryBtn.addEventListener('click', closeHistoryModal);
    el.clearAllHistoryBtn.addEventListener('click', openClearAllHistoryModal);
    el.historyModal.addEventListener('click', (e) => {
      if (e.target === el.historyModal) closeHistoryModal();
    });
    el.backToActiveMealBtn.addEventListener('click', () => {
      appState.viewingMealId = appState.serverState.activeMealId;
      appState.filter = 'all';
      clearOrderFormDraft();
      renderAll();
    });

    el.closeSubOptionBtn.addEventListener('click', closeSubOptionSheet);
    el.confirmSubOptionBtn.addEventListener('click', confirmSubOptionSheet);
    el.subOptionModal.addEventListener('click', (e) => {
      if (e.target === el.subOptionModal) closeSubOptionSheet();
    });

    el.closeMarketModalBtn.addEventListener('click', closeMarketModal);
    el.confirmMarketModalBtn.addEventListener('click', confirmMarketModal);
    el.removeMarketItemBtn.addEventListener('click', removeMarketModalItem);
    el.marketModal.addEventListener('click', (e) => {
      if (e.target === el.marketModal) closeMarketModal();
    });

    el.tabOrderBtn.addEventListener('click', () => setActiveTab('order'));
    el.tabListBtn.addEventListener('click', () => setActiveTab('list'));
    el.goToOrdersBtn.addEventListener('click', () => {
      el.submitSuccessBanner.hidden = true;
      setActiveTab('list');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    el.addAnotherOrderBtn.addEventListener('click', () => {
      setActiveTab('order');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      el.customerNameInput.focus();
    });

    el.cancelEditOrderBtn.addEventListener('click', () => exitEditMode(true));
    el.orderForm.addEventListener('submit', handleOrderSubmit);
    el.customerNameInput.addEventListener('input', () => {
      el.customerNameInput.classList.remove('is-invalid');
      el.submitSuccessBanner.hidden = true;
    });
    el.orderNoteInput.addEventListener('input', renderMenuOptions);

    el.filterAllBtn.addEventListener('click', () => {
      appState.filter = 'all';
      renderOrdersList();
    });
    el.filterUnpaidBtn.addEventListener('click', () => {
      appState.filter = 'unpaid';
      renderOrdersList();
    });
    el.copySummaryBtn.addEventListener('click', handleCopySummary);

    el.cancelDeleteBtn.addEventListener('click', closeDeleteModal);
    el.confirmDeleteBtn.addEventListener('click', confirmDeleteOrder);
    el.deleteModal.addEventListener('click', (e) => {
      if (e.target === el.deleteModal) closeDeleteModal();
    });

    el.adminToggleBtn.addEventListener('click', () => {
      if (appState.isAdmin) {
        lockAdminMode(true);
      } else {
        openAdminModal();
      }
    });
    el.cancelAdminBtn.addEventListener('click', closeAdminModal);
    el.adminModal.addEventListener('click', (e) => {
      if (e.target === el.adminModal) closeAdminModal();
    });
    el.adminLoginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      el.confirmAdminBtn.disabled = true;
      try {
        await verifyAndUnlockAdmin(el.adminPinInput.value, false);
      } finally {
        el.confirmAdminBtn.disabled = false;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!el.adminModal.hidden) { closeAdminModal(); return; }
      if (!el.deleteModal.hidden) { closeDeleteModal(); return; }
      if (!el.marketModal.hidden) closeMarketModal();
      if (!el.subOptionModal.hidden) closeSubOptionSheet();
      if (!el.newMealModal.hidden) closeNewMealModal();
      if (!el.historyModal.hidden) closeHistoryModal();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshStateQuietly();
    });
  }

  async function init() {
    bindEvents();
    setSyncBadge('connecting');
    try {
      const data = await apiRequest('/api/bootstrap');
      appState.restaurants = data.restaurants || [];
      appState.viewingMealId = data.state?.activeMealId || '';
      applyServerState(data.state);
      connectEvents();

      // Auto-unlock via ?admin=PIN bookmark shortcut (and strip PIN from address bar cleanly)
      const params = new URLSearchParams(window.location.search);
      const urlPin = params.get('admin');
      if (urlPin) {
        params.delete('admin');
        const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
        await verifyAndUnlockAdmin(urlPin, false);
      } else {
        const savedPin = loadAdminPinLocal();
        if (savedPin) {
          await verifyAndUnlockAdmin(savedPin, true);
        }
      }
    } catch (err) {
      setSyncBadge('offline');
      showToast(err.message || '無法載入餐牌資料，請稍後再試', true);
    }
  }

  init();
})();
