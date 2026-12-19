"""Run with python tests/test_app.py from the repository root (Playwright + Chromium)."""
import json
import shutil
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright


class TimeBalance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = ThreadingHTTPServer(("127.0.0.1", 0), SimpleHTTPRequestHandler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)
        cls.url = f"http://127.0.0.1:{server.server_port}/"
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = p = self.browser.new_page(viewport={"width": 390, "height": 844})
        self.addCleanup(p.context.close)
        self.errors = []
        self.dialogs = []
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("dialog", lambda d: (self.dialogs.append(d.message), d.accept()))
        p.set_default_timeout(4000)
        p.goto(self.url)
        p.evaluate("navigator.serviceWorker.ready.then(() => true)")

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def save(self, start="08:00", end="17:00", pause="30"):
        for key, value in dict(datum="2026-03-01", kommen=start, gehen=end,
                               pause=pause, sollzeit="8").items():
            self.page.fill("#" + key, value)
        self.page.click("#speichernButton")

    def test_times(self):
        for pause in ["-30", "541", "0.5", ""]:
            self.save(pause=pause)
        self.assertEqual(self.page.evaluate("eintraege.length"), 0)
        self.save()
        self.save()
        self.assertEqual(self.page.inner_text("#saldo"), "0h 30min")
        self.save("22:00", "06:00")
        self.assertIn("Folgetag", self.dialogs[-1])
        self.assertEqual(self.page.inner_text("#saldo"), "0h 0min")
        self.page.context.set_offline(True)
        self.page.reload()
        self.assertEqual(self.page.evaluate("eintraege.length"), 2)

    def test_calendar(self):
        p = self.page
        self.save()
        p.fill("#nachtragMonat", "2026-03")
        p.fill("#nachtragStunden", "2")
        p.get_by_text("Nachtrag speichern", exact=True).click()
        p.evaluate("aktuellerKalenderMonat = new Date(2026, 2, 31)")
        p.locator(".tab-btn").nth(1).click()
        day = p.locator(".kalender-tag:not(.leer)").first
        self.assertIn("2h 30min", day.inner_text())
        day.click()
        self.assertEqual(p.locator("#selectedDateDetails button", has_text="Löschen").count(), 2)
        p.evaluate("naechsterMonat()")
        self.assertIn("April", p.inner_text("#kalenderTitel"))
        day.click()
        p.fill("#quickKommen", "09:00")
        p.fill("#quickGehen", "16:00")
        p.click("#selectedDateDetails button:first-of-type")
        self.assertEqual(p.evaluate("eintraege.length"), 3)

    def test_backup(self):
        p = self.page
        self.save()
        backup = p.evaluate("erstelleBackupDaten()")
        backup["version"] = "1.7"
        p.locator(".tab-btn").nth(2).click()
        for change in [{"datum": "2026-02-30"}, {"ueberstunden": 50}, {"pause": -1}, {}]:
            data = dict(backup, eintraege=[dict(backup["eintraege"][0], **change)])
            self.dialogs.clear()
            p.set_input_files("#importDatei", dict(name="test.json", mimeType="application/json",
                                                   buffer=json.dumps(data).encode()))
            p.wait_for_function("!document.querySelector('#importDatei').value")
            self.assertIn("fehlgeschlagen" if change else "erfolgreich", self.dialogs[-1])
            self.assertEqual(p.evaluate("JSON.parse(localStorage.timebalance_eintraege)"),
                             backup["eintraege"])


if __name__ == "__main__":
    unittest.main()
