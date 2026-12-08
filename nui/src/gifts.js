import { state, setGifts } from './store.js';

// รายการของขวัญโหลดผ่าน HTTP (GET /gifts) ของ bridge — ไม่ต้องเชื่อมต่อไลฟ์ก่อน
// ส่ง at ของ list ที่มีอยู่ไปด้วย → bridge ตอบ 204 ถ้ายังเป็น list เดิม
const RECHECK_MS = 10 * 60_000;

let checkedAt = 0;

function giftsUrl() {
    try {
        const url = new URL(state.url);
        url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
        url.pathname = '/gifts';
        url.search = `?at=${state.giftsAt}`;
        return url.href;
    } catch {
        return null;
    }
}

export async function syncGifts() {
    if (state.giftsLoading || Date.now() - checkedAt < RECHECK_MS) return;
    const url = giftsUrl();
    if (!url) return;
    state.giftsLoading = true;
    try {
        const res = await fetch(url, { cache: 'no-store' });
        if (res.status === 200) {
            const data = await res.json();
            setGifts(data.list, data.at);
        } else if (res.status !== 204) {
            throw new Error(`HTTP ${res.status}`);
        }
        checkedAt = Date.now();
    } catch (err) {
        console.warn('[tiktok] load gifts failed', err);
    } finally {
        state.giftsLoading = false;
    }
}
