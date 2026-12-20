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


def deal(code, name):
    deck = json.loads((ROOT / "assets" / "league.json").read_text(encoding="utf8"))
    # Keep the same set for the whole class. Shuffle order and sides per attempt.
    photos = random.Random("class-v1:"+code).sample(deck, ROUNDS)
    rng = random.SystemRandom()
    rng.shuffle(photos)
    cards, answers = [], []
    for photo in photos:
        left = rng.randrange(2)
        paths = [f'league/{photo["key"]}-{left ^ n}.png' for n in range(2)]
        cards.append(dict(title=photo["title"], paths=paths))
        answers.append("A" if left == photo["original"] else "B")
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
