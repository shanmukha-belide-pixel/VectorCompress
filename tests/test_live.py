"""Deterministic classroom tests without opening a network listener."""
import unittest
import tempfile
from pathlib import Path
from modules.live import Room
from modules.league import leaderboard


class LiveTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name)/"scores.db"
        self.room = Room("DEMO", self.db)
        self.a = self.request("join", 0, name="Ivy")["pid"]
        self.b = self.request("join", 1, name="Alex")["pid"]

    def request(self, op, now, host=False, **fields):
        return self.room.handle(dict(op=op, **fields), host, now)

    def test_control_and_identity(self):
        with self.assertRaises(ValueError):
            self.request("start", 2, pid=self.a)
        with self.assertRaises(ValueError):
            self.request("join", 2, name="IVY")
        self.assertEqual(self.request("state", 3, pid=self.a)["name"], "Ivy")
        self.assertNotIn("pid",self.request("state", 3))
        self.request("start", 4, host=True)
        with self.assertRaises(ValueError):
            self.request("join", 5, name="Late")
        self.assertEqual(self.request("state", 8)["phase"], "countdown")
        left, right = [self.request("state", 9, pid=pid) for pid in (self.a,self.b)]
        self.assertEqual(set(left["images"]), set(right["images"]))
        self.assertNotIn("answers", left)

    def test_timeout_and_stale_votes(self):
        self.request("start", 3, host=True)
        self.request("vote", 9, game=1, round=0, pid=self.a, choice="A")
        self.request("vote", 10, game=1, round=0, pid=self.a, choice="B")
        self.assertEqual(self.room.players[self.a]["choice"], "A")
        self.assertEqual(self.request("state", 23)["phase"], "pause")
        self.assertEqual(self.room.players[self.b]["ms"], 15000)
        self.request("vote", 24, game=1, round=0, pid=self.b, choice="A")
        self.assertIsNone(self.room.players[self.b]["choice"])
        self.assertEqual(self.request("state", 168)["phase"], "finished")
        self.assertEqual(leaderboard("DEMO", path=self.db)[1]["ms"], 150000)

    def test_shared_match(self):
        self.request("start", 2, host=True)
        for i in range(10):
            for j,pid in enumerate((self.a,self.b)):
                player = self.room.players[pid]
                state = self.request("state", 8+3*i+j, pid=pid)
                card = self.room.deal["cards"][i]
                self.assertEqual(state["question"],card["question"])
                order = -1 if player["flips"][i] else 1
                self.assertEqual(state["images"],card["paths"][::order])
                self.assertEqual(state["focus"],card["focus"][::order] if card["focus"] else None)
                answer = self.room.key["answers"][i]
                if player["flips"][i]:
                    answer = "B" if answer=="A" else "A"
                result = self.request("vote", 8+3*i+j, game=1, round=i, pid=pid, choice=answer)
                self.assertEqual(result["phase"], "pause" if j else "play")
                self.assertEqual(player["score"], i+1)
        result = self.request("state", 37)
        self.assertEqual(result["phase"], "finished")
        self.assertEqual([r["name"] for r in result["rows"]], ["Ivy","Alex"])
        self.assertEqual([r["ms"] for r in result["rows"]], [10000,20000])
        self.assertEqual(len(leaderboard("DEMO", path=self.db)), 2)
        result = self.request("again", 38, host=True)
        self.assertEqual(result["game"], 2)
        self.assertTrue(all(r["score"]==0 for r in result["rows"]))

    def test_lobby_cleanup(self):
        self.request("state", 38, pid=self.b)
        self.assertEqual(len(self.request("state", 41)["rows"]), 1)
        self.request("leave", 42, pid=self.b)
        with self.assertRaises(ValueError):
            self.request("start", 43, host=True)
