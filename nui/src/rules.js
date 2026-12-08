import { state } from './store.js';
import { enqueue } from './queue.js';
import { pushAlert } from './alerts.js';
import { recordHistory } from './history.js';

const SHARE_COOLDOWN = 60000;

const followed = new Set();  // follow นับครั้งเดียวต่อคนต่อ session (กันกดติดตาม/เลิกติดตามรัว)
const shared = new Map();    // user → เวลาที่แชร์ล่าสุด
const ruleUsedAt = new Map(); // rule.id → เวลาที่ยิงล่าสุด (cooldown)

const SIMPLE_TEXT = { follow: 'đã theo dõi', share: 'đã chia sẻ livestream', sub: 'đã đăng ký thành viên' };

export function resetSession() {
    followed.clear();
    shared.clear();
    ruleUsedAt.clear();
    state.likes = {};
}

function takeCooldown(rule, now) {
    if (!rule.cd) return true;
    if (now - (ruleUsedAt.get(rule.id) || 0) < rule.cd * 1000) return false;
    ruleUsedAt.set(rule.id, now);
    return true;
}

// แจ้งบน overlay + บันทึกประวัติ
function report(entry) {
    pushAlert(entry);
    recordHistory(entry);
}

function fire(rule, times, ev, source, now) {
    if (times <= 0 || !takeCooldown(rule, now)) return null;
    const n = Math.min(times, rule.cap);
    enqueue(rule.effect, n, ev.n || ev.u, source);
    return { effect: rule.effect, n };
}

function onGift(ev, rules, now) {
    // เจาะจงชิ้นชนะตามราคา; 1 event → 1 rule
    const rule = rules.find((r) => r.on && r.type === 'gift' && r.giftId === ev.g)
        ?? rules.find((r) => r.on && r.type === 'giftValue' && ev.d >= r.min && ev.d <= r.max);
    report({
        key: `g:${ev.u}:${ev.g}`,
        kind: 'gift',
        u: ev.u,
        avatar: ev.a,
        name: ev.n || ev.u,
        text: ev.gn,
        img: ev.img,
        count: ev.c,
        hit: rule ? fire(rule, ev.c, ev, 'gift', now) : null,
    });
}

function onLike(ev, rules, now) {
    const likes = state.likes;
    for (const rule of rules) {
        if (!rule.on || rule.type !== 'like') continue;
        const total = (likes[rule.id] || 0) + ev.c;
        likes[rule.id] = total % rule.every;
        const hit = fire(rule, Math.floor(total / rule.every), ev, 'like', now);
        if (!hit) continue;
        report({ kind: 'like', u: ev.u, avatar: ev.a, name: ev.n || ev.u, text: `đạt ${rule.every} lượt thích`, count: 1, hit });
    }
}

function onSimple(ev, rules, now) {
    const rule = rules.find((r) => r.on && r.type === ev.t);
    report({
        kind: ev.t,
        u: ev.u,
        avatar: ev.a,
        name: ev.n || ev.u,
        text: SIMPLE_TEXT[ev.t],
        count: 1,
        hit: rule ? fire(rule, 1, ev, ev.t, now) : null,
    });
}

export function handleEvent(ev) {
    const now = Date.now();
    const rules = state.settings.rules;
    switch (ev.t) {
        case 'gift':
            return onGift(ev, rules, now);
        case 'like':
            return onLike(ev, rules, now);
        case 'follow':
            if (followed.has(ev.u)) return;
            followed.add(ev.u);
            return onSimple(ev, rules, now);
        case 'share':
            if (now - (shared.get(ev.u) || 0) < SHARE_COOLDOWN) return;
            shared.set(ev.u, now);
            return onSimple(ev, rules, now);
        case 'sub':
            return onSimple(ev, rules, now);
    }
}
