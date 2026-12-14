# Secret — creator-only access

The public client contains no password or private feature implementation. The existing relay Worker now supports an authenticated creator session. In the Cloudflare dashboard, open the nexus-peer-relay Worker and add a Secret named NEXUS_SECRET_PASSWORD, or run `npx wrangler secret put NEXUS_SECRET_PASSWORD` in the relay directory and enter the password interactively. Deploy the updated Worker with `npx wrangler deploy`. Do not commit the password or a .dev.vars file.

In NEXUS settings press Ctrl+Alt+S. The Secret category is hidden until the server confirms the login. A single random session token is valid for 30 days; a new login replaces it, logout deletes it, and changing the password invalidates it. Five failed login attempts block additional attempts for one hour globally. This can temporarily lock out the creator. Use a strong password instead of a four-digit PIN in production.

The existing userscript runs in the game page with @grant none. Its persistent token is stored in origin localStorage, which is accessible to scripts on that origin. The public UI is not a security boundary: private features and protected server operations must be implemented outside the public userscript and enforce authorization on the server. No private features are included yet.

## Integrated private module (NEXUS 3.9.23+)
Add a separate Cloudflare Secret `NEXUS_MODULE_KEY` containing the 64-character random hex key supplied privately to the creator. Never commit that key. Deploy the updated Worker. The repository stores only `creator-module.enc.json` (AES-256-GCM, gzip-compressed source, authenticated associated data `NEXUS.creator.module.v1`). The userscript fetches the key after session verification and loads the module on page reload; disable the legacy standalone add-on. The authenticated client can inspect the decrypted module, and a copied key can decrypt the published bundle; rotate the key and re-encrypt if compromised. Browser CSP may block dynamic execution. No changes to the existing relay bindings are required.


## Secret hot-update host (3.9.123+)

Update Secret refreshes the entire encrypted extension, not only Auto Heal. Explicit updates can be installed in a match once any pending food or placement action finishes. Automatic updates still wait for a quiet moment. The currently active module and its UI remain in place if a candidate fails to mount. No Worker deployment is required.

The legacy mount(section), tick(frame), runtime.api=1 interface remains compatible. New modules also receive a versioned API as the factory argument, the second mount argument and the second tick argument. Mount synchronously into the provided container. Do not mount directly into the game's settings root. The host owns the entire module container and removes it on replacement or logout.

Host API version 2:
- api.active(): true only for the currently installed authorized extension.
- api.game.state(): immutable current state (life, frame, time, self, players, inventory, held item, HP, food, resources, attack state, busy state). May return null when unauthorized/disposed.
- api.on('snapshot'|'reset'|'packet', callback): managed subscriptions; packet is a read-only copy of known gameplay packet types 2, 5, 8, 15, 20, 34 and 36. Snapshot callbacks run after the built-in private tick.
- api.listen(target, type, callback, options), api.timeout(callback, ms), api.interval(callback, ms), api.cleanup(fn): return a cleanup function; registered resources are automatically released when the module is replaced or logged out. Callbacks run only while the scope is active.
- api.game.send(array): authenticated, guarded, rate-limited non-latching game controls. Supports direction (13 + two bytes), known item selection (2 + inventory ID), slot selection (0 + slot 0–19), and hat selection (5 + byte ID). Returns false during conflicting actions, stale state, inactive scope or malformed input. No arbitrary socket, token, or encryption-key access is provided. Existing runtime direction and food interfaces remain available.
- Optional module.dispose(api) is called when retired. Do not leave unmanaged timers, global hooks or DOM nodes behind; use the managed API or explicitly clean up any resources.

Publish new private source only as the encrypted bundle and monotonically increasing release manifest. Features using this host can be hot-updated without a userscript update. A new capability that requires changes to closed-over base-script internals may still require an update to the base script. The managed lifecycle is not a security sandbox for arbitrary JavaScript. Live game and browser compatibility must be tested separately.

## Mandatory owner approval (supersedes structural exception above)

Follow [AGENTS.md](../AGENTS.md) before every change. A Secret request never authorizes modifying the public Main or metadata. If a generic host capability is missing, stop and obtain explicit task-specific owner approval before modifying the host. Normal private updates use only the encrypted release and Update Secret; keep public and private commits separate. The scope guard checks commit classification, not actual consent. Do not claim live verification or cryptographic validation unless performed.

### Native pointer input capability (Main v3.9.164)

The authenticated module may optionally implement `runtime.inputMethod()` returning `pointer` or `packet` (default). The host advertises these supported methods through `api.game.inputMethods`. Native pointer input uses the last trusted physical mouse position, validates that the focused visible canvas is the actual hit target and waits for confirmed selection before dispatching a synthetic mouse press/release/click. It does not move the OS cursor, click UI controls, fake trusted events, or generate a use packet if the game ignores the click. It is unavailable while hidden, unfocused, or conflicting manual/held input is active. The host restores the prior selection and releases any observed action; the existing packet method and manual input remain unchanged. The callback and any private settings remain in the encrypted module. This host capability requires one Main update; subsequent compatible module updates retain the existing hot-reload mechanism. Native game acceptance must be validated in a live match.

### Private policy separation (Main v3.9.168 / extension v1.0.27)

The authenticated extension owns the migrated action decisions and its settings presentation. The host retains bounded shared transactions, resource accounting, input restoration, authorization and lifecycle. The optional runtime callbacks delegate decisions; a host without a compatible module refuses the affected automatic actions. The additive v2 API provides narrow `preferences.read/write` and immutable `telemetry.action` adapters; writes are scoped to active authenticated extensions. The extension supports older hosts by leaving their existing fallback controls in place. Historical public commits still contain the original logic; moving it does not erase Git history. One Main update is necessary for this separation. Later compatible changes can continue using Update Secret without Worker redeployment.
