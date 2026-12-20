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
        self.page.click("#nav-eintrag")
        for key, value in dict(datum="2026-03-01", kommen=start, gehen=end,
                               pause=pause, sollzeit="8").items():
            self.page.fill("#" + key, value)
        self.page.click("#speichernButton")

    def test_absence(self):
        p = self.page
        p.click("#nav-einstellungen")
        p.select_option("#land", "BY")
        p.fill("#anspruch", "30")
        p.get_by_text("Einstellungen speichern", exact=True).click()
        p.reload()
        p.click("#nav-eintrag")
        p.click("#freiBox summary")
        p.fill("#von", "2025-12-31")
        p.fill("#bis", "2026-01-06")
        p.get_by_text("Abwesenheit speichern", exact=True).click()
        self.assertEqual(p.evaluate("eintraege.map(e => e.datum)"),
                         ["2025-12-31", "2026-01-02", "2026-01-05"])
        p.select_option("#freiArt", "krank")
        p.fill("#von", "2026-01-07")
        p.get_by_text("Abwesenheit speichern", exact=True).click()
        p.click("#nav-stat")
        p.fill("#jahrStat", "2026")
        self.assertIn("Resturlaub 28", p.inner_text("#bilanz"))
        self.assertIn("Krankheitstage 1", p.inner_text("#bilanz"))
        self.assertEqual(p.evaluate("pruefeBackup(erstelleBackupDaten()).length"), 4)
        self.assertEqual(p.evaluate("JSON.parse(localStorage.timebalance_auto).eintraege.length"), 3)
        p.evaluate("aktuellerKalenderMonat = new Date(2026, 0, 1)")
        p.locator(".tab-btn").nth(1).click()
        self.assertIn("Heilige Drei Könige", p.inner_text("#festListe"))
        self.assertEqual(p.locator(".feiertag").count(), 2)
        self.assertEqual(p.evaluate("feiertage(2026, 'SN')['2026-11-18']"), "Buß- und Bettag")
        self.assertEqual(p.evaluate("feiertage(2026, 'HE')['2026-04-06']"), "Ostermontag")

    def test_schedule(self):
        p = self.page
        p.click("#nav-einstellungen")
        p.get_by_text("Arbeitszeitmodell", exact=True).click()
        p.fill("#tag0", "7.5")
        p.fill("#tag1", "4")
        p.get_by_text("Einstellungen speichern", exact=True).click()
        p.reload()
        p.click("#nav-eintrag")
        p.fill("#datum", "2026-03-02")
        self.assertEqual(p.input_value("#sollzeit"), "7.5")
        p.click("#freiBox summary")
        p.select_option("#freiArt", "ausgleich")
        p.fill("#von", "2026-03-02")
        p.fill("#bis", "2026-03-03")
        p.get_by_text("Abwesenheit speichern", exact=True).click()
        self.assertEqual(p.evaluate("pruefeBackup(erstelleBackupDaten()).length"), 2)
        p.click("#nav-home")
        self.assertEqual(p.inner_text("#saldo"), "-11h 30min")
        p.click("#nav-stat")
        p.fill("#jahrStat", "2026")
        p.select_option("#vergleich", "2")
        self.assertIn("Differenz -11h 30min", p.inner_text("#delta"))
        p.evaluate("aktuellerKalenderMonat = new Date(2026, 2, 1)")
        p.click("#nav-kalender")
        self.assertEqual(p.locator(".ausgleich").count(), 2)

    def test_mobile(self):
        p = self.page
        for width in [320, 390]:
            p.set_viewport_size({"width": width, "height": 844})
            for nav in ["home", "kalender", "eintrag", "stat", "einstellungen"]:
                p.click("#nav-" + nav)
                self.assertTrue(p.evaluate("document.documentElement.scrollWidth <= innerWidth"), nav)
                self.assertTrue(p.is_visible("#" + nav + "-tab"))

    def test_clock(self):
        p = self.page
        p.clock.set_fixed_time("2026-02-02T08:00:00")
        p.click("#stempel")
        p.clock.set_fixed_time("2026-02-02T12:00:00")
        p.click("#pausieren")
        p.reload()
        p.clock.set_fixed_time("2026-02-02T12:30:00")
        p.click("#pausieren")
        p.clock.set_fixed_time("2026-02-02T16:30:00")
        p.click("#stempel")
        self.assertEqual(p.input_value("#pause"), "30")
        self.assertEqual(p.input_value("#kommen"), "08:00")
        self.assertEqual(p.input_value("#gehen"), "16:30")
        p.fill("#sollzeit", "8")
        p.click("#speichernButton")
        self.assertIsNone(p.evaluate("localStorage.getItem('timebalance_timer')"))
        p.evaluate("aktuellerKalenderMonat = new Date(2026, 1, 1)")
        p.locator(".tab-btn").nth(1).click()
        self.assertIn("0h 0min", p.inner_text("#kalender"))

    def test_forecast(self):
        p = self.page
        p.clock.set_fixed_time("2026-03-02T08:00:00")
        p.click("#nav-einstellungen")
        p.get_by_text("Arbeitszeitmodell", exact=True).click()
        p.fill("#tag0", "8")
        p.click("#regeln summary")
        p.select_option("#automatik", "1")
        p.get_by_text("Einstellungen speichern", exact=True).click()
        p.click("#nav-home")
        p.click("#stempel")
        self.assertIn("16:30", p.inner_text("#feierabend"))
        p.clock.set_fixed_time("2026-03-02T12:00:00")
        p.click("#pausieren")
        p.clock.set_fixed_time("2026-03-02T12:20:00")
        p.click("#pausieren")
        self.assertIn("16:30", p.inner_text("#feierabend"))
        p.clock.set_fixed_time("2026-03-02T16:30:00")
        p.click("#stempel")
        self.assertEqual(p.input_value("#pause"), "30")
        p.fill("#pause", "20")
        p.click("#speichernButton")
        self.assertEqual(p.inner_text("#saldo"), "0h 10min")
        self.assertEqual(p.evaluate("[360,361,540,541].map(m=>mindestpause(m,ladeEinstellungen()))"),
                         [0,30,30,45])

    def test_week_and_search(self):
        p = self.page
        p.click("#nav-eintrag")
        p.fill("#bemerkung", "Teamrunde")
        self.save()
        self.save("22:00", "06:00")
        p.click("#nav-eintrag")
        p.fill("#suche", "team")
        self.assertEqual(p.locator("#liste .eintrag:visible").count(), 1)
        p.fill("#sucheVon", "2026-03-02")
        self.assertEqual(p.locator("#liste .eintrag:visible").count(), 0)
        p.click("#nav-stat")
        p.fill("#wochenDatum", "2026-03-01")
        self.assertIn("Soll 30h 0min · Ist 16h 0min", p.inner_text("#wochenSumme"))
        p.fill("#wochenDatum", "2026-04-03")
        self.assertIn("Soll 24h 0min", p.inner_text("#wochenSumme"))

    def test_basic_wages(self):
        p = self.page
        p.click("#nav-einstellungen")
        self.assertEqual(p.locator("#saetze").count(), 0)
        p.check("#lohnAktiv")
        p.fill("#lohn", "16.30")
        p.get_by_text("Einstellungen speichern", exact=True).click()
        p.evaluate("""eintraege = [1,2,3,4,5].map(i=>berechneTag({datum:'2026-03-0'+i,
            kommen:'16:00',gehen:i===5?'01:45':'01:00',pause:30,sollzeit:8}));
            anzeigen()""")
        p.click("#nav-stat")
        p.fill("#jahrStat", "2026")
        p.select_option("#vergleich", "2")
        self.assertIn("40h 0min", p.inner_text("#geld"))
        self.assertIn("652,00", p.inner_text("#geld"))
        p.select_option("#vergleich", "11")
        self.assertIn("Monat: 0,00", p.inner_text("#geld"))
        self.assertIn("Jahr: 652,00", p.inner_text("#geld"))
        self.assertEqual(p.evaluate("""pruefeBackup({...erstelleBackupDaten(),
            einstellungen:{lohn:'16.30',nacht:'25',sonntag:'50',feiertag:'100'}}).length"""),5)

    def test_holiday_and_reminders(self):
        p = self.page
        p.clock.set_fixed_time("2026-05-01T10:00:00")
        p.evaluate("aktuellerKalenderMonat=new Date(2026,4,1)")
        p.click("#nav-kalender")
        p.locator("#bruecken button").first.click()
        self.assertEqual(p.input_value("#von"), "2026-05-15")
        p.get_by_text("Abwesenheit speichern", exact=True).click()
        p.click("#nav-einstellungen")
        p.click("#alarme summary")
        with p.expect_download() as download:
            p.get_by_text("Kalenderdatei laden (.ics)", exact=True).click()
        data = download.value.path().read_text()
        self.assertIn("DTSTART:20260504T080000", data)
        self.assertIn("DTSTART:20260504T163000", data)
        for day in ("01","02","14","15"):
            self.assertNotIn("DTSTART:202605"+day, data)
        self.assertEqual(data.count("BEGIN:VEVENT"), data.count("BEGIN:VALARM"))

    def test_minijob(self):
        p = self.page
        p.clock.set_fixed_time("2026-03-10T12:00:00")
        p.click("#nav-einstellungen")
        p.select_option("#beruf", "mini")
        p.check("#lohnAktiv")
        p.fill("#lohn", "13.90")
        p.get_by_text("Modell speichern", exact=True).click()
        p.reload()
        p.evaluate("""eintraege = [1,2,3].map(i=>berechneTag({datum:'2026-03-0'+i,
            kommen:'08:00',gehen:'18:30',pause:30,sollzeit:8})); anzeigen()""")
        self.assertIn("417,00", p.inner_text("#verdient"))
        self.assertIn("186,00", p.inner_text("#spielraum"))
        self.assertEqual(p.locator("#miniFrei").count(), 0)
        self.assertEqual(p.get_attribute("#miniBox","data-stufe"), "gruen")
        self.assertEqual(p.evaluate("""[79,80,100,101].map(h=>monatslohn(
            [{arbeitsstunden:h}], {lohn:'10',grenze_2026:'1000'},'2026-03').stufe)"""),
            ["gruen","gruen","gruen","rot"])
        for limit, status in [("500", ""), ("417", "Grenze erreicht"), ("400", "Grenze überschritten"), ("603", "")]:
            p.evaluate("limit=>miniKarte({...ladeEinstellungen(),grenze_2026:limit},'2026-03-10')", limit)
            self.assertEqual(p.is_visible("#miniHinweis"), bool(status))
            self.assertEqual(p.text_content("#miniHinweis"), status)
        p.click("#nav-stat")
        p.fill("#jahrStat","2026")
        self.assertIn("417,00",p.inner_text("#miniSumme"))
        self.assertEqual(p.locator("#miniMonate tr").count(),12)
        self.assertTrue(p.evaluate("document.documentElement.scrollWidth <= innerWidth"))

    def test_year_change(self):
        p = self.page
        p.clock.set_fixed_time("2026-12-31T12:00:00")
        p.click("#nav-einstellungen")
        p.select_option("#beruf", "mini")
        p.check("#lohnAktiv")
        p.fill("#lohn", "13.90")
        p.click("#neuerSatz")
        p.fill("#lohnListe input[type=date]", "2027-01-01")
        p.fill("#lohnListe input[type=number]", "14.60")
        p.get_by_text("Modell speichern", exact=True).click()
        p.reload()
        p.evaluate("""speichernInBrowser(['2026-12-31','2027-01-02','2027-02-02'].map(datum=>
            berechneTag({datum,kommen:'20:00',gehen:'01:00',pause:0,sollzeit:0})));
            anzeigen()""")
        self.assertIn("603,00", p.inner_text("#grenze"))
        self.assertIn("69,50", p.inner_text("#verdient"))
        p.clock.set_fixed_time("2027-01-01T10:00:00")
        p.evaluate("tick()")
        self.assertIn("633,00", p.inner_text("#grenze"))
        self.assertIn("73,00", p.inner_text("#verdient"))
        p.click("#nav-stat")
        p.fill("#jahrStat", "2027")
        self.assertIn("73,00", p.inner_text("#miniSumme"))
        self.assertIn("2 von 12", p.inner_text("#miniSumme"))
        self.assertIn("146,00", p.inner_text("#miniSumme"))
        p.fill("#jahrStat", "2026")
        self.assertIn("69,50",p.inner_text("#miniSumme"))
        p.click("#nav-einstellungen")
        p.click("#neueGrenze")
        p.locator("#grenzeListe input").nth(1).fill("650")
        p.get_by_text("Modell speichern", exact=True).click()
        p.reload()
        self.assertIn("650,00", p.inner_text("#grenze"))
        self.assertEqual(p.evaluate("grenzeCent(2026,ladeEinstellungen())"),60300)
        self.assertEqual(p.evaluate("pruefeBackup(erstelleBackupDaten()).length"),3)
        p.click("#nav-einstellungen")
        p.click("#grenzeListe button")
        p.get_by_text("Modell speichern", exact=True).click()
        p.click("#nav-home")
        self.assertIn("633,00", p.inner_text("#grenze"))

    def test_rate_history(self):
        p = self.page
        self.assertEqual(p.evaluate("[2025,2026,2027,2028].map(y=>grenzeCent(y,{}))"),
                         [55600,60300,63300,None])
        self.assertEqual(p.evaluate("lohnDaten({limit:'603.00'})"),{})
        self.assertEqual(p.evaluate("lohnDaten({limit:'590'})"),{"grenze_2026":"590"})
        self.assertEqual(p.evaluate("""monatslohn(['2026-01-02','2026-01-15','2026-01-31']
            .map(datum=>({datum,arbeitsstunden:1})),{lohn:'14','lohn_2026-01-30':'16',
            'lohn_2026-01-15':'15'},'2026-01').cent"""),4500)
        p.click("#nav-einstellungen")
        p.check("#lohnAktiv")
        p.click("#neuerSatz")
        p.click("#neuerSatz")
        for field in p.locator("#lohnListe input[type=number]").all():
            field.fill("15")
        p.get_by_text("Modell speichern",exact=True).click()
        self.assertIn("doppelt", self.dialogs[-1])

    def test_flexible(self):
        p = self.page
        p.click("#nav-einstellungen")
        p.select_option("#beruf","teil")
        p.select_option("#hinweis","6")
        p.get_by_text("Modell speichern", exact=True).click()
        p.click("#nav-eintrag")
        for day,start,end in [("07","08:00","12:00"),("07","14:00","20:00"),("08","11:00","21:00")]:
            p.click("#nav-eintrag")
            p.fill("#datum","2026-03-"+day)
            p.fill("#kommen",start)
            p.fill("#gehen",end)
            p.fill("#pause","0")
            p.click("#speichernButton")
        self.assertEqual(p.inner_text("#saldo"),"0h 0min")
        self.assertEqual(p.evaluate("zeitkonto().filter(e=>e.typ==='soll').length"),1)
        self.assertEqual(p.evaluate("pruefeBackup(erstelleBackupDaten()).length"),3)
        p.click("#nav-einstellungen")
        p.select_option("#modell","monat")
        p.fill("#monatsziel","18")
        p.get_by_text("Modell speichern",exact=True).click()
        p.click("#nav-home")
        self.assertEqual(p.inner_text("#saldo"),"2h 0min")
        p.clock.set_fixed_time("2026-03-10T08:00:00")
        p.click("#stempel")
        p.clock.set_fixed_time("2026-03-10T14:00:00")
        p.evaluate("tick()")
        self.assertIn("6 Stunden",p.inner_text("#schichtHinweis"))

    def test_pdf(self):
        p = self.page
        self.save()
        p.evaluate("""() => {
            window.print = () => window.printed=true;
            eintraege[0].bemerkung='Frühstück & Küche';
            anzeigen();
        }""")
        p.click("#nav-einstellungen")
        p.click("#backupLink")
        p.click('[onclick="pdfAnsichtMitAuswahl()"]')
        p.wait_for_selector("#download",timeout=15000)
        self.assertTrue(p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        p.click("#drucken")
        self.assertTrue(p.evaluate("window.printed"))
        self.assertEqual(p.get_attribute("#pdfOeffnen","href"), p.get_attribute("#download","href"))
        with p.expect_download() as save:
            p.click("#download")
        self.assertTrue(save.value.path().read_bytes().startswith(b"%PDF-"))
        p.click("#zurueck")
        self.assertTrue(p.is_visible("#backup-tab"))

    def test_pdf_standalone(self):
        p = self.page
        self.save()
        p.evaluate("""() => {
            Object.defineProperty(navigator,'standalone',{value:true});
            navigator.canShare = ({files})=>files[0].type==='application/pdf';
            navigator.share = async ({files})=>window.shared=files[0].size;
        }""")
        p.context.set_offline(True)
        p.click("#nav-einstellungen")
        p.click("#backupLink")
        p.click('[onclick="pdfAnsichtMitAuswahl()"]')
        p.wait_for_selector("#teilen",timeout=15000)
        p.click("#drucken")
        self.assertGreater(p.evaluate("window.shared"),1000)

    def test_paid_month(self):
        p = self.page
        p.clock.set_fixed_time("2026-03-01T10:00:00")
        p.click("#nav-einstellungen")
        p.select_option("#modell", "monat")
        for key,value in dict(beginn="2026-02-01",monatsziel="43.25",tageswert="5").items():
            p.fill("#"+key,value)
        p.get_by_text("Modell speichern",exact=True).click()
        p.click("#nav-eintrag")
        p.select_option("#nachtragArt","monatsist")
        p.fill("#nachtragMonat","2026-02")
        p.fill("#nachtragStunden","35")
        p.fill("#nachtragMinuten","29")
        p.get_by_text("Nachtrag speichern",exact=True).click()
        p.click("#freiBox summary")
        p.fill("#von","2026-02-02")
        p.fill("#bis","2026-02-05")
        p.get_by_text("Abwesenheit speichern",exact=True).click()
        p.reload()
        self.assertEqual(p.inner_text("#saldo"),"12h 14min")
        self.assertEqual(p.evaluate("pruefeBackup(erstelleBackupDaten()).length"),5)
        self.assertEqual(p.evaluate("monatslohn(zeitkonto(),ladeEinstellungen(),'2026-02').minuten"),2595)
        p.click("#nav-einstellungen")
        p.click("#backupLink")
        p.click('[onclick="pdfAnsichtMitAuswahl()"]')
        p.wait_for_selector("#download",timeout=15000)
        self.assertEqual(p.get_attribute("#pdfOeffnen","href"), p.get_attribute("#download","href"))
        with p.expect_download() as save:
            p.click("#download")
        if shutil.which("pdftotext"):
            import subprocess
            pdf = subprocess.check_output(["pdftotext",save.value.path(),"-"],text=True)
            for value in ["Gesamtüberstunden im Zeitraum","35h 29min","20h 0min","55h 29min","43h 15min","+12h 14min"]:
                self.assertIn(value," ".join(pdf.split()))

    def test_paid_rules(self):
        p = self.page
        result = p.evaluate("""() => {
            const p={...ladeEinstellungen(),modell:'monat',monatsziel:'43.25',beginn:'2026-02-01',tageswert:'5'};
            const b=(daten,opts={},heute='2026-03-01')=>bilanzWerte(zeitkonto({...p,...opts},heute,daten));
            const frei=typ=>abwesenheit('2026-02-02',typ);
            const fest={beginn:'2026-05-01',ende:'2026-05-01',tag4:'8'};
            const urlaub=abwesenheit('2026-05-01','urlaub');
            const sum=istSumme('2026-02',10);
            const block=daten=>{try {pruefeBackup({eintraege:daten});return false;} catch {return true;}};
            return [b([]).saldo,b([frei('ausgleich')]).saldo,b([frei('urlaub'),frei('krank')]).krank,
                b([frei('urlaub'),frei('krank')]).abwesend,b([urlaub],fest,'2026-06-01').feiertag,
                b([],{...fest,'fest_2026-05-01':'nein'},'2026-06-01').abwesend,
                b([],{modell:'woche',wochenziel:'21'}).soll,
                block([sum,sum]),block([sum,berechneTag({datum:'2026-02-04',kommen:'08:00',gehen:'12:00',pause:0,sollzeit:0})])];
        }""")
        self.assertEqual(result,[-2595,-2595,300,300,0,0,5040,True,True])

    def test_paid_boundaries(self):
        result = self.page.evaluate("""() => {
            const p={...ladeEinstellungen(),modell:'woche',wochenziel:'21',beginn:'2026-02-01',tageswert:'5'};
            const konto=zeitkonto(p,'2026-03-01',[istSumme('2026-02',1200)]);
            const tag=berechneTag({datum:'2026-05-01',kommen:'10:00',gehen:'14:00',pause:0,sollzeit:0});
            const b=(daten,opts={})=>bilanzWerte(zeitkonto({...p,modell:'monat',monatsziel:'28',
                beginn:'2026-05-01',ende:'2026-05-01',...opts},'2026-06-02',daten));
            const frei=abwesenheit('2026-05-01','ausgleich');
            const alt=zeitkonto({...p,beginn:'',tageswert:''},'2026-06-01',[tag]);
            return [bilanzWerte(konto).soll,b([tag]).abwesend,b([frei]).abwesend,b([frei]).ausgleich,
                b([],{beginn:'2026-02-15',ende:'2026-02-28'}).soll,
                b([],{tag4:'0','fest_2026-05-01':'ja'}).feiertag,
                alt.length,alt[1].datum,alt[1].ueberstunden];
        }""")
        self.assertEqual(result,[5040,0,0,1,840,300,2,"2026-05-03",-21])

    def test_account_only(self):
        p=self.page
        p.clock.set_fixed_time("2026-12-20T09:00:00")
        p.evaluate("""() => {
            localStorage.setItem("timebalance_einstellungen",JSON.stringify({
                beruf:"mini",modell:"monat",monatsziel:"43.25",beginn:"2026-03-01",tageswert:"5",lohn:"13.90"}));
            speichernInBrowser([2593,3387,3100,3500,2129,3012,3194,2299,2756].map(
                (m,i)=>istSumme("2026-"+zweistellig(i+3),m)));
        }""")
        p.reload()
        self.assertEqual(p.inner_text("#saldo"),"43h 35min")
        self.assertFalse(p.is_visible("#miniBox"))
        p.click("#nav-stat")
        self.assertNotIn("€",p.inner_text("body"))
        p.click("#nav-einstellungen")
        self.assertFalse(p.is_visible("#lohn"))
        p.check("#lohnAktiv")
        self.assertEqual(p.input_value("#lohn"),"13.90")
        p.get_by_text("Modell speichern",exact=True).click()
        p.reload()
        self.assertTrue(p.is_visible("#miniBox"))
        self.assertEqual(p.evaluate("monatslohn(zeitkonto().filter(e=>e.datum.startsWith('2026-05')),ladeEinstellungen(),'2026-05').cent"),60118)
        p.evaluate("festAendern('2026-05-01','ja')")
        p.reload()
        self.assertEqual(p.inner_text("#saldo"),"48h 35min")
        p.evaluate("festAendern('2026-05-01','')")
        p.click("#nav-einstellungen")
        p.uncheck("#lohnAktiv")
        p.get_by_text("Modell speichern",exact=True).click()
        p.reload()
        self.assertFalse(p.is_visible("#miniBox"))
        self.assertEqual(p.evaluate("ladeEinstellungen().lohn"),"13.90")
        self.assertEqual(p.inner_text("#saldo"),"43h 35min")

    def test_manual_vacation(self):
        p=self.page
        p.clock.set_fixed_time("2026-12-20T09:00:00")
        p.evaluate("""() => {
            localStorage.setItem("timebalance_einstellungen",JSON.stringify({
                modell:"monat",monatsziel:"43.25",beginn:"2026-07-01",ende:"2026-07-31",anspruch:"8",tageswert:"5"}));
            speichernInBrowser([istSumme("2026-07",2129)]);
        }""")
        p.reload()
        p.click("#nav-eintrag")
        p.click("#freiBox summary")
        p.fill("#von","2026-07-06")
        p.fill("#bis","2026-07-14")
        p.fill("#urlaubAnzahl","10")
        p.get_by_text("Abwesenheit speichern",exact=True).click()
        self.assertEqual(p.evaluate("eintraege.length"),1)
        p.fill("#urlaubAnzahl","2")
        self.assertIn("10h 0min",p.inner_text("#urlaubVorschau"))
        p.uncheck('#urlaubAuswahl input[value="2026-07-07"]')
        p.check('#urlaubAuswahl input[value="2026-07-12"]')
        p.get_by_text("Abwesenheit speichern",exact=True).click()
        p.reload()
        self.assertEqual(p.inner_text("#saldo"),"2h 14min")
        self.assertEqual(p.inner_text("#rest"),"6")
        self.assertEqual(p.evaluate("pruefeBackup(erstelleBackupDaten()).slice(1).map(e=>e.datum)"),
                         ["2026-07-06","2026-07-12"])

    def test_edit_vacation(self):
        p=self.page
        p.clock.set_fixed_time("2026-12-20T09:00:00")
        p.evaluate("""() => {
            localStorage.setItem("timebalance_einstellungen",JSON.stringify({
                modell:"monat",monatsziel:"43.25",beginn:"2026-07-01",anspruch:"8",tageswert:"5"}));
            speichernInBrowser([istSumme("2026-07",2129),...["07-07","07-08","10-13","10-14"].map(
                d=>abwesenheit("2026-"+d,"urlaub")),abwesenheit("2026-07-10","krank")]);
        }""")
        p.reload()
        p.click("#nav-eintrag")
        edit=p.locator("#liste").get_by_text("Bearbeiten",exact=True).first
        edit.click()
        self.assertIn("2 Urlaubstage",p.inner_text("#urlaubStand"))
        self.assertTrue(p.is_disabled('#urlaubRaster [aria-label="10.07.2026"]'))
        p.click('#urlaubRaster [aria-label="13.07.2026"]')
        p.click("#urlaubEditor .leise")
        edit.click()
        self.assertIn("2 Urlaubstage",p.inner_text("#urlaubStand"))
        for day in ("13","14"):
            p.click(f'#urlaubRaster [aria-label="{day}.07.2026"]')
        self.assertIn("20h 0min",p.inner_text("#urlaubStand"))
        p.click("#urlaubSpeichern")
        p.reload()
        self.assertEqual(p.inner_text("#rest"),"2")
        self.assertEqual(p.evaluate("pruefeBackup(erstelleBackupDaten()).filter(e=>e.typ==='urlaub').map(e=>e.datum).sort()"),
            ["2026-07-07","2026-07-08","2026-07-13","2026-07-14","2026-10-13","2026-10-14"])

    def test_help_account(self):
        p=self.page
        p.click("#nav-einstellungen")
        p.click('[onclick="hilfeAnzeigen()"]')
        help_text=p.inner_text("#hilfeBox")
        for topic in ["TimeBalance 2.6", "Urlaub bearbeiten", "Arbeitsausfall bestätigen",
                      "Optionale Lohnberechnung", "Der Import ersetzt", "+12 Stunden 14 Minuten"]:
            self.assertIn(topic,help_text)
        self.assertTrue(p.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        p.click('[onclick="hilfeAusblenden()"]')
        self.assertFalse(p.is_visible("#hilfeBox"))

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
        p.click("#nav-eintrag")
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
        p.click("#nav-einstellungen")
        p.click("#backupLink")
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
