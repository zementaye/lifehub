"""Focus time, sleep, water and the journal. app.py has the routes; what each
page shows is worked out here. Dates are the person's own (scheduler)."""
from datetime import date, datetime, timedelta

import db
import scheduler

MOODS = {1: ("angry", "Rough"), 2: ("frown", "Low"), 3: ("meh", "Okay"), 4: ("smile", "Good"), 5: ("laugh", "Great")}
WATER_GOAL = 2000


def span(minutes) -> str:
    """95 -> '1 h 35 min'"""
    h, m = divmod(int(round(minutes or 0)), 60)
    return f"{h} h {m} min" if h and m else f"{h} h" if h else f"{m} min"


def _days(today: date, n: int) -> list:
    return [today - timedelta(days=i) for i in range(n - 1, -1, -1)]


def _bars(days, values, today):
    top = max([v or 0 for v in values] + [1])
    return [{"day": d, "name": d.strftime("%a"), "value": v or 0, "pct": round((v or 0) / top * 100, 1), "today": d == today}
            for d, v in zip(days, values)]


# ── Today strip ──────────────────────────────────────────────────────────
def today(user_id: int) -> dict:
    d = scheduler.today_local(user_id).isoformat()
    with db.get_conn() as conn:
        r = conn.execute(
            "SELECT (SELECT COALESCE(SUM(ml),0) FROM water_log WHERE user_id = ? AND date = ?) AS water, "
            "(SELECT COALESCE(SUM(minutes),0) FROM focus_sessions WHERE user_id = ? AND date = ?) AS focus, "
            "(SELECT mood FROM journal_entries WHERE user_id = ? AND date = ?) AS mood", (user_id, d) * 3).fetchone()
    return {"water": r["water"], "goal": water_goal(user_id), "focus": r["focus"], "mood": r["mood"]}


# ── Water and sleep ──────────────────────────────────────────────────────
def water_goal(user_id: int) -> int:
    try:
        return int(db.get_setting(user_id, "water_goal", "")) or WATER_GOAL
    except (TypeError, ValueError):
        return WATER_GOAL


def drink(user_id: int, ml: int):
    d = scheduler.today_local(user_id).isoformat()
    with db.get_conn() as conn:
        row = conn.execute("INSERT INTO water_log (user_id, date, ml, created_at) VALUES (?,?,?,?)", (user_id, d, ml, db.now())).lastrowid
        total = conn.execute("SELECT SUM(ml) AS t FROM water_log WHERE user_id = ? AND date = ?", (user_id, d)).fetchone()["t"]
    return row, total


def night(bed: str, wake: str):
    """Minutes between two clock times, over midnight if need be. None if
    either isn't a time or the night would be over 16 hours."""
    try:
        a, b = (datetime.strptime(t.strip()[:5], "%H:%M") for t in (bed, wake))
    except (ValueError, AttributeError):
        return None
    minutes = int((b - a).total_seconds() // 60) % 1440
    return minutes if 10 <= minutes <= 960 else None


def save_night(user_id: int, day: str, bed: str, wake: str, minutes: int) -> int:
    """One night per morning: saving again replaces it."""
    with db.get_conn() as conn:
        conn.execute("DELETE FROM sleep_log WHERE user_id = ? AND date = ?", (user_id, day))
        return conn.execute("INSERT INTO sleep_log (user_id, date, bed, wake, minutes, created_at) VALUES (?,?,?,?,?,?)",
                            (user_id, day, bed[:5], wake[:5], minutes, db.now())).lastrowid


def rest(user_id: int) -> dict:
    t = scheduler.today_local(user_id)
    days = _days(t, 7)
    since = _days(t, 14)[0].isoformat()
    with db.get_conn() as conn:
        nights = conn.execute("SELECT * FROM sleep_log WHERE user_id = ? AND date >= ? ORDER BY date DESC", (user_id, since)).fetchall()
        last = conn.execute("SELECT bed, wake FROM sleep_log WHERE user_id = ? ORDER BY date DESC LIMIT 1", (user_id,)).fetchone()
        water = {r["date"]: r["t"] for r in conn.execute(
            "SELECT date, SUM(ml) AS t FROM water_log WHERE user_id = ? AND date >= ? GROUP BY date", (user_id, days[0].isoformat())).fetchall()}
        drinks = conn.execute("SELECT id, ml, created_at FROM water_log WHERE user_id = ? AND date = ? ORDER BY id DESC", (user_id, t.isoformat())).fetchall()
    by = {n["date"]: n for n in nights}
    rows, week = [], []
    for d in reversed(_days(t, 14)):
        n = by.get(d.isoformat())
        if not n:
            continue
        # Where the night sits between 6 PM and noon the next day
        def at(clock):
            h, m = map(int, clock.split(":"))
            return (h * 60 + m - 18 * 60) % 1440
        a = min(at(n["bed"]), 1080)
        rows.append({"id": n["id"], "date": n["date"], "bed": n["bed"], "wake": n["wake"], "minutes": n["minutes"],
                     "left": round(a / 1080 * 100, 1), "width": round(min(n["minutes"], 1080 - a) / 1080 * 100, 1)})
        if d >= days[0]:
            week.append(n["minutes"])
    goal, total = water_goal(user_id), water.get(t.isoformat(), 0)
    tz = scheduler.get_tz(user_id)
    return {"today": t, "nights": rows, "last_night": by.get(t.isoformat()), "usual": last,
            "avg": round(sum(week) / len(week)) if week else None, "nights_logged": len(week),
            "water": total, "goal": goal, "pct": min(100, round(total / goal * 100)),
            "week": _bars(days, [water.get(d.isoformat(), 0) for d in days], t),
            "drinks": [{"id": r["id"], "ml": r["ml"], "at": datetime.fromtimestamp(r["created_at"], tz=tz).strftime("%I:%M %p").lstrip("0")} for r in drinks]}


# ── Focus ────────────────────────────────────────────────────────────────
def add_focus(user_id: int, subject: str, minutes: int, day: str) -> int:
    with db.get_conn() as conn:
        return conn.execute("INSERT INTO focus_sessions (user_id, date, subject, minutes, created_at) VALUES (?,?,?,?,?)",
                            (user_id, day, subject, minutes, db.now())).lastrowid


def focus(user_id: int) -> dict:
    t = scheduler.today_local(user_id)
    days = _days(t, 7)
    with db.get_conn() as conn:
        recent = conn.execute("SELECT id, date, subject, minutes FROM focus_sessions WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT 30", (user_id,)).fetchall()
        week = conn.execute("SELECT date, subject, minutes FROM focus_sessions WHERE user_id = ? AND date >= ?", (user_id, days[0].isoformat())).fetchall()
        subjects = [r["subject"] for r in conn.execute(
            "SELECT subject, MAX(id) AS last FROM focus_sessions WHERE user_id = ? AND subject != '' GROUP BY lower(subject) ORDER BY last DESC LIMIT 8", (user_id,)).fetchall()]
    per_day, per_subject = {}, {}
    for r in week:
        per_day[r["date"]] = per_day.get(r["date"], 0) + r["minutes"]
        name = r["subject"] or "No subject"
        key = next((k for k in per_subject if k.lower() == name.lower()), name)
        per_subject[key] = per_subject.get(key, 0) + r["minutes"]
    top = max(per_subject.values(), default=1)
    return {"today": t, "minutes": per_day.get(t.isoformat(), 0), "total": sum(per_day.values()), "subjects": subjects, "recent": recent,
            "week": _bars(days, [per_day.get(d.isoformat(), 0) for d in days], t),
            "by": [{"name": k, "minutes": v, "pct": round(v / top * 100, 1)} for k, v in sorted(per_subject.items(), key=lambda x: -x[1])]}


# ── Journal ──────────────────────────────────────────────────────────────
def save_entry(user_id: int, day: str, mood=None, body=None) -> int:
    """One entry a day. Leaving out mood or body keeps what was there."""
    now = db.now()
    with db.get_conn() as conn:
        row = conn.execute("SELECT id FROM journal_entries WHERE user_id = ? AND date = ?", (user_id, day)).fetchone()
        if not row:
            return conn.execute("INSERT INTO journal_entries (user_id, date, mood, body, created_at, updated_at) VALUES (?,?,?,?,?,?)",
                                (user_id, day, mood, body or "", now, now)).lastrowid
        if mood is not None:
            conn.execute("UPDATE journal_entries SET mood = ?, updated_at = ? WHERE id = ?", (mood, now, row["id"]))
        if body is not None:
            conn.execute("UPDATE journal_entries SET body = ?, updated_at = ? WHERE id = ?", (body, now, row["id"]))
        return row["id"]


def journal(user_id: int, day: date) -> dict:
    t = scheduler.today_local(user_id)
    last30 = _days(t, 30)
    with db.get_conn() as conn:
        entry = conn.execute("SELECT * FROM journal_entries WHERE user_id = ? AND date = ?", (user_id, day.isoformat())).fetchone()
        rows = conn.execute("SELECT * FROM journal_entries WHERE user_id = ? AND date != ? AND body != '' ORDER BY date DESC LIMIT 120", (user_id, day.isoformat())).fetchall()
        moods = {r["date"]: r["mood"] for r in conn.execute("SELECT date, mood FROM journal_entries WHERE user_id = ? AND date >= ?", (user_id, last30[0].isoformat())).fetchall()}
        # The same day a month, six months and a year ago
        back = []
        for label, months in (("A month ago", 1), ("Six months ago", 6), ("A year ago", 12)):
            y, m = divmod(t.year * 12 + t.month - 1 - months, 12)
            try:
                d = date(y, m + 1, t.day).isoformat()
            except ValueError:
                continue
            r = conn.execute("SELECT date, body FROM journal_entries WHERE user_id = ? AND date = ? AND body != ''", (user_id, d)).fetchone()
            if r:
                back.append({"label": label, "date": r["date"], "body": r["body"]})
    return {"day": day, "today": t, "entry": entry, "rows": rows, "back": back,
            "strip": [{"date": d.isoformat(), "mood": moods.get(d.isoformat())} for d in last30], "any_mood": any(moods.values()),
            "prev": (day - timedelta(days=1)).isoformat(), "next": (day + timedelta(days=1)).isoformat() if day < t else None}


# ── The week, for the review ─────────────────────────────────────────────
def week(user_id: int, start: str, end: str) -> dict:
    with db.get_conn() as conn:
        r = conn.execute(
            "SELECT (SELECT COALESCE(SUM(minutes),0) FROM focus_sessions WHERE user_id = ? AND date BETWEEN ? AND ?) AS focus, "
            "(SELECT AVG(minutes) FROM sleep_log WHERE user_id = ? AND date BETWEEN ? AND ?) AS sleep, "
            "(SELECT AVG(mood) FROM journal_entries WHERE user_id = ? AND date BETWEEN ? AND ?) AS mood", (user_id, start, end) * 3).fetchone()
    return {"focus": r["focus"], "sleep": r["sleep"], "mood": MOODS[round(r["mood"])][1] if r["mood"] else None}
