# Secret — creator-only access

The public client contains no password or private feature implementation. The existing relay Worker now supports an authenticated creator session. In the Cloudflare dashboard, open the nexus-peer-relay Worker and add a Secret named NEXUS_SECRET_PASSWORD, or run `npx wrangler secret put NEXUS_SECRET_PASSWORD` in the relay directory and enter the password interactively. Deploy the updated Worker with `npx wrangler deploy`. Do not commit the password or a .dev.vars file.

In NEXUS settings press Ctrl+Alt+S. The Secret category is hidden until the server confirms the login. A single random session token is valid for 30 days; a new login replaces it, logout deletes it, and changing the password invalidates it. Five failed login attempts block additional attempts for one hour globally. This can temporarily lock out the creator. Use a strong password instead of a four-digit PIN in production.

The existing userscript runs in the game page with @grant none. Its persistent token is stored in origin localStorage, which is accessible to scripts on that origin. The public UI is not a security boundary: private features and protected server operations must be implemented outside the public userscript and enforce authorization on the server. No private features are included yet.
