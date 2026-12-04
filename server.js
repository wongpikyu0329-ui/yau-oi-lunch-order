'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const DATA_DIR = path.join(__dirname, 'data');
const MENUS_FILE = path.join(DATA_DIR, 'menus.json');
const STATE_DIR = process.env.STATE_DIR ? path.resolve(process.env.STATE_DIR) : path.join(__dirname, 'storage');
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const ADMIN_PIN = (process.env.ADMIN_PIN || '03291207').trim();

const UPSTASH_REDIS_REST_URL = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
const UPSTASH_REDIS_REST_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const UPSTASH_STATE_KEY = (process.env.UPSTASH_REDIS_STATE_KEY || 'yau-oi-lunch-order:state').trim();
const USE_UPSTASH = Boolean(UPSTASH_REDIS_REST_URL && UPSTASH_REDIS_REST_TOKEN);

const ALLOWED_PAYMENT_METHODS = new Set(['', 'FPS', 'PayMe', '現金']);

function isValidAdminPin(candidate) {
  if (typeof candidate !== 'string' || !candidate) return false;
  const a = crypto.createHash('sha256').update(candidate.trim()).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PIN).digest();
  return crypto.timingSafeEqual(a, b);
}

function requireAdmin(req, res) {
  const headerPin = Array.isArray(req.headers['x-admin-pin'])
    ? req.headers['x-admin-pin'][0]
    : req.headers['x-admin-pin'] || '';
  if (!isValidAdminPin(headerPin)) {
    sendJson(res, 401, { error: '只限負責人操作，請先解鎖負責人模式' });
    return false;
  }
  return true;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** @type {Set<http.ServerResponse>} */
const sseClients = new Set();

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

function loadMenus() {
  const raw = fs.readFileSync(MENUS_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.restaurants) || parsed.restaurants.length === 0) {
    throw new Error('data/menus.json 必須包含至少一間餐廳');
  }
  return parsed.restaurants;
}

function findRestaurant(restaurants, restaurantId) {
  return restaurants.find((r) => r.id === restaurantId) || restaurants[0];
}

function createMeal(restaurants, { restaurantId, groupName, lunchDate } = {}) {
  const restaurant = findRestaurant(restaurants, restaurantId);
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    groupName: cleanText(groupName, 40) || '團隊午餐',
    lunchDate: typeof lunchDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lunchDate) ? lunchDate : getTodayHK(),
    orders: [],
    createdAt: now,
    updatedAt: now,
  };
}

function createDefaultState() {
  const restaurants = loadMenus();
  const defaultRest = restaurants.find((r) => r.id === 'yau-oi-market') || restaurants[0];
  const initialMeal = createMeal(restaurants, {
    restaurantId: defaultRest.id,
    groupName: '團隊午餐',
    lunchDate: getTodayHK(),
  });
  return {
    version: 1,
    activeMealId: initialMeal.id,
    meals: [initialMeal],
    updatedAt: new Date().toISOString(),
  };
}

async function upstashCommand(commandArgs) {
  const response = await fetch(UPSTASH_REDIS_REST_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${UPSTASH_REDIS_REST_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commandArgs),
    signal: AbortSignal.timeout(10000),
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const detail = payload?.error || `HTTP ${response.status}`;
    throw new Error(`Upstash Redis REST 請求失敗：${detail}`);
  }
  if (payload && payload.error) {
    throw new Error(`Upstash Redis 指令錯誤：${payload.error}`);
  }
  return payload ? payload.result : null;
}

function normalizeLoadedState(parsed) {
  const restaurants = loadMenus();

  // New multi-meal format
  if (parsed && Array.isArray(parsed.meals) && parsed.meals.length > 0) {
    const meals = parsed.meals.map((meal) => {
      const rest = findRestaurant(restaurants, meal.restaurantId);
      return {
        id: meal.id || crypto.randomUUID(),
        restaurantId: rest.id,
        restaurantName: meal.restaurantName || rest.name,
        groupName: cleanText(meal.groupName, 40) || '團隊午餐',
        lunchDate:
          typeof meal.lunchDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(meal.lunchDate)
            ? meal.lunchDate
            : getTodayHK(),
        orders: Array.isArray(meal.orders) ? meal.orders : [],
        createdAt: meal.createdAt || new Date().toISOString(),
        updatedAt: meal.updatedAt || new Date().toISOString(),
      };
    });
    const activeExists = meals.some((m) => m.id === parsed.activeMealId);
    return {
      state: {
        version: Number(parsed.version) || 1,
        activeMealId: activeExists ? parsed.activeMealId : meals[0].id,
        meals,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      },
      needsSave: false,
    };
  }

  // Migrate legacy single-session state.json seamlessly
  if (parsed && parsed.session) {
    const rest = findRestaurant(restaurants, parsed.session.restaurantId);
    const migratedMeal = createMeal(restaurants, {
      restaurantId: rest.id,
      groupName: parsed.session.groupName,
      lunchDate: parsed.session.lunchDate,
    });
    migratedMeal.orders = Array.isArray(parsed.orders) ? parsed.orders : [];
    return {
      state: {
        version: (Number(parsed.version) || 1) + 1,
        activeMealId: migratedMeal.id,
        meals: [migratedMeal],
        updatedAt: new Date().toISOString(),
      },
      needsSave: true,
    };
  }

  return {
    state: createDefaultState(),
    needsSave: true,
  };
}

function saveStateFileSync(serialized) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const tmpFile = `${STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, serialized, 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

let writeQueue = Promise.resolve();

function saveState(nextState) {
  const serialized = USE_UPSTASH ? JSON.stringify(nextState) : JSON.stringify(nextState, null, 2);
  const task = writeQueue
    .catch(() => {})
    .then(async () => {
      if (USE_UPSTASH) {
        await upstashCommand(['SET', UPSTASH_STATE_KEY, serialized]);
      } else {
        saveStateFileSync(serialized);
      }
    });
  writeQueue = task;
  return task;
}

async function loadState() {
  if (USE_UPSTASH) {
    const raw = await upstashCommand(['GET', UPSTASH_STATE_KEY]);
    if (raw === null || raw === undefined || raw === '') {
      const initial = createDefaultState();
      await saveState(initial);
      return initial;
    }

    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const { state: normalized, needsSave } = normalizeLoadedState(parsed);
      if (needsSave) {
        await saveState(normalized);
      }
      return normalized;
    } catch (err) {
      console.error('Failed to parse Upstash Redis state, resetting to default:', err);
      const initial = createDefaultState();
      await saveState(initial);
      return initial;
    }
  }

  fs.mkdirSync(STATE_DIR, { recursive: true });
  if (!fs.existsSync(STATE_FILE)) {
    const initial = createDefaultState();
    await saveState(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const { state: normalized, needsSave } = normalizeLoadedState(parsed);
    if (needsSave) {
      await saveState(normalized);
    }
    return normalized;
  } catch (err) {
    console.error('Failed to read state.json, resetting to default:', err);
    const initial = createDefaultState();
    await saveState(initial);
    return initial;
  }
}

let state = null;

function getMealById(mealId) {
  return state.meals.find((m) => m.id === mealId) || null;
}

function getActiveMeal() {
  return getMealById(state.activeMealId) || state.meals[0];
}

async function persistAndBroadcast() {
  state.version = (Number(state.version) || 0) + 1;
  state.updatedAt = new Date().toISOString();
  await saveState(state);

  const payload = `event: state\ndata: ${JSON.stringify(state)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function sendJson(res, statusCode, body) {
  const json = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(json),
  });
  res.end(json);
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('請求資料過大'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error('無效嘅 JSON 格式'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function buildMultiCardOrder(restaurant, baseFields, payload, existingOrder) {
  const itemCatalog = new Map();
  for (const cat of restaurant.categories || []) {
    for (const item of cat.items || []) {
      itemCatalog.set(item.id, { ...item, categoryLabel: cat.label });
    }
  }
  const surchargeCatalog = new Map();
  for (const sc of restaurant.surcharges || []) {
    surchargeCatalog.set(sc.id, sc);
  }

  const rawSelections =
    payload.selections !== undefined
      ? Array.isArray(payload.selections)
        ? payload.selections
        : []
      : existingOrder?.selections || [];

  const resolvedSelections = [];
  const lineItems = [];
  let itemsTotal = 0;

  for (const sel of rawSelections) {
    const itemId = cleanText(sel?.itemId, 80);
    const qty = Math.min(20, Math.max(0, Math.floor(Number(sel?.qty) || 0)));
    if (!itemId || qty <= 0) continue;
    const item = itemCatalog.get(itemId);
    if (!item) {
      throw Object.assign(new Error('餐牌入面搵唔到所選項目'), { statusCode: 400 });
    }
    const lineTotal = item.price * qty;
    itemsTotal += lineTotal;
    resolvedSelections.push({ itemId: item.id, qty });
    lineItems.push({
      key: item.id,
      name: item.name,
      qty,
      unitPrice: item.price,
      lineTotal,
      summaryLabel: qty > 1 ? `${item.name} ×${qty}` : item.name,
    });
  }

  if (lineItems.length === 0) {
    throw Object.assign(new Error('請至少揀一款餐點'), { statusCode: 400 });
  }

  const rawSurcharges =
    payload.surcharges !== undefined
      ? Array.isArray(payload.surcharges)
        ? payload.surcharges
        : []
      : existingOrder?.surcharges || [];

  const resolvedSurcharges = [];
  let surchargeTotal = 0;
  for (const scReq of rawSurcharges) {
    const id = cleanText(scReq?.id, 80);
    const qty = Math.min(20, Math.max(0, Math.floor(Number(scReq?.qty) || 0)));
    if (!id || qty <= 0) continue;
    const sc = surchargeCatalog.get(id);
    if (!sc) {
      throw Object.assign(new Error('無效嘅附加費項目'), { statusCode: 400 });
    }
    const lineTotal = sc.price * qty;
    surchargeTotal += lineTotal;
    resolvedSurcharges.push({
      id: sc.id,
      name: sc.name,
      unit: sc.unit || '個',
      qty,
      unitPrice: sc.price,
      lineTotal,
    });
    lineItems.push({
      key: `surcharge:${sc.id}`,
      name: `${sc.name}（$${sc.price}/${sc.unit || '個'}）`,
      qty,
      unitPrice: sc.price,
      lineTotal,
      isSurcharge: true,
      summaryLabel: `${sc.name} ×${qty}`,
    });
  }

  const total = itemsTotal + surchargeTotal;
  const mainSummary = lineItems.map((li) => li.summaryLabel).join(' ＋ ');

  return {
    ...baseFields,
    orderMode: 'multi-card',
    mainId: '',
    mainCode: '',
    mainBaseName: mainSummary,
    mainName: mainSummary,
    mainPrice: total,
    subOptions: {},
    subOptionLabels: [],
    drinkId: '',
    drinkName: '',
    drinkPrice: 0,
    selections: resolvedSelections,
    surcharges: resolvedSurcharges,
    lineItems,
    total,
  };
}

function buildYauOiMarketOrder(restaurant, baseFields, payload, existingOrder) {
  const cfg = restaurant.marketConfig;
  const raw =
    payload.marketSelections !== undefined
      ? payload.marketSelections && typeof payload.marketSelections === 'object'
        ? payload.marketSelections
        : {}
      : existingOrder?.marketSelections || {};

  const resolved = {};
  const lineItems = [];
  let total = 0;

  // 1. 餃子 $10/6隻
  if (raw.dumpling && raw.dumpling.enabled) {
    const dCfg = cfg.dumpling;
    const flavor = cleanText(raw.dumpling.flavor, 40);
    if (!dCfg.flavors.includes(flavor)) {
      throw Object.assign(new Error('餃子請揀口味（白菜餃／韭菜餃／雙拼）'), { statusCode: 400 });
    }
    const packs = Math.min(20, Math.max(1, Math.floor(Number(raw.dumpling.packs) || 0)));
    const sauces = Array.isArray(raw.dumpling.sauces)
      ? raw.dumpling.sauces.filter((s) => dCfg.sauces.includes(s))
      : [];
    const sausages = Math.min(20, Math.max(0, Math.floor(Number(raw.dumpling.sausages) || 0)));

    const dumplingPrice = packs * dCfg.unitPrice;
    const sausagePrice = sausages * dCfg.sausagePrice;
    const lineTotal = dumplingPrice + sausagePrice;
    total += lineTotal;

    const details = [`${packs}份（${packs * dCfg.piecesPerPack}隻）`];
    details.push(sauces.length > 0 ? `醬汁：${sauces.join('、')}` : '唔要醬汁');
    if (sausages > 0) details.push(`加${dCfg.sausageName} ×${sausages}`);

    const label = `${flavor}（${details.join('｜')}）`;
    resolved.dumpling = { enabled: true, flavor, packs, sauces, sausages };
    lineItems.push({
      key: `dumpling:${label}`,
      name: label,
      qty: 1,
      unitPrice: lineTotal,
      lineTotal,
      summaryLabel: label,
    });
  }

  // 2a. 添寶手撕便當 $38（送飲品）
  if (raw.shreddedBento && raw.shreddedBento.enabled) {
    const bCfg = cfg.shreddedBento;
    const base = cleanText(raw.shreddedBento.base, 20);
    if (!bCfg.bases.includes(base)) {
      throw Object.assign(new Error('手撕便當請先揀第一步主食（撈麵／飯）'), { statusCode: 400 });
    }
    const extraNoodle = base === '撈麵' ? Boolean(raw.shreddedBento.extraNoodle) : false;

    const sauceId = cleanText(raw.shreddedBento.sauceId, 40);
    const sauceObj = bCfg.sauces.find((s) => s.id === sauceId);
    if (!sauceObj) {
      throw Object.assign(new Error('手撕便當請揀第二步醬汁'), { statusCode: 400 });
    }

    const step3Mode = raw.shreddedBento.step3Mode === 'tasty2' ? 'tasty2' : 'royal1';
    let royalMain = '';
    let tastyPick = [];
    if (step3Mode === 'royal1') {
      royalMain = cleanText(raw.shreddedBento.royalMain, 30);
      if (!bCfg.royalMains.includes(royalMain)) {
        throw Object.assign(new Error('手撕便當請揀第三步主菜'), { statusCode: 400 });
      }
    } else {
      const uniqueTasty = Array.from(
        new Set(
          (Array.isArray(raw.shreddedBento.tastyPick) ? raw.shreddedBento.tastyPick : []).filter((t) =>
            bCfg.tastyItems.includes(t)
          )
        )
      );
      if (uniqueTasty.length !== 2) {
        throw Object.assign(new Error('改揀惹味之選必須揀啱 2 款'), { statusCode: 400 });
      }
      tastyPick = uniqueTasty;
    }

    const royalAddons = Array.from(
      new Set(
        (Array.isArray(raw.shreddedBento.royalAddons) ? raw.shreddedBento.royalAddons : []).filter((r) =>
          bCfg.royalMains.includes(r)
        )
      )
    );
    const tastyAddons = Array.from(
      new Set(
        (Array.isArray(raw.shreddedBento.tastyAddons) ? raw.shreddedBento.tastyAddons : []).filter((t) =>
          bCfg.tastyItems.includes(t)
        )
      )
    );

    const lineTotal =
      bCfg.basePrice +
      (extraNoodle ? bCfg.extraNoodlePrice : 0) +
      (Number(sauceObj.priceDelta) || 0) +
      royalAddons.length * bCfg.royalAddonPrice +
      tastyAddons.length * bCfg.tastyAddonPrice;
    total += lineTotal;

    const parts = [
      extraNoodle ? `${base}(加底)` : base,
      sauceObj.label,
      step3Mode === 'royal1' ? royalMain : `惹味2選：${tastyPick.join('+')}`,
    ];
    if (royalAddons.length > 0) parts.push(`加皇牌：${royalAddons.join('+')}`);
    if (tastyAddons.length > 0) parts.push(`加惹味：${tastyAddons.join('+')}`);

    const label = `手撕便當（${parts.join('・')}）`;
    resolved.shreddedBento = {
      enabled: true,
      base,
      extraNoodle,
      sauceId: sauceObj.id,
      step3Mode,
      royalMain,
      tastyPick,
      royalAddons,
      tastyAddons,
    };
    lineItems.push({
      key: `bento:${label}`,
      name: label,
      qty: 1,
      unitPrice: lineTotal,
      lineTotal,
      summaryLabel: label,
    });
  }

  // 2b. 涼拌雞絲粉皮 $38
  if (raw.coldNoodle && raw.coldNoodle.enabled) {
    const cCfg = cfg.coldNoodle;
    const sauceId = cleanText(raw.coldNoodle.sauceId, 40);
    const sauceObj = cCfg.sauces.find((s) => s.id === sauceId);
    if (!sauceObj) {
      throw Object.assign(new Error('涼拌雞絲粉皮請揀醬汁'), { statusCode: 400 });
    }
    const lineTotal = cCfg.basePrice + (Number(sauceObj.priceDelta) || 0);
    total += lineTotal;
    const label = `${cCfg.name}（${sauceObj.label}）`;
    resolved.coldNoodle = { enabled: true, sauceId: sauceObj.id };
    lineItems.push({
      key: `cold:${label}`,
      name: label,
      qty: 1,
      unitPrice: lineTotal,
      lineTotal,
      summaryLabel: label,
    });
  }

  // 3. 兩餸飯 $32（必須剛好 2 款，包括「其他」自填）
  if (raw.twoDishRice && raw.twoDishRice.enabled) {
    const rCfg = cfg.twoDishRice;
    const presetDishes = Array.from(
      new Set(
        (Array.isArray(raw.twoDishRice.dishes) ? raw.twoDishRice.dishes : []).filter((d) =>
          rCfg.dishes.includes(d)
        )
      )
    );
    const customDishes = (Array.isArray(raw.twoDishRice.customDishes) ? raw.twoDishRice.customDishes : [])
      .map((c) => cleanText(c, 30))
      .filter(Boolean);

    const allDishes = [...presetDishes, ...customDishes];
    if (allDishes.length !== rCfg.requiredCount) {
      throw Object.assign(
        new Error(`兩餸飯必須揀啱 ${rCfg.requiredCount} 款餸（連同「其他」總數只可以係 ${rCfg.requiredCount} 款）`),
        { statusCode: 400 }
      );
    }

    const lineTotal = rCfg.price;
    total += lineTotal;
    const label = `兩餸飯（${allDishes.join(' ＋ ')}）`;
    resolved.twoDishRice = {
      enabled: true,
      dishes: presetDishes,
      customDishes,
    };
    lineItems.push({
      key: `twoDish:${label}`,
      name: label,
      qty: 1,
      unitPrice: lineTotal,
      lineTotal,
      summaryLabel: label,
    });
  }

  if (lineItems.length === 0) {
    throw Object.assign(new Error('請先喺友愛街市揀選至少一款餐點'), { statusCode: 400 });
  }

  const mainSummary = lineItems.map((li) => li.summaryLabel).join(' ＋ ');

  return {
    ...baseFields,
    orderMode: 'yau-oi-market',
    mainId: '',
    mainCode: '',
    mainBaseName: mainSummary,
    mainName: mainSummary,
    mainPrice: total,
    subOptions: {},
    subOptionLabels: [],
    drinkId: '',
    drinkName: '',
    drinkPrice: 0,
    marketSelections: resolved,
    lineItems,
    total,
  };
}

function buildOrderForMeal(meal, payload, restaurants, existingOrder = null) {
  // Strictly lock to this meal's restaurant (no cross-restaurant ordering)
  if (payload.restaurantId && payload.restaurantId !== meal.restaurantId) {
    throw Object.assign(new Error('呢一餐已鎖定餐廳，唔可以跨餐廳落單'), { statusCode: 400 });
  }

  const restaurant = findRestaurant(restaurants, meal.restaurantId);
  const name =
    payload.name !== undefined ? cleanText(payload.name, 40) : existingOrder ? existingOrder.name : '';
  if (!name) {
    throw Object.assign(new Error('請輸入名字'), { statusCode: 400 });
  }

  const note =
    payload.note !== undefined ? cleanText(payload.note, 120) : existingOrder?.note || '';

  const paid =
    payload.paid !== undefined ? Boolean(payload.paid) : existingOrder ? Boolean(existingOrder.paid) : false;

  const paymentMethod =
    payload.paymentMethod !== undefined
      ? cleanText(payload.paymentMethod, 20)
      : existingOrder?.paymentMethod || '';
  if (!ALLOWED_PAYMENT_METHODS.has(paymentMethod)) {
    throw Object.assign(new Error('付款方式必須為 FPS、PayMe 或現金'), { statusCode: 400 });
  }

  const now = new Date().toISOString();
  const baseFields = {
    id: existingOrder?.id || crypto.randomUUID(),
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    name,
    note,
    paid,
    paymentMethod,
    createdAt: existingOrder?.createdAt || now,
    updatedAt: now,
  };

  const orderMode = restaurant.orderMode || 'standard';
  if (orderMode === 'multi-card') {
    return buildMultiCardOrder(restaurant, baseFields, payload, existingOrder);
  }
  if (orderMode === 'yau-oi-market') {
    return buildYauOiMarketOrder(restaurant, baseFields, payload, existingOrder);
  }

  // Standard mode (Mamma Mia意粉屋, 仙桃居) — preserved unchanged
  const mainId =
    payload.mainId !== undefined ? cleanText(payload.mainId, 80) : existingOrder?.mainId || '';
  const mainItem = restaurant.mains.find((m) => m.id === mainId);
  if (!mainItem) {
    throw Object.assign(new Error(`請先揀一款${restaurant.mainSectionLabel || '主食'}`), { statusCode: 400 });
  }

  const optionGroups = Array.isArray(mainItem.optionGroups) ? mainItem.optionGroups : [];
  const rawSubOptions =
    payload.subOptions !== undefined
      ? payload.subOptions && typeof payload.subOptions === 'object'
        ? payload.subOptions
        : {}
      : existingOrder?.subOptions || {};

  const resolvedSubOptions = {};
  const subOptionLabels = [];
  let optionsPrice = 0;

  for (const group of optionGroups) {
    const selectedChoiceId = cleanText(rawSubOptions[group.id], 80);
    if (!selectedChoiceId) {
      if (group.required !== false) {
        throw Object.assign(new Error(`請完成選擇：${group.label}`), { statusCode: 400 });
      }
      continue;
    }
    const choice = (group.choices || []).find((c) => c.id === selectedChoiceId);
    if (!choice) {
      throw Object.assign(new Error(`無效配搭選項：${group.label}`), { statusCode: 400 });
    }
    resolvedSubOptions[group.id] = choice.id;
    subOptionLabels.push(choice.label);
    optionsPrice += Number(choice.priceDelta) || 0;
  }

  const availableDrinks = Array.isArray(restaurant.drinks) ? restaurant.drinks : [];
  const drinkId =
    payload.drinkId !== undefined ? cleanText(payload.drinkId, 80) : existingOrder?.drinkId || '';
  let drinkItem = null;
  if (drinkId) {
    if (availableDrinks.length === 0) {
      throw Object.assign(new Error(`${restaurant.name} 唔設加配飲品`), { statusCode: 400 });
    }
    drinkItem = availableDrinks.find((d) => d.id === drinkId);
    if (!drinkItem) {
      throw Object.assign(new Error('所選飲品無效'), { statusCode: 400 });
    }
  }

  const baseMainPrice = Number(mainItem.price) || 0;
  const mainPrice = baseMainPrice + optionsPrice;
  const drinkPrice = drinkItem ? Number(drinkItem.price) || 0 : 0;

  const titlePrefix = mainItem.code ? `${mainItem.code}. ` : '';
  const mainDisplayName =
    subOptionLabels.length > 0
      ? `${titlePrefix}${mainItem.name}（${subOptionLabels.join('・')}）`
      : `${titlePrefix}${mainItem.name}`;

  return {
    ...baseFields,
    orderMode: 'standard',
    mainId: mainItem.id,
    mainCode: mainItem.code || '',
    mainBaseName: mainItem.name,
    mainName: mainDisplayName,
    mainPrice,
    subOptions: resolvedSubOptions,
    subOptionLabels,
    drinkId: drinkItem ? drinkItem.id : '',
    drinkName: drinkItem ? drinkItem.name : '',
    drinkPrice,
    total: mainPrice + drinkPrice,
  };
}

function serveStaticFile(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(PUBLIC_DIR, `.${safePath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

async function handleApi(req, res, urlObj) {
  const { pathname } = urlObj;
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/health') {
    const activeMeal = getActiveMeal();
    sendJson(res, 200, {
      ok: true,
      storage: USE_UPSTASH ? 'upstash-redis' : 'local-file',
      mealsCount: state.meals.length,
      activeOrdersCount: activeMeal ? activeMeal.orders.length : 0,
      uptimeSeconds: Math.round(process.uptime()),
    });
    return;
  }

  if (method === 'GET' && pathname === '/api/bootstrap') {
    const restaurants = loadMenus();
    sendJson(res, 200, { restaurants, state });
    return;
  }

  if (method === 'GET' && pathname === '/api/menus') {
    const restaurants = loadMenus();
    sendJson(res, 200, { restaurants });
    return;
  }

  if (method === 'GET' && pathname === '/api/state') {
    sendJson(res, 200, state);
    return;
  }

  if (method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
    sseClients.add(res);

    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  // Verify organizer PIN
  if (method === 'POST' && pathname === '/api/admin/verify') {
    const body = await readJsonBody(req);
    const pin = typeof body.pin === 'string' ? body.pin : '';
    if (!isValidAdminPin(pin)) {
      sendJson(res, 401, { error: '負責人密碼不正確' });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  // Create a NEW meal locked to a chosen restaurant; keeps all previous meals in history (Admin only)
  if (method === 'POST' && pathname === '/api/meals') {
    if (!requireAdmin(req, res)) return;
    const body = await readJsonBody(req);
    const restaurants = loadMenus();

    const targetRestaurant = restaurants.find((r) => r.id === body.restaurantId);
    if (!targetRestaurant) {
      sendJson(res, 400, { error: '請先揀選有效嘅餐廳' });
      return;
    }

    const groupName = cleanText(body.groupName, 40);
    if (!groupName) {
      sendJson(res, 400, { error: '請輸入組別名稱' });
      return;
    }

    const lunchDate = cleanText(body.lunchDate, 20);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lunchDate)) {
      sendJson(res, 400, { error: '日期格式不正確（YYYY-MM-DD）' });
      return;
    }

    const nextMeal = createMeal(restaurants, {
      restaurantId: targetRestaurant.id,
      groupName,
      lunchDate,
    });

    // Put newest meal at the top of history list and set as active
    state.meals.unshift(nextMeal);
    state.activeMealId = nextMeal.id;
    await persistAndBroadcast();
    sendJson(res, 201, { meal: nextMeal, state });
    return;
  }

  // Activate an existing meal (Admin only)
  const activateMatch = pathname.match(/^\/api\/meals\/([^/]+)\/activate$/);
  if (activateMatch && method === 'POST') {
    if (!requireAdmin(req, res)) return;
    const mealId = decodeURIComponent(activateMatch[1]);
    const meal = getMealById(mealId);
    if (!meal) {
      sendJson(res, 404, { error: '搵唔到呢一餐記錄' });
      return;
    }
    state.activeMealId = meal.id;
    await persistAndBroadcast();
    sendJson(res, 200, { meal, state });
    return;
  }

  // Clear ALL historical meals (keeps the currently active meal intact; Admin only)
  if (method === 'DELETE' && pathname === '/api/meals/history') {
    if (!requireAdmin(req, res)) return;
    const activeMeal = getActiveMeal();
    const removedCount = state.meals.filter((m) => m.id !== activeMeal?.id).length;
    if (removedCount === 0) {
      sendJson(res, 200, { removedCount: 0, state });
      return;
    }
    state.meals = activeMeal ? [activeMeal] : [];
    await persistAndBroadcast();
    sendJson(res, 200, { removedCount, state });
    return;
  }

  // Update groupName / lunchDate OR delete a specific historical meal (Admin only)
  const mealMatch = pathname.match(/^\/api\/meals\/([^/]+)$/);
  if (mealMatch && method === 'DELETE') {
    if (!requireAdmin(req, res)) return;
    const mealId = decodeURIComponent(mealMatch[1]);
    const idx = state.meals.findIndex((m) => m.id === mealId);
    if (idx === -1) {
      sendJson(res, 404, { error: '搵唔到呢份歷史記錄（可能已被刪除）' });
      return;
    }
    if (mealId === state.activeMealId) {
      sendJson(res, 400, { error: '目前點餐中嘅餐次唔可以直接當作歷史記錄刪除' });
      return;
    }
    const [removed] = state.meals.splice(idx, 1);
    await persistAndBroadcast();
    sendJson(res, 200, { removed, state });
    return;
  }

  if (mealMatch && method === 'PATCH') {
    if (!requireAdmin(req, res)) return;
    const mealId = decodeURIComponent(mealMatch[1]);
    const meal = getMealById(mealId);
    if (!meal) {
      sendJson(res, 404, { error: '搵唔到呢一餐記錄' });
      return;
    }

    const body = await readJsonBody(req);
    if (body.restaurantId !== undefined && body.restaurantId !== meal.restaurantId) {
      sendJson(res, 400, { error: '每餐已鎖定餐廳，要轉餐廳請開新一餐' });
      return;
    }

    if (body.groupName !== undefined) {
      const nextGroup = cleanText(body.groupName, 40);
      if (!nextGroup) {
        sendJson(res, 400, { error: '組別名稱唔可以留空' });
        return;
      }
      meal.groupName = nextGroup;
    }

    if (body.lunchDate !== undefined) {
      const nextDate = cleanText(body.lunchDate, 20);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
        sendJson(res, 400, { error: '日期格式不正確（YYYY-MM-DD）' });
        return;
      }
      meal.lunchDate = nextDate;
    }

    meal.updatedAt = new Date().toISOString();
    await persistAndBroadcast();
    sendJson(res, 200, { meal, state });
    return;
  }

  // Create order inside a specific meal (Open to all students/colleagues!)
  const mealOrdersMatch = pathname.match(/^\/api\/meals\/([^/]+)\/orders$/);
  if (mealOrdersMatch && method === 'POST') {
    const mealId = decodeURIComponent(mealOrdersMatch[1]);
    const meal = getMealById(mealId);
    if (!meal) {
      sendJson(res, 404, { error: '搵唔到呢一餐記錄' });
      return;
    }
    const body = await readJsonBody(req);
    const restaurants = loadMenus();
    const order = buildOrderForMeal(meal, body, restaurants, null);
    meal.orders.push(order);
    meal.updatedAt = new Date().toISOString();
    await persistAndBroadcast();
    sendJson(res, 201, { order, state });
    return;
  }

  // Update (edit / paid / paymentMethod) or delete an order (Admin only)
  const mealOrderItemMatch = pathname.match(/^\/api\/meals\/([^/]+)\/orders\/([^/]+)$/);
  if (mealOrderItemMatch) {
    if (!requireAdmin(req, res)) return;
    const mealId = decodeURIComponent(mealOrderItemMatch[1]);
    const orderId = decodeURIComponent(mealOrderItemMatch[2]);
    const meal = getMealById(mealId);
    if (!meal) {
      sendJson(res, 404, { error: '搵唔到呢一餐記錄' });
      return;
    }
    const index = meal.orders.findIndex((o) => o.id === orderId);
    if (index === -1) {
      sendJson(res, 404, { error: '搵唔到呢張訂單（可能已被刪除）' });
      return;
    }

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const existing = meal.orders[index];
      const isItemEdit =
        body.name !== undefined ||
        body.mainId !== undefined ||
        body.subOptions !== undefined ||
        body.drinkId !== undefined ||
        body.selections !== undefined ||
        body.surcharges !== undefined ||
        body.marketSelections !== undefined ||
        body.note !== undefined;

      if (isItemEdit) {
        const restaurants = loadMenus();
        meal.orders[index] = buildOrderForMeal(meal, body, restaurants, existing);
      } else {
        const updated = { ...existing, updatedAt: new Date().toISOString() };
        if (body.paid !== undefined) {
          updated.paid = Boolean(body.paid);
        }
        if (body.paymentMethod !== undefined) {
          const pm = cleanText(body.paymentMethod, 20);
          if (!ALLOWED_PAYMENT_METHODS.has(pm)) {
            sendJson(res, 400, { error: '付款方式必須為 FPS、PayMe 或現金' });
            return;
          }
          updated.paymentMethod = pm;
        }
        meal.orders[index] = updated;
      }

      meal.updatedAt = new Date().toISOString();
      await persistAndBroadcast();
      sendJson(res, 200, { order: meal.orders[index], state });
      return;
    }

    if (method === 'DELETE') {
      const [removed] = meal.orders.splice(index, 1);
      meal.updatedAt = new Date().toISOString();
      await persistAndBroadcast();
      sendJson(res, 200, { removed, state });
      return;
    }
  }

  sendJson(res, 404, { error: 'API 路徑不存在' });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      serveStaticFile(req, res, urlObj.pathname);
    } else {
      res.writeHead(405);
      res.end('Method Not Allowed');
    }
  } catch (err) {
    const statusCode = Number(err.statusCode) || 500;
    if (statusCode >= 500) {
      console.error('Server error:', err);
    }
    if (!res.headersSent) {
      sendJson(res, statusCode, { error: err.message || '伺服器發生錯誤' });
    }
  }
});

// Keep mobile SSE connections alive through proxies
const heartbeat = setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': ping\n\n');
    } catch {
      sseClients.delete(res);
    }
  }
}, 25000);
heartbeat.unref();

async function startServer() {
  state = await loadState();
  server.listen(PORT, HOST, () => {
    const storageLabel = USE_UPSTASH ? `Upstash Redis (${UPSTASH_STATE_KEY})` : `本地檔案 (${STATE_FILE})`;
    console.log(`團隊午餐點餐伺服器已啟動：http://${HOST}:${PORT}｜儲存模式：${storageLabel}`);
  });
}

startServer().catch((err) => {
  console.error('伺服器啟動失敗：', err);
  process.exit(1);
});
