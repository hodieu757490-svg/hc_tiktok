TikTokServerConfig = {
    -- Full URL for the bridge's session endpoint. Leave empty until configured.
    -- The endpoint must accept POST JSON { username } and return
    -- JSON { url, token }, where url is the bridge's WebSocket URL.
    sessionUrl = GetConvar('hc_tiktok_bridge_session_url', ''),
    apiKey = GetConvar('hc_tiktok_bridge_api_key', ''),

    -- Grant/revoke/list commands require this ACE permission.
    -- Example server.cfg line: add_ace group.admin hc_tiktok.admin allow
    adminAce = 'hc_tiktok.admin',
}
