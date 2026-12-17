# N360 Clipper

One Chrome side panel for News, Industry Research and State Net Bills. The fixed website is https://beta.nicotine360.org. This is a new extension identity, installed alongside the older tools during the pilot.

## Install and connect

1. Download the N360 Clipper ZIP from the staff workspace and extract it into a permanent folder.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select that folder (the one containing `manifest.json`). Pin N360 Clipper in the toolbar.
3. Open its **Settings**, choose **Connect to Nicotine360**, sign in to the site if prompted, and approve News, Research and Bills. The connection lasts 12 hours.
4. On a source page click the toolbar icon or press **Alt+Shift+N**. Chrome grants capture access to that page. A panel left open on another site cannot automatically read it; click the toolbar icon again there.
5. Review the suggested workflow, fields and source address. Use the workflow buttons to override News/Research detection. **Save draft** opens a link for staff review and publication on the site.

State Net access is included by default. Open **Bills** to follow State Net bill pages and the Tracking Console; there is no separate enable button or capture permission prompt. The bill reader briefly switches State Net's tabs and restores the editor's original tab; it reads only pages you open.

To update an existing unpacked installation to **1.0.1**, finish any unsaved work, replace its files with the new ZIP contents, and choose **Reload** in `chrome://extensions`. Keep the same installation folder. Chrome may ask you to approve State Net site access during the update. The Chrome ID and stored staff connection are preserved; reconnect only if the connection has expired.

## Drafts and migration

Unsaved forms use session storage, separated by website, staff ID, workflow and source. They survive panel closure, page changes and reconnection during the same browser session. They are not durable backups and disappear when the browser session ends. Full bill text is read from State Net on demand, not retained in a local history.

The new extension cannot read the old extensions' private credentials or drafts. Finish existing work first. During the pilot keep the old extensions installed. After accepting a real News, Research and Bill draft, disconnect the old clients in their settings or Connected browsers before uninstalling them. Uninstalling alone does not revoke credentials. Legacy downloads and callbacks remain available during the pilot.

The extension only creates or updates drafts. Existing Bill revision checks, duplicate checks and publication rules remain enforced by the site. Recent items shows staff-wide extension clips and linked bills, rather than a personal activity log. A duplicate save opens the existing item; writes are never automatically retried.

## Development

Run from the repository root: `node --test clipper-ext/test/*.test.js`. Tests load the actual extension ZIP into Chromium with isolated mock websites and API fixtures; they cannot contact production. Bill reader/diff regressions remain in `leg-ext/test`. Run `pnpm test:bill-clipper` for the opt-in local database clone tests.

Package using `powershell -File scripts/packageClipperExtensions.ps1 -Only clipper-ext`. Tests, package metadata and fixture code are excluded from the ZIP. Keep the public manifest key stable: Chrome ID `kenbcgbigcnaecpaenlapohbjpokhlbi`, callback `https://kenbcgbigcnaecpaenlapohbjpokhlbi.chromiumapp.org/connect`.
