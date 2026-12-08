Config = {}

Config.Command = 'tiktok'

Config.Limits = {
    maxRules = 30,       -- จำนวน rule สูงสุดต่อ streamer
    maxCap = 20,         -- cap สูงสุดที่ตั้งได้ต่อ rule (ครั้งต่อ 1 event)
    maxStack = 20,       -- n สูงสุดที่ส่งเข้า execute ต่อครั้ง (effect เดียวกันที่ต่อคิวกันจะถูกรวม n)
    queueSize = 20,      -- คิวเต็ม → ทิ้งอันเก่าสุด
    queueTTL = 120,      -- วินาที — item ค้างคิวเกินนี้ทิ้ง
    testCooldown = 5000, -- ms — ปุ่ม Test ใน UI
}

Config.Notify = function(message, type)
    lib.notify({ title = 'TikTok Live', description = message, type = type or 'inform' })
end

--[[
    Effect contract
    Config.Effects[id] = {
        label   = ชื่อที่โชว์ใน UI / overlay
        kind    = 'action' → รันทีละตัว คิวรอจน execute จบ
                  'status' → รันใน thread แยกแล้วคิวไปต่อทันที (ใช้กับ effect ที่ยืดเวลาได้ เช่น เมา)
        execute = function(ped, n, ctx)
                    n   = จำนวนครั้งที่รวมมา (1..Config.Limits.maxStack)
                    ctx = { by = ชื่อคนดูที่ทำให้เกิด, source = 'gift'|'like'|'follow'|'share'|'sub', test = bool }
                    คืน false = "ตอนนี้ทำไม่ได้" → คิวเก็บไว้ลองใหม่ (เฉพาะ action)
                    จะตายได้ไหม / เงื่อนไขอะไร เขียนในนี้เองทั้งหมด
        cleanup = function(ped) (optional) เรียกตอน resource stop
    }
]]
Config.Effects = {}

-- status ที่ยืดเวลาได้: เรียกซ้ำระหว่างทำงาน = ต่อเวลา stepMs * n (ไม่เกิน maxMs นับจากตอนนี้)
local function timedStatus(stepMs, maxMs, onStart, onStop)
    local endAt, active = 0, false

    local function execute(ped, n)
        local now = GetGameTimer()
        endAt = math.min(math.max(endAt, now) + stepMs * n, now + maxMs)
        if active then return end
        active = true
        onStart(ped)
        while active and GetGameTimer() < endAt do Wait(250) end
        if not active then return end
        active = false
        onStop(ped)
    end

    local function cleanup(ped)
        if not active then return end
        active = false
        onStop(ped)
    end

    return execute, cleanup
end

Config.Effects.ragdoll = {
    label = 'Ngã lăn ra',
    kind = 'action',
    execute = function(ped, n)
        if IsPedInAnyVehicle(ped, false) then return false end
        local ms = math.min(2500 + 1000 * (n - 1), 8000)
        SetPedToRagdoll(ped, ms, ms, 0, false, false, false)
        Wait(ms)
    end,
}

Config.Effects.slip = {
    label = 'Trượt ngã',
    kind = 'action',
    execute = function(ped, n)
        if IsPedInAnyVehicle(ped, false) then return false end
        for _ = 1, math.min(n, 3) do
            local fwd = GetEntityForwardVector(ped)
            SetPedToRagdollWithFall(ped, 2000, 2000, 0, -fwd.x, -fwd.y, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
            Wait(2500)
        end
    end,
}

Config.Effects.launch = {
    label = 'Bay lên trời',
    kind = 'action',
    execute = function(ped, n)
        if IsPedInAnyVehicle(ped, false) or IsPedSwimming(ped) or IsPedFalling(ped) or IsPedInParachuteFreeFall(ped) then return false end
        -- แนวตั้งเท่านั้น (ล้าง x/y) กันใช้ดีดข้ามกำแพง/หนีโซน; ~10 m/s ≈ สูง 5 เมตร
        SetEntityVelocity(ped, 0.0, 0.0, math.min(9.0 + n, 30.0))
        Wait(50)
        SetPedToRagdoll(ped, 4000, 4000, 0, false, false, false)
        Wait(4000)
    end,
}

Config.Effects.explode = {
    label = 'Nổ ngay trước mặt',
    kind = 'action',
    execute = function(ped)
        -- PTFX อย่างเดียว ไม่ใช้ AddExplosion เพราะแรงระเบิดโดนคน/รถรอบข้าง
        local coords = GetEntityCoords(ped)
        lib.requestNamedPtfxAsset('scr_trevor1')
        UseParticleFxAssetNextCall('scr_trevor1')
        StartNetworkedParticleFxNonLoopedAtCoord('scr_trev1_trailer_boosh', coords.x, coords.y, coords.z - 0.8, 0.0, 0.0, 0.0, 1.0, false, false, false)
        ShakeGameplayCam('SMALL_EXPLOSION_SHAKE', 0.6)
        ApplyDamageToPed(ped, 15, false) -- ลดเลือดตัวเอง ตายได้ถ้าเลือดน้อย — ลบทิ้งถ้าไม่ต้องการ
        if IsPedInAnyVehicle(ped, false) then return end

        local fwd = GetEntityForwardVector(ped)
        SetEntityVelocity(ped, -fwd.x * 6.0, -fwd.y * 6.0, 4.0)
        Wait(50)
        SetPedToRagdoll(ped, 3000, 3000, 0, false, false, false)
        Wait(3000)
    end,
}

local fireFx

local function stopFire()
    if not fireFx then return end
    StopParticleFxLooped(fireFx, false)
    fireFx = nil
end

Config.Effects.fire = {
    label = 'Bốc cháy',
    kind = 'action',
    execute = function(ped, n)
        -- PTFX + หักเลือดเอง ไม่ใช้ StartEntityFire เพราะไฟลามไปคนอื่น; หยุดหักที่เลือด 130 (ไม่ตาย)
        lib.requestNamedPtfxAsset('core')
        UseParticleFxAssetNextCall('core')
        fireFx = StartNetworkedParticleFxLoopedOnEntity('fire_wrecked_plane_cockpit', ped, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, false, false, false)

        local endAt = GetGameTimer() + math.min(4000 + 1000 * (n - 1), 8000)
        while GetGameTimer() < endAt do
            if GetEntityHealth(ped) > 130 then ApplyDamageToPed(ped, 3, false) end
            Wait(500)
        end
        stopFire()
    end,
    cleanup = stopFire,
}

Config.Effects.spin = {
    label = 'Quay vòng',
    kind = 'action',
    execute = function(ped, n)
        if IsPedInAnyVehicle(ped, false) then return false end
        local heading = GetEntityHeading(ped)
        local endAt = GetGameTimer() + math.min(2000 + 1000 * n, 6000)
        while GetGameTimer() < endAt do
            heading = (heading + 20.0) % 360.0
            SetEntityHeading(ped, heading)
            Wait(0)
        end
    end,
}

local DANCE_DICT, DANCE_ANIM = 'missfbi3_sniping', 'dance_m_default'
local dancing = false

Config.Effects.dance = {
    label = 'Bị ép nhảy',
    kind = 'action',
    execute = function(ped, n)
        if IsPedInAnyVehicle(ped, false) then return false end
        lib.requestAnimDict(DANCE_DICT)
        TaskPlayAnim(ped, DANCE_DICT, DANCE_ANIM, 8.0, -8.0, -1, 1, 0.0, false, false, false)
        RemoveAnimDict(DANCE_DICT)
        dancing = true

        local endAt = GetGameTimer() + math.min(4000 + 2000 * (n - 1), 12000)
        while dancing and GetGameTimer() < endAt do
            DisableAllControlActions(0)
            EnableControlAction(0, 1, true)   -- look LR
            EnableControlAction(0, 2, true)   -- look UD
            EnableControlAction(0, 199, true) -- pause menu
            EnableControlAction(0, 200, true) -- pause menu (esc)
            EnableControlAction(0, 245, true) -- chat
            EnableControlAction(0, 249, true) -- push to talk
            Wait(0)
        end
        if not dancing then return end
        dancing = false
        StopAnimTask(ped, DANCE_DICT, DANCE_ANIM, 1.0)
    end,
    cleanup = function(ped)
        if not dancing then return end
        dancing = false
        StopAnimTask(ped, DANCE_DICT, DANCE_ANIM, 1.0)
    end,
}

Config.Effects.disarm = {
    label = 'Cất vũ khí',
    kind = 'action',
    execute = function(ped)
        if GetResourceState('ox_inventory') == 'started' then
            TriggerEvent('ox_inventory:disarm', false)
            return
        end
        SetCurrentPedWeapon(ped, `WEAPON_UNARMED`, true)
    end,
}

local DRUNK_CLIPSET = 'move_m@drunk@verydrunk'
local drunkExecute, drunkCleanup = timedStatus(10000, 60000, function(ped)
    lib.requestAnimSet(DRUNK_CLIPSET)
    SetPedMovementClipset(ped, DRUNK_CLIPSET, 1.0)
    RemoveAnimSet(DRUNK_CLIPSET)
    ShakeGameplayCam('DRUNK_SHAKE', 1.5)
end, function(ped)
    ResetPedMovementClipset(ped, 1.0)
    StopGameplayCamShaking(true)
end)

Config.Effects.drunk = {
    label = 'Say xỉn',
    kind = 'status',
    execute = drunkExecute,
    cleanup = drunkCleanup,
}

local DIZZY_FX = 'DrugsTrevorClownsFight'
local dizzyExecute, dizzyCleanup = timedStatus(8000, 45000, function()
    AnimpostfxPlay(DIZZY_FX, 0, true)
end, function()
    AnimpostfxStop(DIZZY_FX)
end)

Config.Effects.dizzy = {
    label = 'Chóng mặt',
    kind = 'status',
    execute = dizzyExecute,
    cleanup = dizzyCleanup,
}
