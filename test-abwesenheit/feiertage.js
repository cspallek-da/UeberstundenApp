const laender = {
    BW: "Baden-Württemberg", BY: "Bayern", BE: "Berlin", BB: "Brandenburg",
    HB: "Bremen", HH: "Hamburg", HE: "Hessen", MV: "Mecklenburg-Vorpommern",
    NI: "Niedersachsen", NW: "Nordrhein-Westfalen", RP: "Rheinland-Pfalz",
    SL: "Saarland", SN: "Sachsen", ST: "Sachsen-Anhalt", SH: "Schleswig-Holstein", TH: "Thüringen"
};

// Gregorianische Osterformel nach Meeus/Jones/Butcher
function ostersonntag(jahr) {
    const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100;
    const f = Math.floor((b + 8) / 25);
    const h = (19*a + b - Math.floor(b/4) - Math.floor((b-f+1)/3) + 15) % 30;
    const l = (32 + 2*(b%4) + 2*Math.floor(c/4) - h - c%4) % 7;
    const m = Math.floor((a + 11*h + 22*l) / 451);
    const n = h + l - 7*m + 114;
    return Date.UTC(jahr, Math.floor(n/31)-1, n%31+1);
}

function feiertage(jahr, land) {
    const liste = {};
    function fest(tag, name, regionen) {
        if (!regionen || regionen.split(" ").includes(land)) liste[jahr + "-" + tag] = name;
    }
    function beweglich(zeit, name) {
        liste[new Date(zeit).toISOString().slice(0, 10)] = name;
    }
    fest("01-01", "Neujahr");
    fest("01-06", "Heilige Drei Könige", "BW BY ST");
    if (jahr >= 2019) fest("03-08", "Frauentag", jahr >= 2023 ? "BE MV" : "BE");
    fest("05-01", "Tag der Arbeit");
    if ([2020, 2025].includes(jahr)) fest("05-08", "Tag der Befreiung", "BE");
    fest("08-15", "Mariä Himmelfahrt", "SL");
    if (jahr >= 2019) fest("09-20", "Weltkindertag", "TH");
    fest("10-03", "Tag der Deutschen Einheit");
    fest("10-31", "Reformationstag", jahr === 2017 ? null :
        jahr >= 2018 ? "BB HB HH MV NI SN ST SH TH" : "BB MV SN ST TH");
    fest("11-01", "Allerheiligen", "BW BY NW RP SL");
    fest("12-25", "1. Weihnachtstag");
    fest("12-26", "2. Weihnachtstag");
    const ostern = ostersonntag(jahr);
    const tag = 86400000;
    beweglich(ostern - 2*tag, "Karfreitag");
    beweglich(ostern + tag, "Ostermontag");
    beweglich(ostern + 39*tag, "Christi Himmelfahrt");
    beweglich(ostern + 50*tag, "Pfingstmontag");
    if (land === "BB") {
        beweglich(ostern, "Ostersonntag");
        beweglich(ostern + 49*tag, "Pfingstsonntag");
    }
    if (["BW","BY","HE","NW","RP","SL"].includes(land)) beweglich(ostern + 60*tag, "Fronleichnam");
    if (land === "SN") {
        const letzter = Date.UTC(jahr, 10, 22);
        beweglich(letzter - (new Date(letzter).getUTCDay()+4)%7*tag, "Buß- und Bettag");
    }
    return liste;
}
