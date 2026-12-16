# N360 Bill Clipper integration

`leg-ext/` was delivered as a standalone State Net reader, editor panel and demo store. The site now implements its API contract. Version 0.2.0 defaults to beta; installed copies require Reload or replacement with the new package. Existing explicit demo preferences remain demo.

## Analysis and changes

The original reader and all three editor workflows were functional against their mock. The blocking integration gaps were absent bill APIs, an unregistered Chrome identity, news-only location authentication, missing site host permission, and field names/types that differed from Payload. These are addressed in the code. The stable manifest identity is `bmpipjpaccfpkocgfccpcbnelbpnbled`; it does not share the News Clipper key.

Bill Clipper has a separate immutable `Chrome Bill Clipper` credential scope, the existing staff approval/PKCE flow, 12-hour expiry and revocation. Its token cannot use News or Research Clipper routes or general Payload REST. Only its registered extension origin may call bill endpoints. The approval page describes read access to bills and draft update access, rather than news-only clipping. Existing News and Research connections keep their scopes.

The browser test showed Chrome omitting `Origin` on privileged GET requests. The live adapter therefore uses POST reads for `/api/extension/locations`, `/api/extension/subjects` and `/api/extension/bills/:id`; these endpoints retain GET support with an explicit valid origin too. POST supplies the browser's extension origin, allowing authentication to keep rejecting missing or foreign origins. No origin-less token fallback was added.

| Extension field | Site field/behavior |
|---|---|
| `billNumber`, `title` | Existing fields; never publish from the extension |
| `locationId` | `locations: [id]`, validated against existing terms |
| `sponsor` | `carriedBy`; existing action `actor` values survive updates |
| `summary` | `abstract` Lexical paragraphs; unchanged wording keeps original formatting |
| `textVersion.plain` | Canonical `fullText` Lexical paragraphs; struck words excluded |
| Version label/date/hash/marked/HTML/change note | Staff-only `stateNet` JSON; HTML restricted to `p`, `ins`, `del`, no attributes |
| `introducedDate`, `approvedDate` | `billDate`, `approvalDate`; no dates invented for incomplete drafts |
| `effectiveDates` | All dates retained in `stateNet.effectiveDates`; earliest fills existing `effectiveDate`. A later CMS change to the singular date takes precedence in the extension projection |
| Primary / secondary subjects | `primarySubject` / `subjects`; only roots eligible for a new primary |
| Actions | Existing `actions` array (`text` → `action`), with `stateNetKey` for repeat-safe adds |
| Source facts | `stateNet.facts`; no automatic publication or milestone inference |
| Review state | Top-level `checkedThrough`; `stateNet.dismissedActionKeys` remembers skipped events |

All writes, including changes to published bills, use Payload drafts. Published content remains available until an editor publishes the new draft. Prior text, summaries and provenance follow the collection's normal Payload version retention, rather than a separate unlimited text archive. `milestone`, products, sectors, related articles and other editorial fields are preserved on updates. New source status is placed in `statusText`; milestone remains manual.

Matching derives identity from validated State Net keys, ignoring client identity claims. Stored IDs win, then an exact unambiguous stored State Net reader URL, then a single exact regular-session number. Aliases, adjacent biennium years, multiple exact records, conflicting source links and special-session numbers without an exact source URL require editor confirmation. A record linked to another session is never silently reassigned. Short legacy numbers without a reader URL are offered only as possibilities, using available dates and jurisdiction evidence. PolicyNote UUIDs are not treated as State Net identities. The code shares the extension's bill-number comparison rules. See the [real-data matching review](./bill-clipper-matching-review.md).

Every update compares a hash of the loaded latest draft against the current draft while holding a Postgres transaction lock. CMS creates/updates/deletes/version restores acquire the same lock before reading records. Bill Clipper creates also check duplicates under that lock. This serializes bill writes for the small editorial team. Action keys deduplicate both within one submission and across later submissions, retaining State Net's numbered repeats. Chosen date changes are applied individually and the reviewed-through date never moves backward.

Requests are streamed with a 32 MiB limit; plain/marked formats accept 6 million characters and HTML 12 million. Checksums are recomputed server-side. No budget text is silently shortened. Full text is omitted from candidate searches. The extension chunks tracking-console match requests into batches of 100.

## Database and release

Before deploying the changed collection to an existing database, preview and apply the additive migration against the intended database:

```powershell
pnpm exec tsx migration/prepareBillClipper.ts
pnpm exec tsx migration/prepareBillClipper.ts --apply
```

Preview rolls back. The SQL adds only nullable metadata columns and indexes to bills, draft versions and action tables. The table/column/index names were checked against Payload's generated schema. It neither modifies existing bill text nor backfills uncertain links. The existing `clipper` authentication schema from the News Clipper is also required; no new auth table is needed.

Those TypeScript commands use `DATABASE_URI`; the workstation's ordinary `.env` points to localhost. For the actual private beta database, pipe the reviewed SQL through Railway SSH instead. In this workspace, the commands below preview with rollback, then apply explicitly:

```powershell
$railwayCli = './tmp/railway-cli/node_modules/@railway/cli/bin/railway.exe'
$previewSql = (Get-Content -Raw migration/billClipper.sql) -replace 'COMMIT;\s*$', 'ROLLBACK;'
$previewSql | & $railwayCli ssh --project 25c268df-a654-427e-96c1-e40abcafadd8 --environment 64cc889c-d636-4d79-83b7-3a33c7d890de --service d806fbf7-26ed-478e-b6dc-9a85c27f41c4 -- psql --no-psqlrc --set ON_ERROR_STOP=1
# Apply only as the deliberate database migration step before site deployment:
Get-Content -Raw migration/billClipper.sql | & $railwayCli ssh --project 25c268df-a654-427e-96c1-e40abcafadd8 --environment 64cc889c-d636-4d79-83b7-3a33c7d890de --service d806fbf7-26ed-478e-b6dc-9a85c27f41c4 -- psql --no-psqlrc --set ON_ERROR_STOP=1
```

Package only this extension with:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/packageClipperExtensions.ps1 -Only leg-ext
```

The package is served to staff at `/api/admin/bill-extension`, linked above the CMS Legislation list. Reload the unpacked extension or unzip the download and load it from `chrome://extensions`. Keep its manifest public key. Site deployment and installed extension upgrades are separate steps.

## Verification and remaining acceptance

Offline tests cover identity/session ambiguity, taxonomy roots, URL/date validation, HTML sanitization, full-size text checksums, rich-text projection, draft mappings, duplicate saves, stale revisions, repeat-safe actions, preservation of unchanged summaries and credential scope isolation. `leg-ext/test` exercises the unpacked extension in Chromium against a State Net mock, including creates, text comparisons, timeline updates and conflicts.

Final production build, TypeScript and targeted lint passed. Local verification includes 796 offline site tests, 12 extension unit tests, 9 Chromium tests and 7 opt-in tests using real Payload/Postgres with actual scoped credentials. A browser test also exercises the live adapter against an intercepted site API, verifying bearer credentials, extension origin, endpoint paths and 100-item match batches. This does not substitute for deployed-site acceptance.

The initial local connection failed while Docker was stopped. Local access is now working: the additive migration was applied twice without changing existing bill text/abstracts, and real write/concurrency tests passed in a separate local copy. The read-only matching audit checked all 6,165 records, including 20 exact reader-URL matches. See [local database review](./bill-clipper-matching-review.md) for evidence and commands. The hosted migration was subsequently approved and applied on December 16 after the fresh logical backup `database-daily/20261216T175424Z`; verification found all eight columns, both indexes and 6,165 bills. Railway's native snapshot quota was full, so the existing logical-backup job was used without deleting retained snapshots. Use [database access](./database-access.md) for inspection. The original agent exercised its reader on live State Net but tested the packaged extension only against its mock; this review also used that mock. Live acceptance remains:

1. Connect from Chrome to the deployed site, then disconnect/reconnect; confirm other clippers still work.
2. Match WI A 211, confirm any legacy number variants manually, and save a draft twice: one bill.
3. Add actions twice and verify no repeats; publish through the CMS and confirm the old published copy stays intact until then.
4. Edit/publish/restore the same bill in the CMS after opening the panel; the panel save must return a conflict without losing editor wording.
5. Compare and save amended text without changing the summary; verify its rich formatting is retained.
6. Save the roughly 2.3-million-character NC S 257 through the deployed request path and read it back in full. The reverse proxy must admit the request too.
7. Confirm MO H 214 excludes the future Session Convenes reminder; verify special-session and prefiling entries manually.

The reader's anticipated rules for veto overrides, partial vetoes and unsigned laws remain unconfirmed source-parser assumptions from the handoff. State Net resources such as amendment attachments and veto messages are outside this reader. Source licensing and permitted republication remain the site's existing editorial responsibility.
