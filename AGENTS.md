# NEXUS — mandatory development protocol

Read this file and the relevant project documentation from the current main branch before editing, testing or publishing anything. These rules apply to every agent, contributor, and new chat. Do not rely on a previous conversation or an assumed version.

## Owner execution preference

When the owner says "vamos la" (including "vamos lá") or explicitly requests a correction, execute the agreed change, validate it and publish it when permitted in the current task. Return the actual result, version, tests and commit rather than only a plan or another confirmation request. This does not waive any safety, scope, explicit owner approval, encryption or validation requirement below; report blockers instead of claiming completion.

## Secret: private-first, hot reload only

- For any request concerning Secret (including Auto Heal, targeting, private UI, bug fixes, performance and background behavior), first inspect the existing encrypted module, its release manifest and the documented host API in relay/SECRET.md.
- Implement all private feature logic in the encrypted module. A Secret update may change only relay/creator-module.enc.json and relay/creator-release.json, plus documentation or tests containing no private implementation or secrets.
- Do not modify NEXUS.user.js, NEXUS.meta.js, other public runtime files, or Cloudflare for a Secret request without the owner's explicit, task-specific approval. A general request to fix, implement or publish a Secret feature is NOT approval. If the private API cannot support the request, report the exact missing capability and stop before editing public code. Propose a generic host change, not public private-feature logic.
- Preserve hot reload through Update Secret. Never require reloading the page as a routine private update. Do not claim a reload-free fix unless the existing installed host supports it.
- Never commit decrypted private source, passwords, session tokens or module keys, including in tests, logs, examples, commit messages and artifacts. Do not invent ciphertext or claim decryption without performing it. If the real source/key is unavailable, stop and explain the blocker. Encrypt with the existing key locally; verify by decrypting the produced ciphertext and comparing the exact source. Do not rotate or deploy Cloudflare secrets unless explicitly authorized.

## Before publishing

1. Inspect the current main commit, existing release version, source and exact relevant interfaces. Preserve unrelated functionality.
2. Run actual syntax, behavior and regression tests appropriate to the change. For Secret, verify encryption/decryption, module interface, manifest version/commit consistency and hot-update lifecycle. Distinguish simulated tests from live browser/game tests. Do not invent counts, test results or verification.
3. Review the full changed-file list and diff before committing. For a Secret-only request, reject any public runtime changes. Publish the encrypted blob first, then advance the manifest to its exact committed SHA with a monotonically increasing revision. Verify both on main after publishing. Do not publish a candidate that cannot be validated.
4. For legitimate public-only work, label every commit changing the main userscript/metadata with the exact trailer NEXUS-Scope: public. For explicitly approved structural Secret-host work use NEXUS-Scope: secret-host and NEXUS-Main-Approval: explicit-owner-approval. Only use the latter after the owner has actually approved that specific Main change. Never use public scope to conceal a Secret fix. Keep public and private release commits separate.
5. The CI guard checks file paths and commit trailers, not conversation intent or actual owner consent. Do not bypass, weaken, delete, or relabel the guard to get a passing result. It cannot replace this mandatory review.

Report the exact published version, commit, changed files, actual test results, and remaining blockers or untested live behavior. For Secret-only work, explicitly report whether Main, Cloudflare and page reload were avoided. If any step is blocked, state it instead of claiming success.
