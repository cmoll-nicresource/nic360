# Bill Clipper local database review

Completed December 16, 2026 against Docker PostgreSQL 16.15. Railway and the hosted database were not changed.

## Migration and write workflows

Applied `migration/billClipper.sql` to local `nic360`, then applied it again to check repeatability. All 6,165 existing bill records remained. The checksum of their IDs, full text and abstracts was unchanged: `0599c51d4334ca48125ab4db33e20505`.

Created a separate `nic360_e2e_test` database copy for real Payload tests. Schema push, job runners and external providers were disabled. The test fixture signs in through the real authorization-code/PKCE exchange and uses a scoped Bill Clipper credential; persistence, access checks, versions and transactions are not mocked. Synthetic bills and the temporary staff record are removed afterward.

Seven integration tests passed:

- Simultaneous creates produce one draft and one duplicate response.
- Repeated action saves add each State Net key once and preserve existing actor fields and search text.
- CMS changes and racing extension saves reject stale revisions.
- CMS writes wait for the same Postgres advisory lock before reading the latest draft.
- An unchanged formatted summary survives a text update; published content stays intact until CMS publication; earlier text remains in Versions.
- A 2,299,998-character bill passes through the real request parser, database and read endpoint with the same SHA-256.
- Existing short-number bills match via exact stored reader URLs, while PolicyNote-only possibilities require confirmation.

Final production build, TypeScript and targeted lint passed. The offline suite passed 796 tests; the extension passed 12 unit and 9 Chromium tests. After fixture cleanup, both local databases had 6,165 bills, the original content checksum and no synthetic staff or stored State Net links.

Run the tests again with a prepared local `nic360_e2e_test` copy:

```powershell
pnpm test:bill-clipper
```

This exercises route handlers directly against Postgres. Chrome sign-in, the live State Net reader and the deployed HTTP/proxy path remain separate acceptance steps.

## Existing number formats and matches

The read-only audit scanned metadata for all 6,165 records. Of these, 5,726 non-regulation records had US evidence from locations, a jurisdiction-prefixed number or a State Net reader URL. This is a catalog classification, not independent verification of every migrated location.

| Format/evidence | Records | Result |
|---|---:|---|
| Jurisdiction/year prefix, e.g. `WI25-A.211` | 2,793 | 2,787 parse as bill numbers; historical dotted resolution abbreviations are supported as possible matches |
| Short number, e.g. `H.1465` | 2,883 | Exact stored State Net reader URLs supply reliable identity; other short-number matches require confirmation |
| Other US number styles | 50 | No identity guessed from free text |
| Exact State Net reader URL | 20 | All 20 returned their own existing record automatically |

There are **342 reused short-number groups covering 749 records**. These are not all duplicate legislation: numbers recur across states and sessions. A short number by itself must never establish identity.

Changes made from the audit:

- Matching uses stored `stateNetId` first, then a single unambiguous State Net reader URL, then a unique exact regular-session printed number. Conflicting URLs/IDs and duplicate matches stay manual.
- Existing short numbers can be offered with a date/jurisdiction check. PolicyNote UUIDs do not establish a State Net session. Candidates explain that confirmation is needed.
- Dotted forms such as `FL98-H.J.R.4817` and `US97-H.Res.247` are recognized as possible number matches. Query context resolves two-digit historical years; recorded bill dates guard against automatic matches to another century.
- Regulations and known conflicting state/foreign locations are excluded from number-based candidates.
- No stored numbers or uncertain links were rewritten, and no existing duplicates were merged.

Representative results:

| State Net identity | Existing record | Result |
|---|---|---|
| `PR/2025000/H/1465` | 9407 · `H.1465` | Exact stored URL match |
| `DE/2025000/HCR/141` | 7006 · `H.141` | Exact URL preserves the resolution identity despite the short printed code |
| `NC/2025000/S/257` | 7906 · `S.257` | Exact stored URL match |
| `NY/2025000/S/10449` | 7775 · `S.10449` | Confirmation required; no automatic match |
| `NY/2025000/A/4905` | 8493 and 9410 · `A.4905` | Both shown as possibilities; neither selected automatically |

Six prefixed values remain deliberately unparsed: `CA11-BM3.2012`, `MA13-Ashland.BOH`, `MA13-Canton.001`, `CA13-LA.13-1101`, `US98-H.Con.Res.` and `US97-H.Con.Res.`. They include local/ballot formats and entries without a numeric bill identifier. They need manual CMS review if encountered.

To repeat the read-only inventory:

```powershell
pnpm exec tsx scripts/auditBillClipperMatching.ts
```

Its detailed output is written to ignored `tmp/bill-clipper/matching-audit.json`. URLs are interpreted locally; the audit does not fetch State Net or PolicyNote.
