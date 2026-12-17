# Bill location repair

December 17, 2026. Applied locally and on beta.

## What went wrong

The old site stored a bill's place in separate `city`, `state`, `country` and `continent` columns of its `addresses` table. The location migration ([buildLocationsAndTagExcerpts.ts](../migration/buildLocationsAndTagExcerpts.ts)) read only `country`, so a bill got its state only when the state had been typed into the country column. It also matched country names before state names, so "Georgia" became the nation rather than the US state.

Before the repair, on both local and beta (6,165 bills, all migrated and published):

| Group | Bills |
|---|---:|
| State already tagged | 2,638 |
| State in the old `state` column, dropped by the migration | 2,313 |
| Tagged as the nation Georgia instead of the state | 29 |
| Never located on the old site, StateNet code names a state | 521 |
| Never located on the old site, US Congress code | 205 |
| Federal or international, no state expected | 336 |
| No location and no code (left alone) | 51 |

Of the 2,313 dropped states, 1,544 bills also carry a StateNet code and every one agrees with the old state; the other 769 predate the codes.

## Rules

[`planBillLocationRepair`](../src/lib/billLocationRepair.ts), for migrated bills only:

1. Tagged with the nation Georgia and the United States: remove the nation and add the state.
2. No US state yet and the old `state` column names one: add it, plus the United States if missing. A StateNet code naming another jurisdiction (or Congress) holds the bill back for review.
3. No US state, no old state: add the state from the StateNet code (title "(CO26-R.19607)" or old number "CO98-S.55") plus the United States, or the United States alone for a Congress code.

Bills under another country or a non-US province are held back. Nothing else is removed. Publication rules match a location and everything under it, so adding a state under the United States does not change which bills the US legislative publications select; the 726 previously unlocated bills become eligible for them. Issue editions show "United States · Colorado" where they showed "United States".

## Safeguards

- [`repairBillLocations`](../src/lib/repairBillLocations.ts) locks the bill, version and location tables, snapshots every bill location link and the latest versions' links, and hashes the snapshot. Applying requires the preview's hash and stops if anything changed.
- Only location links change, on the bill and its latest version. No bill fields, timestamps or older versions are touched, so old bills do not look newly edited.
- After applying, the same transaction plans again and must find nothing left before committing. A repeat preview reports zero changes.
- 19 unit tests cover the rules, conflicts and the old-dump reader.

## Local result

Applied with before-state hash `9d5c5e33f1cfbb4511e3e63c791367174ad32f7bd65b1b832084b1d3517db67e`: 2,313 old states, 521 code states, 205 Congress bills and 29 Georgia fixes (3,068 bills; 3,590 links added, 29 removed; 3,068 latest versions). No bills held back. Afterwards 5,501 bills carry a state, no bill is tagged with the nation Georgia, every latest version matches its bill, and no `updated_at` changed. The 46 duplicate links that predate the repair are unchanged. Backups and reports: ignored `migration/data/bill-locations-local-*`.

## Beta preview

December 17: the same 3,068 changes as local (identical bill-by-bill), none held back, every bill has a latest version. Before-state hash `9b892ed1bdab9f3d37b0c7dfc9ac067ba99115ca4aabaf4ace9457691b42aef7`; report and before-state snapshot saved as ignored `migration/data/bill-locations-beta-preview-1797550232*`.

## Beta result

Applied December 17 with the preview hash: the same 3,068 bills, 3,590 links added and 29 removed, 3,068 latest versions; after-state hash `2b33ba01ef748bad6dce795903f504e0f1a8db7d0c537cc0f6881f40709fb61e`. A repeat preview found nothing pending. A read-only check matched local: 5,501 bills with a state, 609 with a location but no state, 55 with none, no nation Georgia tags, every latest version matching its bill, and no `updated_at` changed. The uploaded script was removed from the container; reports and the before-state snapshot are in ignored `migration/data/bill-locations-beta-*`.

## Commands

Local (needs `old-db/truecms.sql.gz`):

```sh
pnpm exec tsx migration/repairBillLocations.ts           # save backup, preview, roll back
pnpm exec tsx migration/repairBillLocations.ts --apply   # preview, apply, verify, commit
```

Beta has no copy of the old dump, so the old states are bundled into a script that runs in the app container. `railway ssh` drops commands longer than roughly 8 KB, so upload the encoded script in 4 KB pieces, check its checksum, then run it:

```sh
pnpm exec tsx migration/repairBillLocations.ts --remote-script   # writes tmp/bill-location-repair-remote.js(.gz.b64)
B64=$(cat tmp/bill-location-repair-remote.js.gz.b64); op='>'
for ((i=0; i<${#B64}; i+=4000)); do
  railway ssh --service nic360 -- "printf %s ${B64:$i:4000} $op /tmp/bill-location-repair.b64"; op='>>'
done
railway ssh --service nic360 -- "base64 -d /tmp/bill-location-repair.b64 | md5sum"   # compare with the local file
railway ssh --service nic360 -- "base64 -d /tmp/bill-location-repair.b64 | gunzip | node - --preview"
railway ssh --service nic360 -- "base64 -d /tmp/bill-location-repair.b64 | gunzip | node - --apply --expect-hash=<preview hash>"
```

Save each run's JSON output (it includes the gzipped before-state snapshot) under `migration/data/`. The repair is idempotent.
