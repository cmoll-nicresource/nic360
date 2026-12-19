# N360 Clipper

One Chrome side panel for News, Industry Research and State Net Bills. The fixed website is https://beta.nicotine360.org. This is a new extension identity, installed alongside the older tools during the pilot.

## Install and connect

1. Download the N360 Clipper ZIP from the staff workspace and extract it into a permanent folder.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select that folder (the one containing `manifest.json`). Pin N360 Clipper in the toolbar.
3. Open its **Settings**, choose **Connect to Nicotine360**, sign in to the site if prompted, and approve News, Research and Bills. The connection lasts 12 hours.
4. On a source page click the toolbar icon or press **Alt+Shift+N**. Chrome grants capture access to that page. A panel left open on another site cannot automatically read it; click the toolbar icon again there.
5. Review the suggested workflow, fields and source address. Use the workflow buttons to override News/Research detection. **Save draft** opens a link for staff review and publication on the site.

State Net access is included by default. Open **Bills** to follow State Net bill pages and the Tracking Console; there is no separate enable button or capture permission prompt. The bill reader briefly switches State Net's tabs and restores the editor's original tab; it reads only pages you open.

To update an existing unpacked installation to **1.1.1**, replace its files with the new ZIP contents and choose **Reload** in `chrome://extensions`. Keep the same installation folder. The installed version now appears beside N360 Clipper in the panel and Settings. The Chrome ID stays the same. When upgrading from before 1.1.0, connect again and approve access to search and update News/Research drafts; Chrome may also ask you to approve the selection context menu.

The panel and Settings use a consistent light theme, including when Chrome or Windows prefers dark mode. News, Research, Inbox and Recent work independently of State Net. Opening/capturing State Net preserves the article you were editing; maintenance notices appear only under Bills. If no article has been captured, open its page and use the toolbar icon or Alt+Shift+N.

## Review and update

- **Precise text clipping:** choose **Select replacement text on page**, highlight a passage in the source, then return to the panel. Review it and choose **Replace text** or **Keep current text**. Escape or Cancel selection leaves your wording intact. Undo is available until you edit the replacement. You can also select a passage first and right-click **Clip selected text to N360**. Only text from the main page is supported.
- **Manual indexing:** News offers searchable locations, primary/secondary subjects, products and sectors. New Bills also offer products and sectors alongside their existing subject/location fields. Research uses the site's journal fields. All terms come from N360; no AI summarizing or indexing is included.
- **Existing News/Research:** the panel checks for URL/DOI matches before saving. Search by title or URL when needed, choose **Review an update**, and select the fields to replace. Nothing is selected automatically. Refresh the comparison after editing your proposed fields. If another editor changes the item, your save is rejected and your local wording stays available.
- **Research DOI lookup:** **Find missing metadata from DOI** retrieves Crossref title, authors, date and journal metadata. Choose which fields to apply before saving. Partial/invalid dates are left blank; no date or abstract is invented.
- **Bills in order:** on a Tracking Console page, choose **Review these bills in order**. A separate State Net tab opens, keeping your console and filters intact. Previous/Next moves through that page's bills needing attention. Saving or marking reviewed updates local queue progress; navigation does not save automatically.

## Drafts and migration

Unfinished clips are saved in local browser storage, separated by website, staff ID, workflow and source. **Inbox** lets you resume or discard them after closing the panel or restarting Chrome. They are local to this Chrome profile, rather than synced backups; removing the extension or clearing its storage removes them. Watch the local save status before closing the panel. Full bill text is read from State Net on demand and is not retained in Inbox. Bill Inbox entries reopen their State Net page. Reconnect directly in the panel when the 12-hour connection expires.

The new extension cannot read the old extensions' private credentials or drafts. Finish existing work first. During the pilot keep the old extensions installed. After accepting a real News, Research and Bill draft, disconnect the old clients in their settings or Connected browsers before uninstalling them. Uninstalling alone does not revoke credentials. Legacy downloads and callbacks remain available during the pilot.

The extension only creates or updates drafts. Existing Bill revision checks, duplicate checks and publication rules remain enforced by the site. Recent items shows staff-wide extension clips and linked bills, rather than a personal activity log. A duplicate save opens the existing item; writes are never automatically retried.

## Development

Run from the repository root: `node --test clipper-ext/test/*.test.js`. Tests load the actual extension ZIP into Chromium with isolated mock websites and API fixtures; they cannot contact production. Bill reader/diff regressions remain in `leg-ext/test`. Run `pnpm test:bill-clipper` for the opt-in local database clone tests. The new editor integration test uses `CLIPPER_EDITOR_INTEGRATION=1` and `TEST_DATABASE_URI` pointing to a **new, empty, local** `nic360_e2e_test` database; it intentionally pushes the Payload schema and refuses existing databases.

Package using `powershell -File scripts/packageClipperExtensions.ps1 -Only clipper-ext`. Tests, package metadata and fixture code are excluded from the ZIP. Keep the public manifest key stable: Chrome ID `kenbcgbigcnaecpaenlapohbjpokhlbi`, callback `https://kenbcgbigcnaecpaenlapohbjpokhlbi.chromiumapp.org/connect`.
