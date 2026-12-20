// Cent je Stunde. Monatsgrenze nach § 8 Abs. 1a SGB IV, auf ganze Euro aufgerundet.
const mindestlohnCent = {2023:1200, 2024:1241, 2025:1282, 2026:1390, 2027:1460};

function grenzeCent(jahr,p) {
    const manuell = p["grenze_"+jahr];
    if (manuell) return Math.round(+manuell*100);
    const satz = mindestlohnCent[jahr];
    return satz ? 100*Math.ceil(satz*130/300) : null;
}

// Flache Zeichenketten bleiben kompatibel mit dem bisherigen Backup-Format.
function lohnDaten(profil) {
    const werte = {};
    if (profil.limit && +profil.limit!==603) werte.grenze_2026 = profil.limit;
    for (const [k,v] of Object.entries(profil)) {
        if (k.startsWith("lohn_") || k.startsWith("grenze_")) werte[k]=v;
    }
    return werte;
}

function pruefeLohnDaten(profil) {
    for (const [k,v] of Object.entries(lohnDaten(profil))) {
        if (!/^\d+(\.\d{1,2})?$/.test(v) || +v<=0 || +v>100000)
            throw new Error("Bitte positive Beträge mit maximal zwei Nachkommastellen eintragen.");
        if (k.startsWith("lohn_")) pruefeDatum(k.slice(5));
        else if (!/^grenze_[1-9]\d{3}$/.test(k)) throw new Error("Bitte ein vierstelliges Jahr eingeben.");
    }
}

function lohnZeile(typ,ab="",wert="") {
    const lohn = typ==="lohn";
    const zeile = document.createElement("div");
    zeile.className = "satz";
    zeile.dataset.typ = typ;
    zeile.innerHTML = `<label>${lohn?"Gültig ab":"Jahr"}<input required type="${lohn?"date":"number"}"></label>
        <label>${lohn?"€/Stunde":"€/Monat"}<input type="number" step="0.01" min="0.01" required></label>
        <button type="button" class="leise" aria-label="Zeile entfernen">×</button>`;
    const [zeit,betrag] = zeile.querySelectorAll("input");
    zeit.value = ab;
    betrag.value = wert;
    zeile.querySelector("button").onclick = ()=>zeile.remove();
    element(typ+"Liste").append(zeile);
}

function lohnFelder(p) {
    element("lohnListe").replaceChildren();
    element("grenzeListe").replaceChildren();
    const werte = lohnDaten(p);
    for (const k of Object.keys(werte).sort()) {
        const [typ,ab] = k.split("_");
        lohnZeile(typ,ab,werte[k]);
    }
}

function leseLohnFelder() {
    const werte = {};
    for (const zeile of document.querySelectorAll(".satz")) {
        const [zeit,betrag] = zeile.querySelectorAll("input");
        const k = zeile.dataset.typ+"_"+zeit.value;
        if (Object.hasOwn(werte,k)) throw new Error("Datum oder Jahr ist doppelt eingetragen.");
        werte[k] = betrag.value;
    }
    pruefeLohnDaten(werte);
    return werte;
}

function lohnAnzeigen(p) {
    return p.lohnAktiv==="1" && +p.lohn>0;
}

function monatslohn(daten,p,id) {
    const ab = Object.keys(p).filter(k=>k.startsWith("lohn_")).sort().reverse();
    const saetze = new Set();
    let minuten=0, centMinuten=0;
    for (const e of daten) {
        // Nur das gebuchte Soll bewerten. Der Saldo bleibt auf dem Zeitkonto.
        if (flexibelSoll(p) ? e.typ!=="soll" : !schicht(e) && e.typ!=="monatsist") continue;
        const dauer = inMinuten(flexibelSoll(p) || p.modell==="tag" ? e.sollzeit : e.arbeitsstunden);
        if (!dauer) continue;
        const key = ab.find(k=>k.slice(5)<=(e.von || e.datum));
        const satz = Math.round(100*Number(key ? p[key] : p.lohn));
        saetze.add(satz);
        minuten += dauer;
        centMinuten += dauer*satz;
    }
    const cent = Math.round(centMinuten/60);
    const grenze = grenzeCent(id.slice(0,4),p);
    const rest = grenze===null ? null : grenze-cent;
    return {minuten,cent,grenze,rest,saetze,stufe:rest<0?"rot":"gruen",anteil:grenze?cent/grenze:0};
}

function miniKarte(p,datum) {
    const box = element("miniBox");
    box.hidden = !lohnAnzeigen(p) || p.beruf!=="mini";
    if (box.hidden) return;
    const id = datum.slice(0,7);
    element("miniTitel").textContent = "Minijob · Schätzung "+formatMonatDeutsch(id);
    element("miniZeit").textContent=p.modell==="frei"?"Gebucht":"Lohnstunden (Soll)";
    const m = monatslohn(zeitkonto(p).filter(e=>e.datum.startsWith(id)),p,id);
    element("miniZahlen").hidden = !Number(p.lohn);
    const hinweis = element("miniHinweis");
    hinweis.textContent = !Number(p.lohn) ? "Bitte unter Optionen deinen Stundenlohn eintragen." :
        m.rest===null ? "Für dieses Jahr bitte eine Monatsgrenze unter Optionen eintragen." :
        m.rest<0 ? "Grenze überschritten" : m.rest===0 ? "Grenze erreicht" : "";
    hinweis.hidden = !hinweis.textContent;
    box.dataset.stufe = +p.lohn && m.grenze ? m.stufe : "";
    element("verdient").textContent = euro(m.cent/100);
    element("grenze").textContent = m.grenze ? euro(m.grenze/100) : "–";
    element("spielraum").parentElement.hidden = element("miniBalken").parentElement.hidden = !m.grenze;
    element("spielraum").textContent = euro(Math.abs(m.rest)/100);
    element("restText").textContent = m.rest<0 ? "Darüber" : "Verfügbar";
    element("miniIst").textContent = formatZeit(m.minuten/60);
    element("miniBalken").value = Math.min(m.anteil,1);
    element("prozent").textContent = (m.anteil*100).toLocaleString("de-DE",{maximumFractionDigits:1})+" %";
}

function lohnStatistik(jahr,p) {
    const mini = p.beruf==="mini" && lohnAnzeigen(p);
    element("lohnVergleich").hidden = !lohnAnzeigen(p);
    element("miniJahr").hidden = !mini;
    const ausgabe = element("geld");
    if (!lohnAnzeigen(p)) {
        ausgabe.textContent = "";
        return;
    }
    const konto = zeitkonto(p);
    const monate = Array.from({length:12},(_,i)=>{
        const id = jahr+"-"+zweistellig(i+1);
        return monatslohn(konto.filter(e=>e.datum.startsWith(id)),p,id);
    });
    const gesamt = monate.reduce((s,m)=>s+m.cent,0);
    const monat = monate[Number(element("vergleich").value)];
    const satz = monat.saetze.size===1 ? " × "+euro([...monat.saetze][0]/100)+"/h" :
        monat.saetze.size>1 ? " · mehrere Lohnsätze" : "";
    ausgabe.textContent = formatZeit(monat.minuten/60)+satz+
        "\nGrundlohn im Monat: "+euro(monat.cent/100)+"\nGrundlohn im Jahr: "+euro(gesamt/100);
    if (!mini) return;
    const anzahl = monate.filter(m=>m.minuten>0).length;
    const grenze = monate[0].grenze;
    element("miniSumme").textContent = "Grundlohn im Jahr "+euro(gesamt/100)+
        "\nØ pro gebuchtem Monat "+(anzahl ? euro(gesamt/anzahl/100)+" ("+anzahl+" von 12)" : "–")+
        "\nMonatsgrenze "+(grenze ? euro(grenze/100) : "nicht hinterlegt")+
        (p["grenze_"+jahr] ? " (manuell)" : "");
    element("miniMonate").innerHTML = monate.map((m,i)=>{
        const name = new Date(2026,i,1).toLocaleString("de-DE",{month:"short"});
        return `<tr data-stufe="${m.grenze?m.stufe:""}"><th>${name}</th><td>${formatZeit(m.minuten/60)}</td>
            <td>${euro(m.cent/100)}</td><td>${m.rest===null?"–":euro(m.rest/100)}</td></tr>`;
    }).join("");
}
