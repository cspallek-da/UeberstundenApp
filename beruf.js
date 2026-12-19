const berufe = { voll:"Vollzeit", teil:"Teilzeit", mini:"Minijob" };
const arbeitsmodelle = { tag:"Tagessoll", woche:"Wochensoll", monat:"Monatssoll", frei:"Ohne Soll" };

function vertragGueltig(p) {
    const positiv = (wert,max)=>/^\d+(\.\d{1,2})?$/.test(wert) && +wert>0 && +wert<=max;
    return Object.hasOwn(berufe,p.beruf) && Object.hasOwn(arbeitsmodelle,p.modell) &&
        positiv(p.wochenziel,168) && positiv(p.monatsziel,744) &&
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
