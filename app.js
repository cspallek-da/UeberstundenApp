let eintraege = JSON.parse(localStorage.getItem("timebalance_eintraege")) || [];
let bearbeitungsIndex = null;
let aktuellerKalenderMonat = new Date();
let ausgewaehltesKalenderDatum = null;

function setTheme(theme) {
    localStorage.setItem("timebalance_theme", theme);
    document.documentElement.setAttribute("data-theme", theme);
    updateThemeButtons();
}

function updateThemeButtons() {
    const aktuellesTheme =
        localStorage.getItem("timebalance_theme") || "system";

    document.querySelectorAll(".theme-btn").forEach(btn => {
        btn.classList.remove("theme-active");

        if (btn.dataset.themeBtn === aktuellesTheme) {
            btn.classList.add("theme-active");
        }
    });
}

function themeLaden() {
    const theme =
        localStorage.getItem("timebalance_theme") || "system";

    document.documentElement.setAttribute("data-theme", theme);
    updateThemeButtons();
}

document.addEventListener("DOMContentLoaded", themeLaden);

function switchTab(tabId, button) {

    closeDetails();

    document.querySelectorAll(".tab-content").forEach(tab => {
        tab.classList.remove("active");
    });

    document.querySelectorAll(".tab-btn").forEach(btn => {
        btn.classList.remove("active");
    });

    document.getElementById(tabId).classList.add("active");
    button.classList.add("active");

    if (tabId === "kalender-tab") {
        renderKalender();
    }
}

function hilfeAnzeigen() {
    document.getElementById("hilfeBox").style.display = "block";
}

function hilfeAusblenden() {
    document.getElementById("hilfeBox").style.display = "none";
}

function formatZeit(stunden) {
    const negativ = stunden < 0;
    const gesamtMinuten = Math.round(Math.abs(stunden) * 60);
    const h = Math.floor(gesamtMinuten / 60);
    const m = gesamtMinuten % 60;

    return `${negativ ? "-" : ""}${h}h ${m}min`;
}

function speichern(kalender = false) {
    const feld = id => document.getElementById(kalender
        ? "quick" + id[0].toUpperCase() + id.slice(1) : id);
    let tag;
    try {
        tag = berechneTag({
            datum: feld("datum").value, kommen: feld("kommen").value,
            gehen: feld("gehen").value, pause: feld("pause").valueAsNumber,
            sollzeit: ladeEinstellungen().modell==="tag" ? feld("sollzeit").valueAsNumber :
                (!kalender && bearbeitungsIndex!==null ? eintraege[bearbeitungsIndex].sollzeit : tagesSoll(feld("datum").value)), bemerkung: feld("bemerkung").value
        });
    } catch (fehler) {
        return alert(fehler.message);
    }
    if (eintraege.some(e => e.datum === tag.datum && istFrei(e)))
        return alert("An diesem Tag ist bereits eine Abwesenheit erfasst.");
    const index = kalender ? null : bearbeitungsIndex;
    if (eintraege.some((e, i) => i !== index && e.datum === tag.datum &&
        e.kommen === tag.kommen && e.gehen === tag.gehen)) {
        return alert("Diese Schicht ist bereits erfasst. Bitte den Eintrag bearbeiten.");
    }
    if (tag.gehen < tag.kommen && !confirm("Endet diese Schicht am Folgetag?")) return;

    const neu = [...eintraege];
    neu[index ?? neu.length] = tag;
    if (!speichernInBrowser(neu)) return;
    const timer = JSON.parse(localStorage.getItem(timerKey));
    if (!kalender && timer?.ende && tag.datum === datumLokal(new Date(timer.start)) &&
        tag.kommen === uhrzeit(new Date(timer.start)) && tag.gehen === uhrzeit(new Date(timer.ende))) {
        localStorage.removeItem(timerKey);
        tick();
    }
    if (kalender) renderKalender();
    else {
        formularLeeren();
        element("datum").onchange();
        element("pause").value = 30;
        wechsel("home");
    }
    anzeigen();
}

function monatsNachtragSpeichern() {
    const monat = document.getElementById("nachtragMonat").value;
    const stunden = document.getElementById("nachtragStunden").valueAsNumber;
    const minuten = document.getElementById("nachtragMinuten").valueAsNumber;
    const bemerkung = document.getElementById("nachtragBemerkung").value;

    if (!monat || !Number.isSafeInteger(stunden) || !Number.isInteger(minuten)) {
        alert("Bitte Monat, Stunden und Minuten eingeben.");
        return;
    }

    if (minuten < 0 || minuten > 59) {
        alert("Minuten müssen zwischen 0 und 59 liegen.");
        return;
    }

    let ueberstunden;

    if (stunden < 0 || Object.is(stunden, -0)) {
        ueberstunden = stunden - (minuten / 60);
    } else {
        ueberstunden = stunden + (minuten / 60);
    }

    let eintrag = {
        typ: "nachtrag",
        datum: monat + "-01",
        kommen: "-",
        gehen: "-",
        pause: 0,
        sollzeit: 0,
        arbeitsstunden: 0,
        ueberstunden: ueberstunden,
        bemerkung: bemerkung || "Monats-Nachtrag"
    };

    if (element("nachtragArt").value==="monatsist" && flexibelSoll(ladeEinstellungen())) {
        try {
            eintrag = istSumme(monat,Math.round(ueberstunden*60),bemerkung);
        } catch (f) { return alert(f.message); }
    }
    if (!speichernInBrowser([...eintraege, eintrag])) return;

    document.getElementById("nachtragStunden").value = "";
    document.getElementById("nachtragMinuten").value = "0";
    document.getElementById("nachtragBemerkung").value = "";

    anzeigen();
}

function speichernInBrowser(neu, sichern = true) {
    try { pruefeMonatswerte(neu); }
    catch (f) { alert(f.message); return false; }
    try {
        if (sichern) sicherungErstellen();
        localStorage.setItem("timebalance_eintraege", JSON.stringify(neu));
        eintraege = neu;
        return true;
    } catch {
        alert("Speichern fehlgeschlagen. Bitte freien Browserspeicher prüfen.");
        return false;
    }
}

function formularLeeren() {
    delete element("pause").dataset.manuell;
    bearbeitungsIndex = null;
    document.getElementById("speichernButton").textContent = "Speichern";
    document.getElementById("kommen").value = "";
    document.getElementById("gehen").value = "";
    document.getElementById("bemerkung").value = "";
}

function bearbeiten(index) {
    const eintrag = eintraege[index];

    if (monatseintrag(eintrag)) {
        alert("Monats-Nachträge bitte löschen und neu anlegen.");
        return;
    }

    document.getElementById("datum").value = eintrag.datum;
    document.getElementById("kommen").value = eintrag.kommen;
    document.getElementById("gehen").value = eintrag.gehen;
    document.getElementById("pause").value = eintrag.pause;
    document.getElementById("sollzeit").value = eintrag.sollzeit;
    document.getElementById("bemerkung").value = eintrag.bemerkung || "";

    element("pause").dataset.manuell = "1";
    bearbeitungsIndex = index;
    document.getElementById("speichernButton").textContent = "Änderung speichern";

    wechsel("eintrag");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function loeschen(index) {
    if (!confirm("Eintrag wirklich löschen?")) {
        return;
    }

    if (!speichernInBrowser(eintraege.filter((_, i) => i !== index))) return;
    if (bearbeitungsIndex === index) formularLeeren();
    else if (bearbeitungsIndex > index) bearbeitungsIndex--;
    anzeigen();
}

function renderKalender() {
    closeDetails();

    const jahr = aktuellerKalenderMonat.getFullYear();
    const monat = aktuellerKalenderMonat.getMonth();

    const monate = [
        "Januar", "Februar", "März", "April", "Mai", "Juni",
        "Juli", "August", "September", "Oktober", "November", "Dezember"
    ];

    document.getElementById("kalenderTitel").textContent =
        `${monate[monat]} ${jahr}`;

    const feste = feiertage(jahr, ladeEinstellungen().land);
    const prefix = jahr + "-" + zweistellig(monat+1);
    element("festListe").textContent = Object.keys(feste).filter(d => d.startsWith(prefix)).sort()
        .map(d => d.slice(-2) + ". " + feste[d]).join(" · ");
    feiertagsFelder(feste,prefix,ladeEinstellungen());
    urlaubsplan(jahr,monat);
    const eintraegeProTag = {};

    eintraege.forEach((eintrag, index) => {
        if (eintrag.typ==="monatsist") return;
        const monatKey =
            `${jahr}-${String(monat + 1).padStart(2, "0")}`;

        if (eintrag.datum.startsWith(monatKey)) {
            (eintraegeProTag[eintrag.datum] ??= []).push({ eintrag, index });
        }
    });

    const ersterTag = new Date(jahr, monat, 1);
    const letzterTag = new Date(jahr, monat + 1, 0);

    let ersterWochentag = ersterTag.getDay();

    if (ersterWochentag === 0) {
        ersterWochentag = 7;
    }

    const anzahlTage = letzterTag.getDate();

    const kalenderGrid = document.getElementById("kalender");
    kalenderGrid.innerHTML = "";

    for (let i = 1; i < ersterWochentag; i++) {
        const leerDiv = document.createElement("div");
        leerDiv.className = "kalender-tag leer";
        kalenderGrid.appendChild(leerDiv);
    }

    const heute = new Date();
    const heuteString =
        `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, "0")}-${String(heute.getDate()).padStart(2, "0")}`;

    for (let tag = 1; tag <= anzahlTage; tag++) {
        const datum =
            `${jahr}-${String(monat + 1).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;

        const div = document.createElement("div");

        let className = "kalender-tag";
        let wert = "";
        let wertKlasse = "";

        if (datum === heuteString) {
            className += " heute";
        }

        if (datum === ausgewaehltesKalenderDatum) {
            className += " ausgewaehlt";
        }

        if (eintraegeProTag[datum]) {
            const gruppe = eintraegeProTag[datum];
            const ueberstunden = gruppe.reduce((summe, item) => summe + item.eintrag.ueberstunden, 0);

            if (ladeEinstellungen().modell!=="tag") {
                className += " neutral";
                wert = formatZeit(gruppe.reduce((s,{eintrag:e})=>s+(e.typ==="nachtrag"?e.ueberstunden:e.arbeitsstunden),0));
            } else if (gruppe.every(item => item.eintrag.typ === "nachtrag")) {
                className += " nachtrag";
                wert = formatZeit(ueberstunden);
            } else {
                if (ueberstunden > 0) {
                    className += " plus";
                    wertKlasse = "plus";
                } else if (ueberstunden < 0) {
                    className += " minus";
                    wertKlasse = "minus";
                } else {
                    className += " neutral";
                }

                wert = formatZeit(ueberstunden);
            }
        } else {
            className += " neutral";
        }

        const frei = eintraegeProTag[datum]?.find(item => istFrei(item.eintrag));
        if (frei) className += " " + frei.eintrag.typ;
        if (frei && eintraegeProTag[datum].length === 1) wert = abwesenheiten[frei.eintrag.typ].slice(0,1);
        if (feste[datum]) {
            className += " feiertag";
            div.title = feste[datum];
        }
        div.className = className;

        div.innerHTML = `
            <span class="tag-nummer">${tag}</span>
            ${wert ? `<span class="tag-wert ${wertKlasse}">${wert}</span>` : ""}
        `;

        div.onclick = () => {
            ausgewaehltesKalenderDatum = datum;

            document.querySelectorAll(".kalender-tag").forEach(tagElement => {
                tagElement.classList.remove("ausgewaehlt");
            });

            div.classList.add("ausgewaehlt");

            if (eintraegeProTag[datum]) {
                zeigeDetailsTag(datum, eintraegeProTag[datum]);
            } else {
                zeigeQuickAddForm(datum);
            }
        };

        kalenderGrid.appendChild(div);
    }
}

function closeDetails() {
    const details = document.getElementById("kalenderDetails");

    if (details) {
        details.style.display = "none";
    }
}

function vorherMonat() {
    aktuellerKalenderMonat.setMonth(aktuellerKalenderMonat.getMonth() - 1, 1);
    renderKalender();
}

function naechsterMonat() {
    aktuellerKalenderMonat.setMonth(aktuellerKalenderMonat.getMonth() + 1, 1);
    renderKalender();
}
