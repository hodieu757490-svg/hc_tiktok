import { state } from './store.js';
import { postNUI } from './nui.js';

const RETRY_MS = 2000;

let running = false;
let timer = null;

export function enqueue(effect, n, by, source) {
    const { queue, limits } = state;
    const last = queue[queue.length - 1];
    if (last && last.effect === effect) {
        last.n = Math.min(last.n + n, limits.maxStack);
        last.by = by;
    } else {
        if (queue.length >= limits.queueSize) queue.shift();
        queue.push({ effect, n: Math.min(n, limits.maxStack), by, source, ts: Date.now(), retryAt: 0 });
    }
    pump();
}

export function clearQueue() {
    state.queue.splice(0);
    clearTimeout(timer);
    timer = null;
}

// ทีละตัว: Lua ตอบ ok=false → เก็บไว้ลองใหม่ใน 2s แล้วข้ามไปตัวถัดไปก่อน
async function pump() {
    if (running) return;
    running = true;
    clearTimeout(timer);
    timer = null;

    const queue = state.queue;
    while (queue.length) {
        const now = Date.now();
        const ttl = state.limits.queueTTL * 1000;
        for (let i = queue.length - 1; i >= 0; i--) {
            if (now - queue[i].ts > ttl) queue.splice(i, 1);
        }
        const idx = queue.findIndex((item) => item.retryAt <= now);
        if (idx === -1) {
            if (queue.length) timer = setTimeout(pump, Math.max(100, Math.min(...queue.map((item) => item.retryAt)) - now));
            break;
        }

        const [item] = queue.splice(idx, 1);
        state.playing = item;
        const res = await postNUI('runEffect', { id: item.effect, n: item.n, by: item.by, source: item.source });
        state.playing = null;
        if (res?.ok === false) {
            item.retryAt = Date.now() + RETRY_MS;
            queue.splice(Math.min(idx, queue.length), 0, item);
        }
    }
    running = false;
}
