const berufe = { voll:"Vollzeit", teil:"Teilzeit", mini:"Minijob" };
const arbeitsmodelle = { tag:"Tagessoll", woche:"Wochensoll", monat:"Monatssoll", frei:"Ohne Soll" };

function vertragGueltig(p) {
    const positiv = (wert,max)=>/^\d+(\.\d{1,2})?$/.test(wert) && +wert>0 && +wert<=max;
    return Object.hasOwn(berufe,p.beruf) && Object.hasOwn(arbeitsmodelle,p.modell) &&
        positiv(p.limit,100000) && positiv(p.wochenziel,168) && positiv(p.monatsziel,744) &&
        ["0","6","8","10"].includes(p.hinweis);
}

function vertragsfelder() {
    const modus = element("modell").value;
    element("wochenziel").parentElement.hidden = modus !== "woche";
    element("monatsziel").parentElement.hidden = modus !== "monat";
    element("limitBox").hidden = element("beruf").value !== "mini";
}

function periode(datum,p) {
    return p.modell==="woche" ? versatz(datum,-((new Date(datum).getUTCDay()+6)%7)) : datum.slice(0,7);
}

function vertragssoll(p) {
    if (p.modell==="woche") return +p.wochenziel;
    if (p.modell==="monat") return +p.monatsziel;
    return 0;
}

const schicht = e => !e.typ || e.typ==="tag";
const summeZeit = daten => daten.reduce((s,e)=>s+(e.arbeitsstunden||0),0);

// Berechnete Buchungen bleiben getrennt von Originaldaten und Backups.
// Das Soll wird einmal pro belegter Periode abgezogen, auch bei Teildiensten.
function zeitkonto(p=ladeEinstellungen()) {
    if (p.modell==="tag") return eintraege;
    const perioden = new Set();
    const konto = eintraege.map(e=>{
        if (e.typ==="nachtrag") return e;
        if (p.modell==="frei") return {...e,ueberstunden:e.arbeitsstunden};
        if (schicht(e) || e.typ==="ausgleich") perioden.add(periode(e.datum,p));
        return {...e,ueberstunden:e.arbeitsstunden};
    });
    for (const id of perioden) {
        const datum = p.modell==="woche" ? versatz(id,6) : id+"-01";
        konto.push({typ:"soll",datum,ueberstunden:-vertragssoll(p),bemerkung:arbeitsmodelle[p.modell]});
    }
    return konto;
}

function monatslohn(daten,p) {
    const minuten = Math.round(summeZeit(daten)*60);
    const satz = Math.round(Number(p.lohn)*100);
    const grenze = Math.round(Number(p.limit)*100);
    const cent = Math.round(minuten*satz/60);
    const rest = grenze-cent;
    const frei = satz ? Math.max(0,Math.floor(grenze*60/satz)-minuten) : null;
    const stufe = rest<0 ? "rot" : cent*5>=grenze*4 ? "orange" : "gruen";
    return {minuten,cent,rest,frei,stufe,anteil:cent/grenze};
}

function miniKarte(p,datum) {
    const box = element("miniBox");
    box.hidden = p.beruf!=="mini";
    if (box.hidden) return;
    element("miniTitel").textContent = "Minijob · "+formatMonatDeutsch(datum.slice(0,7));
    const m = monatslohn(eintraege.filter(e=>e.datum.startsWith(datum.slice(0,7))),p);
    element("miniZahlen").hidden = !Number(p.lohn);
    element("miniHinweis").textContent = !Number(p.lohn) ? "Bitte unter Optionen deinen Stundenlohn eintragen." :
        m.rest<0 ? "Grenze überschritten" : m.rest===0 ? "Grenze erreicht" :
        m.stufe==="orange" ? "Mindestens 80 % ausgeschöpft" : "Unter 80 % der Grenze";
    box.dataset.stufe = +p.lohn ? m.stufe : "";
    element("verdient").textContent = euro(m.cent/100);
    element("grenze").textContent = euro(+p.limit);
    element("spielraum").textContent = euro(Math.abs(m.rest)/100);
    element("restText").textContent = m.rest<0 ? "Darüber" : "Verfügbar";
    element("miniIst").textContent = formatZeit(m.minuten/60);
    element("miniFrei").textContent = formatZeit(m.frei/60);
    element("miniBalken").value = Math.min(m.anteil,1);
    element("prozent").textContent = (m.anteil*100).toLocaleString("de-DE",{maximumFractionDigits:1})+" %";
}

function miniJahr(jahr,p) {
    element("miniJahr").hidden = p.beruf!=="mini" || !+p.lohn;
    if (element("miniJahr").hidden) return;
    let gesamt=0;
    element("miniMonate").innerHTML = Array.from({length:12},(_,i)=>{
        const id = jahr+"-"+zweistellig(i+1);
        const m = monatslohn(eintraege.filter(e=>e.datum.startsWith(id)),p);
        gesamt += m.cent;
        const name = new Date(2026,i,1).toLocaleString("de-DE",{month:"short"});
        return `<tr data-stufe="${m.stufe}"><th>${name}</th><td>${formatZeit(m.minuten/60)}</td>
            <td>${euro(m.cent/100)}</td><td>${euro(m.rest/100)}</td></tr>`;
    }).join("");
    element("miniSumme").textContent = "Grundlohn im Jahr "+euro(gesamt/100)+" · 12 × Monatsgrenze "+euro(12*p.limit);
}

function berufDashboard(p,datum) {
    const flexibel = p.modell!=="tag";
    const ohne = p.modell==="frei";
    element("kontoTitel").textContent = berufe[p.beruf]+" · "+(ohne ? "Stunden inkl. Nachträgen" : "Überstundensaldo");
    element("zielTitel").textContent = arbeitsmodelle[p.modell];
    element("ziel").textContent = ohne ? "–" : formatZeit(flexibel ? vertragssoll(p) : tagesSoll(datum));
    element("periodeInfo").hidden = !flexibel;
    if (flexibel) {
        const aktiv = eintraege.filter(e=>periode(e.datum,p)===periode(datum,p));
        const ist = summeZeit(aktiv);
        const rest = vertragssoll(p)-ist;
        element("periodeInfo").textContent = (p.modell==="woche"?"Diese Woche ":"Dieser Monat ")+formatZeit(ist)+
            (ohne ? "" : (rest<0?" · Plus ":" · Offen ")+formatZeit(Math.abs(rest)));
    }
    element("sollzeit").hidden = element("sollLabel").hidden = flexibel;
    element("kontoInfo").hidden = !flexibel;
    element("kontoInfo").textContent = ohne ? "Ohne Soll zeigen Salden Arbeitsstunden inklusive Nachträgen." :
        "Vorläufiger Saldo inklusive vollem Soll je gebuchter "+(p.modell==="woche"?"Woche. Sollbuchung am Sonntag.":"Monat.");
    miniKarte(p,datum);
}

function schichtHinweis(timer,sek) {
    const box = element("schichtHinweis");
    const grenze = +ladeEinstellungen().hinweis;
    const vergessen = timer && !timer.ende && Date.now()-timer.start>=12*3600000;
    box.hidden = !timer || !!timer.ende || !(vergessen || (grenze && sek>=grenze*3600));
    if (!box.hidden) box.textContent = vergessen ? "Seit mindestens 12 Stunden eingestempelt. Ausstempeln vergessen?" :
        "Schon "+grenze+" Stunden gearbeitet. Bitte Pause oder Schichtende prüfen.";
}

function berufWaehlen() {
    const art = element("beruf").value;
    element("modell").value = art==="mini" ? "frei" : "woche";
    element("wochenziel").value = art==="teil" ? "20" : "40";
    vertragsfelder();
}
