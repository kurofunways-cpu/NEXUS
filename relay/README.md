# NEXUS private peer relay

This feature is disabled by default. It requires a deployed Cloudflare Worker with Durable Objects. The repository itself is not a running WebSocket server.

From this directory, run `npx wrangler login` and `npx wrangler deploy`. Review your Cloudflare plan, quotas and possible charges. Use the resulting HTTPS worker hostname with the `wss://` scheme in NEXUS > Automation > NEXUS peers.

Generate a private room key and privately share it and the same relay URL with consenting friends. Each user saves the connection and enables sharing. Only players in the same game WebSocket host/path and private room are matched. The client sends only in-game x/y coordinates; the relay assigns temporary connection IDs. No game nicknames, cookies or credentials are sent. The relay operator can see coordinates and connection metadata. The hash of the room key and game server acts as a bearer capability; keep the key and resulting room URL private. This is not cryptographic proof that a client runs the official script, and clients may spoof coordinates. No database of positions is maintained. Positions expire locally after 3.5 seconds and sharing stops on death, disconnect, hidden tab or disabling the feature.

Cloudflare reference: https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/
Sploop protocol reference: https://greasyfork.org/en/scripts/550560-sploop-io-socket-api/code
