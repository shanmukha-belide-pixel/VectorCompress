"""SVD integrity and isolated classroom tournament checks."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
from PIL import Image
from threadpoolctl import threadpool_limits

from modules import league
from modules.svd_compression import decompose, reconstruct, truncate
from modules.quality_metrics import quality

ROOT = Path(__file__).resolve().parents[1]


def pixels(key, side):
    with Image.open(ROOT/"frontend"/"league"/f"{key}-{side}.png") as im:
        a=np.array(im)
        return a[None] if a.ndim==2 else a.transpose(2,0,1)


class LeagueTests(unittest.TestCase):
    def setUp(self):
        temp=TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db=Path(temp.name)/"scores.sqlite3"

    def test_subtle_pairs(self):
        deck=json.loads((ROOT/"assets"/"league.json").read_text(encoding="utf8"))
        self.assertEqual(len({p["key"] for p in deck}),15)
        with threadpool_limits(limits=2,user_api="blas"):
            for p in deck:
                with self.subTest(photo=p["title"]):
                    a=pixels(p["key"],p["original"])
                    b=pixels(p["key"],1-p["original"])
                    q=quality(a,b)
                    self.assertGreaterEqual(q["ssim"],.95)
                    self.assertLess(q["ssim"],1)
                    self.assertGreaterEqual(q["psnr"],35)
                    expected=reconstruct(truncate(decompose(a),p["k"]))
                    np.testing.assert_allclose(b,expected,atol=1,rtol=0)

    def test_equal_deals(self):
        def keys(name):
            match,reply=league.deal("TEAM",name)
            self.assertEqual(len(reply["cards"]),10)
            self.assertNotIn("answers",reply)
            return {s["title"] for s in reply["cards"]}
        self.assertEqual(len(keys("Ana")),10)
        self.assertEqual(keys("Ana"),keys("Ben"))

    def test_server_grading_and_timeout(self):
        session={}
        run=league.handle(session,dict(op="start",code="team",name="Pat"),self.db)
        choices=[dict(choice=x,ms=1000) for x in session["match"]["answers"]]
        choices[-1]["ms"]=15000
        choices[0]["choice"]=""
        final=dict(op="finish",game=run["game"],choices=choices,score=10)
        reply=league.handle(session,final,self.db)
        self.assertEqual(reply["result"]["score"],8)
        self.assertEqual(reply["result"]["ms"],38000)
        with self.assertRaises(ValueError):
            league.handle(session,final,self.db)

    def test_best_score_and_ties(self):
        def add(name,score,time):
            return league.leaderboard("TEAM",(name,score,time),self.db)
        add("Nova",8,25000)
        add("nova",6,12000)
        add("Sam",9,40000)
        add("Max",8,20000)
        rows=add("Ria",8,20000)
        self.assertEqual([row["place"] for row in rows],[1,2,2,4])
        self.assertEqual(rows[-1]["name"],"Nova")
        self.assertEqual(add("Nova",8,19000)[1]["name"],"Nova")
        self.assertFalse(league.leaderboard("OTHER",path=self.db))

    def test_simultaneous_players(self):
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(lambda n:league.leaderboard("ROOM",(str(n),n,29000),self.db),range(10)))
        self.assertEqual(len(league.leaderboard("ROOM",path=self.db)),10)

    def test_validation(self):
        for name in ("", "<b>test</b>", "a"*21):
            with self.assertRaises(ValueError):
                league.player_name(name)
        with self.assertRaises(ValueError):
            league.room_code("!?")
        match,reply=league.deal("CLASS","Ada")
        with self.assertRaises(ValueError):
            league.finish(match,dict(game=reply["game"],choices=[]),self.db)
