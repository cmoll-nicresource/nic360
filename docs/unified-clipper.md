# Unified N360 Clipper

Implementation: December 16, 2026; default State Net access added in 1.0.1 on December 17 at the user's request. [Accepted plan](unified-clipper-plan.md) · [Install and use](../clipper-ext/README.md).

## Architecture and compatibility

`clipper-ext/` is tracked in the website repository. It has one trusted-context connection module, one API client, shared catalogs and per-staff session drafts. News and Research use the reviewed released readers; Bills keeps the State Net reader, matching, action selection and text comparisons. The website and combined extension import the same bill identity helper from `clipper-ext/features/bills/lib/billId.js`.

The new stable Chrome ID is `kenbcgbigcnaecpaenlapohbjpokhlbi`. Its immutable credential scope label is **Chrome N360 Clipper v1**. The fixed capability map grants News, Research, Bills and the unified read APIs. The three original IDs/labels retain their original scope; copying a legacy token into the combined client does not expand it. No database migration is needed.

All authenticated reads from the combined extension use POST to preserve the browser Origin header. Origin checks remain strict. New routes:

| Route | Purpose |
|---|---|
| `POST /api/extension/bootstrap` | Staff identity and capabilities |
| `POST /api/extension/catalogs` | Existing locations, subjects, journals |
| `POST /api/extension/recent` | At most 20 items, minimal metadata, latest across collections |
| `GET /api/admin/clipper-extension` | Authenticated ZIP download |

Existing News, Research and Bill write routes are reused. Credential expiry/revocation/password invalidation, draft-only writes, duplicate behavior and Bill revision conflicts stay in force. Successful saves are never automatically retried. `Recent items` includes linked bills even if their original source was migration; it is staff-wide metadata, not a personal audit log.

Session drafts are keyed by site, staff ID, workflow and captured source. Switching staff reloads the panel; its API client also refuses to use another staff account's credential for pending work. Failed/expired saves keep drafts. Article forms remain mounted in memory across workflow switches and save against their captured source. State Net following pauses when Bills is hidden. Full bill text is not cached in draft storage.

The fixed beta website and `sn.lexisnexis.com` are required host permissions. State Net access is included at installation, so opening Bills can read and follow State Net without an additional enable step or toolbar capture. If Chrome's site-access settings block State Net, the panel explains how to restore access. Toolbar or keyboard capture supplies activeTab access to ordinary News/Research pages. A DOI link in a news story does not force Research detection.

## Verification and pilot

- Server tests cover the complete client/capability matrix, origin/label binding, read permissions and bounded metadata responses.
- Opt-in real Payload/Postgres tests use only the local `nic360_e2e_test` clone. A real unified PKCE exchange exercises all three draft workflows, sequential duplicate checks, catalogs/recent and revocation. Existing Bill tests also cover 2.3 million characters, concurrent updates, CMS locking and publication isolation.
- Chromium loads the actual distributed ZIP into an isolated profile, invokes the real toolbar through the browser protocol, and checks activeTab capture, News/Research detection, workflow overrides, POST Origins, saves, expiry, staff isolation and recent items. State Net reads, new Bill drafts, timeline edits and amended text use the unchanged shipped manifest, with no permission mocks or extra grants. A real signed-in editor page per workflow remains a pilot check.
- Existing State Net browser regressions cover matching/linking, timelines, amended text, draft navigation, tracking paging and stale saves. The combined package additionally exercises its live Bill adapter and draft creation.

Build the ZIP with `powershell -ExecutionPolicy Bypass -File scripts/packageClipperExtensions.ps1 -Only clipper-ext`, then run `pnpm test:clipper`, `pnpm test`, `pnpm test:bill-clipper`, TypeScript, lint and the production build.

Deploy website support and verify the new approval page plus all legacy callbacks before distributing the ZIP. The editor then installs, connects once, and reviews one real item per workflow in the CMS. Keep old installations until that pilot passes. Disconnect old clients before uninstalling; retire their download routes and credentials separately after migration. The extension cannot migrate credentials or unsaved wording from another extension's private storage.
