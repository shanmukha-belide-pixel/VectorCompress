"""Local, shared leaderboard for the classroom game."""
from contextlib import closing
import json
import os
from pathlib import Path
import random
import re
import sqlite3
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
DATABASE = Path(os.environ.get("VECTORCOMPRESS_DB", ROOT / ".local" / "scores.sqlite3"))
ROUNDS = 10
LIMIT = 15_000
QUESTIONS = {
    "compressed": "Which photo was compressed with SVD?",
    "layers": "Which version uses more SVD layers?",
    "storage": "Which needs less space for its SVD factors?",
    "sharp": "Which crop has sharper edges?",
    "light": "Which crop is brighter overall?",
    "shadows": "Which crop has more deep shadows?",
    "contrast": "Which crop has stronger contrast?",
    "color": "Which crop is more colorful?",
    "red": "Which crop looks warmer (more red than blue)?",
    "edges": "Which has stronger horizontal edges?",
}


def room_code(value):
    code = str(value).strip().upper()
    if not re.fullmatch(r"[A-Z0-9-]{1,12}", code):
        raise ValueError("Use 1–12 letters, digits or hyphens for the class code.")
    return code


def player_name(value):
    name = " ".join(str(value).split())
    if not 1 <= len(name) <= 20 or not all(c.isalnum() or c in " ._-" for c in name) or not any(c.isalnum() for c in name):
        raise ValueError("Choose a nickname of up to 20 characters using letters, numbers, spaces, dots, hyphens or underscores.")
    return name


def leaderboard(code, entry=None, path=DATABASE, *, entries=()):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=5)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS scores(
            room TEXT, player TEXT, name TEXT, score INTEGER, elapsed INTEGER,
            PRIMARY KEY(room, player))""")
        for name, score, elapsed in ([entry] if entry else entries):
            db.execute("""INSERT INTO scores VALUES(?,?,?,?,?)
                ON CONFLICT(room,player) DO UPDATE SET
                name=excluded.name, score=excluded.score, elapsed=excluded.elapsed
                WHERE excluded.score>scores.score OR
                (excluded.score=scores.score AND excluded.elapsed<scores.elapsed)""",
                       (code, name.casefold(), name, score, elapsed))
        rows = db.execute("""SELECT name, score, elapsed,
                     rank() OVER (ORDER BY score DESC, elapsed ASC)
                     FROM scores WHERE room=? ORDER BY score DESC, elapsed, player""",
                          (code,)).fetchall()
    return [dict(name=n, score=s, ms=t, place=p) for n,s,t,p in rows]


def questions(code):
    deck = json.loads((ROOT/"assets"/"league.json").read_text(encoding="utf8"))
    stats = json.loads((ROOT/"assets"/"questions.json").read_text(encoding="utf8"))
    # Classmates get the same tasks, even when playing separately.
    rng = random.Random("class-v1:"+code)
    photos = rng.sample(deck, ROUNDS)
    for kind in ("color","red","shadows","edges","contrast","light","sharp",
                 "compressed","layers","storage"):
        if kind in ("compressed","layers","storage"):
            photo = rng.choice(photos)
            compressed = 1-photo["original"]
            files = [0,1] if kind=="compressed" else [compressed,2]
            target = compressed if kind=="compressed" else int(kind=="storage")
            focus = None
        else:
            ranked = sorted(photos,key=lambda p:stats[p["key"]][kind]["margin"],reverse=True)
            photo = rng.choice(ranked[:2])
            metric = stats[photo["key"]][kind]
            files, target, focus = [0,1],metric["winner"],metric["focus"]
        photos.remove(photo)
        yield photo,kind,files,target,focus


def deal(code, name):
    tasks = list(questions(code))
    rng = random.SystemRandom()
    # Mix full-frame comparisons among the crop questions.
    full, areas = tasks[-3:],tasks[:-3]
    rng.shuffle(full)
    rng.shuffle(areas)
    for pos,task in zip((1,4,7),full):
        areas.insert(pos+rng.randrange(2),task)
    cards, answers = [], []
    for photo,kind,files,target,focus in areas:
        left = rng.randrange(2)
        paths = [f'league/{photo["key"]}-{files[left ^ n]}.png' for n in range(2)]
        cards.append(dict(title=photo["title"], paths=paths, question=QUESTIONS[kind],
                          focus=[focus[left],focus[1-left]] if focus else None))
        answers.append("A" if left == target else "B")
    token = uuid4().hex
    return (dict(id=token, code=code, name=name, answers=answers),
            dict(game=token, code=code, name=name, cards=cards, limit=LIMIT))


def finish(match, submitted, path=DATABASE):
    if not match or submitted.get("game") != match["id"]:
        raise ValueError("That match has expired. Start a new game.")
    choices = submitted.get("choices")
    if not isinstance(choices, list) or len(choices) != ROUNDS:
        raise ValueError("Complete all ten rounds before submitting.")
    score = elapsed = 0
    for item, answer in zip(choices, match["answers"]):
        if not isinstance(item, dict):
            raise ValueError("Invalid response.")
        choice, ms = item.get("choice"), item.get("ms")
        if choice not in ("A","B","") or type(ms) is not int or not 0 <= ms <= LIMIT:
            raise ValueError("Invalid choice or time.")
        timeout = not choice or ms >= LIMIT
        elapsed += LIMIT if timeout else ms
        score += int(not timeout and choice == answer)
    code, name = match["code"], match["name"]
    rows = leaderboard(code, (name,score,elapsed), path)
    best = next(row for row in rows if row["name"].casefold() == name.casefold())
    return dict(code=code, rows=rows, result=dict(name=name,score=score,ms=elapsed,best=best))


def handle(session, event, path=DATABASE):
    op = event.get("op")
    if op == "finish":
        result = finish(session.get("match"), event, path)
        session.pop("match",None)
        return result
    code = room_code(event.get("code",""))
    if op == "start":
        session["match"], reply = deal(code, player_name(event.get("name","")))
        return reply
    if op == "board":
        return dict(code=code, rows=leaderboard(code, path=path))
    raise ValueError("Unknown competition action.")
