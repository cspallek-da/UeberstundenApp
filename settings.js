const TIMEBALANCE_VERSION = "2.5";

function ladeEinstellungen() {
    const einstellungen = JSON.parse(localStorage.getItem("timebalance_einstellungen")) || {};

    return {
        ...Object.fromEntries(standardWoche.map((wert,i) => ["tag"+i, einstellungen["tag"+i] ?? wert])),
        ...planWerte(einstellungen),
        ...lohnDaten(einstellungen),
        land: einstellungen.land || "",
        anspruch: einstellungen.anspruch || "",
        name: einstellungen.name || "",
        firma: einstellungen.firma || "",
        abteilung: einstellungen.abteilung || "",
        personalnummer: einstellungen.personalnummer || "",
        vorgesetzter: einstellungen.vorgesetzter || ""
    };
}

function speichereEinstellungen() {
    const einstellungen = {
        ...Object.fromEntries(tageNamen.map((_,i) => ["tag"+i, String(element("tag"+i).valueAsNumber)])),
        ...formularPlan(),
        land: element("land").value,
        anspruch: element("anspruch").value,
        name: document.getElementById("einstellungName").value.trim(),
        firma: document.getElementById("einstellungFirma").value.trim(),
        abteilung: document.getElementById("einstellungAbteilung").value.trim(),
        personalnummer: document.getElementById("einstellungPersonalnummer").value.trim(),
        vorgesetzter: document.getElementById("einstellungVorgesetzter").value.trim()
    };

    try {
        Object.assign(einstellungen,leseLohnFelder());
    } catch (fehler) {
        return alert(fehler.message);
    }
    if (!vertragGueltig(einstellungen)) return alert("Bitte positive Stunden und eine gültige Monatsgrenze eingeben.");
    if (einstellungen.beruf==="mini" && !(+einstellungen.lohn>0)) return alert("Bitte den Stundenlohn für den Minijob eingeben.");
    if (!planGueltig(einstellungen)) return alert("Bitte Pausenschwellen, Stundenlohn und Uhrzeiten prüfen.");
    if (tageNamen.some((_,i)=>!element("tag"+i).checkValidity()))
        return alert("Bitte für jeden Wochentag 0 bis 24 Sollstunden eingeben.");
    if (!element("anspruch").checkValidity()) return alert("Bitte ganze, nicht negative Urlaubstage eingeben.");
    try {
        sicherungErstellen();
        localStorage.setItem("timebalance_einstellungen", JSON.stringify(einstellungen));
    } catch {
        return alert("Einstellungen konnten nicht gespeichert werden.");
    }
    if (!element("kommen").value) element("datum").onchange();
    anzeigen();
    tick();
    alert("Einstellungen wurden gespeichert.");
}

function fuelleEinstellungenFormular() {
    const einstellungen = ladeEinstellungen();

    lohnFelder(einstellungen);
    tageNamen.forEach((_,i)=>element("tag"+i).value = einstellungen["tag"+i]);
    for (const k of Object.keys(planStandard)) element(k).value = einstellungen[k];
    vertragsfelder();
    element("land").value = einstellungen.land;
    element("anspruch").value = einstellungen.anspruch;
    const name = document.getElementById("einstellungName");
    const firma = document.getElementById("einstellungFirma");
    const abteilung = document.getElementById("einstellungAbteilung");
    const personalnummer = document.getElementById("einstellungPersonalnummer");
    const vorgesetzter = document.getElementById("einstellungVorgesetzter");
    const version = document.getElementById("appVersion");

    if (name && firma && abteilung && personalnummer && vorgesetzter) {
        name.value = einstellungen.name;
        firma.value = einstellungen.firma;
        abteilung.value = einstellungen.abteilung;
        personalnummer.value = einstellungen.personalnummer;
        vorgesetzter.value = einstellungen.vorgesetzter;
    }

    if (version) {
        version.textContent = TIMEBALANCE_VERSION;
    }
}

function erstelleMitarbeiterBlockHtml() {
    const einstellungen = ladeEinstellungen();
    const zeilen = [];

    if (einstellungen.name) zeilen.push(`<p><b>Name:</b> ${htmlEscapen(einstellungen.name)}</p>`);
    if (einstellungen.firma) zeilen.push(`<p><b>Firma:</b> ${htmlEscapen(einstellungen.firma)}</p>`);
    if (einstellungen.abteilung) zeilen.push(`<p><b>Abteilung:</b> ${htmlEscapen(einstellungen.abteilung)}</p>`);
    if (einstellungen.personalnummer) zeilen.push(`<p><b>Personalnummer:</b> ${htmlEscapen(einstellungen.personalnummer)}</p>`);
    if (einstellungen.vorgesetzter) zeilen.push(`<p><b>Vorgesetzter:</b> ${htmlEscapen(einstellungen.vorgesetzter)}</p>`);

    if (zeilen.length === 0) return "";
    return `<div class="mitarbeiter-block">${zeilen.join("")}</div>`;
}

function erstelleUnterschriftenBlockHtml() {
    const einstellungen = ladeEinstellungen();
    const mitarbeiterName = einstellungen.name ? `<p class="unterschrift-name">${htmlEscapen(einstellungen.name)}</p>` : "";
    const vorgesetzterName = einstellungen.vorgesetzter ? `<p class="unterschrift-name">${htmlEscapen(einstellungen.vorgesetzter)}</p>` : "";

    return `
        <div class="unterschriften">
            <p>Ort, Datum: __________________________________________</p>
            <div class="unterschriften-grid">
                <div>
                    <p>__________________________________________</p>
                    ${mitarbeiterName}
                    <p>Mitarbeiter</p>
                </div>
                <div>
                    <p>__________________________________________</p>
                    ${vorgesetzterName}
                    <p>Vorgesetzter</p>
                </div>
            </div>
        </div>
    `;
}

function erstelleBackupDaten() {
    return {
        app: "TimeBalance",
        version: TIMEBALANCE_VERSION,
        exportiertAm: new Date().toISOString(),
        einstellungen: ladeEinstellungen(),
        eintraege: eintraege
    };
}

function ladeJsonDateiHerunter(daten, dateiname) {
    const json = JSON.stringify(daten, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = dateiname;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

async function exportieren() {
    const daten = erstelleBackupDaten();
    const json = JSON.stringify(daten, null, 2);
    const dateiname = `timebalance-backup-${new Date().toISOString().substring(0, 10)}.json`;

    if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        try {
            const file = new File([json], dateiname, { type: "application/json" });

            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({
                    files: [file],
                    title: "TimeBalance Backup"
                });
                return;
            }
        } catch (e) {
            console.log(e);
        }
    }

    ladeJsonDateiHerunter(daten, dateiname);
}

function erstelleImportVorschau(daten) {
    const anzahl = Array.isArray(daten.eintraege) ? daten.eintraege.length : 0;
    const hatEinstellungen = !!daten.einstellungen;
    const einstellungenText = hatEinstellungen
        ? "Einstellungen vorhanden und werden übernommen."
        : "Keine Einstellungen im Backup. Deine aktuellen Einstellungen bleiben erhalten.";

    return `Backup-Inhalt:\n\nEinträge: ${anzahl}\n${einstellungenText}\n\nVor dem Import wird automatisch ein Sicherheitsbackup der aktuellen Daten erstellt.\n\nVorhandene Zeiteinträge werden ersetzt. Fortfahren?`;
}

function importieren(event) {
    const datei = event.target.files[0];

    if (!datei) return;

    const reader = new FileReader();

    reader.onload = function(e) {
        try {
            const daten = JSON.parse(e.target.result);

            const neu = pruefeBackup(daten);
            if (!confirm(erstelleImportVorschau(daten))) {
                document.getElementById("importDatei").value = "";
                return;
            }

            const sicherungsName = `timebalance-sicherheitsbackup-vor-import-${new Date().toISOString().substring(0, 10)}.json`;
            ladeJsonDateiHerunter(erstelleBackupDaten(), sicherungsName);

            sicherungErstellen();
            const key = "timebalance_einstellungen";
            const vorher = localStorage.getItem(key);
            if (daten.einstellungen) localStorage.setItem(key, JSON.stringify(daten.einstellungen));
            if (!speichernInBrowser(neu, false)) {
                if (vorher === null) localStorage.removeItem(key);
                else localStorage.setItem(key, vorher);
                return;
            }
            fuelleEinstellungenFormular();
            formularLeeren();
            element("datum").onchange();
            anzeigen();

            document.getElementById("importDatei").value = "";
            alert("Backup wurde erfolgreich importiert.");
        } catch (fehler) {
            alert("Import fehlgeschlagen: " + fehler.message);
        } finally {
            event.target.value = "";
        }
    };

    reader.readAsText(datei);
}

function erstellePdfDateiname(auswahl) {
    if (auswahl.titel.startsWith("Jahr ")) {
        return `TimeBalance-${auswahl.titel.replace("Jahr ", "")}`;
    }

    if (auswahl.titel.startsWith("Monat ")) {
        return `TimeBalance-${auswahl.titel.replace("Monat ", "")}`;
    }

    return "TimeBalance-alle-Eintraege";
}

function pdfAnsichtMitAuswahl() {
    const auswahl = gefiltertePdfEintraege();

    if (!auswahl) return;

    const gefiltert = auswahl.eintraege.sort((a, b) => a.datum.localeCompare(b.datum));

    if (gefiltert.length === 0) {
        alert("Für diesen Zeitraum gibt es keine Einträge.");
        return;
    }

    const pdfDateiname = erstellePdfDateiname(auswahl);
    let saldo = 0;
    let monate = {};

    gefiltert.forEach(e => {
        const wert = e.ueberstunden || 0;
        const monat = e.datum.substring(0, 7);
        saldo += wert;
        if (!monate[monat]) monate[monat] = 0;
        monate[monat] += wert;
    });

    let bericht = `
    <html>
    <head>
        <title>${htmlEscapen(pdfDateiname)}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
            body { font-family: Arial, sans-serif; padding: 20px; color: #000; background: #fff; }
            h1, h2 { text-align: center; }
            .actions { display: flex; gap: 10px; margin-bottom: 20px; }
            button { flex: 1; padding: 12px; font-size: 16px; border: none; border-radius: 8px; background: #007aff; color: white; }
            .mitarbeiter-block { border: 1px solid #ccc; padding: 12px; margin: 15px 0; background: #f8f8f8; }
            .mitarbeiter-block p { margin: 4px 0; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th, td { border: 1px solid #ccc; padding: 8px; text-align: left; }
            th { background: #f0f0f0; }
            .plus { color: green; font-weight: bold; }
            .minus { color: red; font-weight: bold; }
            .unterschriften { margin-top: 50px; page-break-inside: avoid; }
            .unterschriften-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 40px; }
            .unterschrift-name { margin: 6px 0 0 0; font-weight: bold; }
            @media print { .actions { display: none; } }
        </style>
    </head>
    <body>
        <div class="actions">
            <button onclick="location.href='index.html'">⬅️ Zurück zur App</button>
            <button onclick="window.print()">🖨️ Drucken / PDF</button>
        </div>
        <h1>TimeBalance Bericht</h1>
        ${erstelleMitarbeiterBlockHtml()}
        <h2>${htmlEscapen(auswahl.titel)}</h2>
        <h2>Saldo im Zeitraum: ${formatZeit(saldo)}</h2>
        <h2>Monatsübersicht</h2>
    `;

    Object.keys(monate).sort().forEach(monat => {
        const wert = monate[monat];
        const klasse = wert >= 0 ? "plus" : "minus";
        bericht += `<p><b>${formatMonatDeutsch(monat)}</b>: <span class="${klasse}">${formatZeit(wert)}</span></p>`;
    });

    bericht += `
        <h2>Einträge</h2>
        <table>
            <tr>
                <th>Datum</th>
                <th>Typ</th>
                <th>Kommen</th>
                <th>Gehen</th>
                <th>${ladeEinstellungen().modell==="tag"?"Überstunden":"Stunden / Korrektur"}</th>
                <th>Bemerkung</th>
            </tr>
    `;

    gefiltert.forEach(e => {
        const wert = e.ueberstunden || 0;
        const klasse = wert >= 0 ? "plus" : "minus";
        const typ = e.typ==="soll" ? "Soll" : istFrei(e) ? abwesenheiten[e.typ] : e.typ === "nachtrag" ? "Nachtrag" : "Tag";

        bericht += `
            <tr>
                <td>${htmlEscapen(formatDatumDeutsch(e.datum))}</td>
                <td>${typ}</td>
                <td>${htmlEscapen(e.kommen || "-")}</td>
                <td>${htmlEscapen(e.gehen || "-")}${e.gehen < e.kommen ? " (+1 Tag)" : ""}</td>
                <td class="${klasse}">${formatZeit(wert)}</td>
                <td>${htmlEscapen(e.bemerkung || "")}</td>
            </tr>
        `;
    });

    bericht += `
        </table>
        <p>Erstellt am: ${new Date().toLocaleString("de-DE")}</p>
        <p><b>PDF-Dateiname:</b> ${htmlEscapen(pdfDateiname)}.pdf</p>
        ${erstelleUnterschriftenBlockHtml()}
    </body>
    </html>
    `;

    const fenster = window.open("", "_self");
    fenster.document.open();
    fenster.document.write(bericht);
    fenster.document.close();
}

function legalBoxAnzeigen(titel, inhalt) {
    let box = document.getElementById("legalBox");

    if (!box) {
        box = document.createElement("div");
        box.id = "legalBox";
        box.className = "card";
        document.querySelector("h1").insertAdjacentElement("afterend", box);
    }

    box.innerHTML = `<h2>${titel}</h2>${inhalt}<button onclick="legalBoxSchliessen()">Schließen</button>`;
    box.style.display = "block";
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function legalBoxSchliessen() {
    const box = document.getElementById("legalBox");
    if (box) box.style.display = "none";
}

function impressumAnzeigen() {
    legalBoxAnzeigen("Impressum", `
        <p><b>Verantwortlich für den Inhalt:</b></p>
        <p>Cengiz Spallek</p>
        <p><b>E-Mail:</b><br><a href="mailto:c@spallek24.de">c@spallek24.de</a></p>
        <p>TimeBalance ist eine private Anwendung zur lokalen Arbeitszeitverwaltung.</p>
    `);
}

function datenschutzAnzeigen() {
    legalBoxAnzeigen("Datenschutzerklärung", `
        <p>TimeBalance verarbeitet keine Daten auf externen Servern.</p>
        <p>Alle Arbeitszeitdaten, Einstellungen und Backups werden ausschließlich lokal auf dem Gerät des Nutzers gespeichert.</p>
        <p>Es erfolgt keine Registrierung, keine Benutzerkontenverwaltung und keine automatische Übermittlung von Daten an Dritte.</p>
        <p>Beim Export von Backups werden die Daten ausschließlich auf dem Gerät des Nutzers gespeichert oder durch den Nutzer selbst an einen Speicherort seiner Wahl übertragen.</p>
        <p><b>Kontakt:</b><br><a href="mailto:c@spallek24.de">c@spallek24.de</a></p>
    `);
}

function fuegeLegalButtonsEin() {
    const hilfeButton = document.querySelector('button[onclick="hilfeAnzeigen()"]');

    if (!hilfeButton || document.getElementById("impressumButton")) return;

    const impressumButton = document.createElement("button");
    impressumButton.id = "impressumButton";
    impressumButton.textContent = "📄 Impressum";
    impressumButton.onclick = impressumAnzeigen;

    const datenschutzButton = document.createElement("button");
    datenschutzButton.id = "datenschutzButton";
    datenschutzButton.textContent = "🔒 Datenschutz";
    datenschutzButton.onclick = datenschutzAnzeigen;

    hilfeButton.insertAdjacentElement("afterend", datenschutzButton);
    hilfeButton.insertAdjacentElement("afterend", impressumButton);
}

document.addEventListener("DOMContentLoaded", fuelleEinstellungenFormular);
document.addEventListener("DOMContentLoaded", fuegeLegalButtonsEin);
