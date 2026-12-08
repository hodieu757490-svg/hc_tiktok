import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { TikTokLiveClient, EventType, isStreakOver } from 'piratetok-live-js';
import { WebSocket, WebSocketServer } from 'ws';

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 3010);
const PUBLIC_WS_URL = process.env.PUBLIC_WS_URL || '';
const API_KEY = process.env.BRIDGE_API_KEY || '';
const SESSION_TTL_MS = Math.max(15, Number(process.env.SESSION_TTL_SECONDS || 60)) * 1000;

if (!API_KEY || API_KEY === 'replace-this-with-a-long-random-secret') {
    console.error('[hc_tiktok bridge] Set BRIDGE_API_KEY in bridge/.env before starting.');
    process.exit(1);
}
if (!/^wss?:\/\//i.test(PUBLIC_WS_URL) || !PUBLIC_WS_URL.endsWith('/ws')) {
    console.error('[hc_tiktok bridge] PUBLIC_WS_URL must be a reachable ws:// or wss:// URL ending in /ws.');
    process.exit(1);
}
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    console.error('[hc_tiktok bridge] PORT must be between 1 and 65535.');
    process.exit(1);
}

const pendingTokens = new Map();
const activeByUsername = new Map();
const giftCatalog = new Map();
let giftCatalogAt = 0;

function log(message) {
    console.log(`[hc_tiktok bridge] ${message}`);
}

function authorized(req) {
    const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
    if (!match) return false;
    const candidate = Buffer.from(match[1]);
    const expected = Buffer.from(API_KEY);
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function sendJson(res, status, body) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(body));
}

function readJson(req, maxBytes = 4096) {
    return new Promise((resolve, reject) => {
        let raw = '';
        let tooLarge = false;
        req.setEncoding('utf8');
        req.on('data', (chunk) => {
            if (tooLarge) return;
            raw += chunk;
            if (Buffer.byteLength(raw) > maxBytes) {
                tooLarge = true;
                reject(new Error('body too large'));
            }
        });
        req.on('end', () => {
            if (tooLarge) return;
            try { resolve(JSON.parse(raw || '{}')); }
            catch { reject(new Error('invalid JSON')); }
        });
        req.on('error', reject);
    });
}

function getUser(event) {
    const user = event?.user || {};
    const username = user.uniqueId || user.unique_id || user.displayId || event?.uniqueId || user.nickname || 'viewer';
    const avatar = user.profilePictureUrl
        || user.profilePicture?.urlList?.[0]
        || user.profilePicture?.urls?.[0]
        || user.avatarThumb?.urlList?.[0]
        || user.avatarThumb?.urls?.[0]
        || '';
    return { username: String(username).replace(/^@/, ''), name: user.nickname || user.displayName || username, avatar };
}

function giftImage(event) {
    return event?.gift?.image?.urlList?.[0]
        || event?.gift?.image?.urls?.[0]
        || event?.gift?.imageUrl
        || event?.giftImage?.urlList?.[0]
        || '';
}

function rememberGift(id, name, diamonds, image) {
    if (!id || !name) return;
    const key = String(id);
    const next = {
        id: key,
        name: String(name),
        d: Math.max(0, Number(diamonds) || 0),
        img: typeof image === 'string' ? image : '',
    };
    const previous = giftCatalog.get(key);
    if (!previous || JSON.stringify(previous) !== JSON.stringify(next)) {
        giftCatalog.set(key, next);
        giftCatalogAt = Date.now();
    }
}

function send(session, message) {
    if (session.ws.readyState === WebSocket.OPEN) session.ws.send(JSON.stringify(message));
}

function closeSession(session) {
    if (!session || session.closed) return;
    session.closed = true;
    if (activeByUsername.get(session.username) === session) activeByUsername.delete(session.username);
    if (session.connection) {
        try { session.connection.disconnect(); }
        catch (error) { log(`TikTok disconnect failed for @${session.username}: ${error.message}`); }
    }
}

function attachTikTok(session) {
    const connection = new TikTokLiveClient(session.username).language('vi').region('VN');
    session.connection = connection;

    connection.on(EventType.gift, (event) => {
        if (!event?.gift || !isStreakOver(event)) return;

        const user = getUser(event);
        const id = event.giftId ?? event.gift.id;
        const name = event.gift.name || event.giftName || `Gift ${id}`;
        const diamonds = Number(event.gift.diamondCount) || 0;
        const image = giftImage(event);
        rememberGift(id, name, diamonds, image);
        send(session, {
            t: 'gift', u: user.username, n: user.name, a: user.avatar,
            g: String(id), gn: name, d: Number(diamonds) || 0,
            c: Math.max(1, Number(event.repeatCount) || 1), img: image,
        });
    });

    connection.on(EventType.like, (event) => {
        const user = getUser(event);
        send(session, { t: 'like', u: user.username, n: user.name, a: user.avatar, c: Math.max(1, Number(event.count) || 1) });
    });

    connection.on(EventType.follow, (event) => {
        const user = getUser(event);
        send(session, { t: 'follow', u: user.username, n: user.name, a: user.avatar });
    });

    connection.on(EventType.share, (event) => {
        const user = getUser(event);
        send(session, { t: 'share', u: user.username, n: user.name, a: user.avatar });
    });

    connection.on(EventType.subNotify, (event) => {
        const user = getUser(event);
        send(session, { t: 'sub', u: user.username, n: user.name, a: user.avatar });
    });

    connection.on(EventType.roomUserSeq, (event) => {
        const viewers = Number(event.total ?? event.totalUser ?? event.totalUserCount);
        if (Number.isFinite(viewers)) send(session, { t: 'viewers', c: viewers });
    });

    connection.on(EventType.liveEnded, () => send(session, { t: 'status', s: 'ended' }));
    connection.on(EventType.reconnecting, () => send(session, { t: 'status', s: 'reconnecting' }));
    connection.on(EventType.disconnected, () => {
        if (!session.closed) send(session, { t: 'status', s: 'ended' });
    });
    connection.on('error', (error) => log(`TikTok event error for @${session.username}: ${error.message || error}`));

    connection.connect().then(() => {
        if (session.closed) return connection.disconnect();
        send(session, { t: 'status', s: 'live' });
        log(`Connected to TikTok LIVE @${session.username}`);
    }).catch((error) => {
        if (session.closed) return;
        const offline = error?.name === 'HostNotOnlineError' || /not live|offline|not online/i.test(error?.message || '');
        send(session, { t: 'status', s: offline ? 'offline' : 'error' });
        log(`Could not connect to @${session.username}: ${error.message || error}`);
    });
}

const httpServer = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (url.pathname === '/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true });
    }

    if (url.pathname === '/session' && req.method === 'POST') {
        if (!authorized(req)) return sendJson(res, 401, { reason: 'denied' });
        let body;
        try { body = await readJson(req); }
        catch { return sendJson(res, 400, { reason: 'invalid_request' }); }

        const username = typeof body.username === 'string' ? body.username.replace(/^@/, '').trim().toLowerCase() : '';
        if (!/^[a-z0-9._]{2,30}$/.test(username)) return sendJson(res, 400, { reason: 'invalid_username' });

        const now = Date.now();
        for (const [token, record] of pendingTokens) {
            if (record.expiresAt <= now) pendingTokens.delete(token);
        }
        if (pendingTokens.size >= 1000) return sendJson(res, 429, { reason: 'cooldown' });

        const token = randomBytes(32).toString('base64url');
        pendingTokens.set(token, { username, expiresAt: now + SESSION_TTL_MS });
        return sendJson(res, 200, { url: PUBLIC_WS_URL, token });
    }

    if (url.pathname === '/gifts' && req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
        });
        return res.end();
    }

    if (url.pathname === '/gifts' && req.method === 'GET') {
        res.setHeader('Access-Control-Allow-Origin', '*');
        const knownAt = Number(url.searchParams.get('at')) || 0;
        if (giftCatalog.size && knownAt === giftCatalogAt) {
            res.writeHead(204, { 'Cache-Control': 'no-store' });
            return res.end();
        }
        return sendJson(res, 200, { at: giftCatalogAt, list: [...giftCatalog.values()].sort((a, b) => a.d - b.d) });
    }

    return sendJson(res, 404, { error: 'not_found' });
});

const wsServer = new WebSocketServer({ noServer: true, maxPayload: 4096 });

httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws') {
        socket.destroy();
        return;
    }
    wsServer.handleUpgrade(req, socket, head, (ws) => wsServer.emit('connection', ws, req));
});

wsServer.on('connection', (ws) => {
    let authenticated = false;
    let session = null;
    const authTimer = setTimeout(() => ws.close(4001, 'auth timeout'), 5000);

    ws.on('message', (raw) => {
        if (authenticated) return;
        let message;
        try { message = JSON.parse(raw.toString()); }
        catch { ws.close(4001, 'invalid auth'); return; }
        if (message.t !== 'auth' || typeof message.token !== 'string') {
            ws.close(4001, 'invalid auth');
            return;
        }

        const record = pendingTokens.get(message.token);
        pendingTokens.delete(message.token);
        if (!record || record.expiresAt <= Date.now()) {
            ws.close(4001, 'expired token');
            return;
        }

        authenticated = true;
        clearTimeout(authTimer);
        const old = activeByUsername.get(record.username);
        if (old && old !== session) old.ws.close(4002, 'replaced by newer session');

        session = { username: record.username, ws, connection: null, closed: false };
        activeByUsername.set(session.username, session);
        send(session, { t: 'hello' });
        send(session, { t: 'status', s: 'connecting' });
        attachTikTok(session);
    });

    ws.on('close', () => {
        clearTimeout(authTimer);
        closeSession(session);
    });
    ws.on('error', (error) => log(`WebSocket error: ${error.message}`));
});

httpServer.listen(PORT, HOST, () => {
    log(`Listening on ${HOST}:${PORT}; client WebSocket is ${PUBLIC_WS_URL}`);
    log('Use HTTPS/WSS on a public server and keep BRIDGE_API_KEY private.');
});

function shutdown() {
    for (const session of activeByUsername.values()) {
        session.ws.close(1001, 'bridge stopping');
        closeSession(session);
    }
    wsServer.close();
    httpServer.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
