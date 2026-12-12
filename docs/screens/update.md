# Screen: A new version is ready

Status: built on 12 December 2026 for issue #3. Not clicked through by the product owner yet. It cannot be tried until a signed release with `latest.json` is published.

Sources: decision D77, issue #3, `SPEC.md` section 9, `docs/privacy.md`.

Design: no artboard yet.

Where it stands: Built (D77). No artboard yet.

Route: none. The message shows at the top of the main area, above whatever screen is open. The screen under it still works.

## Purpose

When a new version of Friendly Ledger is published, the editor sees it, reads what changed and installs it only when she says yes. The app never installs an update without her click (D77, the same idea as D7).

## When the app checks

- Once, when the app starts. If the check fails, for example with no internet, nothing is shown.
- When she presses "Check for updates" in Settings (`settings.md`, "Updates").

The app does not check again while she works. After "Not now" it asks again at the next start.

## Layout

A notice (`notice`) with:

1. The line "Version 0.2.0 is ready. You have 0.1.0."
2. The release notes, as plain text, under the label "What's new:". When the release has no notes, this part is left out.
3. The buttons "Install and restart" and "Not now".

"Not now" closes the message and changes nothing.

## While it installs

After "Install and restart", the buttons go away and the notice says "Downloading the update…" and then how much is done: "Downloading the update… 45%". When the size is not known, the percent is left out. Then the app installs the update and opens again as the new version.

Before the new version first opens the records, it copies them to the `backups` folder, as before any change to how they are stored (D64).

## When it fails

The app checks the update's signature before it installs it. An update that is not signed with the project's key, or that was changed on the way, is refused.

| What happened                                                      | Message                                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| The download failed, the signature is wrong, or it did not install | "The update could not be installed. You still have version 0.1.0. Try again later." (alert) |

The message keeps the "Not now" button, which closes it.
