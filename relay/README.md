# NEXUS peer relay

Automatic discovery of consenting participants on the same game server. Users only enable NEXUS peers in Automation; no keys or relay URL fields.

## One-time maintainer setup

Deploy the Worker from this directory using `npx wrangler login` and `npx wrangler deploy`, or reuse an existing compatible relay. Review hosting limits and charges. Set the deployed WSS base URL in `relay/config.json`, replacing null. Commit to main. All participating clients fetch the same configuration automatically. The configuration is public, not a credential. An empty config cannot connect new users; older installations may use their previously saved relay as a fallback.

Version 3.7.2 uses the same server-wide room protocol as 3.7.1, so the existing Worker requires no code changes. Only opt-in users send coordinates. Public rooms are not authenticated; clients can join or spoof coordinates. No game nicknames, cookies or credentials are transmitted. The relay operator can see game coordinates and connection metadata. No database of positions is maintained. Positions expire locally after 3.5 seconds, and sharing stops on death, disconnect, disabling the feature, or a hidden tab unless background sharing is explicitly enabled.

Reference: https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/

Version 3.7.4 adds relay status acknowledgements and optional background-tab sharing. Clients display a short room fingerprint and counts of sent, received and accepted position messages. The worker must redeploy to provide acknowledgement status.

Version 3.7.8 optionally relays the temporary unsigned 16-bit in-game player ID alongside coordinates to deduplicate local and relay arrows. It is not an account identifier or authenticated identity; older clients remain compatible.

Version 3.8.2 includes the chosen Winter Hat cosmetic ID in existing opt-in position packets. Only six fixed IDs are accepted; no images or personal data are transmitted. Local rendering matches native visible players to peer positions and temporary game IDs; uncertain matches retain the original sprite. The optional non-NEXUS fallback is local only.

Version 3.9.60 adds optional equipped gear cosmetic IDs (Bush Hat, Spike Gear and future supported collections) to consenting peers' position updates. The worker advertises `gearSkins:1` in its existing status acknowledgement. Clients omit the new field until capability is confirmed, so old relays and old clients keep Winter Hat behavior. Redeploy this directory to the existing Cloudflare Worker using `npx wrangler deploy`; no room or configuration change is needed. Both users must install v3.9.60 or later. No images, names or additional personal data are transmitted.
