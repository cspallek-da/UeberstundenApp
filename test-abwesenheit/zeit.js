function pruefeDatum(datum) {
    if (typeof datum !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(datum) ||
        !Number.isFinite(Date.parse(datum)) || new Date(datum).toISOString().slice(0, 10) !== datum) {
        throw new Error("Ungültiges Datum.");
    }
}

function minuten(zeit) {
    if (typeof zeit !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(zeit)) {
        throw new Error("Bitte Uhrzeiten im Format HH:MM eingeben.");
    }
    return Number(zeit.slice(0, 2)) * 60 + Number(zeit.slice(3));
}

function berechneTag({ datum, kommen, gehen, pause, sollzeit, bemerkung = "" }) {
    pruefeDatum(datum);
    const differenz = minuten(gehen) - minuten(kommen);
    const dauer = differenz < 0 ? 1440 + differenz : differenz;
    if (!dauer) throw new Error("Beginn und Ende müssen verschieden sein.");
    if (!Number.isInteger(pause) || pause < 0 || pause > dauer) {
        throw new Error("Pause in ganzen Minuten zwischen 0 und der Schichtdauer eingeben.");
    }
    if (!Number.isFinite(sollzeit) || sollzeit < 0 || sollzeit > 24) {
        throw new Error("Sollzeit zwischen 0 und 24 Stunden eingeben.");
    }
    const arbeitsstunden = (dauer - pause) / 60;
    return { typ: "tag", datum, kommen, gehen, pause, sollzeit, bemerkung,
        arbeitsstunden, ueberstunden: arbeitsstunden - sollzeit };
}

function pruefeBackup(daten) {
    if (!Array.isArray(daten?.eintraege)) throw new Error("Einträge fehlen.");
    const profil = daten.einstellungen;
    if (profil !== undefined && (!profil || typeof profil !== "object" || Array.isArray(profil) ||
        Object.values(profil).some(wert => typeof wert !== "string"))) {
        throw new Error("Ungültige Einstellungen.");
    }
    if (profil) pruefeVertragszeit(profil);
    if (profil) pruefeLohnDaten(profil);
    if (profil && !planGueltig(planWerte(profil))) throw new Error("Ungültige Regeln.");
    if (profil && tageNamen.some((_,i) => {
        const wert = profil["tag"+i];
        return wert !== undefined && (!/^\d+(\.\d{1,2})?$/.test(wert) || Number(wert)>24);
    })) throw new Error("Ungültiges Arbeitszeitmodell.");
    const geprueft = daten.eintraege.map((e, index) => {
        try {
            pruefeDatum(e.datum);
            if (e.bemerkung !== undefined && typeof e.bemerkung !== "string") throw new Error();
            if (!Number.isFinite(e.ueberstunden)) throw new Error();
            if (istFrei(e)) {
                if (e.typ === "ausgleich") {
                    if (!(e.sollzeit >= 0 && e.sollzeit <= 24) || e.ueberstunden !== -e.sollzeit ||
                        !Number.isFinite(e.sollzeit) || e.arbeitsstunden !== 0) throw new Error();
                    return {...abwesenheit(e.datum,e.typ), sollzeit:e.sollzeit, ueberstunden:e.ueberstunden};
                }
                if (e.ueberstunden !== 0 || e.arbeitsstunden !== 0) throw new Error();
                return abwesenheit(e.datum, e.typ);
            }
            if (e.typ==="monatsist" && e.datum.endsWith("-01")) {
                const min=inMinuten(e.arbeitsstunden);
                if (e.ueberstunden!==e.arbeitsstunden || Math.abs(min/60-e.arbeitsstunden)>1e-8) throw new Error();
                return istSumme(e.datum.slice(0,7),min,e.bemerkung);
            }
            if (e.typ === "nachtrag" && e.datum.endsWith("-01")) {
                return { typ: e.typ, datum: e.datum, bemerkung: e.bemerkung || "",
                    kommen: "-", gehen: "-", pause: 0, sollzeit: 0, arbeitsstunden: 0,
                    ueberstunden: e.ueberstunden };
            }
            if (e.typ !== undefined && e.typ !== "tag") throw new Error();
            const tag = berechneTag(e);
            if (!Number.isFinite(e.arbeitsstunden) ||
                Math.abs(tag.arbeitsstunden - e.arbeitsstunden) > 1e-8 ||
                Math.abs(tag.ueberstunden - e.ueberstunden) > 1e-8) throw new Error();
            return tag;
        } catch {
            throw new Error("Ungültiger Backup-Eintrag Nr. " + (index + 1));
        }
    });
    pruefeMonatswerte(geprueft);
    return geprueft;
}
