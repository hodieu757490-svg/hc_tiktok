import { state, mergeHit } from './store.js';

const SHOW_MS = 6000;
const MAX_ALERTS = 5;

let seq = 0;
let timer = null;

// alert: { key?, kind, avatar, name, text, img, count, hit: { effect, n } | null }
// key เดียวกัน (เช่น คนเดิมส่ง gift เดิมเป็น combo) → รวมเข้าอันเดิมแทนการเด้งใหม่
export function pushAlert(alert) {
    const now = Date.now();
    const existing = alert.key && state.alerts.find((a) => a.key === alert.key);
    if (existing) {
        existing.count += alert.count;
        existing.until = now + SHOW_MS;
        mergeHit(existing, alert.hit);
        return;
    }

    state.alerts.unshift({ ...alert, id: ++seq, until: now + SHOW_MS });
    if (state.alerts.length > MAX_ALERTS) state.alerts.pop();
    if (!timer) timer = setInterval(sweep, 500);
}

// timer มีเฉพาะตอนมี alert ค้างอยู่
function sweep() {
    const now = Date.now();
    const alerts = state.alerts;
    for (let i = alerts.length - 1; i >= 0; i--) {
        if (alerts[i].until <= now) alerts.splice(i, 1);
    }
    if (alerts.length) return;
    clearInterval(timer);
    timer = null;
}
