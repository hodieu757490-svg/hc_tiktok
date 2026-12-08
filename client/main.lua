local SETTINGS_KEY = 'settings:'
local AUTOCONNECT_KEY = 'autoconnect'
local MAX_SETTINGS = 16384
local SESSION_REUSE = 30000 -- ms — ใช้ token เดิมซ้ำได้ (TTL ฝั่ง server 60s)

local DENY_MESSAGE = {
    denied = 'Bạn chưa được cấp quyền sử dụng TikTok Live.',
    offline = 'Hệ thống TikTok Live hiện chưa sẵn sàng.',
    cooldown = 'Vui lòng chờ một lát rồi thử lại.',
}

local session        -- { url, token, username, at }
local active = false -- NUI ต่อ bridge อยู่ (ตั้งจาก NUI)
local uiOpen = false
local busy = false   -- effect แบบ action กำลังรัน
local lastTest = 0
local effectList

local function getEffectList()
    if effectList then return effectList end
    effectList = {}
    for id, def in pairs(Config.Effects) do
        effectList[#effectList + 1] = { id = id, label = def.label or id, kind = def.kind or 'action' }
    end
    return effectList
end

-- คืน session หรือ nil, reason ('denied' | 'offline' | 'cooldown')
local function fetchSession(fresh)
    if session and not fresh and GetGameTimer() - session.at < SESSION_REUSE then return session end
    local result, reason = lib.callback.await('hc_tiktok:session', false)
    if not result then return nil, reason end
    result.at = GetGameTimer()
    session = result
    return result
end

local function sendSession(action, s)
    SendNUIMessage({
        action = action,
        username = s.username,
        url = s.url, -- NUI ใช้โหลดรายการของขวัญ (GET /gifts) ได้โดยไม่ต้องเชื่อมต่อไลฟ์
        settings = GetResourceKvpString(SETTINGS_KEY .. s.username),
        effects = getEffectList(),
        limits = Config.Limits,
    })
end

local function run(def, id, n, ctx)
    local ok, result = pcall(def.execute, cache.ped, n, ctx)
    if ok then return result end
    warn(('effect "%s" error: %s'):format(id, result))
end

RegisterCommand(Config.Command, function()
    if uiOpen then return end
    CreateThread(function()
        local s, reason = fetchSession()
        if not s then return Config.Notify(DENY_MESSAGE[reason] or DENY_MESSAGE.denied, 'error') end
        uiOpen = true
        SetNuiFocus(true, true)
        sendSession('open', s)
    end)
end, false)

RegisterNUICallback('ready', function(_, cb)
    cb(true)
    if GetResourceKvpInt(AUTOCONNECT_KEY) ~= 1 then return end
    while not NetworkIsPlayerActive(PlayerId()) do Wait(1000) end
    local s = fetchSession()
    if not s then return end
    sendSession('boot', s)
end)

RegisterNUICallback('requestSession', function(data, cb)
    local s, reason = fetchSession(data.fresh == true)
    if not s then return cb({ ok = false, reason = reason }) end
    cb({ ok = true, url = s.url, token = s.token })
end)

RegisterNUICallback('state', function(data, cb)
    active = data.active == true
    cb(true)
end)

-- คิวอยู่ใน NUI: ok = false → NUI เก็บไว้ลองใหม่, ok = true → เอาออกจากคิว
RegisterNUICallback('runEffect', function(data, cb)
    local id = data.id
    local def = Config.Effects[id]
    if not def then return cb({ ok = true }) end

    local test = data.test == true
    if test then
        local now = GetGameTimer()
        if not uiOpen then return cb({ ok = false }) end
        if now - lastTest < Config.Limits.testCooldown then return cb({ ok = false, reason = 'cooldown' }) end
        lastTest = now
    elseif not active then
        return cb({ ok = false })
    end

    local n = math.max(1, math.min(math.floor(tonumber(data.n) or 1), Config.Limits.maxStack))
    local ctx = { by = type(data.by) == 'string' and data.by or nil, source = data.source, test = test }

    if def.kind == 'status' then
        CreateThread(function() run(def, id, n, ctx) end)
        return cb({ ok = true })
    end

    if busy then return cb({ ok = false, reason = 'busy' }) end
    busy = true
    local result = run(def, id, n, ctx)
    busy = false
    if result == false then return cb({ ok = false, reason = 'blocked' }) end
    cb({ ok = true })
end)

RegisterNUICallback('saveSettings', function(data, cb)
    local raw = data.json
    if not session or type(raw) ~= 'string' or #raw > MAX_SETTINGS then return cb(false) end
    SetResourceKvp(SETTINGS_KEY .. session.username, raw)
    SetResourceKvpInt(AUTOCONNECT_KEY, data.autoConnect and 1 or 0)
    cb(true)
end)

RegisterNUICallback('close', function(_, cb)
    uiOpen = false
    SetNuiFocus(false, false)
    cb(true)
end)

RegisterNetEvent('hc_tiktok:notify', function(message, type)
    Config.Notify(message, type)
end)

RegisterNetEvent('hc_tiktok:list', function(lines)
    print(#lines > 0 and table.concat(lines, '\n') or 'Chưa có streamer nào được cấp quyền.')
    Config.Notify(('Có %d streamer được cấp quyền (xem danh sách trong F8).'):format(#lines))
end)

-- server แจ้งสิทธิ์เปลี่ยน: username = nil คือถูกยกเลิก
RegisterNetEvent('hc_tiktok:access', function(username)
    if session and session.username == username then return end
    session = nil
    active = false
    SendNUIMessage({ action = 'reset' })
    if uiOpen then
        uiOpen = false
        SetNuiFocus(false, false)
    end
    if username then return end
    Config.Notify('Quyền sử dụng TikTok Live của bạn đã bị thu hồi.', 'error')
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= cache.resource then return end
    local ped = cache.ped
    for id, def in pairs(Config.Effects) do
        if def.cleanup then
            local ok, err = pcall(def.cleanup, ped)
            if not ok then warn(('effect "%s" cleanup error: %s'):format(id, err)) end
        end
    end
end)
