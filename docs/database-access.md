# Accessing the beta database

The website's working database is Railway Postgres, in project `illustrious-youthfulness`. Railway calls the environment `production`; it serves **beta.nicotine360.org**. Explicit non-secret target IDs live in [database-access.json](../ops/database-access.json).

Local `.env` currently targets `localhost:5432/nic360`. That connection fails when local Postgres is stopped; it does not indicate a Railway outage. Leave the local development connection separate. Running `next dev` against the working hosted database can invoke Payload schema push, so changing the ordinary local `DATABASE_URI` is not the access path for inspection.

Use the Railway API/connector for service health, configuration and database statistics. For arbitrary SQL and scripts, use Railway's authenticated SSH path into the existing private database service. It already has PostgreSQL's client and connection environment. There is no public database TCP proxy, and none is needed for this workflow. Database passwords do not need to be copied to the workstation.

## Read-only queries

```powershell
node scripts/queryRailwayDatabase.mjs --query "SELECT current_database(), current_setting('transaction_read_only'), count(*) FROM public.bills"
node scripts/queryRailwayDatabase.mjs --file tmp/my-inspection.sql
```

The helper uses explicit project/environment/service IDs, starts `BEGIN READ ONLY`, sets a 30-second statement timeout and rolls back before disconnecting. It uses `psql --no-psqlrc` with stop-on-error, and does not import the site/Payload configuration. Supply inspection SQL without transaction-control statements. It is not a runner for migrations or other writes.

The CLI must be signed in and its SSH key registered. The existing workstation authentication and key were verified on December 16, 2026. If a CLI is already on PATH, the helper can use it. `RAILWAY_CLI_PATH` can select an executable. On this Windows workspace it also finds the temporary installation at `tmp/railway-cli/node_modules/@railway/cli/bin/railway.exe`.

To restore that temporary CLI installation if it is removed:

```powershell
npm install --prefix tmp/railway-cli --no-save --package-lock=false @railway/cli
```

## Verification

December 16: Railway reported the database service live with a successful deployment, four connections out of 500, no blocked queries and no deadlocks. An actual read-only SSH query connected to database `railway` and counted **6,165 bills**. Its Bill Clipper metadata columns were initially absent. The approved beta release later applied the additive migration after logical backup `database-daily/20261216T175424Z`; all eight columns, both indexes and the original bill count were verified. No database service settings were changed.

After Docker started, local `localhost:5432/nic360` also connected successfully to PostgreSQL 16.15 with 6,165 bills. The Bill Clipper additive migration has since been applied locally and checked for repeatability. Existing full text and abstracts kept the same checksum. A separate `nic360_e2e_test` copy was used for synthetic write tests; see [the local database review](./bill-clipper-matching-review.md).

Schema migrations remain a separate write operation. Apply only the reviewed migration to this explicit target before deploying code that needs its columns; see [Bill Clipper release instructions](./bill-clipper.md). A normal local migration script using `.env` still targets the local development database.
