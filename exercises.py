"""The exercise library: 897 exercises with muscles, equipment and steps, from
the public-domain Free Exercise DB (reference/exercises.json.gz)."""
import gzip
import json
import re
from functools import lru_cache

import common_exercises
import config

# The short names people use in a gym, matched to the library's own.
_ALIAS = {
    "bench press": "Barbell Bench Press - Medium Grip", "incline bench press": "Barbell Incline Bench Press - Medium Grip",
    "decline bench press": "Decline Barbell Bench Press", "incline dumbbell press": "Incline Dumbbell Press", "dumbbell fly": "Dumbbell Flyes",
    "cable fly": "Cable Crossover", "chest press machine": "Machine Bench Press", "push-up": "Pushups", "dip": "Dips - Triceps Version",
    "deadlift": "Barbell Deadlift", "bent-over row": "Bent Over Barbell Row", "dumbbell row": "One-Arm Dumbbell Row", "t-bar row": "T-Bar Row with Handle",
    "seated cable row": "Seated Cable Rows", "lat pulldown": "Wide-Grip Lat Pulldown", "pull-up": "Pullups", "chin-up": "Chin-Up",
    "back extension": "Hyperextensions (Back Extensions)", "shrug": "Barbell Shrug", "squat": "Barbell Squat", "front squat": "Front Barbell Squat",
    "leg extension": "Leg Extensions", "leg curl": "Lying Leg Curls", "calf raise": "Standing Calf Raises", "standing calf raise": "Standing Calf Raises",
    "seated calf raise": "Seated Calf Raise", "hip thrust": "Barbell Hip Thrust", "lunge": "Dumbbell Lunges", "walking lunge": "Barbell Walking Lunge",
    "overhead press": "Standing Military Press", "lateral raise": "Side Lateral Raise", "front raise": "Front Dumbbell Raise",
    "rear delt fly": "Seated Bent-Over Rear Delt Raise", "bicep curl": "Dumbbell Bicep Curl", "barbell curl": "Barbell Curl", "dumbbell curl": "Dumbbell Bicep Curl",
    "hammer curl": "Hammer Curls", "tricep pushdown": "Triceps Pushdown", "triceps pushdown": "Triceps Pushdown", "skull crusher": "EZ-Bar Skullcrusher",
    "crunch": "Crunches", "sit-up": "Sit-Up", "hanging leg raise": "Hanging Leg Raise", "romanian deadlift": "Romanian Deadlift",
    "arnold press": "Arnold Dumbbell Press", "upright row": "Upright Barbell Row", "concentration curl": "Concentration Curls",
    "close-grip bench press": "Close-Grip Barbell Bench Press", "seated dumbbell shoulder press": "Dumbbell Shoulder Press",
    "kettlebell swing": "One-Arm Kettlebell Swings", "ab wheel rollout": "Ab Roller", "farmer's carry": "Farmer's Walk", "jump rope": "Rope Jumping",
    "stationary bike": "Recumbent Bike", "rowing machine": "Rowing, Stationary", "elliptical": "Elliptical Trainer", "stair climber": "Stairmaster",
    "treadmill": "Jogging, Treadmill", "glute bridge": "Barbell Glute Bridge", "cable curl": "Standing Biceps Cable Curl",
    "overhead tricep extension": "Standing Dumbbell Triceps Extension", "bulgarian split squat": "Split Squat with Dumbbells", "behind-the-neck press": "Standing Barbell Press Behind Neck",
}


@lru_cache(maxsize=1)
def _all():
    with gzip.open(config.BASE_DIR / "reference" / "exercises.json.gz", "rt", encoding="utf-8") as f:
        return {n: {"name": n, "equipment": e, "muscle": m, "also": a, "steps": s, "category": c} for n, e, m, a, s, c in json.load(f)}


@lru_cache(maxsize=1)
def _lower():
    return {n.lower(): n for n in _all()}


def info(name):
    """Muscles, equipment and steps for a name, or None for one of your own."""
    low = re.sub(r"\s+", " ", (name or "").strip().lower())
    return _all().get(_lower().get(_ALIAS.get(low, low).lower(), ""))


@lru_cache(maxsize=1)
def picker():
    """[name, muscle, equipment, everyday] for the browser to search."""
    out, seen = [], set()
    for n in common_exercises.COMMON_EXERCISES:
        x = info(n) or {}
        out.append([n, x.get("muscle", ""), x.get("equipment", ""), 1])
        seen.add(n.lower())
    out += [[n, x["muscle"], x["equipment"], 0] for n, x in _all().items() if n.lower() not in seen]
    return out


MUSCLES = ["chest", "shoulders", "biceps", "triceps", "lats", "middle back", "lower back", "abdominals", "quadriceps", "hamstrings", "glutes", "calves"]
