const TIMEBALANCE_VERSION = "2.5";

function ladeEinstellungen() {
    const einstellungen = JSON.parse(localStorage.getItem("timebalance_einstellungen")) || {};

    return {
        ...Object.fromEntries(standardWoche.map((wert,i) => ["tag"+i, einstellungen["tag"+i] ?? wert])),
        ...planWerte(einstellungen),
        lohnAktiv: einstellungen.lohnAktiv==="1"?"1":"0",
        ...feiertagswahl(einstellungen),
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
        lohnAktiv: element("lohnAktiv").checked?"1":"0",
        ...feiertagswahl(ladeEinstellungen()),
        land: element("land").value,
        anspruch: element("anspruch").value,
        name: document.getElementById("einstellungName").value.trim(),
        firma: document.getElementById("einstellungFirma").value.trim(),
        abteilung: document.getElementById("einstellungAbteilung").value.trim(),
        personalnummer: document.getElementById("einstellungPersonalnummer").value.trim(),
        vorgesetzter: document.getElementById("einstellungVorgesetzter").value.trim()
    };

    try {
        pruefeVertragszeit(einstellungen);
        if (einstellungen.lohnAktiv==="1") Object.assign(einstellungen,leseLohnFelder());
        else {
            const bisher=ladeEinstellungen();
            Object.assign(einstellungen,lohnDaten(bisher),{lohn:bisher.lohn});
        }
    } catch (fehler) {
        return alert(fehler.message);
    }
    const alt = ladeEinstellungen();
    if (flexibelSoll(einstellungen) && (einstellungen.beginn || einstellungen.tageswert) &&
        (!flexibelSoll(alt) || !(alt.beginn || alt.tageswert)) && eintraege.some(e=>e.typ==="nachtrag" && e.ueberstunden>0) &&
        !confirm("Es gibt positive Monatskorrekturen. Sind darin bereits Abwesenheiten enthalten? Entferne diese zuerst, damit sie nicht doppelt zählen. Automatik trotzdem aktivieren?")) return;
    if (!vertragGueltig(einstellungen)) return alert("Bitte positive Stunden und eine gültige Monatsgrenze eingeben.");
    if (einstellungen.lohnAktiv==="1" && !(+einstellungen.lohn>0)) return alert("Bitte den Stundenlohn eingeben.");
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

    element("lohnAktiv").checked=einstellungen.lohnAktiv==="1";
    element("lohnOptionen").hidden=!element("lohnAktiv").checked;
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
