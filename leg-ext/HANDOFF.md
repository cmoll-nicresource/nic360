# Handoff: connecting N360 Bill Clipper to Nicotine360

> Historical handoff from the original extension agent. The website integration is now implemented locally in this repository; current field mappings, migration, scope, verification and remaining live acceptance are in `docs/bill-clipper.md`. The API defaults to beta in version 0.2.0. Deploy the migration and site code before using live mode. The notes below describe the original 0.1.0 delivery.

For the developer or coding agent with access to the Nicotine360 site. The extension is complete against a demo store. The work left is on the site: five bill endpoints, a subjects list, and allowing this extension to connect.

## Status

| Piece | State |
|---|---|
| Reading State Net | Built. Selectors and behavior were observed on live pages on 2026-12-15 (12 bills, each in a different jurisdiction, and the Tracking Console). The packaged extension itself has run only against the mock in `test/`, not yet inside a signed-in State Net session. |
| Panel and all three workflows | Built, tested in Chromium with demo data. |
| Sign-in | Copied from News Clipper 2.2.1 (`shared.js`). Not exercised against the site. |
| Nicotine360 endpoints | **Proposed, do not exist.** Only `GET /api/extension/locations` is already in use by the News Clipper. |

## Do first

1. Add Chrome ID `bmpipjpaccfpkocgfccpcbnelbpnbled` to the connect callback allowlist (`https://bmpipjpaccfpkocgfccpcbnelbpnbled.chromiumapp.org/connect`) and to whatever CORS rule admits the News Clipper's origin. Do not reuse the News Clipper's manifest `key`: two extensions cannot share an ID. The private half of this key was not kept; generate a new pair if you need to sign a `.crx`.
2. Confirm that clipper tokens (`nic360_clip_...`) may call the new routes, and whether bills need a separate scope from news.
3. Build the endpoints below. `demoBackend.js` is a working reference for their behavior.
4. In Settings, switch from demo data to Nicotine360. Change the default in `getMode()` in `backend.js` at release.

If the paths or field names should differ, `backend.js` is the only file that calls the site.

## Endpoints

All use the News Clipper's bearer token and `{ "error": "message" }` for failures.

| Call | Purpose |
|---|---|
| `GET /api/extension/locations` | Existing. `{ locations: [{ id, name, label, level, parent }] }` |
| `GET /api/extension/subjects` | `{ subjects: [{ id, label }] }`. Existing terms only; the panel never creates any. |
| `POST /api/extension/bills/match` | Checks one Tracking Console page at a time (25 rows by default, adjustable in State Net) |
| `GET /api/extension/bills/:id` | Full record |
| `POST /api/extension/bills` | Create a draft |
| `POST /api/extension/bills/:id/link` | Store the State Net ID on an existing bill |
| `POST /api/extension/bills/:id/actions` | Add bill actions, set dates |
| `POST /api/extension/bills/:id/versions` | Store new text with title and summary |

### Match

```jsonc
// request
{ "bills": [{ "stateNetId": "WI/2025000/A/211", "billNumber": "WI25-A.211",
  "identity": { "state": "WI", "sessionYear": 2025, "sessionCode": "2025000", "special": false, "type": "A", "number": "211" } }] }
// response: same order not required, stateNetId is the key
{ "results": [{ "stateNetId": "WI/2025000/A/211",
  "bill": { "id": "...", "billNumber": "...", "title": "...", "status": "draft|published", "editUrl": "https://...",
            "stateNetId": "...|null", "lastActionDate": "2025-07-08", "checkedThrough": "2025-07-08" },
  "candidates": [] }] }
```

Match on stored `stateNetId` first, then exact bill number. Put near matches in `candidates` and never auto-link them; `compareNumber()` in `lib/billId.js` has the rules.

### Full record

```jsonc
{ "bill": { "id": "", "revision": 1, "status": "", "editUrl": "", "stateNetId": null, "billNumber": "", "locationId": 0, "sponsor": "Gustafson (R-055)",
  "title": "", "summary": "", "primarySubjectId": 0, "secondarySubjectIds": [],
  "introducedDate": "YYYY-MM-DD", "approvedDate": "", "effectiveDates": [],
  "actions": [{ "id": "", "date": "", "text": "", "stateNetKey": null }],
  "dismissedActionKeys": [], "checkedThrough": "",
  "textVersion": { "label": "Introduced - Apr 23, 2025", "date": "2025-04-23", "plain": "paragraphs separated by blank lines" } } }
```

`textVersion` is null when the site has no text. Summaries must be plain text here; if the site stores rich text, decide how to convert both ways before enabling summary edits, or formatting will be lost.

### Writes

- **Create** sends the editorial fields, `actions`, `dismissedActionKeys`, `checkedThrough`, `textVersion`, `stateNetUrl`, and a `stateNet` object of source facts (citation, status, session code, topics, related bills, law number). Return `{ bill, editUrl }`, or `{ duplicate: true, bill, editUrl }` if that State Net ID or number exists.
- **Actions** sends `{ revision, stateNetId, stateNetUrl, actions, dismissedActionKeys, checkedThrough, milestones }`. `milestones` holds only the dates the editor checked. Ignore any action whose `stateNetKey` is already stored, and return `{ added, editUrl }`.
- **Versions** sends `{ revision, stateNetId, stateNetUrl, textVersion, title, summary, summaryChanged, changeNote }`.
- Every change sends the `revision` the editor loaded. Return **409** if it is out of date; the panel explains and keeps the editor's wording.
- `textVersion` carries `plain` (as the law would read, struck words dropped), `marked` (`[-struck-]{+inserted+}`), `html` (`<p>`, `<ins>`, `<del>` only) and `sha256` of `plain`. Sanitize `html` on the server anyway. A budget bill can exceed 2 million characters per format, so check the body size limit.

## New fields the site probably needs

`stateNetId` (unique), `checkedThrough` and `dismissedActionKeys` on bills; `stateNetKey` on bill actions; version label, date and change note on bill text. Keep earlier text versions if you can.

## Decisions for the site owner

1. **Published bills:** do updates go live at once, or wait as a draft revision? The panel says "Saved" either way.
2. **Bill numbers:** `WI25-A.211` is the only confirmed example. The panel extends it using State Net's codes (`IL25-HR.792`, `NJ26-S.4012`). Check how existing entries write House bills (`H` or `HB`), resolutions, second-year bills and special sessions before trusting exact matches.
3. **Pre-filing requests:** MT `D`, NV `BDR`, NH `LSR` and MA `HD` get new numbers once filed, as separate State Net entries. The panel warns about this but does not carry the old entry over to the new number.
4. **Key actions:** which ones does the site keep? The set is `KEY_KINDS` in `lib/timeline.js`. Action wording stays in State Net's style (`Passed SENATE`) unless edited.
5. **Licensing:** State Net's titles, abstracts and action wording are theirs, and some abstracts are AI-generated. The panel shows title and abstract for reference and copies them only on request. Confirm what the State Net agreement allows you to republish, and that it permits a browser tool like this.

## State Net facts worth knowing

- The address is the reliable identity: `/usa/legislation/{state}/{year}{suffix}/{type}/{number}`. Suffix `000` is a regular session; no special session was seen, so any other suffix only triggers a warning.
- Future reminders ("Session Convenes") look like timeline rows but use `.upcoming-deadline`. They are excluded.
- State Net repeats identical actions on one date. `stateNetKey` numbers the repeats.
- Version menu items exist only while the menu is open. Changing version removes the text, then mounts the new one.
- Strike and insert markup shows changes to existing law, not changes between bill versions. Comparisons use the resulting text. If the site's stored copy kept struck words, the first comparison will show them as removed.
- Approval means the signature, not later chaptering. A veto leaves approval blank, and actions can follow a veto.
- Effective dates can precede approval in State Net's data (SC H 4303). The panel warns.
- In `lib/timeline.js`, rules marked SEEN matched live wording. Overrides, partial vetoes, law without signature and failed bills are guesses.
- Amendment text and veto messages are under State Net's Resources tab. The extension does not read them.

## Tests

`npm install && npx playwright install chromium && npm test`: 11 unit tests and 8 Chromium tests of the unpacked extension. `SHOTS=dir npm test` saves screenshots. When State Net changes its pages, update `SEL` in `statenet/reader.js` and the mock together.

## Acceptance check on the live sites

1. WI A 211 reads as vetoed, with no approval date and Introduced and Enrolled versions; the comparison shows conditions 4 to 7 added.
2. Save the same bill twice: one record.
3. Add actions twice: no repeats, and the Tracking Console row turns current.
4. Edit the bill on Nicotine360 while the panel is open, then save from the panel: refused, wording kept.
5. MO H 214 (2027) has no "Session Convenes" action.
6. NC S 257, about 2.3 million characters, saves in full. Try this against the site, not the demo store, which Chrome caps at 10 MB.
