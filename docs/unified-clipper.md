# Unified N360 Clipper

Implementation: December 16, 2026; default State Net access added in 1.0.1 and editor improvements added in 1.1.0 on December 17; theme and maintenance isolation fixed in 1.1.1 on December 18. [Accepted plan](unified-clipper-plan.md) · [Install and use](../clipper-ext/README.md).

## Architecture and compatibility

`clipper-ext/` is tracked in the website repository. It has one trusted-context connection module, one API client, shared catalogs and per-staff local drafts. News and Research use the reviewed released readers; Bills keeps the State Net reader, matching, action selection and text comparisons. The website and combined extension import the same bill identity helper from `clipper-ext/features/bills/lib/billId.js`.

The stable Chrome ID is `kenbcgbigcnaecpaenlapohbjpokhlbi`. Version 1.1.0 changes the immutable credential label to **Chrome N360 Clipper v2**, requiring one fresh approval for existing-record reads and updates. Old v1 credentials/codes cannot acquire the new access. The fixed capability map grants News, Research, Bills and unified APIs. The three original IDs/labels retain their original scope; copying a legacy token into the combined client does not expand it. No database migration is needed.

All authenticated reads from the combined extension use POST to preserve the browser Origin header. Origin checks remain strict. New routes:

| Route | Purpose |
|---|---|
| `POST /api/extension/bootstrap` | Staff identity and capabilities |
| `POST /api/extension/catalogs` | Existing locations, subjects, products, sectors, journals |
| `POST /api/extension/recent` | At most 20 items, minimal metadata, latest across collections |
| `POST /api/extension/records` | Bounded URL/DOI matches and title/URL searches; read/review selected News/Research draft fields |
| `POST /api/extension/doi` | Bounded Crossref metadata lookup for a reviewed DOI; fixed destination, timeout and no redirects |
| `GET /api/admin/clipper-extension` | Authenticated ZIP download |

Existing News, Research and Bill write routes are reused. Credential expiry/revocation/password invalidation, draft-only writes, duplicate behavior and Bill revision conflicts stay in force. Successful saves are never automatically retried. `Recent items` includes linked bills even if their original source was migration; it is staff-wide metadata, not a personal audit log.

Local drafts are keyed by site, staff ID, workflow and captured source. Inbox survives browser restarts and offers resume/explicit discard. Existing session drafts migrate when read. Workspace/source and Bill queue progress also persist per staff account. Switching staff reloads the panel; its API client refuses another staff account's credential for pending work. Capture receipts include their staff ID. Failed/expired saves keep drafts. Article forms remain mounted across workflow switches and save against their captured source. State Net following pauses when Bills is hidden. Full bill text is not cached in draft storage.

News/Research updates require a current revision and explicit field selection. Draft reads and updates share Postgres advisory lock `(36043,1)` with CMS create/update/delete/restore operations. Concurrent changes produce 409; published copies and unchanged rich text remain intact. Changed text is explicitly reviewed as plain paragraphs. URL/DOI matches disclose only minimal metadata until the editor chooses to review an update. News keeps its existing concurrent-create URL duplicate limitation; no automatic write retries are introduced.

The selection picker runs in Chrome's isolated source world after a capture gesture. Messages are bound to a request, top-level frame, source tab and exact URL. Selected text is previewed, length checked and explicitly applied; cancellation and stale/late messages cannot replace current wording. The context menu supplies the same reviewed preview. DOI metadata also uses per-field review. News/new Bills indexing remains manual; AI summarizing, indexing and bill-change suggestions were excluded at the user's request.

The fixed beta website and `sn.lexisnexis.com` are required host permissions. State Net access is included at installation, so opening Bills can read and follow State Net without an additional enable step or toolbar capture. If Chrome's site-access settings block State Net, the panel explains how to restore access. Toolbar or keyboard capture supplies activeTab access to ordinary News/Research pages. A DOI link in a news story does not force Research detection.

The shell explicitly selects the light control theme and a light root color scheme, avoiding mixed dark backgrounds and dark text when the OS prefers dark mode. System fonts are consistent in panel and Settings. Both show the installed manifest version. State Net captures no longer replace the News/Research source; old workspaces pointing at State Net recover an unfinished article for the same staff account. Bill activation runs independently of shell startup, so an in-flight State Net read cannot block ordinary captures. Scheduled-maintenance signatures are detected before bill identity/loading and display a Bills-only service notice. Built-package tests measure contrast under a dark OS preference and exercise maintenance, existing Research wording, old workspace recovery, and independent News/Research saves.

## Verification and pilot

- Server tests cover the complete client/capability matrix, origin/label binding, read permissions and bounded metadata responses.
- Opt-in real Payload/Postgres tests use only the local `nic360_e2e_test` clone. A real unified PKCE exchange exercises all three draft workflows, sequential duplicate checks, catalogs/recent and revocation. Existing Bill tests also cover 2.3 million characters, concurrent updates, CMS locking and publication isolation.
- `src/lib/clipperEditor.integration.test.ts` separately requires a fresh, empty, local `nic360_e2e_test` database. It pushes the schema only after checking the database is empty, then verifies real PKCE, URL/DOI matching, selected-field updates, rich text, publication isolation, racing updates, CMS locks and Research author order. It was exercised with an isolated temporary Postgres 16 cluster; no hosted data was used.
- Chromium loads the actual distributed ZIP into an isolated profile and checks toolbar capture, detection, workflow overrides, POST Origins, saves, expiry, staff isolation, recent items, real DOM selections, manual indexing, DOI field review, duplicate/update conflicts, queue navigation and full browser restart recovery. State Net reads/new drafts/timeline/text use the shipped manifest without permission mocks or extra grants. Right-click event behavior also has a unit test. A real signed-in editor page per workflow remains a pilot check.
- Existing State Net browser regressions cover matching/linking, timelines, amended text, draft navigation, tracking paging and stale saves. The combined package additionally exercises its live Bill adapter and draft creation.

Build the ZIP with `powershell -ExecutionPolicy Bypass -File scripts/packageClipperExtensions.ps1 -Only clipper-ext`, then run `pnpm test:clipper`, `pnpm test`, `pnpm test:bill-clipper`, TypeScript, lint and the production build.

Deploy website support and verify the new approval page plus all legacy callbacks before distributing the ZIP. The editor then installs, connects once, and reviews one real item per workflow in the CMS. Keep old installations until that pilot passes. Disconnect old clients before uninstalling; retire their download routes and credentials separately after migration. The extension cannot migrate credentials or unsaved wording from another extension's private storage.
