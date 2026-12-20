// Nur Rohbuchungen werden gespeichert. Die Projektion behält zuerst deren Indizes
// für Bearbeiten/Löschen und ergänzt danach Feiertage und Sollbuchungen.
const flexibelSoll = p => p.modell==="monat" || p.modell==="woche";
const monatseintrag = e => e.typ==="nachtrag" || e.typ==="monatsist";
const inMinuten = stunden => Math.round((stunden || 0)*60);
const beschaeftigt = (d,p) => (!p.beginn || d>=p.beginn) && (!p.ende || d<=p.ende);
const monatsende = id => new Date(Date.UTC(+id.slice(0,4),+id.slice(5,7),0)).toISOString().slice(0,10);

function pruefeVertragszeit(p) {
    for (const datum of [p.beginn,p.ende].filter(Boolean)) {
        pruefeDatum(datum);
        if (datum<"1900-01-01" || datum>"9998-12-31") throw new Error("Bitte Beschäftigungszeitraum prüfen.");
    }
    if (p.ende && (!p.beginn || p.ende<p.beginn)) throw new Error("Bitte Beschäftigungsbeginn und Ende prüfen.");
    if (p.tageswert && (!/^\d+(\.\d{1,2})?$/.test(p.tageswert) || +p.tageswert<=0 || +p.tageswert>24))
        throw new Error("Bewertungsstunden müssen größer als 0 und höchstens 24 sein.");
    for (const [k,v] of Object.entries(p)) {
        if (!k.startsWith("fest_")) continue;
        pruefeDatum(k.slice(5));
        if (!["ja","nein"].includes(v)) throw new Error("Ungültige Feiertagseinstellung.");
    }
}

function feiertagswahl(p) {
    return Object.fromEntries(Object.entries(p).filter(([k])=>k.startsWith("fest_")));
}

function festAnspruch(d,p) {
    const regel = p["fest_"+d];
    return regel ? regel==="ja" : +p["tag"+(new Date(d).getUTCDay()+6)%7]>0;
}

function festAendern(d,wert) {
    const p = ladeEinstellungen();
    if (wert) p["fest_"+d]=wert;
    else delete p["fest_"+d];
    try {
        sicherungErstellen();
        localStorage.setItem("timebalance_einstellungen",JSON.stringify(p));
    } catch {
        alert("Feiertagseinstellung konnte nicht gespeichert werden.");
    }
    anzeigen();
    renderKalender();
}

function feiertagsFelder(feste,prefix,p) {
    const box = element("festWahl");
    box.replaceChildren();
    if (!flexibelSoll(p)) return;
    for (const d of Object.keys(feste).filter(d=>d.startsWith(prefix)).sort()) {
        const label = document.createElement("label");
        label.textContent = formatDatumDeutsch(d)+" · "+feste[d];
        const auswahl = document.createElement("select");
        auswahl.add(new Option("Nach Wochentag",""));
        auswahl.add(new Option("Arbeitsausfall bezahlen","ja"));
        auswahl.add(new Option("Keine Feiertagsgutschrift","nein"));
        auswahl.value = p["fest_"+d] || "";
        auswahl.onchange = ()=>festAendern(d,auswahl.value);
        label.append(auswahl);
        box.append(label);
    }
}

function pruefeMonatswerte(daten) {
    const summen = new Set(), schichten = new Set();
    for (const e of daten) {
        const id=e.datum.slice(0,7);
        if (e.typ==="monatsist") {
            if (summen.has(id)) throw new Error("Nur eine Ist-Summe pro Monat möglich.");
            summen.add(id);
        }
        if (schicht(e)) schichten.add(id);
    }
    for (const id of summen) {
        if (schichten.has(id)) throw new Error("Für "+formatMonatDeutsch(id)+" entweder Schichten oder eine Ist-Summe erfassen.");
    }
}

function istSumme(id,min,bemerkung="") {
    pruefeDatum(id+"-01");
    const maximum = Number(monatsende(id).slice(-2))*1440;
    if (!Number.isInteger(min) || min<0 || min>maximum) throw new Error("Ungültige monatliche Arbeitszeit.");
    return {...abwesenheit(id+"-01","monatsist"),arbeitsstunden:min/60,ueberstunden:min/60,bemerkung};
}

function zeitkonto(p=ladeEinstellungen(), heute=datumLokal(new Date()), daten=eintraege) {
    if (p.modell==="tag") return daten;
    if (p.modell==="frei") return daten.map(e=>e.typ==="nachtrag"?e:{...e,ueberstunden:e.arbeitsstunden});
    const wochen = p.modell==="woche";
    const automatisch = !!(p.beginn || p.tageswert);
    const altbestand = !automatisch && !daten.some(e=>e.typ==="monatsist");
    const perioden = new Set(), belegt = new Map(), monate = new Set();
    const aktiv = d => altbestand || (d<=heute && beschaeftigt(d,p));
    const ende = p.ende && p.ende<heute ? p.ende : heute;
    const konto = daten.map(e=>({...e,ueberstunden:0}));
    // Bei Überschneidungen haben Arbeit und Freizeitausgleich Vorrang.
    const rang = {urlaub:1,krank:2,ausgleich:3,tag:4};
    for (const [i,e] of konto.entries()) {
        if (monatseintrag(e)) {
            const id=e.datum.slice(0,7);
            const von = p.beginn && p.beginn>e.datum ? p.beginn : e.datum;
            if (!altbestand && (von>monatsende(id) || von>ende)) { e.arbeitsstunden=0; continue; }
            e.datum=von;
            if (e.typ==="nachtrag") { e.ueberstunden=daten[i].ueberstunden; continue; }
            e.ueberstunden=e.arbeitsstunden;
            monate.add(id);
            if (!wochen) perioden.add(id);
            continue;
        }
        if (!aktiv(e.datum)) { e.ausgeschlossen=true; e.arbeitsstunden=0; continue; }
        monate.add(e.datum.slice(0,7));
        const alt = belegt.get(e.datum);
        if (!alt || rang[e.typ||"tag"]>rang[alt.typ||"tag"]) belegt.set(e.datum,e);
        if (schicht(e)) e.ueberstunden=e.arbeitsstunden;
        if (schicht(e) || e.typ==="ausgleich") perioden.add(periode(e.datum,p));
    }
    const start = p.beginn || (monate.size ? [...monate].sort()[0]+"-01" : null);
    const gut = (d,typ,e)=>{
        const wert = inMinuten(+(p.tageswert || p["tag"+(new Date(d).getUTCDay()+6)%7]));
        if (!wert) return;
        e.bezahlt=wert/60;
        e.ueberstunden=e.bezahlt;
        e.grund=typ;
        perioden.add(periode(d,p));
    };
    if (automatisch && start && start<=ende) {
        for (let jahr=+start.slice(0,4);jahr<=+ende.slice(0,4);jahr++) {
            for (const [d,name] of Object.entries(feiertage(jahr,p.land))) {
                if (!aktiv(d) || (!p.beginn && !monate.has(d.slice(0,7))) || !festAnspruch(d,p)) continue;
                const alt=belegt.get(d);
                if (alt && (schicht(alt) || alt.typ==="ausgleich")) continue;
                const e={...abwesenheit(d,"feiertag"),bemerkung:name};
                gut(d,"feiertag",e);
                if (e.bezahlt) { konto.push(e); belegt.set(d,e); }
            }
        }
        for (const [d,e] of belegt) {
            if (e.typ==="urlaub" || e.typ==="krank") gut(d,e.typ,e);
        }
    }

    for (const e of konto) {
        if (istFrei(e) && belegt.has(e.datum) && belegt.get(e.datum)!==e) e.ausgeschlossen=true;
    }

    // Auch geschlossene Leerperioden belasten das Konto, niemals zukünftige.
    const endePeriode = id => wochen ? versatz(id,6) : monatsende(id);
    if (p.beginn && start<=ende) {
        for (let id=periode(start,p);id<=periode(ende,p);id=periode(versatz(endePeriode(id),1),p)) {
            if (endePeriode(id)<heute || (p.ende && p.ende<=heute)) perioden.add(id);
        }
    }
    const vollePerioden = new Set(perioden);
    const summen = new Set(konto.filter(e=>e.typ==="monatsist").map(e=>e.datum.slice(0,7)));
    if (wochen) {
        for (const id of summen) {
            for (let d=id+"-01";d.slice(0,7)===id;d=versatz(d,1)) {
                if (aktiv(d)) perioden.add(periode(d,p));
            }
        }
    }
    // Monatsabschluss in einer laufenden, noch ungebuchten Woche.
    const laufend=periode(heute,p);
    const teilwoche=wochen && p.beginn && p.beginn<heute.slice(0,7)+"-01" &&
        laufend.slice(0,7)!==heute.slice(0,7) && !perioden.has(laufend);
    if (teilwoche) perioden.add(laufend);
    const ziel = inMinuten(vertragssoll(p));
    for (const id of perioden) {
        const anfang = wochen?id:id+"-01";
        const bis = endePeriode(id);
        if (altbestand) {
            // Ältere Konten behalten die ursprüngliche Zuordnung zum Sonntag.
            konto.push({typ:"soll",datum:wochen?bis:anfang,sollzeit:ziel/60,ueberstunden:-ziel/60,bemerkung:arbeitsmodelle[p.modell]});
            continue;
        }
        const laenge = wochen?7:+bis.slice(-2);
        // Kumulierte Rundung hält die Summe bei Monatsgrenzen minutengenau.
        const anteil = d=>Math.round(ziel*((Date.parse(d)-Date.parse(anfang))/86400000)/laenge);
        let von = p.beginn && p.beginn>anfang ? p.beginn : anfang;
        let letzter = p.ende && p.ende<bis ? p.ende : bis;
        if (teilwoche && id===laufend && letzter>monatsende(id)) letzter=monatsende(id);
        while (von<=letzter) {
            const m=von.slice(0,7);
            const endeMonat=monatsende(m);
            const bisTeil=letzter<endeMonat?letzter:endeMonat;
            const weiter=versatz(bisTeil,1);
            const minuten=anteil(weiter)-anteil(von);
            // Eine Monatssumme allein löst kein Soll im Nachbarmonat aus.
            if (vollePerioden.has(id) || summen.has(m) || (teilwoche && id===laufend)) {
                konto.push({typ:"soll",datum:bisTeil,sollzeit:minuten/60,ueberstunden:-minuten/60,bemerkung:arbeitsmodelle[p.modell]});
            }
            von=weiter;
        }
    }
    return konto;
}

function bilanzWerte(konto) {
    const b={arbeit:0,urlaub:0,krank:0,feiertag:0,soll:0,korrektur:0,saldo:0,ausgleich:0};
    for (const e of konto) {
        b.arbeit+=inMinuten(e.arbeitsstunden);
        if (e.grund) b[e.grund]+=inMinuten(e.bezahlt);
        if (e.typ==="soll") b.soll+=inMinuten(e.sollzeit);
        if (e.typ==="nachtrag") b.korrektur+=inMinuten(e.ueberstunden);
        if (e.typ==="ausgleich" && !e.ausgeschlossen) b.ausgleich++;
        b.saldo+=inMinuten(e.ueberstunden);
    }
    b.abwesend=b.urlaub+b.krank+b.feiertag;
    b.vergütet=b.arbeit+b.abwesend;
    return b;
}

function bilanzText(konto,details=false) {
    const b=bilanzWerte(konto);
    const zeit = min=>formatZeit(min/60);
    const teile=["Geleistet "+zeit(b.arbeit),"Bezahlt abwesend "+zeit(b.abwesend)];
    if (details) teile.push("Urlaub "+zeit(b.urlaub),"Krankheit "+zeit(b.krank),"Feiertage "+zeit(b.feiertag),
        "Freizeitausgleich "+b.ausgleich+" Tage");
    teile.push("Vergütet "+zeit(b.vergütet),"Soll "+zeit(b.soll));
    if (b.korrektur) teile.push("Korrektur "+zeit(b.korrektur));
    teile.push("Saldo "+(b.saldo>0?"+":"")+zeit(b.saldo));
    return teile.join(" · ");
}

// Geplanter Urlaub bleibt im Jahresbudget reserviert.
function anzahlTageImKonto(konto,typ) {
    const heute=datumLokal(new Date());
    return new Set(konto.filter(e=>e.typ===typ && (!e.ausgeschlossen || e.datum>heute)).map(e=>e.datum)).size;
}

function wochenBilanz(konto,montag) {
    const sonntag=versatz(montag,6);
    if (konto.some(e=>e.typ==="monatsist" && e.datum<=sonntag && monatsende(e.datum)>=montag)) {
        return "Ist-Zeit als Monatssumme erfasst. Eine Aufteilung auf Wochen ist nicht möglich.";
    }
    return bilanzText(konto.filter(e=>!monatseintrag(e) && e.datum>=montag && e.datum<=sonntag));
}
