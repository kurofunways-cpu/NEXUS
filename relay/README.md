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


## Community skins (v3.9.74)

Deploy the updated Worker to the same endpoint using `npx wrangler deploy`. The catalog uses the existing SQLite Durable Object class under a separate global name; no new binding or migration is needed. Before allowing public uploads, configure a strong random token with `npx wrangler secret put NEXUS_SKIN_ADMIN_TOKEN`. Keep it private; do not put it in GitHub or the userscript. Without the token, browsing works but publishing returns 503. The store accepts public PNG textures normalized by the client to 128×128, up to 200 published entries, 100 new entries/day globally and 4/day per originating IP (only a daily keyed digest is retained for quota accounting). Names and images are public. No account login is required. Review public submissions, enforce your content rules, and remove abusive material promptly. Example operator removal: send POST to /skins/remove with Origin: https://sploop.io, Authorization: Bearer <private token>, Content-Type: application/json and JSON {"id":"u-..."}.

The client adds a Community tab under Hat skins, independent from My skins. Publishing is explicit, does not automatically install the texture, and supports all 12 available equipment categories. A simple approximate avatar preview plus size, X/Y and rotation sliders exports a transparent PNG; the native weapon layering is unchanged. Add/Remove controls save a local collection (40 community items). Rendering and peer traffic use only the selected ID. A receiving NEXUS user with peer sharing enabled automatically fetches matching public textures on demand without installing them. All players need the updated script and deployed relay to see community textures. Images are cached in memory for 10 minutes; deleted skins fall back to original after cache expiry. No arbitrary image URLs or executable SVG uploads are accepted. Test with two consenting players in a real match before public rollout.


### Secret moderation (v3.9.78)

Redeploy the updated Worker to the same endpoint; existing `NEXUS_SECRET_PASSWORD` and `NEXUS_SKIN_ADMIN_TOKEN` remain unchanged. After unlocking Secret, the community store shows "Delete from store" on each public skin. A confirmation precedes permanent removal. `POST /secret/skin-remove` uses the existing Secret session validation (including expiration and password version) and forwards the removal internally to the global catalog using the operator credential. Neither the admin credential nor any additional key is sent to the browser. The previous manual admin route still works. Updated clients cache textures for at most 60 seconds; after a missing-texture response they discard the local copy and restore Original if equipped. Older clients may keep images for their original 10-minute cache interval. Deletion is not a permanent ban on reuploading the same image. Existing single-session Secret login semantics are unchanged.


### Global HUD defaults (v3.9.104)

Deploy the updated Worker with `npx wrangler deploy` using the existing bindings and secrets. No migration or additional secret is required. The Secret menu publishes visual preferences via `POST /secret/hud-defaults` after validating the existing creator token inside the storage transaction. `GET /hud-defaults` exposes only the allowlisted visual settings (Game HUD, Skid lmao and gamepad button display), never credentials, sharing consent, keybinds, automations, or native account settings. Clients keep existing saved preferences and use published defaults for missing preferences. Game HUD → Use global HUD defaults explicitly replaces the local visual preferences. Offline clients retain their settings. No default is published until the creator uses the Secret button.


### Expanded global settings (v3.9.109)

Redeploy the Worker (`npx wrangler deploy`) before publishing. The same authenticated endpoint now accepts a validated `preferences` object and returns schema 2 from GET. Includes Game HUD, Skid, public automations, server preferences, keyboard/controller mappings, built-in hat selections/favorites, collapsed sections and creator feature preferences (access remains separately gated). Public defaults do not contain passwords, tokens, private module data, native account settings, community uploads, personal upgrade history, or any user's consent. Peers/background settings are recommendations only; actual position-sharing switches require individual user action. Existing local choices are preserved on startup; users may explicitly apply defaults from Game HUD. Earlier visual-only presets remain compatible.


### Update notices (v3.9.110)

Redeploy the existing Worker with `npx wrangler deploy`. Secret → Send update notification reads the published metadata, then posts its version to `/secret/update-notice` using the creator token. The same authenticated storage transaction persists only a version number, never arbitrary links or messages. Clients v3.9.110+ check `/update-notice` approximately every two minutes while visible; an older installed version receives a nonmodal main-menu notice, even if peers are disabled. The update link is fixed to this repository with `?v=VERSION`. Clients installed before v3.9.110 cannot receive these notices until manually updated. The existing global settings and creator module are unchanged.


### Visual ranks (v3.9.126)
Redeploy the existing Worker with `npx wrangler deploy`. It advertises `rankBadges:1` and relays a bounded rank ID (0–18 or -1 off) in existing consenting peer position messages. Updated clients render cosmetic badges above visible characters using native body anchors; the local player has a center fallback. Both clients must enable NEXUS Peers and use the updated relay for remote badges. Real account ranks are unchanged; IDs are unauthenticated cosmetic preferences. No new secrets or bindings are required.

### Expanded global preferences (v3.9.142)

Deploy the Worker before publishing global settings. GET retains schema 2 for older clients and advertises settingsRevision 3. The global preference schema now includes cosmetic rank selection, validated geometry, playlist ID, supported native settings controls, native keyboard codes, interface positions and public collapsed sections. Native fields are restricted to booleans, bounded numeric values, colors and supported enumerations; no free text, credentials, consent, account data, private module data or entire storage dumps are shared. Existing local choices remain authoritative unless the user explicitly applies global defaults. Native keybinds are stored for the game's next initialization and may require a reload. Pack Builder storage/export format is not verified and is not included in this release. No new binding or secret is required.

### Additional cosmetic badges (v3.9.144)

Redeploy the Worker to relay cosmetic IDs 19 and 20 and accept them in global defaults. ID 19 uses the supplied game asset URL /img/ui/rank19.png (availability and official name not independently confirmed). ID 20 is the NEXUS-only Gold Skull option using the owner's supplied 68×45 transparent WebP, embedded locally; it does not assert an official rank 20. Existing IDs and consent rules are unchanged. Both clients must update, and the Worker must be deployed for remote display of these IDs. No new secrets or bindings are needed.


### Yellow and blue arrows (v3.9.155)

Deploy this Worker with `npx wrangler deploy` in `relay/`. Clients negotiate `arrowVisibility:1` using a coordinate-free hello. Turning off Show yellow arrows hides incoming yellow arrows and prevents others from drawing your yellow arrow. Updated peers still receive positions and cosmetics; older clients receive a leave packet and no hidden positions. Until the Worker supports the capability, clients with yellow arrows disabled do not send positions or cosmetics. Show blue arrows controls ordinary visible-player arrows independently; a hidden yellow peer can still appear as an ordinary visible player. This is a display preference, not anonymity from other players or a guarantee against modified clients. No new secrets or bindings are needed.

### HUD language and upgrade controls in global preferences (v3.9.160)

Deploy this Worker with `npx wrangler deploy` in `relay/` before publishing global defaults. GET keeps schema 2 and advertises settingsRevision 4; v3.9.160 requires this revision or newer for publishing. Existing presets remain readable. The public allowlist now includes the ten HUD languages, upgrade delay (0–5000 ms), pause upgrades near players, and the floating Remember button, and both client and relay accept the Language tab. Automatic defaults preserve local choices; an explicit first-run language selection takes precedence over a global suggestion. No sharing consent, yellow-arrow visibility/privacy setting, personal upgrade history, community files, credentials or private module changes are included. No new binding or secret is required.
