const planStandard = {
    beruf:"voll", modell:"tag", wochenziel:"40", monatsziel:"173", limit:"603", hinweis:"0",
    automatik:"0", grenze1:"6", minimum1:"30", grenze2:"9", minimum2:"45",
    lohn:"", nacht:"25", sonntag:"50", feiertag:"100", nachtVon:"22:00", nachtBis:"06:00",
    erinnerungVon:"08:00", erinnerungBis:"16:30"
};

function planWerte(profil) {
    return Object.fromEntries(Object.entries(planStandard).map(([k,v])=>[k,profil[k] ?? v]));
}

function planGueltig(p) {
    function zahl(wert,max) {
        return /^\d+(\.\d{1,2})?$/.test(wert) && Number(wert)<=max;
    }
    const zeit = wert => /^([01]\d|2[0-3]):[0-5]\d$/.test(wert);
    return vertragGueltig(p) && ["0","1"].includes(p.automatik) &&
        zahl(p.grenze1,24) && zahl(p.grenze2,24) && +p.grenze1 < +p.grenze2 &&
        [p.minimum1,p.minimum2].every(v=>zahl(v,240) && Number.isInteger(+v)) &&
        +p.minimum1<=+p.minimum2 && (p.lohn==="" || zahl(p.lohn,100000)) &&
        [p.nacht,p.sonntag,p.feiertag].every(v=>zahl(v,1000)) &&
        [p.nachtVon,p.nachtBis,p.erinnerungVon,p.erinnerungBis].every(zeit) &&
        p.nachtVon!==p.nachtBis;
}

function mindestpause(dauer,p) {
    if (p.automatik!=="1") return 0;
    const wert = dauer>60*p.grenze2 ? +p.minimum2 : dauer>60*p.grenze1 ? +p.minimum1 : 0;
    return Math.min(wert,Math.floor(dauer));
}

function pausenVorschlag(kalender=false) {
    const p = ladeEinstellungen();
    const [von,bis,pause] = (kalender ? ["quickKommen","quickGehen","quickPause"] :
        ["kommen","gehen","pause"]).map(element);
    if (p.automatik==="1" && von.value && bis.value && !pause.dataset.manuell) {
        pause.value = mindestpause((minuten(bis.value)-minuten(von.value)+1440)%1440,p);
    }
}

function prognose(timer,sek) {
    const box = element("prognose");
    box.hidden = !timer || !!timer.ende;
    if (box.hidden) return;
    const p = ladeEinstellungen();
    if (p.modell!=="tag") { box.hidden = true; return; }
    const start = new Date(timer.start);
    const datum = datumLokal(start);
    const gebucht = eintraege.filter(e=>e.datum===datum).reduce((s,e)=>s+(e.arbeitsstunden||0),0);
    const ziel = Math.max(0, Math.round((tagesSoll(datum)-gebucht)*60));
    const pause = pausenzeit(timer)/60000;
    let dauer = ziel + pause;
    // Eine Mindestpause kann auch die zweite Schwelle überschreiten.
    for (let i=0;i<2;i++) dauer = ziel + Math.max(pause,mindestpause(dauer,p));
    const ende = new Date(start.getTime()+dauer*60000);
    const rest = Math.max(0,Math.ceil((ende.getTime()-Date.now())/60000));
    element("fortschritt").value = ziel ? Math.min(1,sek/(60*ziel)) : 1;
    element("feierabend").textContent = !ziel ? "Kein offenes Tagessoll" : !rest ?
        "Tagessoll erreicht" : "Feierabend ca. " + uhrzeit(ende) + (datumLokal(ende)!==datum?" (+1 Tag)":"") +
        " · noch " + formatZeit(rest/60);
    element("geplant").textContent = "Eingeplante Pause " + Math.round(dauer-ziel) + " min";
}

function versatz(datum,n) {
    const d = new Date(datum);
    d.setUTCDate(d.getUTCDate()+n);
    return d.toISOString().slice(0,10);
}

function arbeitsplan(p) {
    const feste = {};
    return datum => {
        const jahr = Number(datum.slice(0,4));
        feste[jahr] ??= feiertage(jahr,p.land);
        const fest = feste[jahr][datum];
        const tag = new Date(datum).getUTCDay();
        return {fest,tag,soll:fest ? 0 : +p["tag"+(tag+6)%7]};
    };
}

function wochenbericht() {
    const datum = element("wochenDatum").value;
    if (!datum) return;
    const profil = ladeEinstellungen();
    const mo = versatz(datum,-((new Date(datum).getUTCDay()+6)%7));
    const plan = arbeitsplan(ladeEinstellungen());
    let soll=0, ist=0;
    const zeilen = tageNamen.map((tag,i)=>{
        const d = versatz(mo,i);
        const daten = eintraege.filter(e=>e.datum===d);
        const frei = daten.find(istFrei);
        const vorgabe = frei ? frei.sollzeit : plan(d).soll;
        const arbeit = daten.reduce((s,e)=>s+(e.arbeitsstunden||0),0);
        soll += vorgabe;
        ist += arbeit;
        return `<tr><th>${tag} ${d.slice(-2)}.${d.slice(5,7)}.</th><td>${profil.modell==="tag"?formatZeit(vorgabe):"–"}</td><td>${formatZeit(arbeit)}</td></tr>`;
    });
    element("wochentage").innerHTML = zeilen.join("");
    if (profil.modell==="woche") soll = +profil.wochenziel;
    const tagesplan = profil.modell==="tag";
    element("wochenInfo").textContent = tagesplan ? "Nach Arbeitszeitmodell, ohne Monatsnachträge. Urlaub, Krankheit und Feiertage sind sollfrei." :
        "Gebuchte Schichten von Montag bis Sonntag ohne Nachträge.";
    element("wochenSumme").textContent = !tagesplan && profil.modell!=="woche" ? "Gebucht "+formatZeit(ist) : "Soll " + formatZeit(soll) + " · Ist " + formatZeit(ist) +
        " · Differenz " + formatZeit(ist-soll);
}

function urlaubsplan(jahr,monat) {
    const plan = arbeitsplan(ladeEinstellungen());
    const box = element("bruecken");
    box.replaceChildren();
    const belegt = new Set(eintraege.filter(e=>e.typ!=="nachtrag").map(e=>e.datum));
    for (let i=1;i<=new Date(jahr,monat+1,0).getDate();i++) {
        const d = datumLokal(new Date(jahr,monat,i));
        if (!plan(d).soll || belegt.has(d) || d<datumLokal(new Date())) continue;
        const links = plan(versatz(d,-1)), rechts = plan(versatz(d,1));
        if (links.soll || rechts.soll || !(links.fest || rechts.fest)) continue;
        const b = document.createElement("button");
        b.className = "leise";
        b.textContent = "Urlaub am " + formatDatumDeutsch(d) + " planen";
        b.onclick = ()=>urlaubPlanen(d);
        box.append(b);
    }
    if (!box.childElementCount) box.textContent = "Keine offenen Brückentage in diesem Monat.";
}

function urlaubPlanen(datum) {
    wechsel("eintrag");
    element("freiBox").open = true;
    element("freiArt").value = "urlaub";
    element("von").value = datum;
    element("bis").value = "";
    element("werktage").checked = true;
    element("freiStatus").textContent = "";
    element("freiBox").scrollIntoView();
}

function filtern() {
    const von = element("sucheVon").value, bis = element("sucheBis").value;
    const text = element("suche").value.trim().toLowerCase();
    let anzahl=0;
    Array.from(element("liste").children).forEach((div,i)=>{
        const e = eintraege[i];
        div.hidden = !!((von && e.datum<von) || (bis && e.datum>bis) ||
            ![e.bemerkung,formatDatumDeutsch(e.datum),e.datum,abwesenheiten[e.typ]].join(" ").toLowerCase().includes(text));
        if (!div.hidden) anzahl++;
    });
    element("treffer").textContent = von && bis && von>bis ? "Bitte Zeitraum prüfen." : anzahl+" von "+eintraege.length+" Einträgen";
}

const euro = wert => wert.toLocaleString("de-DE",{style:"currency",currency:"EUR"});

function zuschlaege(daten,p) {
    const plan = arbeitsplan(p);
    const von = minuten(p.nachtVon), bis = minuten(p.nachtBis);
    const stunden = {nacht:0,sonntag:0,feiertag:0};
    for (const e of daten) {
        if (e.typ && e.typ!=="tag") continue;
        const start = minuten(e.kommen);
        const ende = minuten(e.gehen) + (e.gehen<e.kommen ? 1440 : 0);
        if (ende<=start) continue;
        const faktor = e.arbeitsstunden/(ende-start);
        for (let offset=0;offset<ende;offset+=1440) {
            const {tag,fest} = plan(versatz(e.datum,offset/1440));
            const a = Math.max(0,start-offset), b = Math.min(1440,ende-offset);
            const schnitt = (x,y)=>Math.max(0,Math.min(b,y)-Math.max(a,x));
            stunden.nacht += faktor * (von<bis ? schnitt(von,bis) : schnitt(von,1440)+schnitt(0,bis));
            if (tag===0) stunden.sonntag += faktor*(b-a);
            if (fest) stunden.feiertag += faktor*(b-a);
        }
    }
    return stunden;
}

function geld(daten) {
    const profil = ladeEinstellungen();
    const ausgabe = element("geld");
    if (!profil.lohn) {
        ausgabe.textContent = "Lege unter Optionen deinen Stundenlohn fest.";
        return;
    }
    const saldo = daten.reduce((s,e)=>s+e.ueberstunden,0);
    const stunden = zuschlaege(daten,profil);
    let summe = 0;
    const zeilen = Object.entries({nacht:"Nacht",sonntag:"Sonntag",feiertag:"Feiertag"}).map(([k,name])=>{
        const wert = stunden[k]*profil.lohn*profil[k]/100;
        summe += wert;
        return name+" · "+formatZeit(stunden[k])+" · "+euro(wert);
    });
    ausgabe.textContent = (profil.modell==="frei" ? "Grundlohn: "+euro(summeZeit(daten)*profil.lohn) :
        "Wert positiver Überstunden: "+euro(Math.max(0,saldo)*profil.lohn))+"\n"+
        zeilen.join("\n")+"\nZuschläge gesamt: "+euro(summe);
}

// Lokale Uhrzeiten ohne Zeitzonenbindung für die Kalender-App.
function kalenderDatei(p,ab) {
    const plan = arbeitsplan(p);
    const stempel = new Date().toISOString().replace(/[-:]/g,"").split(".")[0]+"Z";
    const zeilen = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//TimeBalance//DE"];
    for (let i=0;i<30;i++) {
        const d = versatz(ab,i);
        if (!plan(d).soll || eintraege.some(e=>e.datum===d && istFrei(e))) continue;
        for (const [titel,zeit] of [["Einstempeln",p.erinnerungVon],["Ausstempeln",p.erinnerungBis]]) {
            const tag = titel==="Ausstempeln" && zeit<p.erinnerungVon ? versatz(d,1) : d;
            const start = tag.replaceAll("-","")+"T"+zeit.replace(":","")+"00";
            zeilen.push("BEGIN:VEVENT","UID:"+titel+"-"+d+"@timebalance.local","DTSTAMP:"+stempel,
                "DTSTART:"+start,"DURATION:PT1M","TRANSP:TRANSPARENT","SUMMARY:TimeBalance - "+titel,
                "BEGIN:VALARM","TRIGGER:PT0S","ACTION:DISPLAY","DESCRIPTION:"+titel,"END:VALARM","END:VEVENT");
        }
    }
    if (zeilen.length===3) return "";
    return [...zeilen,"END:VCALENDAR",""].join("\r\n");
}

function erinnerungen() {
    const p = formularPlan();
    if (!planGueltig(p) || p.erinnerungVon===p.erinnerungBis) return alert("Bitte die Regeln und beide Uhrzeiten prüfen.");
    const daten = kalenderDatei({...ladeEinstellungen(),...p},datumLokal(new Date()));
    if (!daten) return alert("Keine Arbeitstage in den nächsten 30 Tagen.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([daten],{type:"text/calendar;charset=utf-8"}));
    link.download = "TimeBalance-Erinnerungen.ics";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}

function formularPlan() {
    return Object.fromEntries(Object.keys(planStandard).map(k=>[k,element(k).value]));
}

document.addEventListener("DOMContentLoaded",()=>{
    element("wochenDatum").value = datumLokal(new Date());
    element("pause").oninput = ()=>element("pause").dataset.manuell="1";
    for (const id of ["kommen","gehen"]) element(id).onchange = ()=>pausenVorschlag();
    element("filter").oninput = filtern;
});

function wocheVerschieben(tage) {
    const feld = element("wochenDatum");
    feld.value = versatz(feld.value || datumLokal(new Date()),tage);
    wochenbericht();
}
