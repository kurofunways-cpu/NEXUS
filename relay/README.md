# NEXUS peer relay

The relay allows automatic server-wide discovery of consenting NEXUS participants. No player key or private room code is required. Everyone must use the same deployed relay URL and enable sharing in Automation > NEXUS peers.

Version 3.7.1 uses a deterministic public room derived from the game WebSocket host and path. Query strings, nicknames, cookies and game credentials are not transmitted. The relay receives in-game x/y coordinates and assigns temporary connection IDs. Public rooms are not secret or authenticated; other clients can join or spoof coordinates. The relay operator can see coordinates and connection metadata. Sharing is disabled by default; previous private-room users must enable it again to consent to public discovery. No database of positions is maintained. Positions expire locally after 3.5 seconds, and sharing stops on death, disconnect, hidden tab or disabling the feature.

The same relay code from 3.7.0 supports public rooms without redeployment. For a new relay, from this directory run `npx wrangler login` and `npx wrangler deploy`. Review your Cloudflare plan, quotas and possible charges. Use its hostname with the `wss://` scheme. The repository itself is not a running server.

Cloudflare reference: https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/
