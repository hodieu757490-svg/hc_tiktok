import { reactive, markRaw } from '../vendor/vue.esm-browser.prod.js';

const DEFAULT_LIMITS = { maxRules: 30, maxCap: 20, maxStack: 20, queueSize: 20, queueTTL: 120, testCooldown: 5000 };
const GIFTS_KEY = 'hc_tiktok:gifts';

export const RULE_TYPES = [
    { id: 'gift', label: 'Quà tặng (chọn quà)' },
    { id: 'giftValue', label: 'Quà theo giá trị kim cương' },
    { id: 'like', label: 'Đạt số lượt thích' },
    { id: 'follow', label: 'Theo dõi' },
    { id: 'share', label: 'Chia sẻ livestream' },
    { id: 'sub', label: 'Đăng ký thành viên' },
];
const RULE_TYPE_IDS = RULE_TYPES.map((t) => t.id);

const savedGifts = loadGifts();

export const state = reactive({
    ui: false,
    username: null,
    url: null,        // bridge (wss://...) — ใช้โหลด /gifts
    effects: [],      // [{ id, label, kind }] เรียงตาม label
    effectMap: {},    // id → effect (Lua ส่งมาเป็น array → ทำ map ไว้ lookup)
    limits: { ...DEFAULT_LIMITS },
    settings: { v: 1, autoConnect: false, rules: [] },
    status: 'idle',   // idle | connecting | reconnecting | live | offline | ended | ratelimited | error | denied | replaced
    viewers: null,    // ผู้ชมตอนนี้ (จาก bridge, null = ยังไม่รู้)
    gifts: savedGifts.list,   // [{ id, name, d, img, p }] เรียงตามราคา — markRaw (ไม่ต้อง reactive ราย item)
    giftMap: savedGifts.map,  // id → gift
    giftsAt: savedGifts.at,   // เวลาที่ bridge โหลด list นี้ — ส่งกลับไปให้ bridge ตอบ 204 ถ้าไม่เปลี่ยน
    giftsLoading: false,
    alerts: [],
    queue: [],        // [{ effect, n, by, source, ts, retryAt }]
    playing: null,
    likes: {},        // rule.id → ไลค์สะสมที่ยังไม่ครบ every
    history: [],      // ใหม่สุดก่อน — ดู history.js
});

// รวม effect ที่เกิดจาก event เดียวกัน (เช่น gift combo) — effect เดิมบวก n, effect ใหม่แทนที่
export function mergeHit(target, hit) {
    if (!hit) return;
    if (target.hit?.effect === hit.effect) target.hit.n += hit.n;
    else target.hit = { ...hit };
}

function packGifts(list, at) {
    return { list: markRaw(list), map: markRaw(Object.fromEntries(list.map((g) => [g.id, g]))), at };
}

function loadGifts() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(GIFTS_KEY)); } catch { saved = null; }
    if (!Array.isArray(saved?.list)) return packGifts([], 0);
    return packGifts(saved.list, Number(saved.at) || 0);
}

// list จาก bridge เรียงมาแล้ว
export function setGifts(list, at) {
    if (!Array.isArray(list) || !list.length) return;
    const packed = packGifts(list, Number(at) || 0);
    state.gifts = packed.list;
    state.giftMap = packed.map;
    state.giftsAt = packed.at;
    try { localStorage.setItem(GIFTS_KEY, JSON.stringify({ at: packed.at, list })); } catch { /* quota */ }
}

export function uid() {
    return Math.random().toString(36).slice(2, 10);
}

const int = (value, min, max, fallback) => {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function sanitizeRule(r) {
    if (!r || !RULE_TYPE_IDS.includes(r.type) || !state.effectMap[r.effect]) return null;
    const rule = {
        id: typeof r.id === 'string' && r.id ? r.id : uid(),
        type: r.type,
        effect: r.effect,
        on: r.on !== false,
        cap: int(r.cap, 1, state.limits.maxCap, 1),
        cd: int(r.cd, 0, 600, 0),
    };
    if (r.type === 'gift') rule.giftId = String(r.giftId ?? '').replace(/\D/g, '');
    if (r.type === 'giftValue') {
        rule.min = int(r.min, 1, 100000, 1);
        rule.max = int(r.max, rule.min, 100000, rule.min);
    }
    if (r.type === 'like') rule.every = int(r.every, 1, 100000, 100);
    return rule;
}

export function sanitizeSettings(data) {
    const rules = Array.isArray(data?.rules) ? data.rules.map(sanitizeRule).filter(Boolean) : [];
    return { v: 1, autoConnect: data?.autoConnect === true, rules: rules.slice(0, state.limits.maxRules) };
}

// payload จาก Lua action 'open' / 'boot'
export function applySession(data) {
    state.username = data.username;
    state.url = data.url || null;
    state.limits = { ...DEFAULT_LIMITS, ...(data.limits || {}) };
    const effects = [...(data.effects || [])].sort((a, b) => a.label.localeCompare(b.label, 'th'));
    state.effects = effects;
    state.effectMap = Object.fromEntries(effects.map((e) => [e.id, e]));
    let saved = null;
    try { saved = data.settings ? JSON.parse(data.settings) : null; } catch { saved = null; }
    state.settings = sanitizeSettings(saved);
}

export function effectLabel(id) {
    return state.effectMap[id]?.label ?? id;
}
