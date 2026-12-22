# Bug-fix validation — 2026-10-03

Fixed:
- Profile menu no longer prevents Escape inside profile/settings dialogs; native dialog cancel can close them.
- Upload deletion surfaces non-success responses and both UI cleanup callers catch failures.
- Closed upload dialogs, replaced uploads, and changed sessions ignore stale upload/commit responses.
- Library requests ignore older refreshes and responses belonging to a previous session.
- Account settings responses cannot apply preferences after a session changes.
- Expired library sessions clear library/content/upload state and learning account scope.
- Aborted document requests cannot replace current content.
- Watch displays sign-out/cleanup errors.
- Production start/serve use a portable Node launcher instead of POSIX environment assignments.

Validation:
- TypeScript client/server checks and lint pass.
- Production build passes; three existing bundle-size performance warnings remain.
- 23 authentication/API/DOM regression tests pass, including dialog Escape propagation and failed/204 upload deletion.
- 24 learning tests pass.
- Live signup/login/profile/session, Study/Watch API access, structured practice ownership, CSRF/private-file protection, and staged-upload ownership pass. Temporary accounts are removed.
- Production dependency audit reports no known vulnerabilities.
- Local app runs on loopback ports 4444 (web) and 4445 (API).

Limits:
- Browser automation is unavailable in this environment; DOM tests are not a visual or real-browser acceptance test.
- No real PDF/EPUB/audio/video fixtures or Android SDK verification were added.
- Google/Facebook/Microsoft registrations and email credentials are absent; live provider/email flows remain untested and unconfigured.
- Full dependency audit still reports development-only braces advisory GHSA-vfj7-8cjw-p6xm; GitHub lists no patched version as of this check. Development listeners remain loopback-only.
- These results establish the checks above, not an assurance that every possible defect has been eliminated.

# Bug-fix validation — 2026-12-22

Fixed, each covered by a regression test:
- Markdown: unsaved text was lost when opening another area or when the session ran out. It now comes back, to the same account only.
- Markdown: saving silently replaced a newer version made in another tab or device. The newer version is kept and both can be saved.
- Header theme and reading size went back to the old choice after a reload. They are now saved to the account.
- Music: the previous account's queue appeared for the next person on the same browser, a late library reply could replace the new account's likes, and with the drive unplugged and repeat on, playback retried without end.
- Study: links and pictures did not open from folders with names such as "C# basics"; bookmarks made in two tabs overwrote each other.
- Server: one unreadable folder or vanished file broke the whole library list; one failed catalog save blocked all later ones; a storage connection that dropped mid-download left the request hanging.
- `render.yaml` lacked settings the server requires, so it stopped at start-up with "Invalid URL".

Also corrected after looking at the running app: in Watch with the light theme the account button was white on white; the account notice was black on dark; "Skip to content" covered the account notice; the upload button in the dark theme was hard to read; the Markdown page had no main landmark.

Checked in Microsoft Edge against the production bundle on a separate port with synthetic accounts, notes and songs: sign-up, note links and pictures, theme after reload, unsaved text, a two-tab conflict, music playback and account change, and all four areas in both themes and at 360 px wide (no sideways scrolling).

Limits:
- Not deployed. Render, Supabase, provider sign-in, email, Safari, Firefox and the Android app were not exercised.
- Light-theme muted and accent text is still below WCAG AA contrast. The palette is owner-approved; see "Measured contrast" in `system_design.md`.
- `css-what` (moderate advisories) remains in the build-time error page of `html-webpack-plugin`; no compatible release uses the fixed version.
