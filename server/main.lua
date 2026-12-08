local RESOURCE = GetCurrentResourceName()
local ACCESS_KEY = RESOURCE .. ':access:v1'
local ACCESS = {}

local function log(message)
    print(('[%s] %s'):format(RESOURCE, message))
end

local function loadAccess()
    local raw = GetResourceKvpString(ACCESS_KEY)
    if not raw then return end

    local ok, decoded = pcall(json.decode, raw)
    if ok and type(decoded) == 'table' then
        ACCESS = decoded
    else
        log('Access list in resource KVP is invalid; starting with an empty list.')
    end
end

local function saveAccess()
    SetResourceKvp(ACCESS_KEY, json.encode(ACCESS))
end

local function getLicense(source)
    for _, identifier in ipairs(GetPlayerIdentifiers(source)) do
        if identifier:sub(1, 8) == 'license:' then return identifier end
    end
end

local function getUsername(source)
    local license = getLicense(source)
    if not license then return nil, nil end
    return ACCESS[license], license
end

local function hasAdminAccess(source)
    return source == 0 or IsPlayerAceAllowed(source, TikTokServerConfig.adminAce)
end

local function reply(source, message, kind)
    if source == 0 then
        log(message)
    else
        TriggerClientEvent('ox_lib:notify', source, {
            title = 'TikTok Live',
            description = message,
            type = kind or 'inform',
        })
    end
end

local function requestSession(username)
    local endpoint = TikTokServerConfig.sessionUrl
    if type(endpoint) ~= 'string' or endpoint == '' then
        return nil, 'offline'
    end

    local request = promise.new()
    local headers = { ['Content-Type'] = 'application/json' }
    if TikTokServerConfig.apiKey ~= '' then
        headers.Authorization = ('Bearer %s'):format(TikTokServerConfig.apiKey)
    end

    PerformHttpRequest(endpoint, function(status, body)
        if status == 429 then return request:resolve({ reason = 'cooldown' }) end
        if status == 401 or status == 403 then return request:resolve({ reason = 'denied' }) end
        if status < 200 or status >= 300 then return request:resolve({ reason = 'offline' }) end

        local ok, payload = pcall(json.decode, body or '')
        if not ok or type(payload) ~= 'table' then
            return request:resolve({ reason = 'offline' })
        end
        if type(payload.url) ~= 'string' or type(payload.token) ~= 'string' then
            return request:resolve({ reason = payload.reason == 'cooldown' and 'cooldown' or 'offline' })
        end

        request:resolve({ url = payload.url, token = payload.token })
    end, 'POST', json.encode({ username = username }), headers)

    local result = Citizen.Await(request)
    if result.reason then return nil, result.reason end
    return result
end

lib.callback.register('hc_tiktok:session', function(source)
    local username = getUsername(source)
    if not username then return nil, 'denied' end

    local session, reason = requestSession(username)
    if not session then return nil, reason end

    session.username = username
    return session
end)

RegisterCommand('tiktokgrant', function(source, args)
    if not hasAdminAccess(source) then return reply(source, 'Bạn không có quyền dùng lệnh này.', 'error') end

    local target = tonumber(args[1])
    local username = args[2] and args[2]:gsub('^@', ''):lower()
    if not target or not GetPlayerName(target) or not username or not username:match('^[%w%._]+$') then
        return reply(source, 'Cách dùng: /tiktokgrant <serverId> <username>', 'error')
    end

    local license = getLicense(target)
    if not license then return reply(source, 'Không tìm thấy license của người chơi.', 'error') end

    ACCESS[license] = username
    saveAccess()
    TriggerClientEvent('hc_tiktok:access', target, username)
    reply(source, ('Đã cấp quyền TikTok Live cho %s (@%s).'):format(GetPlayerName(target), username), 'success')
end, false)

RegisterCommand('tiktokrevoke', function(source, args)
    if not hasAdminAccess(source) then return reply(source, 'Bạn không có quyền dùng lệnh này.', 'error') end

    local target = tonumber(args[1])
    if not target or not GetPlayerName(target) then
        return reply(source, 'Cách dùng: /tiktokrevoke <serverId>', 'error')
    end

    local license = getLicense(target)
    if not license or not ACCESS[license] then
        return reply(source, 'Người chơi này chưa được cấp quyền.', 'error')
    end

    ACCESS[license] = nil
    saveAccess()
    TriggerClientEvent('hc_tiktok:access', target, nil)
    reply(source, ('Đã thu hồi quyền TikTok Live của %s.'):format(GetPlayerName(target)), 'success')
end, false)

RegisterCommand('tiktoklist', function(source)
    if not hasAdminAccess(source) then return reply(source, 'Bạn không có quyền dùng lệnh này.', 'error') end

    local lines = {}
    for license, username in pairs(ACCESS) do
        lines[#lines + 1] = ('%s -> @%s'):format(license, username)
    end
    table.sort(lines)
    if source == 0 then
        log(#lines > 0 and table.concat(lines, '\n') or 'Chưa có streamer nào được cấp quyền.')
    else
        TriggerClientEvent('hc_tiktok:list', source, lines)
    end
end, false)

AddEventHandler('playerJoining', function()
    local source = source
    local username = getUsername(source)
    if username then TriggerClientEvent('hc_tiktok:access', source, username) end
end)

loadAccess()
log('QBX server handlers loaded. Configure hc_tiktok_bridge_session_url to enable sessions.')
