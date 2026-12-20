"""Online room lifecycle tests with a fake tunnel and a loopback player server."""
from http.client import HTTPConnection
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from modules.live import LiveService


class OnlineTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.s = LiveService(Path(tmp.name) / "test.db", lan_port=0)
        self.addCleanup(self.s.close)
        online = patch("modules.live.Online")
        self.tunnel = online.start().return_value
        self.addCleanup(online.stop)
        self.tunnel.phase = "connecting"
        self.tunnel.message = "Connecting"
        self.tunnel.origin = "https://class.example"
        self.opening = self.host("open", access="online", code="TEST")

    def host(self, op, **kwargs):
        return self.s.request(dict(op=op, **kwargs), True, "")

    def connect(self):
        self.tunnel.phase = "online"
        self.tunnel.link = self.tunnel.origin + "/" + self.s.room.token + "/"
        return self.host("state")

    def test_invite_requires_ready_link(self):
        self.assertFalse(self.opening.get("qr"))
        self.assertIsNone(self.s.lan)
        result = self.connect()
        self.assertEqual(result["invite"], self.tunnel.link)
        self.assertTrue(result["qr"].startswith("data:image/png;base64,"))
        self.assertNotIn("qr", self.host("state", known=result["invite"]))
        self.assertEqual(self.host("stop")["phase"], "closed")
        self.tunnel.close.assert_called_once()
        self.assertIsNone(self.s.public)

    def test_failed_tunnel_can_use_wifi(self):
        self.tunnel.phase = "failed"
        self.assertFalse(self.host("state").get("invite"))
        with patch("modules.live.wifi_address",return_value="127.0.0.1"):
            result = self.host("wifi")
        self.assertEqual(result["access"], "wifi")
        self.assertTrue(result["invite"].startswith("http://127.0.0.1:"))
        self.assertIsNone(self.s.public)
        self.assertIsNotNone(self.s.lan)

    def test_public_player_and_origin_checks(self):
        self.connect()
        def request(op, origin="https://class.example"):
            conn = HTTPConnection("127.0.0.1", self.s.public.server_port, timeout=3)
            try:
                conn.request("POST", "/" + self.s.room.token + "/events",
                             json.dumps({"op":op, "name":"Lou"}),
                             {"Content-Type":"application/json", "Host":"class.example",
                              "Origin":origin})
                res = conn.getresponse()
                return res.status, res.read()
            finally:
                conn.close()
        self.assertEqual(request("join", "https://other.example")[0], 403)
        player = json.loads(request("join")[1])
        self.assertEqual(player["name"], "Lou")
        self.assertNotIn("invite", player)
        self.assertNotIn("answers", player)
        for op in ("start", "stop", "online", "wifi", "again"):
            self.assertIn("error", json.loads(request(op)[1]))
        self.assertEqual(self.host("state")["phase"], "lobby")
