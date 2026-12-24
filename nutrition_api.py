"""Food search.

The main database ships with the app (reference/foods.tsv.gz): 13,124 foods
from USDA FoodData Central, public domain. SR Legacy covers plain
ingredients, FNDDS covers cooked dishes. That makes a search instant, with no
key, no rate limit and nothing to go down.

On top of it:
  - everyday names (common_foods.py) and Ethiopian dishes come first. The
    dishes are worked out here from their ingredients, so they are estimates.
  - packaged products come from Open Food Facts, by barcode or by name, and
    only when asked for: its rules allow 15 product reads and 10 searches a
    minute, and no search-as-you-type.

All values are per 100 g.
"""
import difflib
import gzip
import logging
import re
import time
from functools import lru_cache

import requests

import common_foods
import config

logger = logging.getLogger(__name__)

_KEYS = ("calories", "protein_g", "carbs_g", "fat_g", "fiber_g")
_SAME = {"maize": "corn", "aubergine": "eggplant", "courgette": "zucchini", "prawn": "shrimp", "yoghurt": "yogurt",
         "chilli": "chili", "crisps": "chips", "porridge": "oatmeal", "sambusa": "samosa", "bunna": "coffee", "buna": "coffee",
         "shai": "tea", "shay": "tea", "dabo": "bread", "asa": "fish", "mince": "ground", "minced": "ground", "soda": "soda",
         "coke": "cola", "capsicum": "pepper", "coriander": "cilantro", "groundnut": "peanut", "groundnuts": "peanut", "burger": "hamburger", "veggie": "vegetable", "veggies": "vegetable", "veg": "vegetable", "vege": "vegetable",
         "spag": "spaghetti", "tuna fish": "tuna", "omelet": "omelette", "fries": "fry", "chai": "tea", "mac": "macaroni", "yog": "yogurt"}
# Words that join foods or say nothing about them
_JOIN = r"\b(?:with|and|plus|w|n)\b|[&+,/]"
_SKIP = {"with", "and", "of", "the", "a", "an", "some", "in", "on", "my", "plus", "for", "w", "n", "no", "or", "to"}
# Entries that are rarely what someone means, unless they typed the word.
_ODD = {"babyfood": 30, "infant": 30, "formula": 12, "fast": 6, "restaurant": 6, "ns": 6, "nfs": -3, "frozen": 5, "canned": 5,
        "dehydrated": 8, "powder": 7, "dry": 5, "imitation": 8, "salt": 3, "alaska": 14, "navajo": 14, "hopi": 14, "usda": 6,
        "flavored": 5, "substitute": 8, "skin": 3, "baby": 14, "ingredient": 8, "restaurants": 6, "raw": 1, "fat": 2}


def _stem(w):
    w = _SAME.get(w, w)
    if len(w) > 4 and w.endswith("ies"):
        return w[:-3] + "y"
    if len(w) > 4 and w.endswith("oes"):
        return w[:-2]
    return w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w


def _words(s):
    return [_stem(w) for w in re.findall(r"[a-z]+|\d+%?", s.lower())]


@lru_cache(maxsize=1)
def _db():
    rows, by_id = [], {}
    with gzip.open(config.BASE_DIR / "reference" / "foods.tsv.gz", "rt", encoding="utf-8") as f:
        for line in f:
            i, kind, name, *vals, portions = line.rstrip("\n").split("\t")
            row = {"id": int(i), "dish": kind == "d", "name": name, "words": _words(name),
                   "v": tuple(float(v) for v in vals), "portions": portions}
            rows.append(row)
            by_id[row["id"]] = row
    vocab = {w for r in rows for w in r["words"]} | {w for n in _everyday() for w in _words(n["name"])}
    return rows, by_id, vocab


def _portions(text):
    return [{"label": p.rsplit("=", 1)[0], "grams": float(p.rsplit("=", 1)[1])} for p in text.split("|") if p]


def _food(name, v, source, portions=(), brand="", fdc_id=None):
    name = re.sub(r",? N[FS]S?( as to [\w ]+)?$", "", name)  # USDA shorthand for "not specified"
    return {"fdc_id": fdc_id, "name": name, "brand": brand, "generic": source != "package", "source": source,
            "portions": list(portions), **dict(zip(_KEYS, (round(x, 1) for x in v)))}


# A usual serving for the everyday names, in grams (USDA portion weights,
# except injera and shiro, which are typical home servings).
_SERVING = {
    "Banana": ("1 medium", 118), "Apple": ("1 medium", 182), "Orange": ("1 medium", 131), "Mango": ("1 cup, pieces", 165),
    "Avocado": ("Half", 100), "Egg, whole, raw": ("1 large", 50), "Egg, boiled": ("1 large", 50), "Potato, boiled": ("1 medium", 136), "Pasta or spaghetti, cooked": ("1 cup", 140), "White rice, cooked": ("1 cup", 158), "Vegetable rice (rice with vegetables)": ("1 cup", 165), "Vegetables, mixed, cooked": ("Half a cup", 91), "Brown rice, cooked": ("1 cup", 195),
    "Injera (teff flatbread)": ("Half a large one, about", 150), "Bread, white": ("1 slice", 25), "Bread, whole wheat": ("1 slice", 28),
    "Milk, whole": ("1 cup", 244), "Milk, skim": ("1 cup", 245), "Butter": ("1 tbsp", 14), "Olive oil": ("1 tbsp", 13.5),
    "Peanut butter": ("1 tbsp", 16), "Almonds": ("A handful", 28), "Lentils, cooked": ("1 cup", 198), "Chickpeas, cooked": ("1 cup", 164),
    "Carrot": ("1 medium", 61), "Tomato": ("1 medium", 123), "Onion": ("1 medium", 110), "Broccoli": ("1 cup", 91), "Spinach": ("1 cup", 30),
}
# Dishes: (names, [(USDA id or a dish above, grams)], cooked weight, serving)
_BERBERE, _OIL, _GHEE, _ONION, _GARLIC = 171329, 172336, 171314, 2709795, 2709786
_DISHES = [
    ("Shiro wat", [(174288, 120), (_ONION, 150), (_OIL, 45), (_BERBERE, 15), (_GARLIC, 10)], 750, ("1 ladle", 150)),
    ("Misir wat (red lentil stew)", [(172420, 200), (_ONION, 200), (_OIL, 50), (_BERBERE, 20), (_GARLIC, 10)], 900, ("1 ladle", 150)),
    ("Kik alicha (split pea stew)", [(172428, 200), (_ONION, 150), (_OIL, 40), (_GARLIC, 10)], 800, ("1 ladle", 150)),
    ("Doro wat (chicken stew with egg)", [(173614, 600), (_ONION, 800), (_GHEE, 80), (_BERBERE, 40), (_GARLIC, 20), (171287, 250)], 1500, ("1 serving", 250)),
    ("Key wat (beef stew)", [(168670, 500), (_ONION, 400), (_GHEE, 60), (_BERBERE, 30), (_GARLIC, 10)], 950, ("1 serving", 200)),
    ("Tibs (fried beef)", [(168670, 500), (_ONION, 150), (_GHEE, 40)], 480, ("1 serving", 200)),
    ("Kitfo", [(171790, 500), (_GHEE, 90)], 585, ("1 serving", 200)),
    ("Gomen (collard greens)", [(2709576, 500), (_ONION, 100), (_OIL, 40), (_GARLIC, 10)], 480, ("1 serving", 120)),
    ("Tikil gomen (cabbage, potato and carrot)", [(169975, 500), (170440, 300), (2709660, 200), (_ONION, 100), (_OIL, 45)], 950, ("1 serving", 120)),
    ("Fosolia (green beans and carrot)", [(169141, 400), (2709660, 150), (_ONION, 100), (_OIL, 35)], 620, ("1 serving", 120)),
    ("Injera firfir", [("Injera (teff flatbread)", 300), (_ONION, 100), (_OIL, 35), (_BERBERE, 12)], 520, ("1 plate", 300)),
    ("Kinche (cracked wheat)", [(170688, 200), (_GHEE, 30)], 700, ("1 bowl", 250)),
    ("Genfo (barley porridge)", [(169739, 250), (_GHEE, 60), (_BERBERE, 5)], 900, ("1 bowl", 250)),
    ("Chechebsa (fried flatbread)", [(169761, 300), (_GHEE, 70), (_BERBERE, 10)], 500, ("1 plate", 200)),
    ("Ful (fava beans)", [(173753, 400), (_ONION, 50), (2709719, 80), (_OIL, 30)], 560, ("1 bowl", 250)),
    ("Azifa (lentil salad)", [(172420, 200), (_ONION, 60), (_OIL, 30)], 600, ("1 serving", 120)),
    ("Kolo (roasted barley and peanut)", [(170284, 900), (172430, 100)], 950, ("A handful", 30)),
    ("Beyaynetu (fasting platter with injera)", [("Injera (teff flatbread)", 300), ("Shiro wat", 100), ("Misir wat (red lentil stew)", 100),
     ("Kik alicha (split pea stew)", 100), ("Gomen (collard greens)", 80), ("Tikil gomen (cabbage, potato and carrot)", 80)], 760, ("1 platter for one", 760)),
]


@lru_cache(maxsize=1)
def _everyday():
    """The short everyday list, without anything that needs the big file."""
    out = []
    for name, *v in common_foods.COMMON_FOODS:
        if name.startswith("Shiro"):
            continue  # the recipe below replaces it
        s = _SERVING.get(name)
        out.append(_food(name, v, "usda", [{"label": s[0], "grams": s[1]}] if s else []))
    return out


@lru_cache(maxsize=1)
def _dishes():
    by_id = _db()[1]
    known = {f["name"]: tuple(f[k] for k in _KEYS) for f in _everyday()}
    out = []
    for name, parts, cooked, serving in _DISHES:
        total = [0.0] * 5
        for ref, grams in parts:
            v = known[ref] if isinstance(ref, str) else by_id[ref]["v"]
            total = [t + x * grams / 100 for t, x in zip(total, v)]
        per100 = tuple(t * 100 / cooked for t in total)
        known[name] = per100
        out.append(_food(name, per100, "estimate", [{"label": serving[0], "grams": serving[1]}]))
    return out


def _match(q, words):
    """How well the typed words fit a name, or None if one is missing."""
    score = 0
    for i, w in enumerate(q):
        if w in words:
            score += 10 + (6 if i == 0 and words[0] == w else 0)
        elif len(w) > 1 and any(n.startswith(w) for n in words):
            score += 7 + (5 if i == 0 and words[0].startswith(w) else 0)
        else:
            return None
    return score


def _fix_typos(q, vocab):
    out = []
    for w in q:
        if len(w) > 3 and w not in vocab and not any(v.startswith(w) for v in vocab):
            near = difflib.get_close_matches(w, vocab, n=1, cutoff=.74)
            w = near[0] if near else w
        out.append(w)
    return out


def search_foods(query, page_size=20):
    if len(query.strip()) < 2:
        return []
    q = [w for w in _words(query) if w not in _SKIP][:6] or _words(query)[:6]
    if not q:
        return []
    rows, _, vocab = _db()
    found = _search(q, rows, page_size)
    # "eggs and bread", "rice with veggies": also each food on its own, so a
    # plate that isn't in the list can be logged in two taps.
    parts = [p for p in ([w for w in _words(x) if w not in _SKIP] for x in re.split(_JOIN, query.lower())) if p]
    if len(parts) > 1:
        whole = found[:max(4, page_size - 3 * len(parts))]
        seen = {f["name"] for f in whole}
        for p in parts[:4]:
            got = _search(p, rows, 6) or _search(_fix_typos(p, vocab), rows, 6)
            whole += [f for f in got if f["name"] not in seen][:3]
            seen |= {f["name"] for f in whole}
        if whole:
            return whole
    if not found:
        fixed = _fix_typos(q, vocab)
        if fixed != q:
            found = _search(fixed, rows, page_size)
        # Still nothing for the whole phrase: the best answer for part of it
        if not found and len(fixed) > 1:
            tries = [_search(fixed[:i] + fixed[i + 1:], rows, page_size) for i in range(len(fixed))]
            found = max(tries, key=lambda t: (len(t) > 0) * 100 - len(t))
    return found


def _search(q, rows, page_size):
    first = []
    for f in _everyday() + _dishes():
        words = _words(f["name"])
        s = _match(q, words)
        if s is not None:
            first.append((-s, len(words), f))
    first.sort(key=lambda x: x[:2])
    asked = set(q)
    scored = []
    for r in rows:
        s = _match(q, r["words"])
        # The same dish is listed three times over for how much fat went in
        if s is None or (r["name"].endswith((", no added fat", ", fat added")) and "fat" not in asked):
            continue
        s -= len(r["words"]) * .9 + sum(p for w, p in _ODD.items() if w in r["words"] and w not in asked)
        scored.append((-(s + (3 if r["dish"] else 0)), len(r["name"]), r))
    scored.sort(key=lambda x: x[:2])
    out = [f for _, _, f in first[:5]]
    seen = {f["name"].lower() for f in out}
    for _, _, r in scored:
        if len(out) >= page_size:
            break
        if r["name"].lower() not in seen:
            seen.add(r["name"].lower())
            out.append(_food(r["name"], r["v"], "usda", _portions(r["portions"]), fdc_id=r["id"]))
    return out


def best_match(phrase):
    """One confident answer for quick capture, or None."""
    got = search_foods(phrase, 1)
    q = _words(phrase)
    return got[0] if got and q and all(any(n == w for n in _words(got[0]["name"])) for w in q) else None


# ── Packaged products ────────────────────────────────────────────────────

_OFF = "https://world.openfoodfacts.org"
# Name search has its own service. The old /cgi/search.pl fails at random.
_OFF_SEARCH = "https://search.openfoodfacts.org/search"
_FIELDS = "code,product_name,product_name_en,brands,nutriments,serving_quantity,serving_size"
_HEADERS = {"User-Agent": f"LifeHub/2.0 ({config.FOOD_API_CONTACT})"}
_cache = {}


class FoodServiceDown(Exception):
    """The product database didn't answer. Not the same as 'no match'."""


def _get(path, params):
    key = (path, tuple(sorted(params.items())))
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < 86400:
        return hit[1]
    try:
        resp = requests.get(path if path.startswith("http") else _OFF + path, params=params, headers=_HEADERS, timeout=8)
        data = {} if resp.status_code == 404 else (resp.raise_for_status() or resp.json())
    except (requests.RequestException, ValueError) as exc:
        logger.warning("Open Food Facts: %s", exc)
        raise FoodServiceDown from exc
    if len(_cache) > 500:
        _cache.clear()
    _cache[key] = (time.time(), data)
    return data


def _num(v, hi):
    try:
        return min(max(float(v), 0.0), hi)
    except (TypeError, ValueError):
        return None


def _product(p):
    n = p.get("nutriments") or {}
    kcal = _num(n.get("energy-kcal_100g"), 2000)
    if kcal is None:
        kj = _num(n.get("energy_100g"), 8400)
        kcal = kj / 4.184 if kj is not None else None
    name = (p.get("product_name") or p.get("product_name_en") or "").strip()
    if kcal is None or not name:
        return None  # without calories it can't be logged
    v = [kcal] + [_num(n.get(k), 100) or 0 for k in ("proteins_100g", "carbohydrates_100g", "fat_100g", "fiber_100g")]
    grams = _num(p.get("serving_quantity"), 2000)
    portions = [{"label": f"1 serving ({p.get('serving_size')})" if p.get("serving_size") else "1 serving", "grams": grams}] if grams else []
    brand = p.get("brands") or ""
    return _food(name[:160], v, "package", portions, (brand if isinstance(brand, str) else ", ".join(brand)).split(",")[0].strip()[:60])


def lookup_barcode(code):
    code = re.sub(r"\D", "", code or "")
    if not 8 <= len(code) <= 14:
        return None
    data = _get(f"/api/v2/product/{code}", {"fields": _FIELDS})
    return _product(data.get("product") or {})


def search_products(query, page_size=20):
    # The search service reads its query as Lucene syntax: letters and digits only
    q = " ".join(w for w in re.findall(r"[^\W_]+", query.lower()[:80]) if w not in _SKIP)
    if len(q) < 2:
        return []
    data = _get(_OFF_SEARCH, {"q": q, "langs": "en", "page_size": page_size, "fields": _FIELDS})
    return [f for f in map(_product, data.get("hits") or []) if f]
