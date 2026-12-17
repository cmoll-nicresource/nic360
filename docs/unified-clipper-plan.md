# Plan: one N360 Clipper

Accepted implementation plan, December 16, 2026. The user approved proceeding with the recommended persistent side panel and a new stable installation identity. See [installation and pilot instructions](../clipper-ext/README.md).

## Recommended product

One **N360 Clipper** toolbar icon, one staff connection and one persistent side panel. The panel offers **News**, **Research**, **Bills** and **Recent**. Capture suggests a workflow; the editor can change it before saving. Recognition never creates a record or publishes content by itself.

The first release uses the persistent side panel and a new installation identity. It is installed alongside the legacy tools for the editor pilot.

| Page/evidence | Initial workflow | Behavior |
|---|---|---|
| State Net bill or Tracking Console URL | Bills | Existing bill matching, timeline and text-comparison workflows |
| Scholarly citation metadata, a DOI with article evidence, or ScholarlyArticle data | Research | Existing journal, authors, date, DOI and body review |
| General article or weak/ambiguous scholarly evidence | News, with Research available | Existing news metadata, excerpt, preview image and location review |
| Unsupported/internal page | No capture | Explain the page cannot be read and keep any existing draft available |

A journal's name or a DOI in an ordinary news story is insufficient to force Research. Detection uses the actual article metadata and the article context; known journal hosts can help but do not decide the workflow alone. The shared page probe must not run the State Net tab-switching reader just to classify a page.

News/Research retain compact forms inside the panel so a routine clip is still quick. Bills retain their more involved Actions/Text views. Keep the source page title and address visible beside the selected workflow, especially when the user changes tabs.

## Existing assets to reuse

| Current source | Keep |
|---|---|
| `tma-ext/` | News extraction, geographic hints, editable preview, save behavior and recent-news metadata |
| `research-ext/` | Scholarly extraction, journal matching, author order, date/DOI rules and research form |
| `leg-ext/` | State Net reader, source identity matching, timeline selection, large-text diff, editor drafts and conflict behavior |
| Website | Existing Payload collections, draft/version rules, taxonomy catalogs and endpoint validation |

The three tools already share the PKCE connection design, local trusted-context token storage and a fixed beta endpoint. Their duplicated connection code is the first code to consolidate. The readers and domain-specific forms remain separate modules.

The News source is a separate Git repository excluded from the website repository. Import the reviewed modules and their tests into the unified source tree; preserve its existing repository and do not push to its unrelated upstream. OneDrive could not read one local News side-panel source file during planning; its released ZIP was used to inspect that behavior. Resolve the source snapshot before implementation, without rewriting the old repository.

## Shared extension structure

Create a tracked `clipper-ext/` directory in the website repository. Keep the first release modular JavaScript, consistent with the existing extensions; consolidation does not require a new UI framework.

```text
clipper-ext/
  manifest.json
  background.js              toolbar, source-tab capture requests, panel opening
  panel/                     shell, workflow switcher, connection state, recent items
  shared/                    connection, API client, catalogs, drafts, common controls
  features/news/             reader, form, save adapter
  features/research/         reader, form, save adapter
  features/bills/            State Net reader, actions, comparison, save adapter
  test/                      shared tests plus each workflow's fixtures/regressions
```

The shell owns navigation, connection state, source identity, loading/error messages and the current operation. Each feature owns extraction, fields, validation and its API payload. A shared API client must retain HTTP status and structured errors, including Bill Clipper's 409 conflicts. Keep the pure bill identity functions in one source used by the website and the packaged extension, rather than maintaining divergent copies.

Persist unsaved forms in `chrome.storage.session`, keyed by staff ID, site, workflow and source identity. Keep bill text/diff data out of persistent local history; budget bills can be large. Save operations use the captured document identity, not whichever browser tab happens to be active when a response arrives. Cancel/discard stale reads after navigation. Switching workflows or tabs must not silently overwrite edited wording. Expiry/reconnect must preserve the form; another staff login must not inherit the previous person's work.

Recent items should reuse the News list behavior and add minimal Research/Bill metadata. Prefer a small authenticated POST list endpoint with bounded results from the existing collections; include linked bill drafts updated by actions, even when their original ingestion source was migration. Label the list **Recent items**, not **Your saves**, unless actor attribution is added. A local per-browser list of successful saves can update the panel immediately, but is not the authoritative cross-device list. An event-log collection and full activity audit are outside the first release.

## Browser permissions and capture

Base permissions: `storage`, `scripting`, `activeTab`, `identity`, `sidePanel`, plus the fixed N360 website host and exact State Net host. As requested on December 17, version 1.0.1 includes State Net access by default, replacing the original optional-access design. It supports following State Net navigation without a separate enable step. Reuse the existing State Net extraction without broadening it into a crawler.

For ordinary News/Research pages, capture follows a toolbar invocation or a capture keyboard shortcut. A panel left open does not gain access to every newly selected tab: after moving to another site, invoke capture again. Do not assume an ordinary button inside the panel grants `activeTab` on a new tab. The panel should explain this when capture access is unavailable.

Use one primary toolbar action. If the persistent-panel design is selected, it opens/refreshes the panel and requests capture; do not also declare a default popup and depend on an action-click handler for the same icon. Optional context-menu capture can follow after the basic action works.

Use the Bill Clipper's authenticated POST-read approach for the combined extension. Chrome omitted `Origin` on privileged GETs in our installed-extension test. Keep strict server origin checks and add explicit catalog/recent read routes; do not weaken authentication to accept missing origins. `POST /research` and `POST /articles` already mean create, so they cannot also become catalog/recent reads.

Chrome references: [side panels](https://developer.chrome.com/docs/extensions/reference/api/sidePanel), [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), [host permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions).

## One connection, explicit capabilities

Recommended migration: issue the combined extension a **new stable Chrome ID** and a new immutable credential label. Register its exact callback/origin on the site. Editors connect once and explicitly approve all three draft workflows. Keep the existing 12-hour expiry, hashing, revocation, password-change invalidation and trusted-context storage. No staff password or general Payload JWT enters the extension.

Refactor server authorization from one exact workflow kind per client to a small capability map per immutable client label. The new client has the required News, Research, Bill and catalog/recent capabilities. Legacy clients retain only their current capabilities; existing tokens are not silently widened. Authenticate the exact token/client/origin first, then check the capability for the endpoint. A fixed mapping can use the existing credential tables; a new database table or per-connection scope column is not required for this first version. Future privilege expansion requires fresh consent and a new scope identity.

Update together:

- `src/config/extension.ts`: unified client and fixed capability mappings, preserving legacy registrations.
- `src/lib/clipperAuth.ts`: client authentication followed by capability checks.
- The approval page and connection management: combined name and plain-language permissions.
- News, Research, Bills and catalog/recent routes: capability-based access, retaining existing validation/draft behavior.
- Token/bootstrap response: stable staff identity and allowed capabilities for UI/state isolation.
- Packaging/download routes and CMS links: one unified ZIP and one installation entry point.

Keep record APIs separate. Bills still need revisions, linking, actions and text versions; Research still needs journal/DOI handling; News still needs canonical URLs and preview metadata. Unifying the extension does not merge these collections into a generic save endpoint.

If upgrading the existing News ID is selected instead, first design explicit re-consent and token-scope migration. Avoid duplicate registrations with the same callback/origin and ambiguous client selection. The existing News token must not suddenly become a Bill/Research token. This option requires more compatibility work than a new identity.

## Delivery sequence

1. **Agree on the shell and installation path.** Confirm the two UI/identity choices. Write down workflow detection, source/draft preservation and consent behavior. Use the existing working workflows as acceptance baselines.
2. **Add server compatibility locally.** New client, capability checks and catalog/recent reads. Keep all three old clients working. Test old-token isolation and new-token access to all intended routes.
3. **Build the shared shell and port News first.** Prove capture, one connection, safe saving, metadata/catalog review, recent items and draft preservation. Keep payload formats unchanged.
4. **Port Research, then Bills.** Add the journal form and detection override, then State Net following, action selection, matching and large-text comparison. Reuse the tested reader/diff logic.
5. **Verify the built package.** Test actual installed-extension permissions and PKCE, not only mocked Chrome APIs. Run all workflow regressions and real local Postgres write tests.
6. **Deploy website support first.** Verify the new callback/approval page on beta, plus all three legacy callbacks, before distributing the new ZIP. This avoids the invalid-request failure encountered when the Bill extension preceded its site registration.
7. **Pilot with one editor.** Install the combined extension alongside the old tools, connect once, and test one real page per workflow. Then disconnect old clients and uninstall them. Other editors follow after acceptance.
8. **Retire legacy distribution deliberately.** Stop offering the old downloads after migration. Keep existing callback/token support for a short compatibility period, then revoke/retire old connections with an announced cutoff. Removing an extension does not itself revoke a server credential.

New Chrome identities cannot read the old extensions' private storage. Do not promise automatic transfer of credentials or unsaved wording. Finish/save old work and disconnect old tools during migration. Continue ZIP installation initially; Chrome Web Store publishing/automatic updates can be a separate distribution decision.

## Release acceptance

- One install and one approved connection can save the appropriate News, Research and Bill drafts.
- Existing legacy credentials retain their former scope and legacy tools keep working during transition.
- Incorrect/missing origins, revoked/expired credentials and general CMS API use remain rejected.
- Classification handles scholarly news, missing metadata and manual overrides without double-creating records.
- Source/tab changes, panel reopening, workflow switching and reconnect do not lose or mix drafts.
- News locations and preview metadata, Research journal/authors/date/DOI, and Bill actions/versions/matching retain current behavior.
- Sequential duplicate detection and Bill concurrency/conflict protection are preserved. Do not add automatic write retries; the known News concurrent-URL duplicate gap needs separate idempotency work before such retries are introduced.
- Published Bill content remains unchanged until CMS publication; unchanged summaries retain formatting; large text survives in full.
- Built-package tests verify runtime Chrome ID, toolbar/panel behavior, default State Net access without a capture gesture, capture after switching tabs, callback, CORS and token revocation.
- Beta acceptance verifies all three new workflows and the legacy tools before old installations are removed.

This plan consolidates maintenance and daily use while preserving the established editorial decisions. It does not add automatic publishing, new AI summarization, cross-posting between collections or a generalized activity-log system.
