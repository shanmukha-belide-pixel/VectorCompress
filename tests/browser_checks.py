"""Optional Chrome/Playwright integration tests against the running local site.

Use real wheel events here. Scrolling elements into view through automation can
succeed even when the Streamlit component prevents actual users from scrolling.
"""
import os
import unittest
from playwright.sync_api import sync_playwright


class BrowserChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = sync_playwright().start()
        cls.browser = cls.p.chromium.launch(channel="chrome", headless=True)
        cls.page = cls.browser.new_page(viewport={"width":1280,"height":680})
        cls.errors = []
        cls.page.on("pageerror", lambda e: cls.errors.append(str(e)))
        cls.page.set_default_timeout(60000)
        cls.page.goto(os.environ.get('TEST_SITE','http://127.0.0.1:8521'))
        cls.frame = cls.page.frame_locator("iframe").first
        cls.frame.locator("#rank").wait_for()
        cls.app = cls.frame.locator("#app")

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.p.stop()

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def open_page(self, index):
        self.page.set_viewport_size({"width":1280,"height":680})
        if self.frame.locator("body.landing").count():
            self.frame.locator(".intro .primary").click()
        self.frame.locator("nav button").nth(index).click()
        self.frame.locator("body:not(.pending)").wait_for()
        if index == 4:
            self.frame.locator(".gallery").wait_for()
        if index == 5:
            self.frame.locator("#steps").wait_for()

    def offsets(self):
        return self.app.evaluate("""el => [el.scrollTop,el.scrollHeight-el.clientHeight,
                                     el.scrollWidth-el.clientWidth]""")

    def test_pages(self):
        for index in range(7):
            self.open_page(index)
            self.assertEqual(self.offsets()[0], 0)
            for w,h in [(1280,680),(1024,700),(768,680),(390,690),(320,600)]:
                with self.subTest(section=index, width=w):
                    self.page.set_viewport_size({"width":w,"height":h})
                    self.page.wait_for_timeout(370)
                    self.page.mouse.move(w*.75,300)
                    self.page.mouse.wheel(0,-20000)
                    self.page.wait_for_timeout(200)
                    self.assertLessEqual(self.offsets()[0],1)
                    self.page.mouse.wheel(0,20000)
                    self.page.wait_for_timeout(320)
                    y, maximum, overflow = self.offsets()
                    self.assertGreater(maximum,0)
                    self.assertLessEqual(abs(y-maximum),1)
                    self.assertLessEqual(overflow,1)

    def test_host_while_scores_stalled(self):
        """Neither a delayed score request nor a failed one can block hosting."""
        self.open_page(0)
        find = self.frame.locator
        pending = []
        def hold(route):
            pending.append(route)
        def fake_host(route):
            route.fulfill(content_type="text/html", body="""<main>Host ready</main>
                <script>parent.postMessage({type:'classroom-ready'}, '*')</script>""")
        # Exercise the actual lobby without starting a public room during the suite.
        self.page.route("**/best?*", hold)
        self.page.route("**/?code=*&access=*&theme=*", fake_host)
        try:
            find(".classEntry").click()
            find("#hostLive").wait_for()
            self.assertIn("Loading scores",find("#boardRows").inner_text())
            find("#hostLive").click(timeout=2500)
            self.frame.frame_locator('iframe[title="Live classroom"]').get_by_text("Host ready").wait_for(timeout=4000)
            find(".hostStart").wait_for(state="hidden",timeout=2500)
            self.assertTrue(pending)
            find(".liveBar button").click()
            find("dialog").wait_for(state="hidden")
            find(".classEntry").click()
            self.frame.get_by_text("Retry scores",exact=True).wait_for(timeout=8000)
            find(".localOnly").click(timeout=2500)
            find(".liveBar button").click()
        finally:
            self.page.unroute("**/best?*",hold)
            self.page.unroute("**/?code=*&access=*&theme=*",fake_host)
            # The lobby has already aborted these fetches on timeout or host entry.
            pending.clear()
            if find("dialog[open]").count():
                self.page.keyboard.press("Escape")

    def test_keyboard(self):
        self.open_page(1)
        for key, end in [("End",True),("Home",False),("PageDown",True),("PageUp",False)]:
            self.page.keyboard.press(key)
            self.page.wait_for_timeout(550)
            y, maximum, _ = self.offsets()
            if end:
                self.assertGreater(y,0)
            else:
                self.assertLessEqual(y,1)
        rank = self.frame.locator("#rank")
        initial = int(rank.input_value())
        rank.focus()
        for i in (1,2):
            self.page.keyboard.press("ArrowRight")
            self.frame.locator(".tag.purple").filter(has_text="k = "+str(initial+i)).wait_for()
            self.assertTrue(rank.evaluate("el=>document.activeElement===el"))

    def test_divider_and_lab(self):
        self.open_page(1)
        self.frame.get_by_text("Slider", exact=True).click()
        self.frame.get_by_title("Expand and zoom comparison").click()
        slider = self.frame.locator("dialog .cut")
        slider.click(position={"x":100,"y":90})
        slider.focus()
        self.page.keyboard.press("ArrowRight")
        cut = slider.get_attribute("aria-valuenow")
        self.page.keyboard.press("Escape")
        self.assertEqual(self.frame.locator("main .cut").get_attribute("aria-valuenow"),cut)
        self.frame.get_by_text("Side by side",exact=True).click()
        self.open_page(5)
        field = self.frame.locator("#matrix")
        field.fill("5 5\n5 5")
        self.frame.get_by_title("Switch theme").click()
        self.assertEqual(field.input_value(), "5 5\n5 5")
        self.open_page(6)
        self.open_page(5)
        self.assertEqual(field.input_value(), "5 5\n5 5")

    def test_pixel_comparison(self):
        self.open_page(1)
        find = self.frame.locator
        for rank, average in [(153,"4.15"),(305,"1.56"),(576,"0.00")]:
            field = find("#num")
            field.fill(str(rank))
            field.press("Enter")
            find(".tag.purple").filter(has_text=f"Compressed · k = {rank}").wait_for()
            find("#proofLine button").click()
            self.assertIn(average+" / 255",find(".proofFacts").inner_text())
            find('[data-gain="16"]').click()
            self.assertEqual(find('[data-gain="16"]').get_attribute("aria-pressed"),"true")
            self.page.keyboard.press("Escape")
        self.assertIn("Exact match",find("#proofLine").inner_text())
        self.open_page(4)
        find('.gallery img[alt="Rank 576"]').click()
        find(".compare").wait_for()
        self.assertEqual(find("#num").input_value(),"576")

    def test_challenge(self):
        from uuid import uuid4
        self.open_page(0)
        find=self.frame.locator
        before=find("#rank").input_value()
        self.assertEqual(find(".creditLine").count(),0)
        find(".challengePromo button").click()
        find("body:not(.pending)").wait_for()
        find("#nickname").fill("Test player")
        # Keep automation scores out of the classroom standings.
        find("#roomCode").fill("QA"+uuid4().hex[:9])
        find("#startMatch").click()
        scenes=set()
        questions=set()
        for index in range(10):
            find(".candidate:enabled").first.wait_for()
            question=find(".roundTools h3").inner_text()
            self.assertTrue(question.strip())
            self.assertNotIn(question,questions)
            questions.add(question)
            self.assertIn(f"Round {index+1} / 10",find(".matchInfo").inner_text())
            self.assertIn("s",find("#timeLeft").inner_text())
            paths=[img.get_attribute("src") for img in find(".candidate img").all()]
            self.assertEqual(len(set(paths)),2)
            key=paths[0].split("-")[0]
            self.assertEqual(key,paths[1].split("-")[0])
            self.assertNotIn(key,scenes)
            scenes.add(key)
            self.assertEqual(find("#challenge canvas, #differenceToggle, .winner").count(),0)
            if index%2:
                self.page.keyboard.press("b")
            else:
                find(".candidate").first.click()
        find(".resultsBox").wait_for()
        self.assertIn("Test player",find(".leagueTable").inner_text())
        self.assertEqual(find(".leagueTable tbody tr").count(),1)
        find(".finishBtns .primary").click()
        find("body:not(.pending)").wait_for()
        self.assertEqual(find("#nickname").input_value(),"")
        self.page.keyboard.press("Escape")
        find("dialog").wait_for(state="hidden")
        self.assertEqual(find("#rank").input_value(),before)

    def test_recommendation(self):
        self.open_page(1)
        self.frame.get_by_title("Quick guide").click()
        self.frame.locator("dialog .primary").click()
        ratio = self.frame.locator("dialog [name=ratio]")
        ratio.fill("999")
        self.frame.locator("dialog .primary").click()
        self.frame.locator("dialog[open] .note").wait_for()
        self.assertEqual(ratio.input_value(),"999")
        self.page.keyboard.press("Escape")


if __name__ == "__main__":
    unittest.main(verbosity=2)
