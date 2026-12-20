const element = id => document.getElementById(id);
const abwesenheiten = { urlaub: "Urlaub", krank: "Krankheit", ausgleich: "Freizeitausgleich" };
const istFrei = e => Object.hasOwn(abwesenheiten, e.typ);
const zweistellig = zahl => String(zahl).padStart(2, "0");
const datumLokal = d => [d.getFullYear(), zweistellig(d.getMonth()+1), zweistellig(d.getDate())].join("-");
const uhrzeit = d => zweistellig(d.getHours()) + ":" + zweistellig(d.getMinutes());

function abwesenheit(datum, typ) {
    return { datum, typ, kommen: "-", gehen: "-", pause: 0, sollzeit: 0,
        arbeitsstunden: 0, ueberstunden: 0, bemerkung: "" };
}

function urlaubManuell() {
    return element("freiArt").value==="urlaub" && flexibelSoll(ladeEinstellungen()) &&
        (element("urlaubAnzahl").value!=="" || element("urlaubAnzahl").validity.badInput);
}

function urlaubVorschau() {
    const feld=element("urlaubAnzahl");
    const box=element("urlaubAuswahl");
    const p=ladeEinstellungen();
    element("urlaubOption").hidden=element("freiArt").value!=="urlaub" || !flexibelSoll(p);
    const manuell=urlaubManuell();
    element("werktage").parentElement.hidden=manuell;
    box.replaceChildren();
    element("urlaubVorschau").textContent="";
    if (!manuell) return;
    const von=element("von").value, bis=element("bis").value || von;
    if (!von || bis<von || Date.parse(bis)-Date.parse(von)>365*86400000) {
        element("urlaubVorschau").textContent="Bitte zuerst den Zeitraum wählen.";
        return;
    }
    const belegt=new Set(eintraege.filter(e=>!monatseintrag(e)).map(e=>e.datum));
    const feste={};
    let anzahl=0;
    for (let d=von;d<=bis && d.length===10;d=versatz(d,1)) {
        const jahr=Number(d.slice(0,4));
        feste[jahr] ??= feiertage(jahr,p.land);
        if (!beschaeftigt(d,p) || belegt.has(d) || (feste[jahr][d] && festAnspruch(d,p))) continue;
        const label=document.createElement("label");
        const check=document.createElement("input");
        check.type="checkbox";
        check.value=d;
        check.checked=++anzahl<=feld.valueAsNumber;
        check.onchange=urlaubSumme;
        label.append(check," "+tageNamen[(new Date(d).getUTCDay()+6)%7]+" "+formatDatumDeutsch(d)+(feste[jahr][d]?" · "+feste[jahr][d]:""));
        box.append(label);
        if (d===bis) break;
    }
    box.prepend("Die ersten verfügbaren Tage sind vorausgewählt. Bitte an deinen Dienstplan anpassen. Nur markierte Tage werden gespeichert.");
    urlaubSumme();
}

function urlaubSumme() {
    const anzahl=element("urlaubAnzahl").valueAsNumber;
    const tage=Array.from(element("urlaubAuswahl").querySelectorAll("input:checked"),e=>e.value);
    const wert=inMinuten(+ladeEinstellungen().tageswert);
    const ausgabe=element("urlaubVorschau");
    if (!wert) ausgabe.textContent="Bitte unter Optionen die Bewertungsstunden je Urlaubstag speichern.";
    else if (!Number.isInteger(anzahl) || anzahl<1 || anzahl>366) ausgabe.textContent="Bitte 1 bis 366 ganze Urlaubstage eingeben.";
    else if (tage.length!==anzahl) ausgabe.textContent=tage.length+" von "+anzahl+" Tagen ausgewählt. Bitte Auswahl oder Anzahl prüfen.";
    else {
        ausgabe.textContent="Stundengutschrift für "+anzahl+" Urlaubstage · "+formatZeit(anzahl*wert/60)+". Die Stunden zählen ab dem jeweiligen Urlaubstag.";
        return tage;
    }
    return null;
}

for (const id of ["freiArt","von","bis","urlaubAnzahl"]) element(id).addEventListener("input",urlaubVorschau);

function freiSpeichern() {
    const von = element("von").value;
    const bis = element("bis").value || von;
    if (!von || bis < von || Date.parse(bis)-Date.parse(von) > 365*86400000)
        return alert("Bitte einen gültigen Zeitraum bis 366 Tage wählen.");
    const auswahl=urlaubManuell() ? urlaubSumme() : undefined;
    if (auswahl===null) return alert(element("urlaubVorschau").textContent);
    const neu = [];
    const tage = {};
    for (let d = new Date(von); d <= new Date(bis); d.setUTCDate(d.getUTCDate()+1)) {
        const datum = d.toISOString().slice(0,10);
        const jahr = d.getUTCFullYear();
        tage[jahr] ??= feiertage(jahr, ladeEinstellungen().land);
        if (auswahl ? !auswahl.includes(datum) : element("werktage").checked && (!tagesSoll(datum) || tage[jahr][datum])) continue;
        if (eintraege.some(e => e.datum === datum && !monatseintrag(e)))
            return alert(formatDatumDeutsch(datum) + " ist bereits belegt. Keine Tage gespeichert.");
        const frei = abwesenheit(datum, element("freiArt").value);
        if (frei.typ === "ausgleich" && ladeEinstellungen().modell==="tag") {
            frei.sollzeit = tagesSoll(datum);
            if (!frei.sollzeit) continue;
            frei.ueberstunden = -frei.sollzeit;
        }
        neu.push(frei);
    }
    if (!neu.length) return alert("Keine passenden Tage im Zeitraum.");
    if (auswahl) {
        if (neu.length!==auswahl.length) return alert("Bitte die Urlaubstage erneut auswählen.");
        const info=element("urlaubVorschau").textContent;
        if (!confirm(info+"\nNur diese Tage speichern?\n"+auswahl.map(formatDatumDeutsch).join(", "))) return;
    } else if (!confirm(neu.length + " Tage als " + abwesenheiten[neu[0].typ] + " speichern?" + (ladeEinstellungen().modell==="tag" ? " Saldoänderung "+formatZeit(neu.reduce((s,e)=>s+e.ueberstunden,0)) : ""))) return;
    if (speichernInBrowser([...eintraege, ...neu])) {
        element("bis").value = "";
        if (auswahl) {
            element("von").value="";
            element("urlaubAnzahl").value="";
        }
        anzeigen();
        element("freiStatus").textContent = neu.length + " Tage gespeichert.";
    }
}

function statistik() {
    const jahr = element("jahrStat").value;
    dashboard();
    monatsvergleich(jahr);
    lohnStatistik(jahr,ladeEinstellungen());
    const daten = zeitkonto().filter(e => e.datum.startsWith(jahr + "-"));
    wochenbericht();

    const summe = feld => formatZeit(daten.reduce((s,e) => s + (e[feld] || 0), 0));
    const anzahl = typ => anzahlTageImKonto(daten,typ);
    const urlaub = anzahl("urlaub");
    const budget = Number(ladeEinstellungen().anspruch || NaN);
    element("bilanz").textContent = (flexibelSoll(ladeEinstellungen()) ? bilanzText(daten,true) : "Arbeitszeit " + summe("arbeitsstunden") + " · Saldo " + summe("ueberstunden")) + " · Krankheitstage " + anzahl("krank") + " · Urlaubstage " + urlaub +
        (Number.isFinite(budget) ? " · Resturlaub " + (budget-urlaub) : "");
    const monate = Array(12).fill(0);
    for (const e of daten) monate[Number(e.datum.slice(5,7))-1] += e.ueberstunden;
    const max = Math.max(1, ...monate.map(Math.abs));
    element("diagramm").innerHTML = monate.map((wert,i) =>
        `<div><span>${new Date(2020,i,1).toLocaleString("de-DE",{month:"short"})}</span>
        <i><b style="width:${50*Math.abs(wert)/max}%;${wert<0?"right:50%;background:#c95037":"left:50%"}"></b></i>
        <span>${formatZeit(wert)}</span></div>`).join("");
}

const timerKey = "timebalance_timer";
let letzterTag = datumLokal(new Date());
function tick() {
    const heute = datumLokal(new Date());
    if (heute !== letzterTag) {
        letzterTag = heute;
        anzeigen();
    }
    const timer = JSON.parse(localStorage.getItem(timerKey));
    const sek = timer ? Math.max(0,Math.floor(((timer.ende || Date.now())-timer.start-pausenzeit(timer))/1000)) : 0;
    schichtHinweis(timer,sek);
    prognose(timer,sek);
    element("laufzeit").textContent = [Math.floor(sek/3600), Math.floor(sek/60)%60, sek%60].map(zweistellig).join(":");
    element("stempel").textContent = !timer ? "Einstempeln" : timer.ende ? "Zeiten ins Formular übernehmen" : "Ausstempeln";
    element("pausieren").hidden = !timer || !!timer.ende;
    element("pausieren").textContent = timer?.seit ? "Weiter" : "Pause";
    element("statusZeit").textContent = !timer ? "Stempeluhr" : timer.ende ? "Noch nicht gespeichert" :
        timer.seit ? "Pause läuft" : "Seit " + uhrzeit(new Date(timer.start)) + " Uhr";
    element("pausenstand").textContent = timer ? "Pause · " + Math.floor(pausenzeit(timer)/60000) + " min" : "";
    element("verwerfen").hidden = !timer;
}
function stempeln() {
    const timer = JSON.parse(localStorage.getItem(timerKey));
    if (!timer) {
        localStorage.setItem(timerKey, JSON.stringify({start: Date.now()}));
    } else {
        timer.ende ??= Date.now();
        localStorage.setItem(timerKey, JSON.stringify(timer));
        tick();
        if (timer.ende - timer.start >= 86400000) return alert("Bitte diese Schicht manuell aufteilen.");
        if (bearbeitungsIndex !== null || element("kommen").value || element("gehen").value) {
            if (!confirm("Aktuelles Formular durch Stempelzeiten ersetzen?")) return;
        }
        formularLeeren();
        element("datum").value = datumLokal(new Date(timer.start));
        element("kommen").value = uhrzeit(new Date(timer.start));
        element("gehen").value = uhrzeit(new Date(timer.ende));
        const dauer = (minuten(element("gehen").value)-minuten(element("kommen").value)+1440)%1440;
        element("pause").value = Math.max(Math.round(pausenzeit(timer)/60000),mindestpause(dauer,ladeEinstellungen()));
        element("pause").dataset.manuell="1";
        element("datum").onchange();
        wechsel("eintrag");
    }
    tick();
}

function sicherungErstellen() {
    const daten = erstelleBackupDaten();
    localStorage.setItem("timebalance_auto", JSON.stringify(daten));
    sicherungAnzeigen();
}
function sicherungAnzeigen() {
    const daten = JSON.parse(localStorage.getItem("timebalance_auto"));
    element("autoDownload").disabled = !daten;
    element("autoStand").textContent = daten ?
        new Date(daten.exportiertAm).toLocaleString("de-DE") + " · " + daten.eintraege.length + " Einträge" :
        "Noch keine Sicherung vorhanden.";
}

document.addEventListener("DOMContentLoaded", () => {
    for (const [code,name] of Object.entries(laender)) element("land").add(new Option(name,code));
    element("von").value = datumLokal(new Date());
    element("jahrStat").value = new Date().getFullYear();
    element("jahrStat").oninput = statistik;
    element("autoDownload").onclick = () => ladeJsonDateiHerunter(
        JSON.parse(localStorage.getItem("timebalance_auto")), "TimeBalance-vorher.json");
    element("verwerfen").onclick = () => {
        if (confirm("Stempelzeiten verwerfen?")) {
            localStorage.removeItem(timerKey);
            tick();
        }
    };
    fuelleEinstellungenFormular();
    sicherungAnzeigen();
    statistik();
    tick();
    setInterval(tick,1000);
});

// Alte Urlaube enthalten nur Einzeldaten. Die Monatsauswahl benötigt keine Gruppen-ID.
function urlaubButton(e,index) {
    return e.typ==="urlaub" ? `<button class="leise" onclick="urlaubBearbeiten(${index})">Bearbeiten</button>` : "";
}

function urlaubBearbeiten(index) {
    const monat=eintraege[index].datum.slice(0,7);
    const dialog=element("urlaubEditor");
    const raster=element("urlaubRaster");
    const p=ladeEinstellungen();
    const feste=feiertage(Number(monat.slice(0,4)),p.land);
    const imMonat=e=>e.datum.startsWith(monat) && !monatseintrag(e);
    const bisher=eintraege.filter(e=>imMonat(e) && e.typ==="urlaub");
    const auswahl=new Set(bisher.map(e=>e.datum));
    const belegt=new Set(eintraege.filter(e=>imMonat(e) && e.typ!=="urlaub").map(e=>e.datum));
    const stand=eintraege;
    element("urlaubTitel").textContent="Urlaub bearbeiten · "+formatMonatDeutsch(monat);
    raster.replaceChildren();
    for (const tag of tageNamen) {
        const name=document.createElement("small");
        name.textContent=tag;
        raster.append(name);
    }
    function vorschau() {
        let minuten=0;
        for (const d of auswahl) {
            if (flexibelSoll(p) && (p.beginn || p.tageswert) && beschaeftigt(d,p) &&
                !belegt.has(d) && !(feste[d] && festAnspruch(d,p)))
                minuten+=inMinuten(+(p.tageswert || tagesSoll(d)));
        }
        element("urlaubStand").textContent=auswahl.size+(auswahl.size===1?" Urlaubstag":" Urlaubstage")+
            (flexibelSoll(p)?" · Gutschrift "+formatZeit(minuten/60):"");
        element("urlaubSpeichern").disabled=!auswahl.size ||
            (auswahl.size===bisher.length && bisher.every(e=>auswahl.has(e.datum)));
    }
    const ende=Number(monatsende(monat).slice(-2));
    for (let tag=1;tag<=ende;tag++) {
        const d=monat+"-"+zweistellig(tag);
        const b=document.createElement("button");
        b.textContent=tag;
        b.setAttribute("aria-label",formatDatumDeutsch(d));
        b.setAttribute("aria-pressed",String(auswahl.has(d)));
        if (tag===1) b.style.gridColumn=1+(new Date(d).getUTCDay()+6)%7;
        b.disabled=!auswahl.has(d) && (belegt.has(d) || (flexibelSoll(p) &&
            (!beschaeftigt(d,p) || (feste[d] && festAnspruch(d,p)))));
        b.onclick=()=>{
            if (auswahl.has(d)) auswahl.delete(d);
            else auswahl.add(d);
            b.setAttribute("aria-pressed",String(auswahl.has(d)));
            vorschau();
        };
        raster.append(b);
    }
    element("urlaubSpeichern").onclick=()=>{
        if (stand!==eintraege) return alert("Bitte die Monatsauswahl erneut öffnen.");
        const neu=eintraege.filter(e=>!bisher.includes(e) || auswahl.has(e.datum));
        for (const d of [...auswahl].sort()) {
            if (!bisher.some(e=>e.datum===d)) neu.push(abwesenheit(d,"urlaub"));
        }
        const bearbeitet=stand[bearbeitungsIndex];
        if (!speichernInBrowser(neu)) return;
        if (bearbeitet) bearbeitungsIndex=neu.indexOf(bearbeitet);
        dialog.close();
        anzeigen();
        renderKalender();
    };
    vorschau();
    closeDetails();
    dialog.showModal();
}
