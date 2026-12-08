# hc_tiktok bridge

This small Node.js service adapts TikTok LIVE events to the WebSocket messages expected by this FiveM resource. It is separate from the FiveM resource and must keep running while streamers use it.

It uses `piratetok-live-js` to read public LIVE events without Euler Stream signing or an upstream API key. This is a new community connector that reverse engineers TikTok's private LIVE protocol, so TikTok changes can break it. Do not treat it as a guaranteed-uptime service.

## Requirements

- Node.js 22.19 or newer
- A host that the FiveM server can reach over HTTP(S)
- A host and port that every player's game client can reach over WebSocket (WS/WSS)

If the FiveM server and game client are on different machines, `127.0.0.1` will not work as the public WebSocket address. Use a reachable LAN IP for a LAN-only setup, or a domain with HTTPS/WSS for remote players. For public use, put the Node service behind a TLS reverse proxy and forward `/session`, `/gifts`, `/health`, and `/ws` to this service.

## Install and start

1. Install Node.js 22.19+ on the bridge host.
2. From the resource root, enter the `bridge` folder and install its dependencies. In PowerShell:

   ```sh
   cd .\bridge
   npm install
   ```

3. Copy `.env.example` to `.env`, then edit it. In PowerShell:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

   Set `PUBLIC_WS_URL` to the WebSocket address reachable by game clients. Replace `BRIDGE_API_KEY` with your own long random secret.
4. Start the service from the `bridge` folder:

   ```sh
   npm start
   ```

The service prints its listen address. `/health` should return `{"ok":true}` from a browser or `curl` on the bridge host.

`BRIDGE_API_KEY` is the private key shared by this bridge and your FiveM server. It protects the bridge's session endpoint and is not a TikTok or Euler Stream key.

## Connect FiveM

Put these lines in the FiveM server's `server.cfg`. The session URL must reach the bridge from the **FiveM server**. The API key must match `BRIDGE_API_KEY` in the bridge `.env` file.

```cfg
set hc_tiktok_bridge_session_url "http://BRIDGE_HOST:3010/session"
set hc_tiktok_bridge_api_key "THE_SAME_LONG_RANDOM_SECRET"
```

For an HTTPS reverse proxy, use `https://your-domain/session` instead. Restart the FiveM resource (or server) after changing the convars. Players need to be granted their TikTok username with `/tiktokgrant` as before.

The bridge's `/session` endpoint accepts `POST {"username":"..."}` and returns the WebSocket URL plus a short-lived, single-use token. The WebSocket streams gift, like, follow, share, subscription-notification, viewer-count, and status messages in the schema consumed by `nui/src/bridge.js` and `nui/src/rules.js`.

## Gift catalog

The resource's `/gifts` UI endpoint is served by this bridge. Its catalog fills with gifts observed during a connected livestream. Before any gifts have been observed, users can enter a Gift ID manually or use the gift-value rule.

## Keep it running

For a real server, run this Node service with a process manager such as systemd, PM2, or Windows Task Scheduler, and configure the reverse proxy/firewall so the FiveM host and players can reach it. Do not expose the bridge API key in client files or screenshots.
