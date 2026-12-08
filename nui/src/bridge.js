import { state } from './store.js';
import { postNUI } from './nui.js';
import { handleEvent, resetSession } from './rules.js';
import { clearQueue } from './queue.js';

let ws = null;
let wanted = false;
let attempt = 0;
let retryTimer = null;
let freshToken = false;

export function connect() {
    wanted = true;
    clearTimeout(retryTimer);
    retryTimer = null;
    if (ws) return;
    open();
}

export function disconnect() {
    wanted = false;
    clearTimeout(retryTimer);
    retryTimer = null;
    clearQueue();
    state.status = 'idle';
    state.viewers = null;
    if (!ws) return;
    const sock = ws;
    ws = null;
    sock.close(1000);
    postNUI('state', { active: false });
}

async function open() {
    state.status = attempt ? 'reconnecting' : 'connecting';
    const session = await postNUI('requestSession', { fresh: freshToken });
    freshToken = false;
    if (!wanted || ws) return;
    if (!session?.ok) {
        if (session?.reason === 'cooldown' || !session) return scheduleRetry();
        wanted = false;
        state.status = 'denied';
        return;
    }

    let sock;
    try {
        sock = new WebSocket(session.url);
    } catch (err) {
        console.error('[tiktok] websocket', err);
        return scheduleRetry();
    }
    ws = sock;
    sock.onopen = () => sock.send(JSON.stringify({ t: 'auth', token: session.token }));
    sock.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        onMessage(msg);
    };
    sock.onclose = (e) => onClose(sock, e.code);
}

function onClose(sock, code) {
    if (ws !== sock) return;
    ws = null;
    postNUI('state', { active: false });
    if (code === 4002) {
        // username เดียวกันต่อจากที่อื่น (bridge เก็บ socket ใหม่ล่าสุด)
        wanted = false;
        state.status = 'replaced';
        return;
    }
    if (code === 4001) freshToken = true;
    if (wanted) return scheduleRetry();
    state.status = 'idle';
}

function scheduleRetry() {
    const delay = Math.min(30000, 2000 * 2 ** attempt);
    attempt++;
    state.status = 'reconnecting';
    retryTimer = setTimeout(() => {
        retryTimer = null;
        if (wanted && !ws) open();
    }, delay);
}

function onMessage(msg) {
    switch (msg.t) {
        case 'hello':
            attempt = 0;
            resetSession();
            state.viewers = null; // bridge ส่งค่าล่าสุดตามมาถ้ามี
            postNUI('state', { active: true });
            return;
        case 'status':
            state.status = msg.s;
            return;
        case 'viewers':
            state.viewers = msg.c;
            return;
        default:
            handleEvent(msg);
    }
}
