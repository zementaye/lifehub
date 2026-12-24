import os
import sys
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).parent

# ── Environment ──────────────────────────────────────────────────────────
# Defaults to "production" on purpose: the safe fallback behaviors below
# (refusing to start without a secret key, secure cookies, etc.) should be
# the default posture unless someone deliberately opts into local dev mode.
FLASK_ENV = os.environ.get("FLASK_ENV", "production").strip().lower()
IS_PRODUCTION = FLASK_ENV != "development"

# Where the sqlite DB and uploaded files live. Point this at a Railway/Render
# volume (e.g. /data) in production so it survives redeploys.
DATA_DIR = Path(os.environ.get("DATA_DIR", BASE_DIR))
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "lifehub.db"
UPLOAD_DIR = DATA_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# ── Turso (remote SQLite-compatible DB) ─────────────────────────────────
# If both of these are set, db.py talks to Turso over the network instead of
# a local sqlite file, so your data survives Render's free-tier restarts.
# Uploaded files (ID vault photos) still live on local disk and are NOT
# covered by this — they still reset unless you add a paid disk.
TURSO_DATABASE_URL = os.environ.get("TURSO_DATABASE_URL", "")
TURSO_AUTH_TOKEN = os.environ.get("TURSO_AUTH_TOKEN", "")

# ── Telegram notifications ──────────────────────────────────────────────
# Point this at any bot you own (new or existing) — reminders/habit nudges
# get sent as DMs from that bot to TG_CHAT_ID.
TG_BOT_TOKEN = os.environ.get("TG_BOT_TOKEN", "")
TG_CHAT_ID = os.environ.get("TG_CHAT_ID", "")

# ── Food search ─────────────────────────────────────────────────────────
# The food database is part of the app (nutrition_api.py) and needs no key.
# Packaged products are looked up on Open Food Facts, which asks every app
# to say how to reach whoever runs it.
FOOD_API_CONTACT = os.environ.get("FOOD_API_CONTACT") or "zemexasma@gmail.com"

# ── AI (Gemini) ──────────────────────────────────────────────────────────
# Optional, same pattern as every other integration here (Telegram, Resend,
# B2): if it's not set, the AI chat assistant / quick-add / auto-categorize
# features just don't show up rather than erroring. Get a free key (no
# credit card required) at https://aistudio.google.com/apikey — chosen over
# Anthropic/OpenAI specifically because Gemini's free tier has no expiring
# trial credit and is generous enough for a single small personal app.
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
# "gemini-2.5-flash" (the old default here) is a legacy model heading
# toward its Oct 16, 2026 retirement, and free-tier legacy models get more
# contended as everyone else gets migrated off them too — that's what was
# behind the "high demand" 503s, not anything wrong with this app's
# request. gemini-flash-latest is a Google-maintained alias that always
# points at their current-generation Flash model, so it stays off the
# crowded legacy tier automatically as Google rotates versions, without
# needing this default revisited every time a model gets deprecated.
# Override with a pinned version via the GEMINI_MODEL env var if stable,
# reproducible behavior across Google's model swaps ever matters more
# than always running on the current model.
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-flash-latest")

# ── AI chat/quick-add provider switch (Gemini / Grok / Groq) ─────────────
# Which provider actually answers Ask questions, parses Quick Add
# sentences, and auto-categorizes transactions — all three share this one
# switch, there's no way to run them on different providers. Options:
#   - "gemini" (default) — free tier, see above.
#   - "grok"   — xAI's Grok. No free tier at all; billed per token from
#                the first request (current pricing/models at
#                https://docs.x.ai/developers/models). Genuinely fast, but
#                costs real (if small) money from day one.
#   - "groq"   — reuses the SAME account/key as voice transcription below
#                (GROQ_API_KEY), just calling its chat models (e.g. Llama)
#                instead of Whisper. Has an actual free tier (rate-limited,
#                not "free trial credit that runs out"), and Groq's whole
#                selling point is speed — custom inference chips, not a
#                general-purpose model juggling shared demand. HP picked
#                this one on 2026-09-21 specifically because Gemini's
#                Quick Add felt slow and this needed no new paid account.
# See CHAT_HISTORY.md, 2026-09-21, for the full back-and-forth on why
# "groq" ended up the pick over "grok" despite the near-identical name —
# they're unrelated products from different companies (xAI vs Groq Inc.)
# that just happen to sound the same.
AI_CHAT_PROVIDER = os.environ.get("AI_CHAT_PROVIDER", "gemini").strip().lower()

# Key (paid — see the note above) at https://console.x.ai. The default
# model, grok-4-fast, is xAI's current cost/speed-optimized model (as of
# this writing: ~2M token context, priced well below their flagship
# grok-4.6) — a reasonable default for a snappy Quick Add specifically.
# Override via XAI_MODEL if a different Grok model (e.g. their flagship,
# for harder Ask questions) turns out to matter more than raw speed;
# check https://docs.x.ai/developers/models for what's currently offered,
# since xAI's lineup and pricing shift over time same as every other
# provider here.
XAI_API_KEY = os.environ.get("XAI_API_KEY", "").strip()
XAI_MODEL = os.environ.get("XAI_MODEL", "grok-4-fast")

# ── Voice note transcription (Groq) — and now, optionally, chat too ──────
# A deliberately separate provider from the Gemini features above — Gemini's
# shared free-tier LLM capacity turned out to be too unreliable for voice
# note transcription specifically (repeated "high demand" 503s; see
# CHAT_HISTORY.md, 2026-09-01), so that one feature now goes through Groq's
# hosted Whisper API instead: a dedicated speech-to-text model on
# infrastructure built for exactly that job, not a general-purpose chat
# model juggling everyone's demand at once. Same optional pattern as
# everything else here — unset and the "Record & Transcribe" option simply
# doesn't show up (see transcription_available() in ai.py). Free key at
# https://console.groq.com — free tier covers 2,000 requests/day and
# 28,800 audio-seconds/day, far more than a personal voice-notes feature
# will realistically use; confirm at signup whether a card is currently
# required, since that detail can change.
#
# This same GROQ_API_KEY doubles as the "groq" AI_CHAT_PROVIDER option
# above once set — one key, two different Groq-hosted model types (Whisper
# for audio, Llama for chat), not two separate accounts to manage.
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "").strip()
GROQ_STT_MODEL = os.environ.get("GROQ_STT_MODEL", "whisper-large-v3-turbo")
# llama-3.3-70b-versatile: a solid quality/speed balance for both parsing
# Quick Add sentences into structured JSON and answering Ask questions
# over the data digest. llama-3.1-8b-instant is available too and even
# faster/cheaper if 70B-level quality turns out to be more than this app's
# fairly narrow prompts actually need — see current model list/pricing at
# https://console.groq.com/docs/models.
GROQ_CHAT_MODEL = os.environ.get("GROQ_CHAT_MODEL", "llama-3.3-70b-versatile")

# ── Habit nudge / reminder scheduling ───────────────────────────────────
TIMEZONE = os.environ.get("TIMEZONE", "Africa/Addis_Ababa")
NUDGE_HOUR = int(os.environ.get("NUDGE_HOUR", "8"))   # 24h, local TZ — daily check time
REMINDER_HOUR = int(os.environ.get("REMINDER_HOUR", "8"))  # when due reminders get sent
WEEK_END_DAY = int(os.environ.get("WEEK_END_DAY", "6"))  # 0=Mon ... 6=Sun (ISO weekday-1)

# ── Scheduled-job endpoint (/api/cron/tick) ──────────────────────────────
# Shared secret for the HTTP endpoint that runs the reminder tick on hosts
# with no background scheduler (Vercel). Vercel Cron sends it automatically
# as "Authorization: Bearer <CRON_SECRET>" when this env var is set; an
# external pinger (e.g. cron-job.org) can send the same header. Unset =
# endpoint disabled.
CRON_SECRET = os.environ.get("CRON_SECRET", "").strip()

# ── Optional lightweight access gate ────────────────────────────────────
# If set, visitors need ?key=<this value> once; after that a cookie remembers
# them. Leave blank for zero-friction access (fine for local/private use only).
APP_ACCESS_TOKEN = os.environ.get("APP_ACCESS_TOKEN", "")

# ── Email (password reset / verification) ────────────────────────────────
# Sent via Resend's HTTPS API (https://resend.com) rather than raw SMTP —
# Render's free tier blocks outbound traffic on SMTP ports 25/465/587, so
# smtplib can never connect there no matter how it's configured. Resend
# sends over normal HTTPS (443), which isn't blocked. Free tier: sign up at
# resend.com, grab an API key, done. If RESEND_FROM is left as the default
# "onboarding@resend.dev", Resend only allows delivery to the email address
# on your own Resend account — verify a domain in the Resend dashboard and
# set RESEND_FROM to an address on it to send to your actual users.
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
RESEND_FROM = os.environ.get("RESEND_FROM", "Life Hub <onboarding@resend.dev>")
APP_BASE_URL = os.environ.get("APP_BASE_URL", "")  # e.g. https://lifehub-g8z9.onrender.com — used to build reset links


# ── Secret key ───────────────────────────────────────────────────────────
# This isn't just session signing — crypto.py derives the vault password
# encryption key from it. If it's ever unset in production, session cookies
# become forgeable and every stored vault password becomes decryptable by
# anyone who has read the (public) source. So: no silent fallback in
# production. Only FLASK_ENV=development is allowed to use the placeholder,
# and even then it prints a loud warning.
SECRET_KEY = os.environ.get("FLASK_SECRET_KEY", "").strip()
if not SECRET_KEY:
    if IS_PRODUCTION:
        sys.exit(
            "FATAL: FLASK_SECRET_KEY is not set.\n"
            "This app refuses to start without it in production, because this key\n"
            "signs session cookies AND derives the vault's password-encryption key\n"
            "(see crypto.py). Set FLASK_SECRET_KEY to a long random value, e.g.:\n"
            "    python -c \"import secrets; print(secrets.token_hex(32))\"\n"
            "and keep it stable/backed-up once you start storing real data — if it\n"
            "changes, every stored vault password becomes undecryptable.\n"
            "(To run locally without setting this, export FLASK_ENV=development.)"
        )
    print(
        "WARNING: FLASK_SECRET_KEY is not set — using an insecure placeholder "
        "key because FLASK_ENV=development. Do NOT do this in production.",
        file=sys.stderr,
    )
    SECRET_KEY = "dev-secret-change-me"

# ── Upload size limit ────────────────────────────────────────────────────
# Applied as Flask's MAX_CONTENT_LENGTH so an oversized POST (e.g. to
# /vault/upload) is rejected before it's read into memory/disk.
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "20"))
MAX_CONTENT_LENGTH = MAX_UPLOAD_MB * 1024 * 1024

# ── Cross-origin frontend (Vercel) support ───────────────────────────────
# Set this to the deployed frontend's exact origin (e.g.
# https://lifehub.vercel.app, no trailing slash) once the separate
# frontend exists. It's read by app.py to configure flask-cors, and below
# to switch the session cookie's SameSite policy. Leave unset and nothing
# about the existing server-rendered app's behavior changes.
CORS_ALLOWED_ORIGIN = os.environ.get("CORS_ALLOWED_ORIGIN", "").strip()

# ── Session cookie hardening ─────────────────────────────────────────────
# HTTPONLY blocks JS access (mitigates XSS session theft). SECURE requires
# HTTPS in production (Render terminates TLS in front of the app, so this
# is safe to require there; left off in dev so http://localhost still
# works). SAMESITE is normally "Lax" (blocks the cookie on most cross-site
# requests — CSRF defense in depth on top of CSRFProtect below), but a
# separate frontend on another origin (Vercel) needs the browser to send
# the cookie on its cross-origin fetch() calls, which SameSite=Lax blocks —
# so this flips to "None" once CORS_ALLOWED_ORIGIN is set. Browsers reject
# SameSite=None on a non-Secure cookie, which is why testing the
# cross-origin flow needs HTTPS on both sides (the deployed Render URL,
# not plain http://localhost).
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "None" if CORS_ALLOWED_ORIGIN else "Lax"
SESSION_COOKIE_SECURE = IS_PRODUCTION
# Sessions guard a password vault and ID documents, so this isn't unlimited —
# but "Remember me" on the login form (checked by default) is what actually
# grants this lifetime; unchecking it falls back to a browser-session cookie
# that clears when the browser fully closes. 14 days by default (raise to 30
# via env for "reset monthly" instead), refreshed on activity (default
# SESSION_REFRESH_EACH_REQUEST=True).
PERMANENT_SESSION_LIFETIME = int(os.environ.get("SESSION_LIFETIME_DAYS", "14")) * 24 * 60 * 60

# The regular login session above is long-lived on purpose (it's fine for
# someone to stay logged in to their own dashboard for a week). Admin
# access is more sensitive, so it gets its own much shorter, sliding
# window on top: even a logged-in admin has to re-enter their password if
# they haven't touched the admin console in the last N minutes — e.g.
# after coming back to a browser-history link hours later on a shared or
# unlocked machine. See admin_required() in app.py.
ADMIN_ELEVATION_LIFETIME = int(os.environ.get("ADMIN_ELEVATION_MINUTES", "15")) * 60

# ── Vault file storage (Backblaze B2, S3-compatible) ────────────────────
# ID vault uploads (photos/PDFs) are stored here instead of local disk, so
# they survive Render free-tier restarts and redeploys.
# .strip() guards against a trailing space/newline sneaking in when the
# key/endpoint is copy-pasted into Render's env var box — that alone is
# enough to break SigV4 signing with a SignatureDoesNotMatch error.
def _clean_env(name, default=None):
    val = os.environ.get(name, default)
    return val.strip() if val else val

R2_ACCESS_KEY_ID = _clean_env("B2_KEY_ID")
R2_SECRET_ACCESS_KEY = _clean_env("B2_APPLICATION_KEY")
R2_BUCKET_NAME = _clean_env("B2_BUCKET_NAME", "lifehub-vault")
R2_ENDPOINT_URL = _clean_env("B2_ENDPOINT_URL")

# True once all three required B2 values are present — vault routes use this
# to decide whether to read/write B2 (persistent) or local disk (ephemeral
# on Render free tier; wiped on every restart/redeploy).
USE_B2 = bool(R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY and R2_ENDPOINT_URL)
