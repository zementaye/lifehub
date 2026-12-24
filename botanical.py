"""Draws the adey abeba (Bidens macroptera) used in the week review, and on
Today when the browser can't run the 3D meadow (static/meadow.js): thin branching stems, narrow
toothed leaves, eight ribbed petals round a disc of florets. All of it is
plain SVG path data built from a fixed seed, so the same day always looks the
same. templates/_plate.html puts the pieces on the page."""
import math
import random
from functools import lru_cache

W, H = 620, 232


def _n(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def _petal(rng, length, width):
    """One ray floret pointing up from the origin: narrow at the base, widest
    past the middle, with the small notches the real one has at its tip."""
    L, w = length * rng.uniform(.93, 1.05), width * rng.uniform(.92, 1.06)
    lean = rng.uniform(-1.1, 1.1)
    d = (f"M{_n(-1.3)},-4C{_n(-w * .62)},{_n(-L * .3)} {_n(-w + lean * .4)},{_n(-L * .6)} {_n(-w * .66 + lean)},{_n(-L * .93)}"
         f"Q{_n(-w * .42 + lean)},{_n(-L * 1.01)} {_n(-w * .24 + lean)},{_n(-L * .965)}"
         f"Q{_n(lean)},{_n(-L * 1.05)} {_n(w * .24 + lean)},{_n(-L * .965)}"
         f"Q{_n(w * .42 + lean)},{_n(-L * 1.01)} {_n(w * .66 + lean)},{_n(-L * .93)}"
         f"C{_n(w + lean * .4)},{_n(-L * .6)} {_n(w * .62)},{_n(-L * .3)} 1.3,-4Z")
    ribs = "".join(
        f"M{_n(k * .5)},-6Q{_n(k * w * .55)},{_n(-L * .5)} {_n(k * w * .38 + lean * .9)},{_n(-L * rng.uniform(.78, .9))}"
        for k in (-1, -.36, .36, 1))
    return d, ribs


@lru_cache(maxsize=64)
def _head(seed):
    rng = random.Random(seed)
    petals = []
    for i in range(8):
        d, ribs = _petal(rng, 25, 6.9)
        petals.append({"d": d, "ribs": ribs, "a": round(i * 45 + rng.uniform(-5, 5), 1), "back": i % 2 == 1})
    petals.sort(key=lambda p: not p["back"])
    florets = []
    for i in range(1, 40):
        r, a = 1.02 * math.sqrt(i), i * 2.39996
        florets.append((round(r * math.cos(a), 1), round(r * math.sin(a), 1), "o" if i > 24 else "i"))
    return {"petals": petals, "florets": florets}


def _leaf(length, width):
    """A narrow toothed leaflet along +x, with its midrib."""
    up, down, teeth = [], [], 5
    for i in range(1, teeth + 1):
        t = i / (teeth + 1)
        w = width * math.sin(math.pi * t ** .8)
        x = length * t
        up.append(f"L{_n(x)},{_n(-w)}L{_n(x + length * .015)},{_n(-w * .78)}")
        down.append(f"L{_n(x + length * .015)},{_n(w * .78)}L{_n(x)},{_n(w)}")
    return f"M0,0{''.join(up)}L{_n(length)},0{''.join(reversed(down))}Z", f"M0,0L{_n(length * .94)},0"


def _curve(p0, p1, p2, t):
    x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0]
    y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]
    dx = 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0])
    dy = 2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1])
    return x, y, math.degrees(math.atan2(dy, dx))


# Where each head sits (x, y, size, sideways turn, how far it faces up),
# filled in this order so one flower or fourteen both look composed.
_SPOTS = [
    (430, 74, 1.12, -8, .86), (338, 118, .92, -18, .74), (522, 112, .96, 16, .78), (268, 78, .8, -14, .8),
    (586, 62, .78, 12, .84), (384, 160, .72, -10, .62), (478, 166, .74, 10, .64), (214, 134, .72, -22, .7),
    (562, 172, .66, 18, .62), (306, 172, .62, -16, .6), (352, 52, .7, -6, .82), (508, 46, .66, 8, .82),
    (160, 100, .62, -20, .74), (246, 180, .56, -14, .6),
]
MAX = len(_SPOTS)


def plate(items, spots=None):
    """items: [{"key", "done"}]. Returns stems, leaves and heads to draw."""
    stems, leaves, heads = [], [], []
    for i, item in enumerate(items[:MAX]):
        x, y, s, turn, face = (spots or _SPOTS)[i]
        r = random.Random(100 + i)
        foot = (x * .62 + 160 + r.uniform(-10, 10), H + 14)
        bend = (foot[0] + (x - foot[0]) * .3, y + (H - y) * .42)
        stems.append({"d": f"M{_n(foot[0])},{_n(foot[1])}Q{_n(bend[0])},{_n(bend[1])} {x},{y}", "w": round(1 + .7 * s, 2)})
        for t, side in ((.34, 1), (.38, -1), (.66, -1 if i % 2 else 1)):
            if y > 150 and t > .6:
                continue
            lx, ly, ang = _curve(foot, bend, (x, y), t)
            size = (30 if t < .5 else 17) * (.7 + .4 * s) * r.uniform(.9, 1.1)
            for off, k in ((0, 1), (34, .58), (-34, .58)):
                d, rib = _leaf(size * k, size * k * .13)
                leaves.append({"d": d, "rib": rib, "x": _n(lx), "y": _n(ly), "a": _n(ang + side * 46 + off)})
        heads.append({**item, "x": x, "y": y, "s": s, "turn": turn, "face": face, **_head(i % 7)})
    # Only as wide as what's drawn, so three flowers aren't lost in a space
    # made for fourteen (and stay readable on a phone).
    xs = [h["x"] for h in heads] or [430]
    x0 = min(min(xs) - 44, 340)
    return {"stems": stems, "leaves": leaves, "heads": heads, "x": x0, "w": max(max(xs) + 40, 560) - x0, "h": H}


@lru_cache(maxsize=256)
def bloom(done, total):
    """One eight-petalled flower, filled as far round as the day got. Any
    progress shows at least one petal, and only a full day fills all eight."""
    lit = 8 if total and done >= total else min(7, max(1, round(8 * done / total))) if done and total else 0
    rng = random.Random(7)
    petals = []
    for i in range(8):
        d, ribs = _petal(rng, 25, 6.9)
        petals.append({"d": d, "ribs": ribs, "a": 45 * i, "on": i < lit})
    return {"petals": petals, "florets": _head(1)["florets"]}
