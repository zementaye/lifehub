"""Read-only calculations behind the Today page, the habit history dots, the
weekly review and search. Nothing in here writes to the database."""
import calendar
import math
from datetime import date, datetime, timedelta

import db
import scheduler

# ── Ethiopian calendar ───────────────────────────────────────────────────
_ETH_MONTHS = ["Meskerem", "Tikimt", "Hidar", "Tahsas", "Tir", "Yekatit", "Megabit",
               "Miyazya", "Ginbot", "Sene", "Hamle", "Nehase", "Pagume"]


def ethiopian_date(d: date) -> dict:
    """Gregorian to Ethiopian: twelve 30-day months, then 5 or 6 days of Pagume."""
    days = d.toordinal() + 1721425 - 1723856
    r = days % 1461
    n = r % 365 + 365 * (r // 1460)
    year = 4 * (days // 1461) + r // 365 - r // 1460
    month, day = n // 30 + 1, n % 30 + 1
    return {"year": year, "month": month, "day": day, "month_name": _ETH_MONTHS[month - 1],
            "label": f"{_ETH_MONTHS[month - 1]} {day}, {year}"}


def show_ethiopian(user_id: int) -> bool:
    saved = db.get_setting(user_id, "ethiopian_calendar", "")
    if saved in ("0", "1"):
        return saved == "1"
    return str(scheduler.get_tz(user_id)) == "Africa/Addis_Ababa"


# ── The hill scene on the Today page ─────────────────────────────────────
def _hill(x: float) -> float:
    """Height of the front hill (percent from the top) at x percent across."""
    return 80 - 9 * math.sin((x - 8) / 100 * math.pi * 1.15) - 2.5 * math.sin(x / 100 * math.pi * 3.1)


def hill_path(f, step=4) -> str:
    pts = " ".join(f"{x},{f(x):.2f}" for x in range(0, 101, step))
    return f"M0,100 L{pts} L100,100 Z"


FRONT_HILL = hill_path(_hill)
MID_HILL = hill_path(lambda x: 74 - 10 * math.sin((x + 30) / 100 * math.pi * 1.5) + 2 * math.sin(x / 9))
BACK_HILL = hill_path(lambda x: 62 - 11 * math.sin((x - 38) / 100 * math.pi * 1.25) - 3 * math.sin(x / 11))
_SLOTS = [58, 74, 90, 66, 82, 50, 97, 42, 62, 78, 34, 86, 70, 54, 94, 46, 26, 38]


def flower_spots(items: list) -> list:
    """Gives each of today's items a fixed place on the front hill."""
    out = []
    for i, item in enumerate(items[:len(_SLOTS)]):
        x = _SLOTS[i]
        out.append({**item, "x": x, "y": round(_hill(x) + 1.5, 1), "s": [1, .84, 1.12, .92][i % 4]})
    return out


def day_phase(hour: float) -> str:
    if 5.5 <= hour < 8:
        return "dawn"
    if 8 <= hour < 16.5:
        return "day"
    if 16.5 <= hour < 19:
        return "dusk"
    return "night"


def local_now(user_id: int) -> datetime:
    return datetime.now(scheduler.get_tz(user_id))


# ── Habits ───────────────────────────────────────────────────────────────
def habit_history(habits: list, user_id: int, periods: int = 14) -> dict:
    """{habit_id: {"recent": [...], "best": n, "rate": pct}}. One query."""
    if not habits:
        return {}
    today = scheduler.today_local(user_id)
    ids = [h["id"] for h in habits]
    with db.get_conn() as conn:
        rows = conn.execute(
            f"SELECT habit_id, period_key FROM habit_checkins WHERE habit_id IN ({','.join('?' * len(ids))})",
            tuple(ids)).fetchall()
    keys = {}
    for r in rows:
        keys.setdefault(r["habit_id"], set()).add(r["period_key"])

    out = {}
    for h in habits:
        freq, have = h["frequency"], keys.get(h["id"], set())
        count = periods if freq == "daily" else 8
        cursor, recent = today, []
        for _ in range(count):
            key = scheduler.period_key_for(freq, cursor)
            label = cursor.strftime("%a %d %b") if freq == "daily" else (
                cursor.strftime("%B") if freq == "monthly" else f"Week of {(cursor - timedelta(days=cursor.weekday())).strftime('%d %b')}")
            recent.append({"date": cursor.isoformat(), "done": key in have, "label": label, "current": cursor == today})
            cursor = scheduler.step_back(cursor, freq)
        recent.reverse()
        out[h["id"]] = {"recent": recent, "best": _best_streak(have, freq), "count": sum(1 for p in recent if p["done"])}
    return out


def _best_streak(keys: set, freq: str) -> int:
    def index(key):
        try:
            if freq == "daily":
                return date.fromisoformat(key).toordinal()
            if freq == "weekly":
                y, w = key.split("-W")
                return date.fromisocalendar(int(y), int(w), 1).toordinal() // 7
            y, m = key.split("-")[:2]
            return int(y) * 12 + int(m)
        except (ValueError, IndexError):
            return None
    idx = sorted(i for i in (index(k) for k in keys) if i is not None)
    best = run = 0
    prev = None
    for i in idx:
        run = run + 1 if prev is not None and i == prev + 1 else 1
        best, prev = max(best, run), i
    return best


# ── Money ────────────────────────────────────────────────────────────────
def month_money(conn, user_id: int, today: date) -> dict:
    """What is left this month and what that is per day. Starts from income
    logged this month, or from the category limits when there is none, then
    takes off what is spent and the recurring bills still to come."""
    month = today.strftime("%Y-%m")
    last_day = calendar.monthrange(today.year, today.month)[1]
    end = today.replace(day=last_day).isoformat()

    def total(ttype, start, stop):
        return conn.execute(
            "SELECT COALESCE(SUM(amount),0) AS t FROM transactions WHERE user_id = ? AND type = ? AND date BETWEEN ? AND ?",
            (user_id, ttype, start, stop)).fetchone()["t"]

    income = total("income", f"{month}-01", end)
    spent = total("expense", f"{month}-01", end)
    prev_end_month = today.replace(day=1) - timedelta(days=1)
    prev_day = min(today.day, prev_end_month.day)
    prev_spent = total("expense", prev_end_month.strftime("%Y-%m-01"), prev_end_month.replace(day=prev_day).isoformat())
    limits = conn.execute("SELECT COALESCE(SUM(monthly_limit),0) AS t FROM budget_categories WHERE user_id = ?",
                          (user_id,)).fetchone()["t"]
    bills = 0.0
    for r in conn.execute("SELECT amount, frequency, next_run FROM recurring_transactions "
                          "WHERE user_id = ? AND active = 1 AND type = 'expense' AND next_run <= ?", (user_id, end)).fetchall():
        try:
            run = date.fromisoformat(r["next_run"])
        except ValueError:
            continue
        while run.isoformat() <= end:
            bills += r["amount"]
            if r["frequency"] != "weekly":
                break
            run += timedelta(days=7)

    base = income or limits
    days_left = last_day - today.day + 1
    left = base - spent - bills
    return {
        "income": income, "spent": spent, "prev_spent": prev_spent, "bills": bills, "base": base,
        "basis": "income" if income else ("limits" if limits else None),
        "left": left, "days_left": days_left, "per_day": max(left, 0) / days_left,
        "pct": min(round((spent + bills) / base * 100), 100) if base else None,
        "has_any": bool(income or spent or limits),
    }


# ── Weekly review ────────────────────────────────────────────────────────
def week_review(user_id: int, offset: int = 0) -> dict:
    today = scheduler.today_local(user_id)
    start = today - timedelta(days=today.weekday()) + timedelta(weeks=offset)
    end = start + timedelta(days=6)
    upto = min(end, today)
    prev_start = start - timedelta(days=7)
    # Compare like with like: a half-finished week against the same days before.
    prev_upto = prev_start + (upto - start)
    tz = scheduler.get_tz(user_id)
    s, e = start.isoformat(), upto.isoformat()

    with db.get_conn() as conn:
        def one(sql, *args):
            return conn.execute(sql, (user_id, *args)).fetchone()

        habits = conn.execute("SELECT * FROM habits WHERE user_id = ? AND active = 1", (user_id,)).fetchall()
        keys = set()
        if habits:
            marks = ",".join("?" * len(habits))
            keys = {(r["habit_id"], r["period_key"]) for r in conn.execute(
                f"SELECT habit_id, period_key FROM habit_checkins WHERE habit_id IN ({marks})",
                tuple(h["id"] for h in habits)).fetchall()}
        spend_sql = "SELECT COALESCE(SUM(amount),0) AS t FROM transactions WHERE user_id = ? AND type = 'expense' AND date BETWEEN ? AND ?"
        spent = one(spend_sql, s, e)["t"]
        prev_spent = one(spend_sql, prev_start.isoformat(), prev_upto.isoformat())["t"]
        top = conn.execute(
            "SELECT COALESCE(c.name, 'No category') AS name, SUM(t.amount) AS total FROM transactions t "
            "LEFT JOIN budget_categories c ON c.id = t.category_id WHERE t.user_id = ? AND t.type = 'expense' "
            "AND t.date BETWEEN ? AND ? GROUP BY c.name ORDER BY total DESC LIMIT 4", (user_id, s, e)).fetchall()
        w_now = one("SELECT weight_kg FROM weight_entries WHERE user_id = ? AND date <= ? ORDER BY date DESC, id DESC LIMIT 1", e)
        w_prev = one("SELECT weight_kg FROM weight_entries WHERE user_id = ? AND date < ? ORDER BY date DESC, id DESC LIMIT 1", s)
        activity = one("SELECT COUNT(*) AS c, COALESCE(SUM(duration_minutes),0) AS m FROM sessions WHERE user_id = ? AND date BETWEEN ? AND ?", s, e)
        food = one("SELECT COUNT(DISTINCT date) AS d, COALESCE(SUM(calories*servings),0) AS cal, COALESCE(SUM(protein_g*servings),0) AS p "
                   "FROM food_log WHERE user_id = ? AND date BETWEEN ? AND ?", s, e)
        t0 = datetime(start.year, start.month, start.day, tzinfo=tz).timestamp()
        t1 = t0 + 7 * 86400
        todos_done = conn.execute("SELECT title FROM todos WHERE user_id = ? AND done = 1 AND completed_at >= ? AND completed_at < ? ORDER BY completed_at",
                                  (user_id, t0, t1)).fetchall()
        open_todos = one("SELECT COUNT(*) AS c FROM todos WHERE user_id = ? AND done = 0")["c"]
        ahead = conn.execute("SELECT title, next_due FROM reminders WHERE user_id = ? AND active = 1 AND next_due > ? AND next_due <= ? ORDER BY next_due LIMIT 6",
                             (user_id, upto.isoformat(), (upto + timedelta(days=7)).isoformat())).fetchall()

    daily = [h for h in habits if h["frequency"] == "daily"]

    def counts(h, d):
        """A habit counts from the day it was added, or earlier days it was
        filled in for."""
        return datetime.fromtimestamp(h["created_at"], tz=tz).date() <= d or (h["id"], d.isoformat()) in keys

    days, done_total, possible = [], 0, 0
    for i in range(7):
        d = start + timedelta(days=i)
        alive = [h for h in daily if counts(h, d)]
        done = sum(1 for h in alive if (h["id"], d.isoformat()) in keys)
        if d <= today:
            done_total += done
            possible += len(alive)
        days.append({"date": d.isoformat(), "name": d.strftime("%a"), "num": d.day, "done": done, "total": len(alive),
                     "future": d > today, "today": d == today, "full": bool(alive) and done == len(alive)})
    per_habit = []
    for h in daily:
        past = [date.fromisoformat(d["date"]) for d in days if not d["future"]]
        of = sum(1 for d in past if counts(h, d))
        if of:
            per_habit.append({"title": h["title"], "done": sum(1 for d in past if (h["id"], d.isoformat()) in keys), "of": of})
    per_habit.sort(key=lambda x: -x["done"])

    same_month = start.month == end.month
    return {
        "offset": offset, "start": start, "end": end, "is_current": offset == 0,
        "label": f"{start.day}{'' if same_month else ' ' + start.strftime('%B')} to {end.day} {end.strftime('%B %Y')}",
        "days": days, "habit_rate": round(done_total / possible * 100) if possible else None,
        "habit_done": done_total, "habit_possible": possible, "per_habit": per_habit,
        "spent": spent, "prev_spent": prev_spent, "top": top,
        "weight": w_now["weight_kg"] if w_now else None,
        "weight_change": round(w_now["weight_kg"] - w_prev["weight_kg"], 1) if w_now and w_prev else None,
        "activities": activity["c"], "minutes": activity["m"],
        "food_days": food["d"], "avg_calories": round(food["cal"] / food["d"]) if food["d"] else None,
        "avg_protein": round(food["p"] / food["d"]) if food["d"] else None,
        "todos_done": todos_done, "open_todos": open_todos, "ahead": ahead,
    }


# ── Charts and search ────────────────────────────────────────────────────
def weight_chart(weights_desc: list, limit: int = 60) -> dict | None:
    """Points for the weight line, spaced by real dates."""
    rows = []
    for w in reversed(weights_desc[:limit]):
        try:
            rows.append((date.fromisoformat(w["date"]), w["weight_kg"]))
        except ValueError:
            continue
    rows.sort(key=lambda r: r[0])
    if len(rows) < 2:
        return None
    lo, hi = min(v for _, v in rows), max(v for _, v in rows)
    pad = max((hi - lo) * .15, .3)
    lo2, hi2 = lo - pad, hi + pad
    span = (rows[-1][0] - rows[0][0]).days or 1
    pts = [{"x": round((d - rows[0][0]).days / span * 100, 2), "y": round((hi2 - v) / (hi2 - lo2) * 100, 2),
            "value": v, "date": f"{d.day} {d.strftime('%b %Y')}"} for d, v in rows]
    return {"points": pts, "line": " ".join(f"{p['x']},{p['y']}" for p in pts), "lo": lo, "hi": hi,
            "first": pts[0], "last": pts[-1], "change": round(rows[-1][1] - rows[0][1], 1)}


def search(user_id: int, q: str, limit: int = 5) -> list:
    """Finds the person's own entries. Passwords match on label and username
    only, and the password itself is never part of a result."""
    q = q.strip()[:80]
    if len(q) < 2:
        return []
    like = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    specs = [
        ("note", "notebook-pen", "notes", "SELECT id, title, COALESCE(body,'') AS sub FROM notes WHERE user_id = ? AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\') ORDER BY updated_at DESC", 2, "#note-{id}"),
        ("to-do", "circle-check", "reminders", "SELECT id, title, CASE done WHEN 1 THEN 'Done' ELSE 'Open to-do' END AS sub FROM todos WHERE user_id = ? AND title LIKE ? ESCAPE '\\' ORDER BY done, id DESC", 1, "#todo-{id}"),
        ("to-do", "circle-check", "reminders", "SELECT id, title, 'Due ' || next_due AS sub FROM reminders WHERE user_id = ? AND title LIKE ? ESCAPE '\\' ORDER BY active DESC, next_due", 1, "#reminder-{id}"),
        ("habit", "repeat", "habits", "SELECT id, title, frequency || ' habit' AS sub FROM habits WHERE user_id = ? AND active = 1 AND title LIKE ? ESCAPE '\\'", 1, "#habit-{id}"),
        ("transaction", "wallet", "budget", "SELECT id, COALESCE(NULLIF(description,''), type) AS title, date || ', ' || CAST(ROUND(amount) AS INTEGER) AS sub, substr(date,1,7) AS month FROM transactions WHERE user_id = ? AND description LIKE ? ESCAPE '\\' ORDER BY date DESC", 1, "#transactions"),
        ("document", "id-card", "vault", "SELECT id, label AS title, COALESCE('Expires ' || expiry_date, 'Document') AS sub FROM documents WHERE user_id = ? AND (label LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')", 2, "#doc-{id}"),
        ("password", "key-round", "passwords", "SELECT id, label AS title, COALESCE(NULLIF(username,''),'Password') AS sub FROM passwords WHERE user_id = ? AND (label LIKE ? ESCAPE '\\' OR username LIKE ? ESCAPE '\\')", 2, "#pw-{id}"),
        ("bucket list", "mountain", "bucket_list", "SELECT id, title, category AS sub FROM bucket_list WHERE user_id = ? AND title LIKE ? ESCAPE '\\'", 1, "#bucket-{id}"),
        ("saving", "piggy-bank", "budget", "SELECT id, name AS title, 'Savings goal' AS sub FROM savings_goals WHERE user_id = ? AND name LIKE ? ESCAPE '\\'", 1, "#plan"),
    ]
    out = []
    with db.get_conn() as conn:
        for kind, icon, endpoint, sql, n, anchor in specs:
            for r in conn.execute(f"{sql} LIMIT {int(limit)}", (user_id, *([like] * n))).fetchall():
                r = dict(r)
                out.append({"kind": kind, "icon": icon, "title": r["title"], "sub": " ".join(str(r["sub"]).split())[:90],
                            "endpoint": endpoint, "args": {"month": r["month"]} if r.get("month") else {},
                            "anchor": anchor.format(id=r["id"])})
    low = q.lower()
    out.sort(key=lambda r: (not r["title"].lower().startswith(low), low not in r["title"].lower()))
    return out[:12]
