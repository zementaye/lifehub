# Chat History

A running, human-readable log of what was discussed and built with Claude
on this project, session by session. This is separate from
`COMMIT_HISTORY.md` (which is the real, auto-generated `git log`) — this
file captures *why* and *what was decided*, not just the diff.

Claude should append a new dated entry here at the end of any session where
real work happened (a feature built, a decision made, a bug fixed). Keep
entries short — a few lines, not a transcript.

---

## 2026-08-21

**Notes: optional photo attachments.** Added the ability to attach photos
to notes. New `note_images` DB table; new routes to upload, serve, and
delete note photos; storage follows the same local-disk-or-B2 path the
Vault already uses. Deleting a note (single or bulk) or an account now also
cleans up its photo files. Pushed as commit `30f5ebe`.

**Notes: restyled the photo upload control.** The native "Choose Files"
button looked out of place, so it was replaced with a themed dropzone
(click or drag-and-drop) showing thumbnail/filename chips for selected
files with a remove option, matching the app's dark theme and Notes'
violet accent color. Pushed as commit `10b021a`.

**Established the push workflow.** HP works in PowerShell on Windows.
Standard flow for any Claude-delivered change: download the zip →
`Expand-Archive` → `Copy-Item` the specific changed files into
`C:\Users\HP\LifeHub` → `git status` / `git diff` to review →
`git add` / `git commit` / `git push`. This is documented in `CLAUDE.md`
going forward so it doesn't need to be re-explained each session.

**Set up project documentation.** Added `CLAUDE.md` (rules/conventions),
`COMMIT_HISTORY.md` (auto-generated commit log, see
`scripts/Update-CommitHistory.ps1`), and this file, `CHAT_HISTORY.md`
(session-by-session summary), so future sessions have context without
re-deriving it from scratch.

## 2026-08-23

**Shared calendar dates.** New feature: share specific dated notes (e.g. a
birthday) with another LifeHub account without exposing the whole
calendar. Flow: pick dated notes on the Notes page → get a link → send it
however you like → recipient logs in/signs up, previews, and
accepts/declines. Accepted dates read live off the source note (title/date/
recurrence), so edits on the owner's side show up automatically — no
re-sharing needed. Owner can revoke a whole link or remove a single date;
recipient can remove it from their own calendar. New DB tables:
`share_requests`, `share_request_items`.

**Notifications inbox.** Added as a dependency of the sharing feature but
built generic — new `notifications` table, a `/notifications` page, and a
bell icon with unread badge in both nav bars. Currently only sharing
activity (accepted/declined/revoked) writes to it, but any future feature
can drop a row in without new schema.

**Login/register now preserve a `next=` redirect.** Needed so someone who
opens a share link without an account yet gets bounced back to it after
signing up, instead of landing on the dashboard.

**Perf follow-up on shared dates (same day).** Link creation was slow —
each note added to a share was its own `INSERT` (its own network round
trip on Turso), and the Notes page redraw was doing an N+1 query per past
share to list its items. Batched the item inserts into one statement and
rewrote `list_outgoing_shares`/`list_incoming_shares` as single joined
queries grouped in Python. Also added a per-note-card "🔗 Share" button
(single-date share without entering bulk-select mode — bulk select stays
for multi-date shares) and gave the share forms their own "Loading…"
overlay text instead of the generic "Saving…".

## 2026-08-25

**"Next Up" dashboard widget.** New vertical-rectangle card at the top of
the Dashboard grid: the nearest upcoming date across reminders, dated
notes (birthdays etc.), dates shared with you, and expiring documents —
big date number, a days-left countdown ("Today" / "Tomorrow" / "N days
left"), and every event that lands on that same date listed underneath
with an icon. Deliberately excludes todos/vault-doc "added" markers
(those describe when something was created, not something coming up).
New `_next_up_summary()` helper in app.py, reuses the existing
`_note_occurrences_in_range()` recurrence projection so birthdays/
anniversaries roll forward correctly.

**Added `/healthz`.** A plain, unauthenticated, DB-free `GET /healthz` →
`200 "ok"` endpoint, for an external uptime pinger (cron-job.org) to hit
every few minutes so Render's free-tier spin-down (15 min idle → 30-60s
cold start → a 502 for whoever's request lands in that gap) doesn't bite
real visitors. Added to `_PUBLIC_ENDPOINTS` so it's exempt from the
login-required guard.

## 2026-08-26

**Added an app footer.** The public landing page (`home.html`) already
had one, but the logged-in app itself (Dashboard, Notes, Calendar, etc.)
had none — added to `base.html` so every page that extends it picks it
up automatically. Login/register/home stay untouched since they're
standalone templates, not extensions of base.html. New
`inject_current_year()` context processor so the year doesn't go stale.

**Footer content + animation (same day).** Expanded the footer to "Made
by Zemen · Contact (mailto:zemexasma@gmail.com) · tagline · © year" —
matches the plain-text convention already used on the public landing
page's footer. Animation reuses the site's existing HUD motifs rather
than introducing a new style: the same `card-scan` sweep-line effect
every `.card` already has on load (now looping across the footer's top
edge, colored via `--tab-color` so it matches whatever accent color the
current page uses), plus the same `brand-breathe` soft glow-pulse the
sidebar logo uses, applied to a small ✦ spark next to "Made by Zemen".

## 2026-08-26 (follow-up)

**Footer pinned to viewport bottom + expanded.** Converted to the
standard sticky-footer flex layout (`body` → full-height flex column,
`.content` → `flex:1 0 auto` flex column, footer → `margin-top:auto`) so
it sits at the bottom of the screen on short pages (e.g. an empty
Notifications list) instead of floating mid-page, while still flowing
naturally below content on long pages. Sidebar/backdrop are
`position:fixed` so unaffected. Footer also gained a quick-links row
(Dashboard/Calendar/Notes/Settings/Notifications/Contact) above the
existing brand/tagline/copyright line.

**Top nav: Settings + notification bell moved to the far right.**
Reordered so Profile sits at the end of the primary section links, and
Settings gets `margin-left:auto` (pushing itself and the bell after it
to the end of the nav bar) — the usual place for account/notification
controls, separated from primary navigation.

**Bell: bigger, rings on hover.** Wrapped the 🔔 in its own span so it
can be sized independently of nav link text and animated without
affecting the unread-count badge; added a `bell-ring` decaying-swing
keyframe animation (not a smooth loop — meant to read as a one-off
"ding" each time you hover/focus, not idle motion) in both the topbar
and mobile sidebar nav.

## 2026-08-27

**Landing page: fixed the "huge gap" bug on the public homepage.**
`body` is `display:flex; flex-direction:column` site-wide (sticky-footer
trick), and every landing-page section (`#features`, `#how-it-works`,
`#preview`, `#proof`, `#faq`, the CTA band, the footer) is a direct
child of it, centered with `max-width:1080px; margin:0 auto;` but no
explicit `width`. Horizontal auto-margins on a flex item cancel the
default cross-axis stretch, so each section was shrinking to fit only
its own content instead of filling up to 1080px — a different, too-
narrow width per section (measured as low as 480px for the dashboard
preview frame vs. its intended 900px). That squeezed the "A peek at
your dashboard" mini-cards into extra wrapped rows, inflated section
heights, and threw off the scroll-reveal `IntersectionObserver`
thresholds, producing a large blank gap while scrolling. Fix: added
`width: 100%;` to `.landing-section` and `.landing-footer` in
`home.html` (and reordered `.cta-band`'s width/max-width) so they
stretch to the row before centering, same as intended. Verified with a
headless-browser render: total page height dropped ~430px and every
section now measures the full 1080px.

**Landing page: fixed a second, still-present cause of the same "huge
gap" symptom — the dashboard preview mockup never revealing.**
`.preview-frame` starts hidden via `clip-path: inset(0 100% 0 0)`
(clipped to zero visible width, curtain-wipe reveal) and is meant to
un-clip via `IntersectionObserver` once scrolled into view. But the
observers watching it used a non-zero `threshold` (`0.15` for the
frame itself, `0.1` for the `.mini-card` stagger group) — and because
the element is clipped to zero width, its `intersectionRatio` is
permanently stuck at `0`, so it can never cross a non-zero threshold.
The reveal condition depended on the element already being visible: a
permanent deadlock. `.in-view` never got added, so the mockup (and its
4 stat cards) rendered as nothing — an empty ~236px box — while
everything else on the page revealed normally. Confirmed directly in a
headless browser: `intersectionRatio` stayed `0` with the clip-path in
place, jumped to `1` the instant it was stripped. Fix: gave
`.preview-frame` its own `IntersectionObserver` with `threshold: 0`
instead of sharing the 0.15-threshold observer, and same for the
`.mini-card` `revealGroup` call (added an optional `threshold` param,
defaulting to the existing `0.1` for every other group so nothing else
changed). Verified with a headless-browser render: `.preview-frame`
and all 4 mini-cards now flip to `.in-view` on scroll.

**Landing page: restyled the dashboard preview mini-cards (looked too
"built-for-a-coder") and made the hero's floating module icons
draggable.** Two separate asks, same session.

*Mini-cards:* titles were `font-mono`, uppercase, letter-spaced —
terminal-label styling that reads as a dev tool rather than a friendly
consumer dashboard. Swapped to `font-display`, sentence case, bolder
weight; added a small colored icon badge (❤️ 🍎 🔥 💰, matching the
feature-grid icons) next to each title; switched the accent from a
thin `border-left` to a `border-top` + a subtle tab-color gradient
wash on the card background; bumped stat-value size/weight; turned
`.mini-tag` ("Healthy") into an actual pill badge instead of plain
colored text; replaced the habit list's plain dots with checkbox-style
squares that show a ✓ when done, and turned the streak count into a
pill; added a slim progress bar to the Budget card (spent vs. left).
Grid was `auto-fit, minmax(200px,1fr)` which let the new icon+title
header's intrinsic content width force it down to 3-across-then-wrap
at the frame's own max-width — changed to explicit `repeat(4,
minmax(0,1fr))` with `min-width:0` on the card (plus a `max-width:
639px` override back to 2 columns for mobile) and `text-overflow:
ellipsis` on titles/checklist labels so a long label truncates instead
of wrapping the card taller. Verified with a headless-browser render:
all 4 cards sit in one row at the frame's 900px width.

*Hero icons:* the 6 floating module glyphs (`.orbit-icon` inside
`.orbit-parallax`) were purely decorative — `pointer-events: none` on
the whole `.hero-orbit` wrapper, position driven only by resting
top/left-or-right percentages plus a scroll-linked parallax
`translate3d` and an idle CSS drift keyframe. Made them draggable:
`.orbit-icon` gets `pointer-events: auto; cursor: grab; touch-action:
none` (the wrapper stays `pointer-events: none` so empty space around
them still doesn't intercept clicks); a new pointerdown/pointermove/
pointerup handler per icon freezes the wrapper's current on-screen
position into explicit `left/top` px (clearing whatever mix of
top/left/right/transform was positioning it), tracks the pointer with
clamping to the hero section's bounds, and stops there on release. A
`data-user-placed` flag on the wrapper tells the existing scroll-
parallax loop to skip that element from then on, so a dragged icon
stays exactly where it's dropped instead of the next scroll tick
snapping it back onto its parallax path; the idle drift keyframe still
plays around the new spot so it doesn't go dead-still. Verified with a
headless-browser drag simulation: dragged icon lands at the expected
offset and is still there, unmoved, after a scroll-down/scroll-up
round trip — the other 5 icons keep drifting with scroll as before.

**Landing page: replaced the dashboard preview's fake-browser-chrome
title bar.** `.preview-chrome` was a generic macOS-style bar — 3
traffic-light dots (red/amber/green) plus a pill showing
"lifehub.app/dashboard" like a URL bar — a common SaaS-marketing
cliché the owner didn't want. Replaced it with an actual app titlebar:
the same brand mark SVG used in the site nav (small bar-chart icon)
plus "Dashboard" in `font-display` on the left, and a pulsing green
dot + "Live preview" label on the right (`@keyframes live-pulse`, a
soft expanding-ring pulse rather than a static dot) instead of a fake
URL. Kept the existing idle shimmer sweep across the bar unchanged.
Verified with a headless-browser render.

**Notes page: fixed a 500 on every load — `outgoing_items` was
undefined.** `notes.html`'s "Links you've sent" list reads
`outgoing_items[sr.id]` to show which note titles are bundled into
each share link, but the `notes()` view in `app.py` only ever built
and passed `outgoing_shares`, `outgoing_links`, and `incoming_shares`
— never `outgoing_items` — so any visit to `/notes` raised
`jinja2.exceptions.UndefinedError: 'outgoing_items' is undefined` and
the page 500'd unconditionally, whether or not the person had ever
shared anything. `db.py` already had the exact function needed for
this (`get_share_request_items`, used the same way for the calendar
share-preview page) — it just wasn't being called here. Fix: build
`outgoing_items = {sr["id"]: db.get_share_request_items(sr["id"],
include_removed=True) for sr in outgoing_shares}` and pass it into
the template alongside the others. Verified the exact Jinja
expression against real `sqlite3.Row` data (including a removed item
and an empty share) — filters and joins correctly, no error.

## 2026-08-30

**Notes page: restyled the voice-note mic button.** The record button
used the default amber `button` styling (LifeHub's primary-accent
color) plus a raw 🎙️/⏹ emoji swap, which clashed against the Notes
page's violet theme. Replaced the emoji with inline SVG mic/stop
icons (`currentColor`, swapped via `display` toggle in
`setRecordingUI` instead of `textContent`), and restyled
`.voice-mic-btn` as a ghost circular button (`--surface` background,
`--border` ring, `--violet` icon color, violet-tinted hover) with the
global button shine-sweep (`::before`) suppressed. Recording state
still switches it to `--danger` red with the existing pulse
animation. Changed files: `templates/notes.html`, `static/style.css`.

## 2026-08-30 (follow-up)

**Fixed the actual cause of "Microphone access was blocked or unavailable"
on Notes.** Debugged with HP: Chrome's per-site mic setting was "Ask
(default)", Windows privacy settings and the desktop-apps mic toggle were
all on, and the built-in mic was detected and working in Windows Sound
settings — so no OS/browser-level block. The real cause turned out to be
`app.py`'s blanket `security_headers` after_request hook, which set
`Permissions-Policy: geolocation=(), microphone=(), camera=()` on every
response — the empty `()` for microphone disables it for the document
entirely, so Chrome never even shows a permission prompt (confirmed via
a `[Violation] Permissions policy violation: microphone is not allowed in
this document` console error). Changed `microphone=()` to
`microphone=(self)` so same-origin pages (like the Notes recorder) can
request it, while geolocation and camera stay fully locked down. Also
added a `console.error` in the voice-recorder's `.catch()` in
`templates/notes.html` (it previously swallowed the real error name),
which is what surfaced the Permissions-Policy violation in the first
place.

## 2026-08-30 (voice transcription)

**Added an optional "Transcribe to text" checkbox for Notes voice clips.**
Uses the existing Gemini integration in `ai.py` (already used for the chat
assistant and quick-add) rather than a separate speech-to-text service —
Gemini 2.5 Flash accepts short audio clips as inline base64 data the same
way it accepts text prompts. Refactored `ai.py`'s `_call` to share its
HTTP/response-parsing logic with a new `_generate` helper, then added
`ai.transcribe_audio(audio_bytes, mime_type)` on top of it (45s timeout,
since transcription is slower than a short text prompt; returns `""` — not
an error — for a silent/no-speech clip).

`_save_note_voice` in `app.py` now takes a `transcribe=` flag: when set and
Gemini is configured, it reads the first valid clip's bytes (rewinding the
stream after, so the normal save/upload still works unchanged), transcribes
it, and returns the transcript alongside the usual (saved, skipped) counts.
All three call sites (`add_note`, `edit_note`, `add_note_voice`) now read a
`transcribe=1` checkbox from the form and, if a transcript comes back,
append it to the note's body (`existing body + "\n\n" + transcript`, or
just the transcript if the body was empty).

The checkbox itself (`templates/notes.html`, new-note form and the
per-note edit form) is wrapped in `{% if ai_available %}` — the same flag
`base.html` already injects for the chat assistant / quick-add — so it
only appears when `GEMINI_API_KEY` is actually configured; nothing changes
for anyone without it set. Added a small `.voice-transcribe-label` style
in `static/style.css` to match `.voice-upload-label`'s sizing.

## 2026-08-30 (transcription 500 error)

**Fixed a 500 / worker crash when saving a note with "Transcribe to text"
checked.** The Render logs showed a traceback inside `requests` mid-read of
the Gemini HTTPS response, followed by `gunicorn.workers.base.handle_abort`
→ `SystemExit: 1`, then "Worker (pid:44) was sent SIGKILL! Perhaps out of
memory?" — that last line is misleading; the real cause is Gunicorn's own
worker timeout. `Procfile` ran `gunicorn app:app --bind 0.0.0.0:$PORT` with
no `--timeout` flag, so it used Gunicorn's default of 30 seconds — shorter
than `ai.transcribe_audio`'s own 45-second `requests` timeout. Gunicorn
was killing the whole worker process before the Gemini call could ever
finish (or fail) on its own, which crashed the request with a 500 and
looked like an OOM kill in the log. Fixed by adding `--timeout 60` to the
Procfile's gunicorn command, giving it headroom above the 45s HTTP
timeout.

Worth knowing: the app currently runs Gunicorn with its default single
sync worker (no `--workers`/`--threads` set), so while a transcription
request is in flight, that worker can't serve any other request for up to
that ~45s window. Fine for single-user use; would need `--workers` or
`--threads` (or moving transcription off the request path) if that ever
becomes a problem.

## 2026-08-30 (transcribe without saving)

**Reworked voice transcription to happen immediately, without saving the
note first.** HP didn't like that the transcript only appeared after a
full save + page reload. Replaced the save-time (server-side, on `POST
/notes` etc.) transcription with a client-side flow:

- New JSON endpoint `POST /api/notes/transcribe` (mirrors the existing
  `/api/ai/chat` and `/api/ai/quick-add` pattern) — takes an `audio` file,
  calls `ai.transcribe_audio`, returns `{ok, text}` or `{ok:false,
  error}`. No note_id needed since this runs before the note exists.
- `_save_note_voice` in `app.py` reverted back to its pre-transcription
  shape (just `(saved, skipped)`) — the three call sites (`add_note`,
  `edit_note`, `add_note_voice`) no longer touch transcription at all.
- `templates/notes.html`: the "Transcribe to text" checkbox is no longer
  a form field submitted to the server (dropped its `name`/`value`) —
  it's now a pure client-side toggle (`.voice-transcribe-toggle`). A new
  `maybeTranscribe(file)` in `initVoiceRecorder` fires right after a
  recording finishes, right after a file is attached via the input's
  `change` event, or when the checkbox itself gets checked with a clip
  already attached. It posts the clip to `/api/notes/transcribe` via
  `fetch()` (with the `X-CSRFToken` header, same as the existing AI chat
  popup's fetch calls) and appends the returned text straight into the
  `<textarea name="body">` — no save/reload needed. A small
  `.voice-transcribe-status` span next to the checkbox shows
  "Transcribing…" / "Transcribed ✓" / "No speech detected." / the error
  message. Discarding the clip (or the note-edit Cancel button, via the
  existing `_clearVoiceRecorder` hook) resets the status and lets the
  same clip be retried if it's re-attached.

## 2026-08-30 (record button dropdown)

**Replaced the "Transcribe to text" checkbox with a dropdown on the mic
button itself.** HP wanted the choice made right at the record button
instead of a separate row. Clicking the mic button (when not already
recording, and only when `ai_available`) now opens a small menu
(`.voice-record-menu`, absolutely positioned above the button within
`.note-textarea-wrap`, so it visually pops open right from the button) with
two choices: "🎙️ Record" and "📝 Record & Transcribe". Picking either
starts the actual recording via a new `startRecording(wantTranscribe)`
(refactored out of the old inline click handler); the transcription call
(`maybeTranscribe`) only fires afterward if "Record & Transcribe" was
picked. Clicking outside the menu closes it without starting anything.
Without `GEMINI_API_KEY` configured, `ai_available` is false, the menu
markup isn't rendered at all, and the mic button goes straight back to
recording immediately on click — same as before transcription existed.

Scope note: the "attach an existing audio file" flow no longer has a
transcribe option (it did briefly, gated by the now-removed checkbox) —
transcription is now a choice made only at record time, per HP's request
about "the audio button" specifically. Removed the old
`.voice-transcribe-label` checkbox styling from `style.css`; added
`.voice-record-menu` / `.voice-record-menu-item` in its place.

## 2026-08-31 (transcription "check your connection" debugging)

**Improved error handling to diagnose a false "Transcription failed —
check your connection" message.** HP got this on a good connection, which
meant the real failure was in the `.then(r => r.json())` step, not
`fetch()` itself — any non-JSON response (an HTML redirect page from the
CSRFError handler on session expiry, a Render/proxy 502/504 timeout page,
an unhandled 500's default HTML page) throws inside `r.json()` and was
landing in the generic `.catch()`, mislabeling it as a connection issue.
`maybeTranscribe` in `templates/notes.html` now reads the response as text
first, tries to JSON-parse it, and on failure logs the raw response body
and status to the console and shows a status-specific message (401/403 →
session expired, 502/503/504 → server timeout, other → "unexpected server
response"). A genuine fetch()-level failure (actual network error) now
also gets console-logged before falling back to the "check your
connection" message, so that message is only shown when it's actually
true.

## 2026-09-01 (transcription "status 500" — actual server-side fix)

**Root-caused and fixed the "Unexpected server response (status 500)"
that the previous session's debugging surfaced but didn't fix.** That
message means the server returned a real HTTP 500 with an HTML body
(not JSON), which happens when an exception escapes unhandled. Two
gaps: `ai.py`'s `_generate()` only caught `(KeyError, IndexError,
ValueError)` while parsing Gemini's response shape — an unexpected
shape could raise something outside that tuple (e.g. `TypeError`) and
escape the module entirely, breaking its own "never raises" contract.
Widened that to `except Exception`. Separately, `app.py` had no
catch-all error handler at all, so *any* unhandled exception anywhere
fell through to Flask's default HTML error page — fatal for a
`fetch()`-based JSON endpoint like `/api/notes/transcribe`. Added
`@app.errorhandler(Exception)` that logs the real traceback server-side
but returns a clean JSON error body for anything under `/api/*`
(HTTPExceptions like 404s still pass through unchanged). Changed files:
`app.py`, `ai.py`.

## 2026-09-01 (transcription — "AI service returned an error", vague)

**Confirmed the previous fix deployed correctly** (HP now gets a real
JSON error message instead of a raw crash — progress). The message
itself, "The AI service returned an error," was too vague to diagnose
further: it comes from `_generate()`'s catch-all for any Gemini HTTP
4xx/5xx, which only logged the response body server-side instead of
surfacing it. Checked whether `audio/webm` (what Chrome/Firefox
`MediaRecorder` produces by default) is actually a supported Gemini
audio MIME type — it is, per current docs, so that's ruled out. Also
flagged that the default model, `gemini-2.5-flash`
(`GEMINI_MODEL` env var, unset here), has an announced shutdown of
Oct 16, 2026 with scattered reports of early failures ahead of that
date — a plausible cause, but not confirmed, so didn't blind-swap the
model. Instead, `_generate()` now parses Gemini's own
`{"error": {"message": ...}}` body and includes that message directly
in the returned error, so the next failure (wrong/retired model,
unsupported format, etc.) is self-diagnosing in the UI without pulling
Render logs. Changed files: `ai.py`. **Next step once redeployed:**
try transcribing again and read the specific message shown — if it
says the model is unavailable/retired, set `GEMINI_MODEL` in Render's
env vars to a current model id and redeploy.

## 2026-09-01 (transcription — "high demand", added retry)

**The detailed error from the previous fix immediately paid off:**
HP got back Gemini's own message, *"This model is currently
experiencing high demand... Please try again later"* — a transient
503 overload, not a bug, and separate from the 429 rate-limit case
already handled. Since Google's own guidance is that these spikes are
short-lived, added one automatic retry in `_generate()` (2 second
delay) specifically for 503s before giving up and returning the error
to the user. Deliberately kept to a single retry with a short delay —
transcription already uses the module's longest timeout (45s), and
retrying too aggressively risked running past the gunicorn worker
timeout (Procfile: `--timeout 60`) and reintroducing the raw 500 from
two fixes ago. Changed files: `ai.py`.

## 2026-09-01 (transcription — persistent overload, switched default model)

**The retry from the last fix didn't help** — HP hit the same "high
demand" 503 again right after, meaning the free-tier `gemini-2.5-flash`
pool is genuinely saturated, not just an occasional blip. Makes sense:
that model is a legacy tier heading toward its Oct 16, 2026 retirement,
and those tend to get more contended as everyone else gets migrated
off them too. Fix: changed `config.py`'s `GEMINI_MODEL` default from
the hardcoded `"gemini-2.5-flash"` to `"gemini-flash-latest"` — a
Google-maintained alias that always points at their current-generation
Flash model (currently Gemini 3.5 Flash), so it stays off the crowded
legacy tier automatically as Google rotates model versions, without
needing to revisit this default every time a model gets deprecated.
Only takes effect if `GEMINI_MODEL` isn't already set in Render's env
vars (it wasn't). Changed files: `config.py`.

## 2026-09-01 (transcription — swapped provider entirely, Gemini → Groq)

**Even `gemini-flash-latest` hit the same "high demand" 503** —
confirmed Gemini's free tier just isn't reliable enough for this one
feature, model swap or not. Rather than keep chasing Gemini's capacity,
switched voice note transcription to a different provider entirely:
Groq's hosted Whisper API (`whisper-large-v3-turbo`), a dedicated
speech-to-text model on its own infrastructure rather than a
general-purpose chat model sharing capacity with everyone's other
requests. Free tier: 2,000 requests/day, 28,800 audio-seconds/day —
plenty for personal use. HP needs to sign up at console.groq.com for a
free API key and add it as `GROQ_API_KEY` in Render's env vars (see
"what HP needs to do" note below) — Claude can't create accounts or
add env vars on Render on HP's behalf.

Chat, quick-add, and auto-categorize are untouched and still run on
Gemini — this only affects transcription. Changes:
- `config.py`: new `GROQ_API_KEY` / `GROQ_STT_MODEL` (default
  `whisper-large-v3-turbo`).
- `ai.py`: `transcribe_audio()` rewritten to POST multipart form data to
  Groq's OpenAI-compatible `/audio/transcriptions` endpoint instead of
  base64-inlining audio into a Gemini `generateContent` call. New
  `transcription_available()` (checks `GROQ_API_KEY`) alongside the
  existing `available()` (checks `GEMINI_API_KEY`) — these are now two
  independent flags. Unused `base64` import dropped.
- `app.py`: the `inject_ai_available` context processor now also injects
  `transcription_available`; `/api/notes/transcribe` checks
  `ai.transcription_available()` instead of `ai.available()` and passes
  `file.filename` through to `transcribe_audio()`.
- `templates/notes.html`: all four `{% if ai_available %}` guards around
  the record-menu / transcribe-status UI (both the new-note and
  edit-note forms) changed to `{% if transcription_available %}` — these
  were only ever gating transcription UI, never anything Gemini-related,
  so this was a mislabeled flag being fixed, not new behavior.

Changed files: `config.py`, `ai.py`, `app.py`, `templates/notes.html`.

## 2026-09-04 (note delete: shake + explode animation)

Added a delete animation for notes: instead of a card just vanishing on
the page reload, it now runs a two-phase effect before the real delete
submits, then the page's existing "Deleting…" loading overlay shows
right after, unchanged throughout every iteration below.

- Phase 1 ("distress", 700ms): the card shakes and its border/glow
  flashes `--danger` red — the shake starts slow and gets faster
  (keyframe stops bunch up toward the end so it reads as accelerating
  within the fixed duration), ending in a slightly compressed "wind-up"
  pose right before the burst.
- Phase 2 ("explode", 480ms): a fast burst — radial flash, ~30
  accent-colored particles sprayed outward all at once, card scales up
  and blurs to nothing — and that's it, no lingering fade afterward.

Iterated a couple of times on feedback: first pass was a single 650ms
dissolve + particle fade that read as too quick to register; second
pass added a slower two-phase distress+dissolve at ~1.7s total; this
final pass replaced the slow dissolve with a quick genuine explosion and
made the shake itself accelerate rather than just grow in amplitude.

Hooked into the existing shared confirm-modal in `app.js` (the one every
delete button site-wide already uses) rather than adding a separate
confirm flow, so it only fires for note deletes — single card or a bulk
selection — and every other delete on the site (habits, budgets, photos,
users, etc.) still submits immediately, unchanged. Respects
`prefers-reduced-motion` (skips straight to a quick plain fade, no
shake/flash/particles). Colors use the existing `--tab-color`/`--accent`/
`--danger` variables so it follows whatever theme is active, matching
the HUD dematerialize feel already used by the scan-line/corner-bracket
treatment on `.card`.

Changed files: `static/style.css`, `static/app.js`.

**Follow-up same day:** after the explosion finished, the site's generic
full-page "Deleting…" overlay was still popping up and sitting through
the network round-trip — redundant once the card had already visually
finished disappearing. First attempt fixed this by setting
`form.dataset.noLoading` at runtime right before the real submit fired,
but that didn't take effect for HP (likely a caching/deploy timing
issue, or just needed a harder guarantee) — so replaced it with a static
`data-no-loading` attribute directly on the `note-delete-form` and
`notes-bulk-form` markup in `templates/notes.html`. This is unconditional:
the generic overlay is off for these two forms no matter what (animation
played, reduced-motion, whatever), so there's nothing relying on timing
anymore. Removed the now-redundant runtime toggle from `app.js`.
Changed files: `templates/notes.html`, `static/app.js`.

## 2026-09-06 (20-point site audit)

Ran the whole site against a 20-point launch checklist (horizontal
scroll, placeholder text, dead nav, broken links, mobile menu, favicon,
titles/meta descriptions, footer links, 404 page, dynamic copyright,
image compression, broken buttons, success/error messaging, mobile
overflow, clickable logo/phone/email, general mobile pass). Most items
were already solid (mobile menu, favicon, footer links, dynamic
copyright year, mailto emails — no phone numbers exist). Real fixes:

**Horizontal scroll / mobile overflow.** Root cause: wide tables (up to
8 columns) on `budget.html`, `health.html`, `reminders.html`,
`nutrition_meal.html` had no scroll container, and the admin table
partials (`_admin_users_table.html`, `_admin_audit_log_table.html`)
already wrapped their tables in a `table-scroll` div but the matching
CSS class was never defined — it silently did nothing. Defined
`.table-scroll { overflow-x: auto; }` in `style.css` (fixes the admin
tables for free) and wrapped every other table in it. Added a global
`overflow-x:hidden` safety net on `html, body` too.

**Custom 404 page.** Was falling through to Flask's bare default page.
Added `templates/404.html` (matches the auth-page visual style) and
`@app.errorhandler(404)` in `app.py` — HTML for browsers, JSON for
`/api/*` callers.

**Meta descriptions.** Only `home.html` had one. Added a default in
`base.html`/`admin_base.html` plus specific descriptions on 17 app
pages and all 6 standalone auth pages; added `noindex` alongside since
these are private logged-in pages.

**Clickable logo on auth pages.** `login.html`, `register.html`,
`forgot_password.html`, `reset_password.html`, `login_2fa.html`,
`admin_verify.html` had the LIFEHUB brand as a plain non-clickable
`<div>` — now all link to `home`.

**Mobile touch targets.** Icon buttons (`.btn-icon`, delete/pause/etc.)
were ~24×24px. Added a `max-width:700px` pass bumping them toward
40px, plus larger table-cell and button padding at that breakpoint.

**Silent form-validation failures (the main find).** Six POST handlers
used `request.form.get(..., type=float)`, which returns `None` on
non-numeric input — and the code just silently skipped the insert with
*no flash message at all* when that happened: `add_transaction`,
`add_weight`, `add_recurring_transaction`, `add_savings_goal`,
`contribute_savings_goal`, `withdraw_savings_goal`, plus `log_food` /
`add_custom_food` on a blank name. All eight now flash a clear error
("Enter a valid, non-zero amount...", etc.) instead of doing nothing.
Verified with real POST requests via the Flask test client.

**False "Saved" on autosave failure.** The habit-reminder autosave in
`app.js` called `.then(showSaved)` directly on the fetch promise, which
resolves even on HTTP error responses — so a failed save still showed
"Saved." Now checks `response.ok` and shows a red "Could not save — try
again" indicator (new `.save-indicator-error` class in `style.css`) on
failure or network error.

**Image compression.** `static/images/og-image.png` losslessly
quantized 71KB → 31KB, visually identical (only used as the OG/Twitter
share-card image, not rendered on-page).

Verified everything by running the app under a real Flask test client:
registered a user, hit every major page (200s across the board), added
a transaction/weight entry through both the valid and invalid paths,
confirmed the 404 handler on both HTML and `/api/*` routes, and
confirmed logout correctly re-gates `/dashboard`. All templates compile
under the app's real Jinja env; `app.py` and `static/app.js` both parse
clean.

Changed files: `app.py`, `static/app.js`, `static/style.css`,
`static/images/og-image.png`, `templates/404.html` (new),
`templates/base.html`, `templates/admin_base.html`,
`templates/admin_verify.html`, `templates/login.html`,
`templates/register.html`, `templates/forgot_password.html`,
`templates/reset_password.html`, `templates/login_2fa.html`,
`templates/dashboard.html`, `templates/budget.html`,
`templates/health.html`, `templates/nutrition.html`,
`templates/nutrition_meal.html`, `templates/habits.html`,
`templates/reminders.html`, `templates/calendar.html`,
`templates/notes.html`, `templates/vault.html`,
`templates/passwords.html`, `templates/profile.html`,
`templates/settings.html`, `templates/notifications.html`,
`templates/totp_setup.html`, `templates/ai_chat.html`,
`templates/ai_quick_add.html`, `templates/shared_preview.html`.

## 2026-09-06 (note delete: closed the animation-to-reload gap)

HP noticed the note delete shake+explode animation finishes but the page
then waits a visible few extra seconds before actually reloading. Root
cause: the real form submission only fired *after* the whole ~1.2s
animation finished (`playNoteDeleteAnimation(form, () =>
form.requestSubmit())`), so the total wait was animation time **plus**
the full server round-trip stacked on top, with nothing shown on screen
during that second wait (the loading overlay is intentionally off for
these forms).

Fixed by firing the real delete over `fetch()` in parallel with the
animation instead of after it (`Promise.all([fetch(...), animationDone])`
→ `location.reload()`), so the two overlap — the reload lands right as
the animation finishes instead of stacking on top of it. Single-note
delete has no server flash to worry about; bulk delete's "Deleted N
notes." flash would otherwise be silently lost (fetch follows the
redirect and consumes it on a response we never display) — added a
small `sessionStorage` stash-and-replay so that message still shows up
after the reload. Verified server-side behavior is unaffected by
simulating the exact fetch a browser would send (multipart POST) via
the Flask test client, for both single and bulk delete.

Changed files: `static/app.js`.

## 2026-09-06 (note delete: found the real delay — server-side, not animation timing)

The `app.js` overlap fix from earlier today didn't actually help — HP
still saw a big delay. Root cause was server-side, not client-side
sequencing: `delete_note()` and `bulk_delete_notes()` in `app.py` both
called `_delete_note_image_files()` / `_delete_note_voice_files()`
*synchronously, before returning the response*. When B2 is configured
(likely in production, since local uploads get wiped on redeploy — see
"Project basics" above), each attached photo/voice clip is a real
network call to Backblaze, done one at a time in a blocking loop —
easily several seconds for a note with a couple of attachments, dwarfing
the ~1.2s animation the earlier fix was overlapping against.

Fixed by moving the actual file cleanup onto a background daemon thread
in both routes (same established pattern as `_auto_categorize_transaction`
in the budget code) — the db rows are deleted synchronously as before
(so the note is genuinely gone immediately), but the response no longer
waits on file removal from storage. Verified by simulating a slow
(2s/file) delete: the HTTP response now returns in ~0ms instead of
blocking for the full simulated delay, the note disappears from the page
immediately, and the background cleanup still completes and actually
removes the files/db attachment rows shortly after.

Changed files: `app.py`.

## 2026-09-14

**In-app self-ping as an alternative to the external uptime pinger.** The
`/healthz` route (added 2026-08-xx) was built to be hit by an external
service like cron-job.org. Added a second option that needs no
third-party account: a new `self_ping()` job in `scheduler.py`, run every
10 minutes via the existing APScheduler instance, that makes an outbound
`requests.get()` to `config.APP_BASE_URL + "/healthz"`. That outbound
request round-trips back in as real incoming traffic to the same Render
service, which is what actually resets Render's 15-minute idle timer —
so this only does anything useful once `APP_BASE_URL` is set to the
live Render URL (it already needs to be, for password-reset email
links); no-ops quietly otherwise. `requests` was already a dependency,
so no new package needed.

Changed files: `scheduler.py`.

## 2026-09-15

**"Remember me" checkbox on login, and raised the default session length.**
HP reported that logging in via a link opened from a Telegram notification
never stuck — kept landing back on the login screen. The session cookie
was already set `permanent=True` on every login, just with a fairly short
7-day lifetime, and with no way to opt into something longer. Added a
"Remember me for 2 weeks" checkbox to `login.html`, checked by default;
`login()` now reads it and passes it through `_finish_login(user, remember)`,
which sets `session.permanent` accordingly — checked keeps the 14-day
cookie (`PERMANENT_SESSION_LIFETIME`, bumped from 7 to 14 days by default
in `config.py`; set `SESSION_LIFETIME_DAYS=30` on Render for a month
instead), unchecked falls back to a plain browser-session cookie that
clears when the browser fully closes. The 2FA pending-login step
(`login_2fa()`) now carries the choice through via
`session["pending_totp_remember"]` so it isn't lost mid-flow.

Flagged but not fixed: if HP is actually opening the link inside
Telegram's built-in in-app browser rather than Safari/Chrome, that
embedded browser may still drop cookies between visits regardless of the
cookie's expiry — a longer session won't help if that's the real cause.
Suggested testing with "Open in Browser" instead of tapping the link
directly, to isolate whether that's what's actually going on.

Changed files: `app.py`, `config.py`, `templates/login.html`.

## 2026-09-15 (later)

**"Nothing due soon" wasn't actually bound to any timeframe.** Dashboard's
Upcoming To-Dos query just grabbed the 5 active reminders with the
earliest `next_due`, with no date filter at all — so a to-do due 6 months
out would show up as "upcoming," and the empty state ("Nothing due soon")
would only ever appear if there were literally zero active reminders,
never based on how far away the nearest one actually was. Added a real
14-day window (`date(next_due) <= date(today, '+14 days')`, no lower
bound so overdue items still show — arguably more urgent than "soon") to
both `app.py`'s `dashboard()` and `api_dashboard.py`'s `/dashboard` route,
so they stay in sync. UI text unchanged — no specific day count shown in
the copy, same reasoning as the remember-me checkbox earlier today.

Changed files: `app.py`, `api_dashboard.py`.

## 2026-09-15 (later still)

**Real exercise/set-level workout logging for Gym sessions, with automatic
PR detection.** The old "Log a Session" form was one flat entry (type,
duration, notes) — fine for Football/Tennis/Running, but useless for
actually tracking strength progress (no per-exercise sets, weights, reps).
Added two new tables, `workout_exercises` and `workout_sets` (see their
schema comments in `db.py`), and a dedicated workout page: logging a
session with type "Gym" now redirects straight to `/health/session/<id>`
instead of back to `/health`, where exercises ("Bench Press") can be added
and each given its own sets (weight, reps, optional "drop set" flag).
Existing Gym rows in Session History link to the same page.

PRs aren't a stored/manually-toggled column — `db.get_workout_exercises()`
computes them on read by walking a user's entire history for an exercise
name (case-insensitive, ordered by the workout's calendar date) and
flagging any set that beat everything logged before it. So in the
motivating example (bench press: 100kg for set 1, 90kg for the next two),
only the 100kg set gets the 🏆 PR badge, automatically, and it stays
correct if a later session logs something heavier or an old heavier set
gets deleted — nothing to keep in sync.

Deleting a session, an exercise, or a single set all cascade correctly
(no reliance on `ON DELETE CASCADE`, same convention as the rest of the
schema — see `delete_session()`/`delete_workout_exercise()` in `app.py`).

Flagged, not done: `api_health.py` (the JSON API mirror used by the
Vercel frontend slice) was NOT updated with equivalent workout endpoints
— this only went into the server-rendered app. Worth doing later if the
separate frontend needs it.

Changed files: `app.py`, `db.py`, `templates/health.html`,
`templates/workout_session.html` (new), `static/style.css`.

## 2026-09-15 (continued)

**Closed the api_health.py gap flagged in the previous entry.** Added the
equivalent workout endpoints to the JSON API blueprint so it isn't
missing functionality the server-rendered app now has:
`GET /api/health/session/<id>` (session + exercises + sets, same
`db.get_workout_exercises()` PR computation as the HTML page),
`POST /api/health/session/<id>/exercises`,
`POST /api/health/exercise/<id>/sets`,
`POST /api/health/exercise/<id>/delete`, and
`POST /api/health/set/<id>/delete`. Also fixed `delete_session()` here to
cascade-delete workout_exercises/workout_sets first — it was still doing
the old single-table delete, which would have left orphaned workout rows
behind for any Gym session deleted through the API. Verified the whole
flow end-to-end with the Flask test client (bearer-token auth via
`api_auth._issue_token`): add session → add exercise → add three sets →
fetch back and confirm only the heaviest set is flagged PR → delete
session → confirm a follow-up fetch 404s.

Changed files: `api_health.py`.

## 2026-09-15 (workouts got their own section)

**HP's feedback:** the gym-logging flow was bad — the only way in was the
generic "Log a Session" form on the Health page (buried among weight
tracking, had to fill in date/type/duration before you even reached
exercise logging), and the workout page itself needed a UI pass.

Split gym workouts out into their own section entirely, separate from
Health:

- New `/workouts` page with a one-click **Start Workout** button (no form
  fields — creates today's session immediately and redirects straight into
  exercise/set logging; date/duration/notes get filled in afterwards
  instead of upfront) plus a "This month / Total logged" stat row and a
  history list (date, duration or "in progress", exercise/set counts, PR
  badges, delete).
- New `/health/session/<id>/update` route so date/duration/notes can be
  edited after the fact from the workout page itself.
- Health page: "Log a Session" → "Log Activity", "Gym" removed from the
  type dropdown (Football/Tennis/Running/Other only), a link over to
  Workouts added, and its session list/history now excludes gym rows
  (`health()` view filters `type != 'gym'`).
- `workout_session.html` redesigned: editable date/duration/notes bar at
  the top, cleaner exercise cards.
- Nav (`base.html`, both the topnav dropdown and the sidebar): added a
  "Workouts" link under the Health group.
- New CSS for the hero button, workout row list, and session header —
  reused existing tokens (`--accent`, `--success`, `--border`, `--radius`,
  etc.), no new colors introduced.

No DB migration — reuses the existing `sessions` / `workout_exercises` /
`workout_sets` tables as-is.

Flagged, not done: same gap as the 2026-09-15 API entry above but for
this feature — `api_health.py` has no equivalent for `/workouts` or
`/workouts/start`, so the Vercel frontend slice (if it grows a workouts
view) would need those added separately.

Changed files: `app.py`, `templates/workouts.html` (new),
`templates/workout_session.html`, `templates/health.html`,
`templates/base.html`, `static/style.css`.

## 2026-09-15 (workout page: two follow-up fixes)

HP caught two things right after the workouts-section change above:

1. The new date/duration/notes bar at the top of the workout page had no
   visual styling — just bare inputs floating on the page background,
   inconsistent with the card-based look everywhere else. Wrapped it in
   `.card` (same treatment as the "Add Exercise" box right below it).
2. Requested built-in exercise autocomplete: typing "be" into "Add
   Exercise" should already suggest "Bench Press", etc., without needing
   an exercise to have been logged before.

Added `common_exercises.py` — a curated static list (~80 entries across
chest/back/legs/shoulders/arms/core/olympic/cardio), same pattern as
`common_foods.py` for nutrition. Wired it into a `<datalist>` on the
exercise-name input via `workout_session()` in `app.py`. No search
endpoint needed — it's a plain HTML datalist, browser handles the
filtering client-side.

Verified end-to-end with the Flask test client: registered a user,
started a workout, confirmed the rendered page has the `.card` class on
the meta form and a `Bench Press` option in the datalist.

Changed files: `common_exercises.py` (new), `app.py`,
`templates/workout_session.html`, `static/style.css`.

## 2026-09-15 (workout page: exercise autocomplete redo)

HP didn't like the look of the native `<datalist>` dropdown from the
previous entry — it renders as a plain OS-styled popup that browsers
don't let you skin with CSS, so it looked completely out of place next
to the rest of the app's theme.

Replaced it with a custom-built dropdown, same idea as the nutrition
page's food search (`.search-result` in `style.css`) but styled as a
floating list anchored under the input instead of an inline block:

- Removed the `<datalist>`/`list=` attribute entirely.
- The exercise-name field is now wrapped in `.autocomplete-wrap`, with a
  `.autocomplete-list` div (new CSS, matches `.card`'s
  background/border/radius/shadow) absolutely positioned under it.
- The exercise list itself is embedded once as JSON
  (`<script type="application/json">`, filled from the same
  `common_exercises.COMMON_EXERCISES`) and filtered client-side in JS on
  every keystroke — substring match, top 8 shown, arrow keys to navigate,
  Enter/click to select, Escape or blur to dismiss. No new backend
  endpoint needed since the list is static and small.

Verified end-to-end with the Flask test client: no `<datalist>` tag left
in the rendered page, the new suggestion div and embedded JSON (with
"Bench Press" in it) are both present.

Changed files: `templates/workout_session.html`, `static/style.css`.

## 2026-09-15 (workout page: meta-form inputs had no depth)

Still on the date/duration/notes bar — HP still didn't like it after the
card-wrapping fix; asked what specifically and got "fields look too
plain/flat". They were using the same thin-single-border input style as
every other form in the app, which reads fine spread across a page but
looked bare packed into this compact toolbar-style row.

Scoped the fix to just this form (didn't touch the global `.inline-form
input` style used everywhere else, to avoid changing the look of every
other form in the app on a one-off complaint):

- Inputs now sit on `var(--bg)` (a notch darker than the card behind them)
  with an inset shadow instead of a flat border, so they read as recessed
  fields rather than plain boxes.
- Focus state gets a glow ring in the page's accent color, consistent
  with how buttons already glow on hover elsewhere.
- Save button changed from the outlined `.secondary` style to the same
  filled amber primary style as every other "Add"/"Save" button in the
  app — it was the odd one out before.
- Added 📅/⏱️/📝 icons to the Date/Duration/Notes labels for a bit more
  visual distinction between the three fields.

Changed files: `templates/workout_session.html`, `static/style.css`.

## 2026-09-16 (three more workout-page fixes)

Three separate issues from HP, one real bug in the mix:

1. **Start Workout button "too dim"** — light theme's `--primary` (`#B8781E`,
   a muted brown-amber) read as flat/low-contrast against the near-white
   hero card. Didn't touch the global `--primary` token (used by every
   button in the app); instead gave just `.workout-start-btn` a lighter
   gradient plus a colored glow shadow so it reads as a hero CTA rather
   than a regular action button.
2. **Exercise-name dropdown invisible (actual bug)** — `.card` sets
   `overflow: hidden` (needed for its corner-bracket/scan-line decoration),
   which was silently clipping the absolutely-positioned
   `.autocomplete-list` from the previous autocomplete rework since it's
   nested inside `.add-exercise-card`. The suggestions were rendering,
   just invisible. Added `overflow: visible` scoped to
   `.add-exercise-card` only.
3. **Recent Workouts "too many logs and boring"** — replaced the
   repeated full-width card-per-workout list with: (a) a new "Weekly
   Activity" bar chart (10 weeks, workout count per week, current week
   highlighted in the primary color) for an at-a-glance trend instead of
   scrolling text, and (b) a compact table (same `.table`/`.table-scroll`
   pattern as Health's activity history) for the actual row-by-row list,
   replacing the boxy repeated cards. `workouts_page()` in `app.py` now
   also buckets the fetched sessions into ISO weeks (Monday-start,
   last 10 weeks) and passes `week_buckets`/`max_week_count` to the
   template.

Verified end-to-end (Flask test client): a session created this week
lands in the correct (rightmost/"current") weekly bucket with count 1,
the new table markup renders instead of the old card-row markup, and the
`overflow: visible` rule is present in the shipped CSS.

Changed files: `app.py`, `templates/workouts.html`, `static/style.css`.

## 2026-09-16 (Weekly Activity: rebuilt as a navigable Sun-Sat view; two more fixes)

1. **Past sessions with nothing logged shouldn't say "in progress"** — that
   label only makes sense for something ongoing. Recent Workouts' status
   column now checks the session date against today: a past date with 0
   exercises shows "No session" (muted text, not a chip); a past date
   *with* exercises but no duration recorded shows "Logged" instead
   (still real data, just don't call finished-and-in-the-past workouts
   "in progress"); only today-or-later with no duration still shows the
   "in progress" chip.
2. **Start Workout button still read dark** — the previous fix lightened
   the existing `--primary` gradient, but light theme's `--primary` is a
   muted brown to begin with, so "lighter than muted" was still muted.
   This time gave the button fixed, theme-independent bright
   orange/gold hex stops (`#FFCB80` → `#FF9A3D`) instead of deriving from
   `--primary` at all, so it doesn't inherit either theme's dimness.
3. **Weekly Activity redone per HP's spec** — was a 10-week overview bar
   chart; now it's a single Sun-Sat week (7 day-bars, current day
   highlighted) with ← / → navigation to page through past weeks via
   `?week_offset=` (0 = this week, more negative = further back; can't
   page into the future). `workouts_page()` now queries `sessions`
   directly by date range for the selected week (not reused from the
   30-row list above it, since paging back can exceed that cap) and
   passes `day_buckets` / `max_day_count` / `week_label` / `week_offset`.
   Extended `button.btn-icon`'s CSS to also match `a.btn-icon` so the
   prev/next controls (plain links, not forms/buttons) pick up the same
   hover styling as the delete icons elsewhere.

Verified end-to-end (Flask test client, server clock 2026-09-16 which is
a Wednesday): current week resolves to Sep 13–19 with the day-of-week
column order Sun/Mon/Tue/Wed/Thu/Fri/Sat and today's workout landing in
the Wednesday bar; `?week_offset=-1` resolves to Sep 6–12 with a working
"next" link back to the current week; a manually-inserted past session
with 0 exercises renders "No session".

Changed files: `app.py`, `templates/workouts.html`, `static/style.css`.

## 2026-09-16 (week toggle redesign + actually decluttering the log)

1. **Week prev/next toggle UI** — was plain arrow glyphs and a mono-font
   label sitting bare on the page. Rebuilt as a pill-shaped segmented
   control (`.week-nav`): rounded container, circular hover targets for
   ‹ / ›, bold centered label. Extended `button.btn-icon`'s hover styling
   to also match `a.btn-icon` in an earlier pass, but switched this
   control to its own dedicated `.week-nav-btn` class instead, since it
   needed a filled pill container the generic icon-button style doesn't
   have.
2. **Recent Workouts "still too messy" — actually fixed the underlying
   cause this time**, per the standing offer from two sessions ago:
   `workouts_page()` now splits fetched sessions into real ones (shown)
   and abandoned ones (past date, no exercises ever added, no duration
   recorded — i.e. a "Start Workout" click nobody followed through on),
   which are filtered out of the main table entirely rather than
   rendered as "No session" rows. A small note below the table shows the
   hidden count with a "Clear them" button
   (`/workouts/clear-empty`, new route) that bulk-deletes exactly that
   set — re-checks each candidate still has zero exercises at delete
   time (not just at page-render time) before removing it, so a real
   workout can never be swept up by this even if the counts are stale.
   Today's fresh empty session (the one you just started) is exempted
   from "abandoned" — it's expected to be empty until you add exercises.

Verified end-to-end (Flask test client): a real past workout (with an
exercise) stays visible; two manually-inserted empty past sessions are
excluded from the table and correctly counted in the "2 abandoned
sessions hidden" note; posting to `/workouts/clear-empty` deletes both
and leaves the real session untouched (1 session remaining in the DB
afterward), and the note disappears once there's nothing left to clear.

Changed files: `app.py`, `templates/workouts.html`, `static/style.css`.

## 2026-09-16 (week nav: third attempt, went with a full-width bar this time)

HP still didn't like the pill-style prev/next control from the last
entry. Asked what specifically twice — got "the weekly switch the
previous and next" and then "dont like the UI" both times without a
more specific direction, so rather than keep guessing at small variations
of the same small-pill-in-the-corner idea, rebuilt it as a different,
more conventional pattern: a full-width date-range navigator (the same
shape as a calendar app's month switcher) —

- `.week-nav-bar` spans the card width, sitting on the same recessed
  inset-shadow treatment as the workout meta-form inputs from earlier
  (`var(--bg)` + inset shadow, for visual consistency across the two
  toolbars on the workouts pages).
- Labeled, bordered "‹ Prev Week" / "Next Week ›" buttons on each edge
  (text labels, not bare glyphs) — the date range is centered and large
  between them.
- Added a "Jump to today" link under the date range, shown only when
  you've paged away from the current week, so getting back doesn't mean
  clicking "Next Week" repeatedly.
- Added a matching mobile rule (700px breakpoint, same one the calendar
  page's toolbar already uses) that collapses the edge buttons to
  icon-only via a `data-icon` attribute + `::before`, so the labels don't
  overflow on a phone-width screen.

Removed the old `.week-nav`/`.week-nav-btn` pill CSS, replaced by the
above.

Verified end-to-end: current week (offset 0) shows "Prev Week" enabled,
"Next Week" disabled, and no "Jump to today" link; a past week
(`?week_offset=-1`) shows both edge buttons enabled plus the "Jump to
today" link.

Changed files: `templates/workouts.html`, `static/style.css`.

## 2026-09-16 (week nav: hover underline + color)

Two small things on the new "Prev Week"/"Next Week" edge buttons:

- The underline on hover was a real bug, not intentional styling — a
  global `a:hover { text-decoration: underline; }` rule (meant for plain
  inline text links) was bleeding through onto these button-styled
  anchors since nothing had overridden it locally. Added explicit
  `text-decoration: none` on both the base and `:hover` state.
- The hover color was `var(--tab-color)`, which defaults to the app's
  cyan accent on this page (no `page-workouts_page` override exists in
  the `--tab-color` rules, so it falls through to root default). Swapped
  it to `var(--primary)` (the amber already used for the Start Workout
  button and PR badges) so the hover state matches the rest of this
  page's palette instead of clashing with an unrelated cyan.

Changed files: `static/style.css`.

## 2026-09-16 (week nav: "Jump to today" too bright/underlined)

Same class of fix as the Prev/Next buttons just before this — "Jump to
today" had a permanent underline and used the bright cyan `--tab-color`.
Switched it to muted gray by default (underline only appears on hover,
color shifts to the page's amber on hover too), so it reads as a quiet
secondary action instead of shouting for attention.

Changed files: `static/style.css`.

## 2026-09-16 (Recent Workouts: day names for this week)

HP asked for the Date column to show the day name instead of the raw
ISO date when a row falls within the current week. `workouts_page()`
now computes the actual current Sun-Sat week (separately from whatever
week the chart above might be paged to — those are independent) and, for
each session in that range, sets `display_date` to "Today" for today's
own row or the full weekday name (e.g. "Wednesday") otherwise; anything
outside the current week keeps the plain `YYYY-MM-DD` as before. The
link still points at the same session either way, and the raw date is
kept as a hover tooltip (`title="..."`) so it's still available at a
glance.

Verified with three seeded sessions (this week's Wednesday, this week's
Tuesday, and one from July): the two this-week rows rendered as
"Wednesday"/"Tuesday", the July one stayed as its ISO date.

Changed files: `app.py`, `templates/workouts.html`.

## 2026-09-20 (Weekly Activity: instant client-side week paging)

HP reported jumping between weeks was slow — Prev/Next were plain links,
so every click was a full server round trip (page reload, DB query,
whatever Render's free-tier cold-start adds on top).

Fixed by loading the data once and doing the paging in JS:

- `workouts_page()` now runs one grouped, all-time query for this user's
  gym-session dates (`GROUP BY date` — one row per distinct workout date,
  so the result stays small even after years of use) instead of a
  per-week-ranged query, and embeds the result as
  `daily_counts` → a `<script type="application/json">` block in the
  page.
- New JS in `workouts.html` reproduces the same Sun-Sat week math as the
  Python side (`today.getDay()` for the week's Sunday, mirroring the
  `(weekday()+1)%7` used server-side) and re-renders the 7 day-columns,
  the date-range label, and the Prev/Next/"Jump to today" button states
  directly from the embedded data on click — no network request.
- Prev/Next/"Jump to today" are still real `<a href="?week_offset=...">`
  links under the hood (JS calls `preventDefault()` and updates their
  `href` after each render), so a hard refresh, a shared link, or a
  no-JS browser all still work exactly as before — this is additive, not
  a replacement for the server route.

Sanity-checked the JS date math in isolation (Node, not a browser, since
there's no headless browser available here) against the same fixture
dates used in earlier Python tests — offsets 0 / -1 / -3 from a
2026-09-16 "today" produced the identical week boundaries and weekday
labels as the Python route already produces.

Changed files: `app.py`, `templates/workouts.html`.

## 2026-09-20 (Calendar: instant month switching, AJAX fragment not full JS port)

Same complaint as the workouts weekly chart — switching months meant a
full page reload. Different fix here though: the calendar pulls from
five sources (reminders, todos, documents with expiry, notes, and shared
dates with their own recurrence rules — weekly/monthly/yearly, computed
by `_note_occurrences_in_range`, all in the user's timezone via
`scheduler`). Reimplementing that in JS the way the workouts chart's
date-count dict was preloaded would mean duplicating real business logic
(risky) client-side — the workouts case was a simple aggregate,
this one determines what's actually shown to the user across several
tables.

Went with an AJAX partial-render instead: `calendar_view()`'s month-
computation logic (previously all in the route) is now a helper
`_build_calendar_month_context()` that both the normal request and a new
AJAX path share. A new template `_calendar_grid.html` holds the toolbar +
weekday header + day grid + legend — `calendar.html` renders it via
`{% include %}` for a normal page load, and `calendar_view()` renders
*just* that partial (no base.html layout) when the request carries
`X-Requested-With: XMLHttpRequest`. Same computation, same template
either way — no duplicated logic, no drift risk between the two paths.

`calendar.html`'s JS: Prev/Next/Today links now get intercepted, fetched
with that header, and swapped into `#calendarBody`'s innerHTML instead of
navigating; `history.pushState`/`popstate` keep the URL and back button
working. The existing day-modal and add-note-modal listeners were
previously delegated from `.calendar-days` (which gets replaced on every
swap, so those listeners would've gone stale after the first month
change) — moved them to delegate from `#calendarCard`, which is never
replaced, so they keep working across any number of swaps. Falls back to
a real navigation if the fetch fails for any reason.

Verified end-to-end: a normal request for a month returns the full page
(has `<html>`, nav chrome, `#calendarBody`); the same month requested
with the AJAX header returns only the fragment (no `<html>`, no nav
chrome) at roughly 40% the byte size, with identical event data in both
(a seeded yearly-recurring note landed correctly in both responses).

Changed files: `app.py`, `templates/calendar.html`,
`templates/_calendar_grid.html` (new).

## 2026-09-21 (voice input for the AI assistant popup)

HP wanted the record-and-transcribe experience already working in Notes
available for the AI section too — the floating assistant popup
(`#ai-fab`/`#ai-popup` in base.html, Ask + Quick Add tabs), not the old
standalone `/ai/chat` and `/ai/quick-add` pages, since the popup is
what's actually used site-wide (it replaced those pages as the primary
surface).

This isn't the same component as Notes' recorder reused as-is — Notes'
version records → previews → lets you either transcribe it or keep the
raw clip attached to the note. Here there's nothing to keep; press the
mic, speak, press again to stop, and the clip is transcribed straight
into whichever tab's textarea. So it's a smaller, purpose-built version
of the same record/upload flow (new `initMicToText()` in app.js) rather
than a literal reuse of Notes' `initVoiceRecorder()`.

Backend: extracted the validation+transcribe logic that
`/api/notes/transcribe` already had into a shared `_handle_transcribe_upload()`,
and added `/api/ai/transcribe` calling the same helper — one
implementation behind both routes instead of two that could drift.
Renamed `NOTE_VOICE_EXT` → `VOICE_AUDIO_EXT` since it's no longer
notes-only. Both routes still use the same Groq Whisper transcription
(`ai.transcribe_audio()`) Notes already relies on.

Frontend: a 🎤 button was added to both `.ai-input-row` forms in
base.html (next to the existing Send button — the row's flex layout
already handled a third circular icon button with no changes needed), a
small status line above the row for "Listening…"/"Transcribing…"/error
text, and CSS reusing the existing `voice-record-pulse` animation Notes'
mic button already had for the recording state.

Verified end-to-end: `/api/ai/transcribe` requires login (anonymous
request redirects rather than transcribing), rejects a missing file and
an unsupported extension the same way `/api/notes/transcribe` does, and
returns the mocked transcription text on a valid request — confirming
the shared helper didn't change `/api/notes/transcribe`'s existing
behavior. Also confirmed the mic buttons/status elements render in the
popup markup on a normal page load once AI is configured.

Not done (flagged, not requested): the two standalone fallback pages
`/ai/chat` and `/ai/quick-add` (`ai_chat.html`, `ai_quick_add.html`)
don't have mic input — only the popup does, since that's the surface
actually in use. Say the word if those should get it too.

Changed files: `app.py`, `templates/base.html`, `static/app.js`,
`static/style.css`.

## 2026-09-21 (AI chat provider switch: Gemini or Grok)

Follow-up to the voice-input entry just above — HP found Quick Add slow
on Gemini and wanted to try xAI's Grok instead (confirmed it was Grok,
the xAI chatbot, not Groq the transcription host already in use — easy
to mix up, same sound).

Added a provider switch rather than replacing Gemini outright, since
losing Gemini's free tier is a real trade-off worth being able to back
out of:

- `config.AI_CHAT_PROVIDER` ("gemini", the default, or "grok") — one
  switch governs Ask, Quick Add, and auto-categorize together; no
  per-feature mixing.
- `config.XAI_API_KEY` / `config.XAI_MODEL` (default `grok-4-fast`, xAI's
  current cost/speed-optimized model) alongside the existing Gemini
  settings.
- `ai.py`: the old `_call()` (Gemini-specific) is now `_call_gemini()`,
  and a new `_call_grok()` does the same (system_prompt, user_prompt,
  want_json, temperature) → (result, error) job against xAI's
  OpenAI-compatible `/v1/chat/completions` endpoint. `_call()` is now a
  thin dispatcher that picks one of the two based on
  `AI_CHAT_PROVIDER` — `ask()`, `parse_quick_add()`, and
  `suggest_category()` didn't need to change at all, since they only
  ever called `_call()`. `available()` now checks whichever provider's
  key is actually relevant instead of always checking Gemini's.
- Voice transcription is untouched — still always Groq/Whisper,
  independent of this switch.

Verified end-to-end: `_call()` dispatches to `_call_gemini`/`_call_grok`
correctly for each provider setting; `available()` correctly reflects
whichever provider is selected and its key state (e.g. Grok selected
with no XAI key → unavailable, even with a Gemini key present); a
mocked Grok response round-trips correctly in both plain-text and
JSON-mode; and all three real callers (`ask`, `parse_quick_add`,
`suggest_category`) route through to Grok with their existing
temperature/want_json settings intact when the switch is flipped.

Changed files: `config.py`, `ai.py`.

## 2026-09-21 (AI chat provider: went with Groq instead of Grok)

Follow-up to the entry just above — flagged that Grok (xAI) has no free
tier at all, unlike what "we can change the API" made it sound like.
Real numbers: grok-4-fast is $0.20/$0.50 per million input/output
tokens, so actual cost for this app's usage would be trivial (well under
$1/month), but it's still a new paid account from request one, and
xAI's $150/mo free-credit program requires opting into data-sharing —
not worth it for an app holding budget/health data over a few dollars.

Pointed out a free alternative that needed no new account: Groq (the
inference host already providing voice transcription) also hosts chat
models like Llama, has an actual rate-limited free tier rather than
trial credit, and its whole selling point is speed. HP picked this over
paying for Grok.

Added `AI_CHAT_PROVIDER=groq` as a third option alongside `gemini` and
`grok`:
- `config.py`: new `GROQ_CHAT_MODEL` (default `llama-3.3-70b-versatile`)
  alongside the existing `GROQ_API_KEY`/`GROQ_STT_MODEL` — one Groq
  account, two independent uses (Whisper for transcription, Llama for
  chat), same key.
- `ai.py`: new `_call_groq()`, same (result, error) contract and
  OpenAI-compatible request shape as `_call_grok()` from the entry
  above, just a different base URL/model and reusing `GROQ_API_KEY`.
  `_call()`'s dispatcher now branches three ways; `available()` checks
  whichever provider's key is actually relevant. `ask()`,
  `parse_quick_add()`, and `suggest_category()` needed no changes again,
  same as when Grok was added — they only ever call `_call()`.

Verified end-to-end: dispatch routes to `_call_groq` only when selected;
`available()` correctly reflects Groq's key state; a mocked Groq chat
response round-trips in both plain-text and JSON mode with the right
URL/model/auth header; `transcription_available()` stays `True`
regardless of which chat provider is selected, confirming the
transcription path is genuinely independent of this switch; and all
three real callers route through to Groq correctly.

Changed files: `config.py`, `ai.py`.

## 2026-10-21

**Removed the in-app self-ping.** The `self_ping()` job added on 2026-09-14
(outbound `requests.get()` to `APP_BASE_URL/healthz` every 10 minutes, to
keep Render's free tier awake) is gone from `scheduler.py`, along with its
`sched.add_job(...)` registration and the now-unused `import requests`.
The public `/healthz` route in `app.py` stays, so an external uptime
pinger can still be pointed at it if wanted. Side effect to remember: with
nothing keeping the service awake, Render's free tier spins it down after
15 minutes without incoming traffic, so the first visit after a quiet
spell takes 30-60 seconds, and scheduled Telegram reminders/nudges only run
while the service is awake.

Changed files: `scheduler.py`, `CHAT_HISTORY.md`.

**Vercel copy for the portfolio link.** Added a second host on Vercel,
used only as the public link from the portfolio (Render stays the real,
scheduled host). `app.py` no longer starts the APScheduler thread when the
`VERCEL` env var is set, since Vercel functions are short-lived and could
never run reminders anyway; on Render and locally nothing changes. Added
`.python-version` (3.12). Vercel needs `FLASK_SECRET_KEY` and
`DATA_DIR=/tmp` set as project env vars (its disk is read-only except
`/tmp`, so data on that copy resets on cold starts). It uses its own empty
database and secret key, never the Render/Turso ones.

Changed files: `app.py`, `.python-version`, `CHAT_HISTORY.md`.

## 2026-11-30

**Bucket List page under Tasks.** New `/bucket-list` page (Tasks menu, after
Calendar): add items with a title, a section (Fitness, Travel, Adventure,
Career, Learning, Money, Creative, Family & Friends, Other), and optional
target date and notes. Items are grouped by section with a done/total count
and progress bar per section plus an overall bar; ticking an item uses the
same instant checkbox behaviour as To Do and Habits. New `bucket_list`
table (created on startup, no manual migration), added to the account
delete/orphan-claim list, the JSON export, and the admin content counts.
(The fixed section list was replaced the same day by user-managed sections — see below.)

Changed files: `db.py`, `app.py`, `templates/base.html`,
`templates/bucket_list.html` (new), `static/style.css`, `README.md`,
`CHAT_HISTORY.md`.

**Bucket List sections are now user-managed (＋/−).** Sections moved out of
a hard-coded list into a per-user `bucket_categories` table. The first visit
seeds the nine starter sections (`db.DEFAULT_BUCKET_CATEGORIES`), flagged
with a settings key so removing them all doesn't bring them back. "＋ Add a
section" (name + optional emoji, case-insensitive duplicate check, max 30)
creates one; the − on a section card removes it *and its items* after a
confirm that states how many. Empty sections now show (so they can be
removed), and the New Item form's section list is the user's own. The new
table is in account deletion, the JSON export and the orphan-claim list.

Changed files: `db.py`, `app.py`, `templates/bucket_list.html`,
`static/style.css`, `README.md`, `CHAT_HISTORY.md`.

## 2026-12-13 — Vercel hosting + landing page UI pass

**Vercel deployment.** LifeHub (`zementaye/lifehub`, `main`) is deployed on
Vercel (project `lifehub`, production domain `lifehub-drab.vercel.app`) and
now shares the same Turso database as Render via the env vars set in the
Vercel project. Known limits on Vercel: the APScheduler reminder/Telegram
job doesn't run (serverless), so Render still sends reminders until a Vercel
cron route replaces it; uploads go to Backblaze B2.

**Landing page UI pass** (`templates/home.html` only). The dashboard preview
moved directly under the hero (it was fourth); emoji in the feature cards and
floating hero toys replaced by one consistent inline-SVG icon set (coloured
per card via `--tab-color`); hero calmed down by removing the starfield and
cutting the draggable toys from six to four; blob layer now fades out at the
hero's bottom edge and the hero's bottom padding was reduced; feature grid now
has a lead row of three wider cards (Habits, Nutrition, Budget) over a row of
four (Notes, To Do, Health, Vault), collapsing to 2 and 1 columns on small
screens. No new colours — all existing CSS variables.

Changed files: `templates/home.html`, `CHAT_HISTORY.md`.

**Mobile menu button fix** (`static/style.css`). Running the logged-in app
locally showed the hamburger button on phones was an empty circle: the global
`button` padding left the 34px circle too little room, so the three bars
collapsed to 0px tall — and that button is the only way to open the mobile
nav. Added `padding: 0` and `flex-shrink: 0` on the bars; verified the bars
render (2px each) and the drawer opens with every section listed.

Changed files: `static/style.css`, `CHAT_HISTORY.md`.

**Checklist and savings-goal layout fixes** (`static/style.css` only), found by
loading the app locally with seeded test data:
- Completed rows on Habits, To Do and Bucket List struck through the whole
  row (streak badge, reminder dropdown, delete icon) because `line-through`
  sat on the `<li>`. It now applies to the title only.
- On phones the habit reminder dropdowns squeezed the title into a sliver
  and overlapped it in the Weekly group. Below 600px they now drop to their
  own line under the title.
- The "Withdraw" button on a savings goal card was clipped to "WITHDRA"
  (global `button` overflow rule + flex shrink); it now keeps its width.

Changed files: `static/style.css`, `CHAT_HISTORY.md`.

**Small UI polish:** (1) Budget's Monthly card now has a "Where it went"
breakdown — top four spending categories with share of the month's expenses,
plus a "No category" row when needed (reuses `category_spend`, no new queries;
hidden when the month has no expenses). (2) The mobile menu's Notifications
item no longer sits indented from its siblings (it was a flex child with its
own gap; now the same emoji + text shape as the others). (3) The landing page
preview shows ETB amounts instead of `$`, matching the app's default currency.

Changed files: `templates/budget.html`, `templates/base.html`,
`templates/home.html`, `static/style.css`, `CHAT_HISTORY.md`.

**Theme / palette audit.** Ran an automated contrast check (axe-core) across
light + dark and all six palettes (amber, ocean, sunset, forest, grape, mono)
on the landing page, login, dashboard, habits, budget, to-do, health,
nutrition, notes and settings, and compared the habits page across all 12
combinations side by side. Only one issue: the green "Healthy" tag in the
landing page preview was 3.7:1 (needs 4.5:1 at that size) — darkened in
`templates/home.html`. Noted but left alone: the landing page is always
light regardless of the saved theme (it hard-codes `data-theme="light"`);
the big date number on the dashboard's Next Up card uses `--rivet`, which is
dim in dark mode (3.9:1, passes for large text but looks muted).

Changed files: `templates/home.html`, `CHAT_HISTORY.md`.


## 2026-12-14 — Landing page follows saved theme
- Landing page now applies the theme/palette saved in localStorage (first-time visitors still get light/amber). Checked dark + 3 palettes at desktop and phone width: no contrast violations.

## 2026-12-14 — Review of Workouts, Vault, Passwords, Calendar, Profile, Settings
- Bug: the CSP blocked blob: previews, so picking a file in the Vault showed no image preview (same for Notes photo/voice previews). Added blob: to img-src and a media-src rule.
- Passwords and Settings form inputs now fill the card width on phones.
- No overflow or JS errors on the six pages at 1280px and 390px. Workouts table scrolls sideways on phones (delete column offscreen) — left as is.

## 2026-12-14 — Workouts phone table, workout session and AI popup checks
- Recent Workouts table now fits on phones (delete button visible, no sideways scroll).
- AI popup welcome messages no longer start with a stray indent (template whitespace was preserved by pre-wrap).
- Checked: logging sets and adding exercises, AI popup open/close/tab switch/error message (AI calls fail in the sandbox, so replies were not tested), desktop and phone.

## 2026-12-14 — Reminder job on Vercel
- Added GET /api/cron/tick (Bearer CRON_SECRET) that runs the scheduler tick in catch-up mode, so a once-a-day call still fires reminders/digest after their configured hour. vercel.json schedules it daily at 05:00 UTC (08:00 Addis). Per-habit hourly reminders need a ~15-min external pinger (Vercel free cron is daily only). Jobs dedupe per day in the DB, so Render can keep running alongside.

## 2026-12-24 — Full redesign and new features
- New interface on every page, including sign-in, landing and admin. The rules behind it are in `DESIGN.md`. All existing routes and forms are kept. No new tables, no new Python packages.
- New: quick capture without AI (with undo), Ctrl+K search, Week in review, editable habit history, "Done" on dated to-dos, money left per day, password generator, Ethiopian dates (Settings), installable app with an offline page.
- Bugs fixed: the CSP was blocking nine inline handlers (budget month/year pickers, nutrition date, custom food picker, conditional fields on habits and budget); some pages used the server's date instead of the user's timezone; /admin crashed on local sqlite; saved sites without https:// opened inside LifeHub; the JSON backup left out notes, to-dos and workout sets.
- Font, icons and Chart.js are served from `static/`, so the CSP no longer allows outside hosts for them.
- Checked: 81 browser checks over every feature, all pages at phone width, light and dark, contrast for all six colours. Not tested: live AI replies, Telegram, email, Turso and B2, which need real keys.

## 2026-12-24 — Calmer, more grown-up look
- Feedback: the first redesign felt childish. The hill, sun and cartoon flowers are replaced by a botanical drawing of the adey abeba (`botanical.py`, `templates/_plate.html`). It still opens one flower per thing done.
- Lighter type at normal width, ink buttons instead of yellow, toned-down colours, smaller corners, square checkboxes, no strikethrough or bounce. Sign-in is a split page, and the landing page shows the real Today page.
- Removed `templates/_hills.html` and `templates/_flower.html`. No feature changed.

## 2026-12-24 — New look, 3D meadow, faster logging, food and exercise data
- Whole UI redesigned: deep green and saffron, colour panels, condensed titles. New landing page told as one day by scrolling, with a real-time 3D field of adey abeba (`static/meadow.js`). Today's flowers are the same field, one per habit or task.
- ID vault: PDFs now have a cover, so every document is the same size and there are no gaps.
- Nutrition: search was hiding all USDA results behind a 60-item list, and used a shared demo key. The app now ships 13,124 USDA foods and 18 Ethiopian dishes (estimates from ingredients) in `reference/`. No key needed; `USDA_API_KEY` is gone. Packaged foods by name or barcode come from Open Food Facts.
- Workouts: 897 exercises with muscles and steps, last time's sets, repeat a workout, rest timer.
- Add sheet for money, food, to-do, weight, habit and note, with one-tap repeats and undo. New routes: `/log`, `/log/options`, `/nutrition/barcode/<code>`, `/nutrition/copy`, `/workouts/exercises`, `/workouts/<id>/repeat`.
- `/personalise`: name, which tools show, order of the Today cards, colour. New accounts start there. Uses the settings table, no database change.

## 2026-12-24 — A road instead of flowers, movement in every direction
- Flowers are gone everywhere. The 3D scene is now a road through the Ethiopian highlands (`static/road.js`) that lights up as things get done, still dawn to night.
- Landing page: the camera moves across, up, diagonally and back, and the words follow. The app's screens cross sideways.
- Week in review draws the week as a ridge. Page changes arrive from the side you moved in the menu.
- Removed `botanical.py`, `static/meadow.js`, `templates/_plate.html`, `templates/_bloom.html` and the old pictures. No data or feature changed.

## 2026-12-24 — Smoother road, Ethiopian animals, four new tools, email code
- 3D road: about four times less work per frame (cheaper edge smoothing, shadows worked out once, glow at quarter size). It starts after the page is up, slows to 30 frames a second when nothing moves, and drops trees and glow before it drops sharpness.
- Animals: geladas, walia ibex, Ethiopian wolves and bearded vultures (`static/animals.bin`, silhouettes in `static/animals.svg`). On the landing page, Today and sign-in.
- Landing page: two new sections (the week as a ridge an ibex walks; At home in Ethiopia) and three more tools. Captions are no longer cut off.
- New tools: Focus (timer), Sleep and water, Journal. Code in `daybook.py`, `static/day.js`. New tables: `focus_sessions`, `sleep_log`, `water_log`, `journal_entries`, created at start-up. In the backup, account deletion, search, Week in review, the Add sheet and Personalise.
- Sign-up: the email now holds a 6-digit code as well as the link. `/confirm-email` checks it with an animation for right and wrong (wrong also vibrates where the phone allows it). 30 minutes, 6 tries, stored hashed. New columns on `email_verifications`: `code_hash`, `attempts`.
- Food search: "rice with veggie" finds rice with vegetables; joining words are ignored; packaged products are added under the list and a failure no longer wipes it.
- Not tested: live Open Food Facts, a real Resend email, Turso, and speed on a real phone.
