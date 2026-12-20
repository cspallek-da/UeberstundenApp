const tageNamen = ["Mo","Di","Mi","Do","Fr","Sa","So"];
const standardWoche = ["6","6","6","6","6","0","0"];

function wechsel(name) {
    switchTab(name + "-tab", element("nav-" + (name === "backup" ? "einstellungen" : name)));
    window.scrollTo(0,0);
    if (name === "home") dashboard();
}

function tagesSoll(datum) {
    const index = (new Date(datum).getUTCDay()+6)%7;
    return Number(ladeEinstellungen()["tag"+index] ?? 0);
}

function vorschlag(datum) {
    if (ladeEinstellungen().modell!=="tag") return 0;
    return eintraege.some(e => e.datum === datum && (!e.typ || e.typ === "tag")) ? 0 : tagesSoll(datum);
}

function dashboard() {
    const jetzt = new Date();
    const datum = datumLokal(jetzt);
    const profil = ladeEinstellungen();
    const jahr = zeitkonto(profil).filter(e => e.datum.startsWith(datum.slice(0,4)));
    const anzahl = typ => anzahlTageImKonto(jahr,typ);
    const heute = jahr.filter(e => e.datum === datum && !monatseintrag(e));
    element("heute").textContent = jetzt.toLocaleDateString("de-DE",{weekday:"long",day:"numeric",month:"long"});
    const gruss = jetzt.getHours()<11 ? "Guten Morgen" : jetzt.getHours()<18 ? "Guten Tag" : "Guten Abend";
    element("gruss").textContent = gruss + (profil.name ? ", " + profil.name.split(" ")[0] : "") + "!";
    element("gebucht").textContent = formatZeit(heute.reduce((s,e)=>s+(e.arbeitsstunden||0),0));
    berufDashboard(profil,datum);
    element("rest").textContent = profil.anspruch === "" ? "–" : Number(profil.anspruch)-anzahl("urlaub");
    element("krankzahl").textContent = anzahl("krank");
}

function monatsvergleich(jahr) {
    const monat = Number(element("vergleich").value);
    const aktuell = new Date(Number(jahr),monat,1);
    const davor = new Date(Number(jahr),monat-1,1);
    function saldo(d) {
        const prefix = datumLokal(d).slice(0,7);
        return zeitkonto().filter(e=>e.datum.startsWith(prefix)).reduce((s,e)=>s+e.ueberstunden,0);
    }
    const a = saldo(aktuell), b = saldo(davor);
    element("delta").textContent = formatZeit(a) + " gegenüber " + formatZeit(b) + " im " +
        davor.toLocaleDateString("de-DE",{month:"long",year:"numeric"}) + " · Differenz " +
        (a>b?"+":"") + formatZeit(a-b);
}

function pauseWechsel() {
    const timer = JSON.parse(localStorage.getItem(timerKey));
    if (!timer || timer.ende) return;
    if (timer.seit) {
        timer.pause = (timer.pause || 0) + Date.now()-timer.seit;
        delete timer.seit;
    } else timer.seit = Date.now();
    localStorage.setItem(timerKey, JSON.stringify(timer));
    tick();
}

function pausenzeit(timer) {
    return (timer.pause || 0) + (timer.seit ? (timer.ende || Date.now()) - timer.seit : 0);
}

document.addEventListener("DOMContentLoaded", () => {
    element("woche").innerHTML = tageNamen.map((tag,i) =>
        `<label>${tag}<input type="number" step="0.01" min="0" max="24" required id="tag${i}"></label>`).join("");
    for (let m=0;m<12;m++) element("vergleich").add(new Option(
        new Date(2026,m,1).toLocaleString("de-DE",{month:"long"}),m));
    element("vergleich").value = new Date().getMonth();
    element("datum").value = datumLokal(new Date());
    element("datum").onchange = () => {
        if (bearbeitungsIndex === null) element("sollzeit").value = vorschlag(element("datum").value);
    };
    element("datum").onchange();
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) { dashboard(); tick(); }
    });
});
