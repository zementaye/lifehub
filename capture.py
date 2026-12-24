"""Quick capture: turns a plain sentence into a typed entry, with no AI call.

"350 lunch"                     -> expense, 350
"+38000 salary"                 -> income, 38000
"call Hana tomorrow"            -> to-do due tomorrow
"renew passport 3 Oct yearly"   -> to-do due 3 October, repeats yearly
"weight 71.4"                   -> weight entry
"ate 200g banana for breakfast" -> food entry (local food list + custom foods)
"stretch every day"             -> daily habit
"note: wifi code is on the box" -> note

parse() never writes anything. The browser shows its result as a preview, so
a wrong guess costs one tap on a different type rather than a bad record.
commit() writes exactly one row and undo() removes that same row.
"""
import re
from datetime import date, timedelta

import db
import nutrition_api
import scheduler

KINDS = ("todo", "expense", "income", "note", "habit", "weight", "food")
UNDO_WINDOW_SECONDS = 15 * 60
MAX_LEN = 300

_TABLE = {
    "reminder": "reminders", "todo": "todos", "expense": "transactions", "income": "transactions",
    "note": "notes", "habit": "habits", "weight": "weight_entries", "food": "food_log",
          "focus": "focus_sessions", "water": "water_log", "sleep": "sleep_log"}

_MONTHS = {m: i for i, names in enumerate([
    ("jan", "january"), ("feb", "february"), ("mar", "march"), ("apr", "april"), ("may",),
    ("jun", "june"), ("jul", "july"), ("aug", "august"), ("sep", "sept", "september"),
    ("oct", "october"), ("nov", "november"), ("dec", "december")], start=1) for m in names}
_WEEKDAYS = {d: i for i, names in enumerate([
    ("mon", "monday"), ("tue", "tues", "tuesday"), ("wed", "weds", "wednesday"),
    ("thu", "thur", "thurs", "thursday"), ("fri", "friday"), ("sat", "saturday"),
    ("sun", "sunday")]) for d in names}
_MONTH_RE = "|".join(sorted(_MONTHS, key=len, reverse=True))
_WEEKDAY_RE = "|".join(sorted(_WEEKDAYS, key=len, reverse=True))

_NUM = r"(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(k)?"
_INCOME_WORDS = re.compile(r"\b(salary|income|earned|received|got paid|refund|bonus|payday)\b", re.I)
_SPEND_WORDS = re.compile(r"^(?:i\s+)?(spent|spend|paid|pay|bought|buy|cost)\b", re.I)
_EAT_WORDS = re.compile(r"^(?:i\s+)?(ate|eat|had|drank|drink|log food)\b\s*", re.I)
# First words that make "word ... number" an errand and not a purchase
# ("read chapter 12", "call room 204").
_TASK_WORDS = {
    "call", "read", "email", "send", "book", "fix", "clean", "renew", "return", "submit", "finish",
    "write", "meet", "visit", "check", "ask", "text", "study", "learn", "print", "wash", "pick",
    "schedule", "reply", "review", "plan", "remind", "prepare", "attend", "join", "watch", "run", "walk",
}


def _amount(num, k):
    value = float(num.replace(",", ""))
    return value * 1000 if k else value


def _safe_date(y, m, d):
    try:
        return date(y, m, d)
    except ValueError:
        return None


def _next_month_day(today, m, d):
    """The next time day d of month m comes round (today counts)."""
    for y in range(today.year, today.year + 5):
        got = _safe_date(y, m, d)
        if got and got >= today:
            return got
    return None


def _cut(text, match):
    left, right = text[:match.start()], text[match.end():]
    left = re.sub(r"\b(on|by|at|due|for|every)(\s+the)?\s*$", "", left, flags=re.I)
    return re.sub(r"\s{2,}", " ", f"{left} {right}").strip(" ,.-")


def extract_date(text, today):
    """Pulls the first date phrase out of text. Returns (date | None, rest)."""
    rules = [
        (r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", lambda m: _safe_date(int(m[1]), int(m[2]), int(m[3]))),
        (rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?({_MONTH_RE})\b\.?(?:,?\s+(\d{{4}}))?",
         lambda m: _safe_date(int(m[3]), _MONTHS[m[2].lower()], int(m[1])) if m[3]
         else _next_month_day(today, _MONTHS[m[2].lower()], int(m[1]))),
        (rf"\b({_MONTH_RE})\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?\b(?:,?\s+(\d{{4}}))?",
         lambda m: _safe_date(int(m[3]), _MONTHS[m[1].lower()], int(m[2])) if m[3]
         else _next_month_day(today, _MONTHS[m[1].lower()], int(m[2]))),
        (r"\b(\d{1,2})/(\d{1,2})(?:/(\d{4}))?\b",
         lambda m: _safe_date(int(m[3]), int(m[2]), int(m[1])) if m[3]
         else _next_month_day(today, int(m[2]), int(m[1])) if 1 <= int(m[2]) <= 12 else None),
        (r"\bday after tomorrow\b", lambda m: today + timedelta(days=2)),
        (r"\b(tomorrow|tmrw|tmr)\b", lambda m: today + timedelta(days=1)),
        (r"\b(today|tonight)\b", lambda m: today),
        (r"\byesterday\b", lambda m: today - timedelta(days=1)),
        (r"\bin (\d{1,3}|a|an|one|two|three) (day|week|month)s?\b", lambda m: _relative(today, m[1], m[2])),
        (r"\bnext week\b", lambda m: today + timedelta(days=7 - today.weekday())),
        (r"\bnext month\b", lambda m: scheduler.add_months(today, 1).replace(day=1)),
        (rf"\b(?:(next|this)\s+)?({_WEEKDAY_RE})\b", lambda m: _weekday(today, m[2], m[1])),
    ]
    for pattern, build in rules:
        m = re.search(pattern, text, re.I)
        # "sun", "sat", "may" and "mar" are also ordinary words; only trust
        # the short forms when something else marks them as a date.
        if m and m[0].lower() in ("sun", "sat", "wed") and not re.search(rf"\b(on|by|next|this)\s+{m[0]}\b", text, re.I):
            continue
        if m:
            got = build(m)
            if got:
                return got, _cut(text, m)
    return None, text


def _relative(today, n, unit):
    n = {"a": 1, "an": 1, "one": 1, "two": 2, "three": 3}.get(n.lower()) or int(n)
    if unit.lower() == "month":
        return scheduler.add_months(today, n)
    return today + timedelta(days=n * (7 if unit.lower() == "week" else 1))


def _weekday(today, name, prefix):
    ahead = (_WEEKDAYS[name.lower()] - today.weekday()) % 7
    if ahead == 0 and (prefix or "").lower() != "this":
        ahead = 7
    return today + timedelta(days=ahead)


def extract_recurrence(text):
    for pattern, value in [
        (r"\b(every day|daily|each day)\b", "daily"),
        (r"\b(every week|weekly|each week)\b", "weekly"),
        (r"\b(every month|monthly|each month)\b", "monthly"),
        (r"\b(every year|yearly|annually|each year)\b", "yearly"),
    ]:
        m = re.search(pattern, text, re.I)
        if m:
            return value, _cut(text, m)
    return None, text


def _find_food(phrase, conn, user_id):
    """Best match among the user's own foods, then the food database."""
    words = [w for w in re.findall(r"[a-z']+", phrase.lower()) if len(w) > 2]
    if not words:
        return None
    foods = [dict(r) for r in conn.execute(
        "SELECT name, calories, protein_g, carbs_g, fat_g, fiber_g FROM custom_foods WHERE user_id = ?", (user_id,))]
    best, best_score = None, 0.0
    for f in foods:
        name_words = re.findall(r"[a-z']+", f["name"].lower())
        hits = sum(1 for w in words if any(n == w or n.rstrip("s") == w.rstrip("s") for n in name_words))
        score = hits / len(words) + hits / (10 * len(name_words) or 1)
        # Every word the person typed has to be in the food's name.
        if hits == len(words) and score > best_score:
            best, best_score = f, score
    return best or nutrition_api.best_match(phrase)


def _guess_category(description, conn, user_id):
    """The category from the last time the same thing was logged, else a
    category whose own name appears in the description."""
    if not description:
        return None
    row = conn.execute(
        "SELECT c.id, c.name FROM transactions t JOIN budget_categories c ON c.id = t.category_id "
        "WHERE t.user_id = ? AND c.user_id = ? AND lower(t.description) = lower(?) ORDER BY t.id DESC LIMIT 1",
        (user_id, user_id, description),
    ).fetchone()
    if row:
        return dict(row)
    low = description.lower()
    for c in conn.execute("SELECT id, name FROM budget_categories WHERE user_id = ?", (user_id,)).fetchall():
        if any(re.search(rf"\b{re.escape(w)}\b", low) for w in re.findall(r"\w{3,}", c["name"].lower())):
            return dict(c)
    return None


def _sentence(s):
    s = s.strip(" ,.-")
    return s[:1].upper() + s[1:] if s else s


def parse(text, user_id, kind=None):
    """Returns the entry a sentence describes. `kind` forces the type (the
    person tapped a different one in the preview)."""
    text = re.sub(r"\s+", " ", (text or "")).strip()[:MAX_LEN]
    today = scheduler.today_local(user_id)
    if not text:
        return None
    if kind not in KINDS:
        kind = None
    currency = db.get_setting(user_id, "currency", "ETB") or "ETB"
    body = text

    prefix = re.match(r"^(note|habit|to-?do|task|expense|income|weight)\s*:\s*(.+)$", body, re.I)
    if prefix:
        body = prefix[2]
        forced = prefix[1].lower().replace("-", "")
        kind = kind or {"task": "todo"}.get(forced, forced)

    with db.get_conn() as conn:
        # Weight
        w = re.match(r"^(?:my )?(?:weight|weigh(?:ed)?|i weigh)\b\D{0,12}(\d{2,3}(?:\.\d+)?)\s*(?:kg)?$", body, re.I) \
            or re.match(r"^(\d{2,3}(?:\.\d+)?)\s*kg$", body, re.I)
        if (kind in (None, "weight")) and (w or kind == "weight"):
            m = w or re.search(r"(\d{2,3}(?:\.\d+)?)", body)
            if m and 1 <= float(m[1]) <= 500:
                return {"kind": "weight", "value": float(m[1]), "title": f"{float(m[1]):g} kg", "date": today.isoformat()}
            return {"kind": "weight", "error": "Add a number in kg, like 71.4", "title": body}

        # Food
        eat = _EAT_WORDS.match(body)
        if kind == "food" or (kind is None and eat):
            rest = body[eat.end():] if eat else body
            meal_m = re.search(r"\b(?:for |at )?(breakfast|lunch|dinner|snack)\b", rest, re.I)
            meal = meal_m[1].lower() if meal_m else "snack"
            if meal_m:
                rest = _cut(rest, meal_m)
            d, rest = extract_date(rest, today)
            g_m = re.search(r"\b(\d{1,4})\s*(?:g|grams?)\b(?:\s+of)?", rest, re.I)
            grams = float(g_m[1]) if g_m else 100.0
            if g_m:
                rest = _cut(rest, g_m)
            rest = re.sub(r"^(a|an|some|the)\s+", "", rest.strip(), flags=re.I)
            food = _find_food(rest, conn, user_id)
            if food:
                return {"kind": "food", "title": food["name"], "grams": grams, "meal": meal, "food": food,
                        "calories": round(food["calories"] * grams / 100),
                        "date": (d if d and d <= today else today).isoformat()}
            if kind == "food":
                return {"kind": "food", "error": "Not in the food list. Search for it on the Nutrition page", "title": _sentence(rest)}

        # Money
        cur = rf"(?:etb|birr|br|{re.escape(currency)}|\$|€|£)"
        signed = re.match(rf"^([+-])\s*{_NUM}\s*{cur}?\b\s*(.*)$", body, re.I)
        with_cur = re.search(rf"(?:\b{_NUM}\s*{cur}(?!\w)|(?<!\w){cur}\s*{_NUM}\b)", body, re.I)
        leading = re.match(rf"^{_NUM}\s+(?!am\b|pm\b|min|hour|day|week|month|year|times|x\b|km|pages?|st\b|nd\b|rd\b|th\b)(.+)$", body, re.I)
        trailing = re.match(rf"^(.+?)\s+{_NUM}$", body, re.I)
        first_word = re.split(r"\W", body.lower(), maxsplit=1)[0]
        spend_or_earn = _SPEND_WORDS.match(body) or _INCOME_WORDS.search(body) or first_word == "got"
        any_num = re.search(rf"\b{_NUM}\b", body, re.I)
        looks_dated = extract_date(body, today)[0] is not None and not (spend_or_earn or with_cur or signed)
        # "pay 5000 rent on Friday" hasn't happened yet: that's a to-do.
        when = extract_date(body, today)[0]
        still_to_do = kind is None and first_word in ("pay", "buy") and when is not None and when > today
        hit = None
        if still_to_do:
            pass
        elif signed:
            hit = _amount(signed[2], signed[3])
        elif with_cur:
            hit = _amount(with_cur[1] or with_cur[3], with_cur[2] or with_cur[4])
        elif spend_or_earn and any_num:
            hit = _amount(any_num[1], any_num[2])
        elif kind is None and not looks_dated:
            if leading and _amount(leading[1], leading[2]) >= 10:
                hit = _amount(leading[1], leading[2])
            elif trailing and first_word not in _TASK_WORDS and len(trailing[1].split()) <= 4 \
                    and _amount(trailing[2], trailing[3]) >= 20:
                hit = _amount(trailing[2], trailing[3])
        if hit is None and kind in ("expense", "income") and any_num:
            hit = _amount(any_num[1], any_num[2])

        if kind in ("expense", "income") or (kind is None and hit):
            if not hit:
                return {"kind": kind, "error": "Add an amount, like 350", "title": _sentence(body)}
            rest = body
            if signed:
                rest = signed[4]
            else:
                rest = _cut(body, with_cur or any_num)
            txn_date, rest = extract_date(rest, today)
            if txn_date and txn_date > today:
                txn_date = today
            is_income = bool((signed and signed[1] == "+") or _INCOME_WORDS.search(body)
                             or re.match(r"^got\b", body, re.I))
            rest = re.sub(r"^(?:i\s+)?(spent|spend|paid|pay|bought|buy|got paid|got|received|earned|cost)\b\s*", "", rest, flags=re.I)
            rest = re.sub(r"^(on|for|from|to|a|an|the)\s+", "", rest.strip(), flags=re.I)
            out_kind = kind or ("income" if is_income else "expense")
            description = _sentence(rest)[:200]
            category = _guess_category(description, conn, user_id) if out_kind == "expense" else None
            return {"kind": out_kind, "amount": min(round(hit, 2), 1_000_000_000), "title": description,
                    "category_id": category["id"] if category else None,
                    "category": category["name"] if category else None,
                    "currency": currency, "date": (txn_date or today).isoformat()}

    # Note
    if kind == "note":
        title = body if len(body) <= 60 else body[:57].rsplit(" ", 1)[0] + "…"
        return {"kind": "note", "title": _sentence(title), "body": body if len(body) > 60 else "", "date": today.isoformat()}

    # Habit
    recurrence, rest = extract_recurrence(body)
    if kind == "habit" or (kind is None and recurrence in ("daily", "weekly")):
        return {"kind": "habit", "title": _sentence(rest)[:200], "frequency": recurrence if recurrence in ("daily", "weekly", "monthly") else "daily"}

    # To-do, with or without a date
    rest = re.sub(r"^(?:please\s+)?(?:remind me|remember)(?: to| about)?\s+", "", rest, flags=re.I)
    due, rest = extract_date(rest, today)
    if due and due < today:
        due = today
    if recurrence in ("monthly", "yearly") and not due:
        due = today
    title = _sentence(rest)[:200] or _sentence(body)[:200]
    return {"kind": "todo", "title": title, "date": due.isoformat() if due else None,
            "recurrence": recurrence if due and recurrence in ("monthly", "yearly") else "once"}


def commit(entry, user_id):
    """Writes one parsed entry. Returns (kind-for-undo, row id)."""
    if not entry or entry.get("error"):
        raise ValueError(entry.get("error") if entry else "Nothing to add")
    kind, now = entry["kind"], db.now()
    if not entry.get("title") and kind not in ("expense", "income"):
        raise ValueError("Add a few words first")
    with db.get_conn() as conn:
        if kind == "todo" and entry["date"]:
            cur = conn.execute(
                "INSERT INTO reminders (user_id, title, next_due, recurrence, active, created_at) VALUES (?,?,?,?,1,?)",
                (user_id, entry["title"], entry["date"], entry["recurrence"], now))
            kind = "reminder"
        elif kind == "todo":
            cur = conn.execute("INSERT INTO todos (user_id, title, done, created_at) VALUES (?,?,0,?)",
                               (user_id, entry["title"], now))
        elif kind in ("expense", "income"):
            cur = conn.execute(
                "INSERT INTO transactions (user_id, date, type, category_id, description, amount, created_at) VALUES (?,?,?,?,?,?,?)",
                (user_id, entry["date"], kind, entry.get("category_id"), entry["title"], entry["amount"], now))
        elif kind == "note":
            cur = conn.execute("INSERT INTO notes (user_id, title, body, created_at, updated_at) VALUES (?,?,?,?,?)",
                               (user_id, entry["title"], entry.get("body", ""), now, now))
        elif kind == "habit":
            cur = conn.execute("INSERT INTO habits (user_id, title, frequency, active, created_at) VALUES (?,?,?,1,?)",
                               (user_id, entry["title"], entry["frequency"], now))
        elif kind == "weight":
            cur = conn.execute("INSERT INTO weight_entries (user_id, date, weight_kg, created_at) VALUES (?,?,?,?)",
                               (user_id, entry["date"], entry["value"], now))
        elif kind == "food":
            f = entry["food"]
            cur = conn.execute(
                "INSERT INTO food_log (user_id, date, source, custom_food_id, name, meal, servings, calories, "
                "protein_g, carbs_g, fat_g, fiber_g, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (user_id, entry["date"], "capture", None, f["name"], entry["meal"], entry["grams"] / 100,
                 f["calories"], f["protein_g"], f["carbs_g"], f["fat_g"], f["fiber_g"], now))
        else:
            raise ValueError("Unknown type")
        return kind, cur.lastrowid


def again(kind, row_id, user_id, meal=None):
    """Logs an earlier expense or food once more, dated today."""
    today = scheduler.today_local(user_id).isoformat()
    with db.get_conn() as conn:
        if kind == "food":
            r = conn.execute("SELECT * FROM food_log WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
            if r:
                meal = meal if meal in ("breakfast", "lunch", "dinner", "snack") else r["meal"]
                grams = r["servings"] * 100
                return {"kind": "food", "title": r["name"], "grams": grams, "meal": meal, "date": today,
                        "food": {k: r[k] for k in ("name", "calories", "protein_g", "carbs_g", "fat_g", "fiber_g")},
                        "calories": round(r["calories"] * r["servings"])}
        elif kind == "expense":
            r = conn.execute("SELECT * FROM transactions WHERE id = ? AND user_id = ? AND type = 'expense'", (row_id, user_id)).fetchone()
            if r:
                return {"kind": "expense", "amount": r["amount"], "title": r["description"] or "", "category_id": r["category_id"],
                        "currency": db.get_setting(user_id, "currency", "ETB") or "ETB", "date": today}
    return None


def usual(user_id, meal):
    """What this person logs over and over: one tap each on Today and in the
    Add sheet. Foods are the ones they eat at this meal."""
    since = (scheduler.today_local(user_id) - timedelta(days=60)).isoformat()
    with db.get_conn() as conn:
        spend = conn.execute(
            "SELECT MAX(id) AS id, description AS name, amount, COUNT(*) AS n FROM transactions WHERE user_id = ? AND type = 'expense' "
            "AND date >= ? AND description IS NOT NULL AND description != '' GROUP BY lower(description), amount HAVING COUNT(*) > 1 "
            "ORDER BY n DESC, id DESC LIMIT 4", (user_id, since)).fetchall()
        eat = conn.execute(
            "SELECT MAX(id) AS id, name, servings, calories, COUNT(*) AS n FROM food_log WHERE user_id = ? AND date >= ? AND meal = ? "
            "GROUP BY lower(name) ORDER BY n DESC, id DESC LIMIT 6", (user_id, since, meal)).fetchall()
    return {"meal": meal,
            "expense": [{"id": r["id"], "name": r["name"], "amount": r["amount"]} for r in spend],
            "food": [{"id": r["id"], "name": r["name"], "grams": round(r["servings"] * 100), "kcal": round(r["calories"] * r["servings"])} for r in eat]}


def undo(kind, row_id, user_id):
    """Removes a just-captured row. Only the owner's, and only while fresh."""
    table = _TABLE.get(kind)
    if not table:
        return False
    with db.get_conn() as conn:
        row = conn.execute(f"SELECT id FROM {table} WHERE id = ? AND user_id = ? AND created_at >= ?",
                           (row_id, user_id, db.now() - UNDO_WINDOW_SECONDS)).fetchone()
        if not row:
            return False
        if kind == "habit":
            conn.execute("DELETE FROM habit_checkins WHERE habit_id = ?", (row_id,))
        conn.execute(f"DELETE FROM {table} WHERE id = ? AND user_id = ?", (row_id, user_id))
    return True
