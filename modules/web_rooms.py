"""Room endpoints on the same origin as the deployed standalone website."""
from pathlib import Path
import secrets
import threading
import time
from .live import Room, make_qr
from .league import leaderboard, room_code

ROOT=Path(__file__).resolve().parents[1]
LOCK=threading.RLock()
ROOMS={}
PLAYERS={}
TTL=1800
MAX_ROOMS=40


def new_host():
    return secrets.token_urlsafe(24)


def active_host(token):
    with LOCK:
        _prune()
        return token in ROOMS


def _end(host):
    record=ROOMS.pop(host,None)
    if record:
        PLAYERS.pop(record["room"].token,None)


def _prune():
    now=time.monotonic()
    for key,record in list(ROOMS.items()):
        if now-record["seen"]>TTL:
            _end(key)


def page(token,owner):
    with LOCK:
        _prune()
        if not owner and token not in PLAYERS:
            return None
    html=(ROOT/"frontend"/"live.html").read_text(encoding="utf8")
    return (html.replace("__ROLE__", "host" if owner else "player")
            .replace('"mark.svg"','"/mark.svg"')
            .replace('href="live.css"','href="/live.css?v=15"')
            .replace('src="live.js"','src="/live.js?v=15"')).encode()


def scores(code):
    return leaderboard(room_code(code))


def event(token,owner,req,origin):
    op=req.get("op")
    if not owner and op not in ("join","vote","state","leave"):
        raise ValueError("Only the host can control this match.")
    with LOCK:
        _prune()
        host=token if owner else PLAYERS.get(token)
        if owner and op=="stop":
            _end(host)
            return {"phase":"closed"}
        if owner and op=="open" and host not in ROOMS:
            if len(ROOMS)>=MAX_ROOMS:
                raise ValueError("All live rooms are busy. Try again later.")
            room=Room(req.get("code","CLASS"))
            invite=origin+"/rooms/"+room.token+"/"
            ROOMS[host]=dict(room=room,seen=time.monotonic(),invite=invite,qr=make_qr(invite))
            PLAYERS[room.token]=host
        record=ROOMS.get(host)
        if not record:
            return {"phase":"closed"}
        if owner:
            record["seen"]=time.monotonic()
        reply=record["room"].handle(req,owner)
        if owner:
            reply.update(access="online",connection="")
            if req.get("known")!=record["invite"]:
                reply.update(invite=record["invite"],qr=record["qr"])
        else:
            for key in ("images","preload"):
                if key in reply:
                    reply[key]=["/"+path for path in reply[key]]
        return reply
