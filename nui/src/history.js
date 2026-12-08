import { state, mergeHit } from './store.js';

// ประวัติ event ต่อ TikTok username — เก็บ localStorage ของ NUI (ฝั่ง client)
export const MAX_ENTRIES = 500;
const MERGE_MS = 15000;   // combo ของคนเดิม/gift เดิมภายในช่วงนี้ → รวมเป็นแถวเดียว
const MERGE_SCAN = 20;    // หาแถวที่จะรวมเฉพาะแถวล่าสุด ไม่ไล่ทั้ง list
const SAVE_DELAY = 2000;  // รวมการเขียน localStorage เป็นรอบ ไม่เขียนทุก event

let loadedFor = null;
let saveTimer = null;
let seq = 0;

const storageKey = (username) => `hc_tiktok:history:${username}`;

function save() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!loadedFor) return;
    try { localStorage.setItem(storageKey(loadedFor), JSON.stringify(state.history)); } catch { /* quota */ }
}

export function flushHistory() {
    if (saveTimer) save();
}

export function loadHistory(username) {
    if (loadedFor === username) return;
    flushHistory();
    loadedFor = username;
    try { state.history = JSON.parse(localStorage.getItem(storageKey(username))) || []; } catch { state.history = []; }
}

// entry: { key?, kind, u, name, avatar, text, img, count, hit }
export function recordHistory(entry) {
    if (!loadedFor) return;
    const list = state.history;
    const now = Date.now();

    if (entry.key) {
        for (let i = 0, n = Math.min(list.length, MERGE_SCAN); i < n; i++) {
            const row = list[i];
            if (row.key !== entry.key || now - row.last > MERGE_MS) continue;
            row.count += entry.count;
            row.last = now;
            mergeHit(row, entry.hit);
            if (!saveTimer) saveTimer = setTimeout(save, SAVE_DELAY);
            return;
        }
    }

    list.unshift({
        id: `${now.toString(36)}-${++seq}`,
        ts: now,
        last: now,
        key: entry.key ?? null,
        kind: entry.kind,
        u: entry.u,
        name: entry.name,
        avatar: entry.avatar || '',
        text: entry.text || '',
        img: entry.img || '',
        count: entry.count,
        hit: entry.hit ? { ...entry.hit } : null,
    });
    if (list.length > MAX_ENTRIES) list.length = MAX_ENTRIES;
    if (!saveTimer) saveTimer = setTimeout(save, SAVE_DELAY);
}

export function clearHistory() {
    state.history = [];
    save();
}
