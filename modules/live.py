"""Phone challenge with separate host, Wi-Fi and online player listeners."""
import base64
import io
import ipaddress
import json
import mimetypes
import re
import secrets
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs

import qrcode
from . import league
from .online import Online

FRONT = league.ROOT / "frontend"
PRIVATE = [ipaddress.ip_network(n) for n in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")]
FILES = {"live.html","live.js","live.css","inter.woff2","mark.svg","league/scene01.jpg","league/scene02.jpg"}
DURATION = league.LIMIT / 1000


def wifi_address():
    # Asking the OS for a route does not require an internet connection or send a packet.
    candidates = []
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        try:
            sock.connect(("192.0.2.1", 9))
            candidates.append(sock.getsockname()[0])
        except OSError:
            pass
    try:
        candidates.extend(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    for host in candidates:
        if any(ipaddress.ip_address(host) in net for net in PRIVATE):
            return host
    raise ValueError("Connect this laptop to a private Wi-Fi network, then open the room again.")


def make_qr(url):
    out=io.BytesIO()
    qrcode.make(url,box_size=12,border=4).save(out,format="PNG")
    return "data:image/png;base64,"+base64.b64encode(out.getvalue()).decode("ascii")


class Room:
    def __init__(self, code, db=league.DATABASE):
        self.code=league.room_code(code)
        self.db=db
        self.token=secrets.token_urlsafe(10)
        self.players={}
        self.game=0
        self.reset()

    def reset(self):
        self.game+=1
        self.phase="lobby"
        self.index=0
        self.until=0
        self.saved=False
        self.key, self.deal = league.deal(self.code,"Host")
        for p in self.players.values():
            p.update(self.fresh())

    def fresh(self):
        return dict(score=0,ms=0,choice=None,flips=[secrets.randbelow(2) for _ in range(league.ROUNDS)])

    def advance(self,now):
        if self.phase=="lobby":
            self.players={k:p for k,p in self.players.items() if now-p["seen"]<40}
        while self.phase in ("countdown","play","pause") and now>=self.until:
            if self.phase=="play":
                for p in self.players.values():
                    if p["choice"] is None:
                        p["ms"]+=league.LIMIT
                self.phase="pause"
                self.until+=1
            else:
                if self.phase=="pause":
                    self.index+=1
                if self.index==league.ROUNDS:
                    self.phase="finished"
                    break
                for p in self.players.values():
                    p["choice"]=None
                self.phase="play"
                self.opened=self.until
                self.until+=DURATION
        if self.phase=="finished" and not self.saved:
            league.leaderboard(self.code,path=self.db,entries=[
                (p["name"],p["score"],p["ms"]) for p in self.players.values()])
            self.saved=True

    def rows(self):
        ordered=sorted(self.players.values(),key=lambda p:(-p["score"],p["ms"],p["name"].casefold()))
        result=[]
        previous=None
        for i,p in enumerate(ordered):
            key=p["score"],p["ms"]
            if key!=previous:
                place=i+1
            previous=key
            result.append(dict(place=place,name=p["name"],score=p["score"],ms=p["ms"],
                               answered=p["choice"] is not None))
        return result

    def handle(self,req,host=False,now=None):
        now=time.monotonic() if now is None else now
        self.advance(now)
        op=req.get("op")
        pid=req.get("pid","")
        if not isinstance(pid,str):
            raise ValueError("Invalid player.")
        p=self.players.get(pid)
        if p:
            p["seen"]=now
        if op=="join" and not p:
            if self.phase!="lobby":
                raise ValueError("This match has started. Wait for the next game.")
            name=league.player_name(req.get("name",""))
            if len(self.players)>=80:
                raise ValueError("This room is full.")
            if any(name.casefold()==q["name"].casefold() for q in self.players.values()):
                raise ValueError("That nickname is taken. Try another one.")
            pid=secrets.token_urlsafe(20)
            p=self.players[pid]=dict(name=name,seen=now,**self.fresh())
        elif op=="leave" and p and self.phase=="lobby":
            self.players.pop(pid)
            p=None
        elif op=="start" and host and self.phase=="lobby":
            if not self.players:
                raise ValueError("Wait for a player to join.")
            self.phase="countdown"
            self.until=now+5
        elif op=="again" and host and self.phase=="finished":
            self.reset()
        elif op=="vote" and p and self.phase=="play" and p["choice"] is None:
            if req.get("game")==self.game and req.get("round")==self.index:
                choice=req.get("choice")
                if choice not in ("A","B"):
                    raise ValueError("Choose A or B.")
                p["choice"]=choice
                answer=self.key["answers"][self.index]
                if p["flips"][self.index]:
                    answer="B" if answer=="A" else "A"
                p["score"]+=int(choice==answer)
                p["ms"]+=max(0,int((now-self.opened)*1000))
                if all(player["choice"] for player in self.players.values()):
                    self.until=now
                    self.advance(now)
        elif op not in ("state","join","vote","leave","open"):
            raise ValueError("That action is unavailable.")
        state=dict(code=self.code,phase=self.phase,game=self.game,round=self.index,
                   remaining=max(0,round((self.until-now)*1000)),rows=self.rows())
        if self.phase in ("play","pause"):
            state["question"]=self.deal["cards"][self.index]["question"]
        if p:
            state.update(pid=pid,name=p["name"],choice=p["choice"])
            # Send the current and upcoming pairs early so phones can cache them.
            def paths(i):
                files=self.deal["cards"][i]["paths"]
                return files[::-1] if p["flips"][i] else files
            if self.index<league.ROUNDS:
                state["images"]=paths(self.index)
                focus=self.deal["cards"][self.index]["focus"]
                state["focus"]=focus[::-1] if focus and p["flips"][self.index] else focus
                if self.index+1<league.ROUNDS:
                    state["preload"]=paths(self.index+1)
        return state


class Server(ThreadingHTTPServer):
    request_queue_size=128
    daemon_threads=True


class LiveService:
    def __init__(self,db=league.DATABASE,lan_port=8523):
        self.lock=threading.RLock()
        self.db=db
        self.port=lan_port
        self.room=self.lan=None
        self.public=self.tunnel=None
        self.invite=self.qr=""
        self.secret=secrets.token_urlsafe(24)
        self.local=self.listen("127.0.0.1",0,True)
        self.url=f"http://127.0.0.1:{self.local.server_port}/{self.secret}/"
        self.closed=threading.Event()
        threading.Thread(target=self.maintain,daemon=True).start()

    def listen(self,address,port,host):
        server=Server((address,port),Handler)
        server.service=self
        server.host_view=host
        threading.Thread(target=server.serve_forever,kwargs={"poll_interval":.15},daemon=True).start()
        return server

    def maintain(self):
        while not self.closed.wait(1):
            with self.lock:
                if self.room:
                    if time.monotonic()-self.last_host>1800:
                        self.stop()
                    else:
                        self.room.advance(time.monotonic())

    def stop(self):
        self.room=None
        self.stop_online()
        self.invite=self.qr=""
        if self.lan:
            self.lan.shutdown()
            self.lan.server_close()
            self.lan=None

    def stop_online(self):
        if self.tunnel:
            self.tunnel.close()
            self.tunnel=None
        if self.public:
            self.public.shutdown()
            self.public.server_close()
            self.public=None

    def open_players(self,mode):
        if mode=="online":
            self.stop_online()
            self.public=self.listen("127.0.0.1",0,False)
            self.tunnel=Online(self.public,self.room.token)
            self.invite=self.qr=""
        else:
            if not self.lan:
                address=wifi_address()
                try:
                    self.lan=self.listen(address,self.port,False)
                except OSError as exc:
                    raise ValueError("Cannot open Wi-Fi play. Try mobile data instead.") from exc
            self.stop_online()
            self.invite=f"http://{self.lan.server_address[0]}:{self.lan.server_port}/{self.room.token}/"
            self.qr=make_qr(self.invite)

    def access_info(self,reply,known):
        if self.tunnel:
            reply.update(access=self.tunnel.phase,connection=self.tunnel.message)
            if self.tunnel.phase=="online" and self.invite!=self.tunnel.link:
                self.invite=self.tunnel.link
                self.qr=make_qr(self.invite)
            elif self.tunnel.phase=="failed":
                self.invite=self.qr=""
        else:
            reply.update(access="wifi",connection="")
        if known!=self.invite:
            reply.update(invite=self.invite,qr=self.qr)

    def close(self):
        self.closed.set()
        with self.lock:
            self.stop()
        self.local.shutdown()
        self.local.server_close()

    def request(self,data,host,token):
        with self.lock:
            if host:
                self.last_host=time.monotonic()
                if data.get("op")=="stop":
                    self.stop()
                    return {"phase":"closed"}
                if data.get("op")=="open" and not self.room:
                    self.room=Room(data.get("code","CLASS"),self.db)
                    try:
                        self.open_players(data.get("access","wifi"))
                    except (OSError,ValueError):
                        self.stop()
                        raise
                elif data.get("op") in ("online","wifi") and self.room:
                    if self.room.phase!="lobby":
                        raise ValueError("Change connections between matches.")
                    if data["op"]=="wifi" and self.tunnel and self.tunnel.phase=="online":
                        raise ValueError("End the online room before opening a Wi-Fi-only room.")
                    if data["op"]=="wifi" or not self.tunnel or self.tunnel.phase=="failed":
                        self.open_players(data["op"])
                    data=dict(op="state")
            if not self.room or (not host and token!=self.room.token):
                return {"phase":"closed"}
            reply=self.room.handle(data,host)
            if host:
                self.access_info(reply,data.get("known"))
            return reply


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(8)

    def route(self):
        host=self.server.host_view
        svc=self.server.service
        if self.server is svc.public:
            tunnel=svc.tunnel
            self.origin=tunnel.origin if tunnel else ""
            if not self.origin or "https://"+self.headers.get("Host","")!=self.origin:
                return None
        else:
            endpoint=f"{self.server.server_address[0]}:{self.server.server_port}"
            if self.headers.get("Host")!=endpoint:
                return None
            self.origin="http://"+endpoint
        room=svc.room
        token=svc.secret if host else (room.token if room else "")
        path=urlsplit(self.path).path
        if not token or not path.startswith("/"+token+"/"):
            return None
        return svc,host,token,path[len(token)+2:]

    def write_data(self,body,kind="application/json",status=200,cache=False,cors=None):
        self.send_response(status)
        self.send_header("Content-Type",kind)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","private, max-age=7200" if cache else "no-store")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("X-Robots-Tag","noindex, nofollow")
        if not self.server.host_view:
            self.send_header("Content-Security-Policy","default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
        self.send_header("X-Content-Type-Options","nosniff")
        if cors:
            self.send_header("Access-Control-Allow-Origin",cors)
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:
            pass

    def do_GET(self):
        route=self.route()
        if not route:
            return self.write_data(b"Room closed. Scan the current QR code.","text/plain",404)
        svc,host,_,name=route
        if name=="best" and host:
            origin=self.headers.get("Origin","")
            if not re.fullmatch(r"http://(localhost|127[.]0[.]0[.]1):[0-9]+",origin):
                return self.send_error(403)
            try:
                code=league.room_code(parse_qs(urlsplit(self.path).query).get("code",[""])[0])
                return self.write_data(json.dumps(league.leaderboard(code,path=svc.db)).encode(),cors=origin)
            except ValueError:
                return self.send_error(400)
        name=name or "live.html"
        if name not in FILES and not re.fullmatch(r"league/scene[0-9]{2}-[012][.]png",name):
            return self.send_error(404)
        file=FRONT/name
        if not file.is_file():
            return self.send_error(404)
        kind={".js":"text/javascript",".woff2":"font/woff2",".svg":"image/svg+xml"}.get(file.suffix)
        content=file.read_bytes()
        if name=="live.html":
            content=content.replace(b"__ROLE__",b"host" if host else b"player")
        self.write_data(content,kind or mimetypes.guess_type(name)[0] or "application/octet-stream",
                        cache=name.startswith("league/"))

    def do_POST(self):
        route=self.route()
        if not route or route[-1]!="events":
            return self.write_data(b'{"phase":"closed"}')
        svc,host,token,_=route
        if self.headers.get("Origin")!=self.origin or self.headers.get_content_type()!="application/json":
            return self.send_error(403)
        try:
            size=int(self.headers.get("Content-Length","0"))
            if not 0<size<=2048:
                raise ValueError("Invalid request size.")
            req=json.loads(self.rfile.read(size))
            if not isinstance(req,dict):
                raise ValueError("Invalid request.")
            if not host and req.get("op") not in ("state","vote","join","leave"):
                raise ValueError("That action is unavailable.")
            reply=svc.request(req,host,token)
        except ValueError as exc:
            reply={"error":str(exc)}
        self.write_data(json.dumps(reply).encode())
