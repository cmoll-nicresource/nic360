# N360 Bill Clipper 0.2.0

A Chrome side panel that matches State Net bills with Nicotine360 and saves new bills, amended text and bill actions as drafts for editorial review. It defaults to **Nicotine360 beta**. The site's Bill Clipper migration and API changes must be deployed before connecting; see `docs/bill-clipper.md` in the website repository. Website deployment does not update an already installed extension.

## Install

1. Unzip to a folder you will keep.
2. In `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and pick the folder.
3. Open State Net and click the N360 Bill Clipper icon. The panel follows the page you are on.
4. Open the extension's Settings, choose **Connect to Nicotine360**, and sign in and approve access on the website. Connections expire after 12 hours.
5. Review saved drafts in Nicotine360 and publish there. Updating a published bill through the extension leaves its current published copy available until you publish the draft.

It installs alongside N360 News Clipper and has its own Chrome ID.

## What it does

- **Tracking Console:** shows which bills on the current page are missing from Nicotine360, have newer activity, or are current. Regulations are skipped.
- **New bill:** fills in number, location, sponsor, dates, bill actions and full text. The editor writes the title and summary and picks subjects. Unsaved wording is kept while you move around, until Chrome closes.
- **Amended version:** compares the Nicotine360 copy (or any State Net version) with the newest text, next to the current summary.
- **Bill actions:** lists what Nicotine360 lacks. Key actions are checked; whatever is left unchecked is remembered as skipped.

When a bill opens, the panel briefly switches State Net's Overview, Timeline and Text tabs to read them, then returns to the tab you were on. It reads only pages you open, makes no State Net requests of its own, and never changes State Net tags, priorities or tracking.

## Try it with the demo data

Choose **Demo data in this browser** in Settings first. Demo records and editorial wording are separate from site data. An existing demo-mode preference is kept on upgrade; select Nicotine360 explicitly to switch.

- WI A 211: already on the demo site, with old text and few actions.
- SC H 4303: on the demo site under a different number style, so it asks before linking.
- Any other tracked bill: the new-bill form.

**Settings** has a button to reset the demo data.

Only top-level site subjects appear as primary choices; secondary subjects show the full hierarchy. Existing summary formatting is preserved when the wording is unchanged. Editing summary wording here replaces formatting with plain paragraphs; use the CMS for rich formatting.
