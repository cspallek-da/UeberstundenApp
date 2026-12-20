function formatDatumDeutsch(datum) {
    if (!datum || typeof datum !== "string") {
        return "";
    }

    const teile = datum.split("-");

    if (teile.length !== 3) {
        return datum;
    }

    return `${teile[2]}.${teile[1]}.${teile[0]}`;
}

function formatMonatDeutsch(monat) {
    if (!monat || typeof monat !== "string") {
        return "";
    }

    const teile = monat.split("-");

    if (teile.length !== 2) {
        return monat;
    }

    return `${teile[1]}.${teile[0]}`;
}

function anzeigen() {
    urlaubVorschau();
    const liste = document.getElementById("liste");
    const saldoAnzeige = document.getElementById("saldo");
    const monatsuebersicht = document.getElementById("monatsuebersicht");

    if (!liste || !saldoAnzeige || !monatsuebersicht) {
        return;
    }

    liste.innerHTML = "";
    monatsuebersicht.innerHTML = "";

    let saldo = 0;
    let monate = {};
    const gruppen = {};

    const flexibel = ladeEinstellungen().modell!=="tag";
    const konto = zeitkonto();
    for (const e of konto) {
        const monat = e.datum.slice(0,7);
        (gruppen[monat] ??= []).push(e);
        saldo += e.ueberstunden;
        monate[monat] = (monate[monat] || 0) + e.ueberstunden;
    }
    eintraege.forEach((eintrag, index) => {
        const wert = konto[index].ueberstunden;
        const div = document.createElement("div");
        div.className = "eintrag";

        const klasse = wert >= 0 ? "plus" : "minus";

        if (istFrei(eintrag)) {
            div.innerHTML = `<strong>${formatDatumDeutsch(eintrag.datum)} · ${abwesenheiten[eintrag.typ]}${konto[index].bezahlt?" · bezahlt "+formatZeit(konto[index].bezahlt):""}${eintrag.typ==="ausgleich" && ladeEinstellungen().modell==="tag" ? " · "+formatZeit(eintrag.ueberstunden) : ""}</strong>
                ${urlaubButton(eintrag,index)}<button onclick="loeschen(${index})">Löschen</button>`;
        } else if (monatseintrag(eintrag)) {
            div.innerHTML = `
                <strong>${formatMonatDeutsch(eintrag.datum.substring(0, 7))} - ${eintrag.typ==="monatsist"?"Geleistete Arbeitszeit":"Monats-Nachtrag"}</strong><br>
                <span class="${klasse}">${formatZeit(wert)}</span><br>
                ${htmlEscapen(String(eintrag.bemerkung || ""))}
                <br><br>
                <button onclick="loeschen(${index})">Löschen</button>
            `;
        } else {
            div.innerHTML = `
                <strong>${formatDatumDeutsch(eintrag.datum)}</strong><br>
                Kommen: ${htmlEscapen(String(eintrag.kommen))} | Gehen: ${htmlEscapen(eintrag.gehen)}${eintrag.gehen < eintrag.kommen ? " (+1 Tag)" : ""}<br>
                Pause: ${htmlEscapen(String(eintrag.pause))} Minuten<br>
                Arbeitszeit: ${formatZeit(eintrag.arbeitsstunden)}<br>
                ${flexibel ? "" : `Sollzeit: ${formatZeit(eintrag.sollzeit)}<br>
                <span class="${klasse}">Überstunden: ${formatZeit(wert)}</span><br>`}
                ${htmlEscapen(String(eintrag.bemerkung || ""))}
                <br><br>
                <button onclick="bearbeiten(${index})">Bearbeiten</button>
                <button onclick="loeschen(${index})">Löschen</button>
            `;
        }

        liste.appendChild(div);
    });

    Object.keys(monate).sort().forEach(monat => {
        const wert = monate[monat];

        const div = document.createElement("div");
        div.className = "eintrag";

        const klasse = wert >= 0 ? "plus" : "minus";

        div.innerHTML = `
            <strong>${formatMonatDeutsch(monat)}</strong><br>
            ${flexibelSoll(ladeEinstellungen()) ? monatsZeilen(gruppen[monat],klasse) : `<span class="${klasse}">${formatZeit(wert)}</span>`}
        `;

        monatsuebersicht.appendChild(div);
    });

    filtern();
    saldoAnzeige.textContent = formatZeit(saldo);
    statistik();
}

function gefiltertePdfEintraege() {
    const zeitraum = document.getElementById("pdfZeitraum").value;

    if (zeitraum === "jahr") {
        const jahr = document.getElementById("pdfJahr").value;

        if (!jahr) {
            alert("Bitte ein Jahr eingeben.");
            return null;
        }

        return {
            titel: `Jahr ${jahr}`,
            eintraege: zeitkonto().filter(e => e.datum.startsWith(`${jahr}-`))
        };
    }

    if (zeitraum === "monat") {
        const monat = document.getElementById("pdfMonat").value;

        if (!monat) {
            alert("Bitte einen Monat auswählen.");
            return null;
        }

        return {
            titel: `Monat ${formatMonatDeutsch(monat)}`,
            eintraege: zeitkonto().filter(e => e.datum.startsWith(monat))
        };
    }

    return {
        titel: "Alle Einträge",
        eintraege: [...zeitkonto()]
    };
}

function zeigeDetailsTag(datum, gruppe) {
    document.getElementById("selectedDate").textContent = formatDatumDeutsch(datum);
    document.getElementById("selectedDateDetails").innerHTML = gruppe.map(detailHtml).join("") + (gruppe.some(item => istFrei(item.eintrag)) ? "" :
        `<button onclick="zeigeQuickAddForm('${datum}')">Weitere Schicht erfassen</button>`);
    document.getElementById("kalenderDetails").style.display = "block";
}

function detailHtml({ eintrag, index }) {
    const konto = zeitkonto();
    if (istFrei(eintrag)) return `<p>${abwesenheiten[eintrag.typ]}${konto[index].bezahlt?" · bezahlt "+formatZeit(konto[index].bezahlt):""}${eintrag.typ==="ausgleich" && ladeEinstellungen().modell==="tag" ? " · "+formatZeit(eintrag.ueberstunden) : ""}</p>
        ${urlaubButton(eintrag,index)}<button onclick="loeschen(${index});renderKalender()">Löschen</button>`;
    let html = `<div style="margin: 15px 0;">`;

    if (monatseintrag(eintrag)) {
        html += `
            <p><strong>Typ:</strong> Monats-Nachtrag</p>
            <p><strong>Überstunden:</strong> <span class="${eintrag.ueberstunden >= 0 ? 'plus' : 'minus'}">${formatZeit(eintrag.ueberstunden)}</span></p>
            <p><strong>Bemerkung:</strong> ${htmlEscapen(String(eintrag.bemerkung || "-"))}</p>
            <button style="width: 100%; margin-top: 10px;" onclick="loeschen(${index}); renderKalender();">Löschen</button>
        `;
    } else {
        html += `
            <p><strong>Kommen:</strong> ${htmlEscapen(String(eintrag.kommen))}</p>
            <p><strong>Gehen:</strong> ${htmlEscapen(eintrag.gehen)}${eintrag.gehen < eintrag.kommen ? " (+1 Tag)" : ""}</p>
            <p><strong>Pause:</strong> ${htmlEscapen(String(eintrag.pause))} Minuten</p>
            <p><strong>Arbeitszeit:</strong> ${formatZeit(eintrag.arbeitsstunden)}</p>
            ${ladeEinstellungen().modell==="tag" ? `<p><strong>Sollzeit:</strong> ${formatZeit(eintrag.sollzeit)}</p>
            <p><strong>Überstunden:</strong> <span class="${eintrag.ueberstunden >= 0 ? 'plus' : 'minus'}">${formatZeit(eintrag.ueberstunden)}</span></p>` : ""}
            <p><strong>Bemerkung:</strong> ${htmlEscapen(String(eintrag.bemerkung || "-"))}</p>
            <button style="width: 100%; margin-top: 10px;" onclick="bearbeiten(${index}); closeDetails();">Bearbeiten</button>
            <button style="width: 100%; margin-top: 10px; background: #dc3545;" onclick="loeschen(${index}); renderKalender();">Löschen</button>
        `;
    }

    html += `</div>`;

    return html;
}

function zeigeQuickAddForm(datum) {
    const detailsDiv = document.getElementById("kalenderDetails");
    const dateSpan = document.getElementById("selectedDate");
    const detailsContent = document.getElementById("selectedDateDetails");

    dateSpan.textContent = formatDatumDeutsch(datum);

    const html = `
        <div style="margin: 15px 0;">
            <p><strong>Neuer Eintrag für ${formatDatumDeutsch(datum)}</strong></p>

            <label style="display: block; margin-top: 10px;">Kommen</label>
            <input type="time" id="quickKommen" style="width: 100%; padding: 8px; box-sizing: border-box;">

            <label style="display: block; margin-top: 10px;">Gehen</label>
            <input type="time" id="quickGehen" style="width: 100%; padding: 8px; box-sizing: border-box;">

            <label style="display: block; margin-top: 10px;">Pause (Minuten)</label>
            <input type="number" id="quickPause" value="30" style="width: 100%; padding: 8px; box-sizing: border-box;">

            <label style="display: block; margin-top: 10px;">Sollzeit (Stunden)</label>
            <input type="number" id="quickSollzeit" step="0.01" value="6" style="width: 100%; padding: 8px; box-sizing: border-box;">

            <label style="display: block; margin-top: 10px;">Bemerkung</label>
            <input type="text" id="quickBemerkung" placeholder="Optional" style="width: 100%; padding: 8px; box-sizing: border-box;">

            <input type="hidden" id="quickDatum" value="${datum}">

            <button style="width: 100%; margin-top: 10px;" onclick="speichern(true)">✅ Speichern</button>
            <button style="width: 100%; margin-top: 10px; background: #6c757d;" onclick="closeDetails()">❌ Abbrechen</button>
        </div>
    `;

    detailsContent.innerHTML = html;
    if (ladeEinstellungen().modell!=="tag") {
        element("quickSollzeit").hidden = true;
        element("quickSollzeit").previousElementSibling.hidden = true;
    }
    element("quickSollzeit").value = vorschlag(datum);
    element("quickPause").oninput = ()=>element("quickPause").dataset.manuell="1";
    for (const id of ["quickKommen","quickGehen"]) element(id).onchange = ()=>pausenVorschlag(true);
    detailsContent.insertAdjacentHTML("beforeend",`<button class="leise" onclick="urlaubPlanen('${datum}')">Urlaub ab diesem Tag planen</button>`);
    detailsDiv.style.display = "block";
}

document.addEventListener("DOMContentLoaded", anzeigen);

function monatsZeilen(daten,klasse) {
    const b=bilanzWerte(daten);
    const zeilen=[["Sollstunden",b.soll],["Gearbeitet",b.arbeit],["Bezahlt abwesend",b.abwesend]];
    for (const [titel,min] of [["davon Urlaub",b.urlaub],["davon Krankheit",b.krank],["davon Feiertage",b.feiertag]]) {
        if (min) zeilen.push([titel,min]);
    }
    const text=zeilen.map(([titel,min])=>titel+" · "+formatZeit(min/60));
    if (b.ausgleich) text.push("Freizeitausgleich · "+b.ausgleich+" Tage");
    text.push("Anrechenbar · "+formatZeit(b.vergütet/60));
    if (b.korrektur) text.push("Korrektur · "+formatZeit(b.korrektur/60));
    text.push(`<strong class="${klasse}">Monatssaldo · ${b.saldo>0?"+":""}${formatZeit(b.saldo/60)}</strong>`);
    return text.join("<br>");
}
