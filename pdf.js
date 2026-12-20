function pdfAuswahlAktualisieren() {
    const zeitraum = document.getElementById("pdfZeitraum").value;
    const jahrBox = document.getElementById("pdfJahrBox");
    const monatBox = document.getElementById("pdfMonatBox");
    const heute = new Date();

    document.getElementById("pdfJahr").value =
        document.getElementById("pdfJahr").value || heute.getFullYear();

    document.getElementById("pdfMonat").value =
        document.getElementById("pdfMonat").value ||
        `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, "0")}`;

    jahrBox.style.display = zeitraum === "jahr" ? "block" : "none";
    monatBox.style.display = zeitraum === "monat" ? "block" : "none";
}

function htmlEscapen(wert) {
    return String(wert || "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

document.addEventListener("DOMContentLoaded", pdfAuswahlAktualisieren);

function berichtDaten(auswahl) {
    const profil = ladeEinstellungen();
    const person = Object.entries({name:"Name", firma:"Firma", abteilung:"Abteilung",
        personalnummer:"Personalnummer", vorgesetzter:"Vorgesetzter"})
        .filter(([key])=>profil[key]).map(([key,label])=>label+": "+profil[key]);
    const flexibel = flexibelSoll(profil);
    if (flexibel) {
        person.push(arbeitsmodelle[profil.modell]+" "+formatZeit(vertragssoll(profil)));
        if (profil.beginn) person.push("Beschäftigungsbeginn "+formatDatumDeutsch(profil.beginn));
        if (profil.ende) person.push("Beschäftigungsende "+formatDatumDeutsch(profil.ende));
        if (profil.tageswert) person.push("Je bezahltem Abwesenheitstag "+formatZeit(+profil.tageswert));
    }
    const monate = new Map();

    const spalten = ["Datum","Typ","Kommen","Gehen",profil.modell==="tag"?"Überstunden":"Stunden / Korrektur","Bemerkung"];
    const zeilen = [...auswahl.eintraege].sort((a,b)=>a.datum.localeCompare(b.datum)).map(e=>{
        const monat = e.datum.slice(0,7);

        if (!monate.has(monat)) monate.set(monat,[]);
        monate.get(monat).push(e);
        const typ = e.typ==="monatsist" ? "Monats-Ist" : e.typ==="feiertag" ? "Feiertag" : e.typ==="soll" ? "Soll" : istFrei(e) ? abwesenheiten[e.typ] : e.typ==="nachtrag" ? "Nachtrag" : "Tag";
        return [formatDatumDeutsch(e.datum),typ,e.kommen||"-",
            (e.gehen||"-")+(e.gehen<e.kommen?" (+1 Tag)":""),formatZeit(e.ueberstunden),e.bemerkung||""];
    });
    const ohne=profil.modell==="frei";
    const summen=bilanzWerte(auswahl.eintraege);
    const zeit=min=>formatZeit(min/60);
    const signiert=min=>(min>0 && !ohne?"+":"")+zeit(min);
    const kopf=flexibel ? ["Monat","Gearbeitet","Bezahlt abwesend","Soll","Saldo"] :
        ["Monat",ohne?"Stunden inkl. Nachträgen":"Saldo"];
    const zeile=(name,b)=>flexibel ? [name,zeit(b.arbeit),zeit(b.abwesend),zeit(b.soll),signiert(b.saldo)] :
        [name,signiert(b.saldo)];
    const uebersicht=[kopf,...[...monate].map(([m,w])=>zeile(formatMonatDeutsch(m),bilanzWerte(w))),
        zeile("Gesamt",summen)];
    const details=[];
    if (flexibel) {
        for (const [label,min] of [["Urlaub",summen.urlaub],["Krankheit",summen.krank],["Feiertage",summen.feiertag]]) {
            if (min) details.push(label+" "+zeit(min));
        }
        if (summen.ausgleich) details.push("Freizeitausgleich "+summen.ausgleich+" Tage");
        details.push("Anrechenbar "+zeit(summen.vergütet));
        if (summen.korrektur) details.push("Korrektur "+signiert(summen.korrektur));
    }
    return {titel:auswahl.titel, datei:erstellePdfDateiname(auswahl)+".pdf", person, spalten, zeilen,
        uebersicht,details:details.join(" · "),
        saldoTitel:ohne?"Gesamtstunden inkl. Nachträgen":"Gesamtüberstunden im Zeitraum",
        saldo:signiert(summen.saldo),
        erstellt:"Erstellt am "+new Date().toLocaleString("de-DE"),
        signaturen:["Mitarbeiter "+profil.name,"Vorgesetzter "+profil.vorgesetzter]};
}

function pdfVorlage(d) {
    const titel = text=>({text,bold:true,fontSize:13,color:"#106b56",margin:[0,14,0,6]});
    return {
        pageSize:"A4", pageMargins:[34,36,34,48],
        info:{title:"TimeBalance · "+d.titel},
        defaultStyle:{fontSize:10,color:"#183736",lineHeight:1.2},
        footer:(seite,gesamt)=>({text:"TimeBalance   ·   "+seite+" / "+gesamt,alignment:"right",margin:[0,12,34,0]}),
        content:[
            {text:"TimeBalance Bericht",fontSize:21,bold:true},titel(d.titel),...d.person,
            titel("Monatsübersicht"),
            {fontSize:9,layout:"lightHorizontalLines",table:{
                headerRows:1,widths:d.uebersicht[0].map(()=>"*"),
                body:d.uebersicht.map((row,i)=>row.map((text,j)=>({
                    text,alignment:j?"right":"left",bold:i===0 || i===d.uebersicht.length-1,
                    fillColor:i===0 || i===d.uebersicht.length-1?"#e1f3eb":null
                })))
            }},
            {text:d.details,margin:[0,6,0,0]},titel("Einträge"),
            {fontSize:9,layout:"lightHorizontalLines",table:{
                headerRows:1,widths:[56,78,43,54,76,"*"],
                body:[d.spalten.map(text=>({text,bold:true,color:"#106b56"})),...d.zeilen]
            }},
            {unbreakable:true,stack:[
                {margin:[0,14,0,6],layout:"noBorders",table:{widths:["*","auto"],
                    body:[[d.saldoTitel,d.saldo].map(text=>({text,bold:true,fontSize:14,margin:8,color:"#106b56",fillColor:"#e1f3eb"}))]}},
                {text:d.erstellt},
                {text:"Ort, Datum: __________________________",margin:[0,28,0,30]},
                {columns:d.signaturen.map(text=>({stack:["________________________________",text]}))}
            ]}
        ]
    };
}

let pdfBibliothek;
function ladePdfBibliothek() {
    function laden(src) {
        return new Promise((resolve,reject)=>{
            const script = document.createElement("script");
            script.onload = resolve;
            script.onerror = reject;
            script.src = src;
            document.head.append(script);
        });
    }
    pdfBibliothek ??= laden("./vendor/pdfmake.min.js").then(()=>laden("./vendor/vfs_fonts.js"))
        .catch(fehler=>{ pdfBibliothek = null; throw fehler; });
    return pdfBibliothek;
}

async function pdfAnsichtMitAuswahl() {
    const auswahl = gefiltertePdfEintraege();
    if (!auswahl) return;
    if (!auswahl.eintraege.length) return alert("Für diesen Zeitraum gibt es keine Einträge.");
    const d = berichtDaten(auswahl);
    const seite = document.createElement("article");
    seite.id = "bericht";
    const text = htmlEscapen;
    seite.innerHTML = `
        <div class="berichtAktionen">
            <button id="zurueck" class="leise">← Zurück zur App</button>
            <button id="drucken">Drucken</button>
            <button id="teilen" hidden>PDF teilen</button>
            <a id="pdfOeffnen" target="_blank" rel="noopener" hidden>PDF öffnen</a>
            <a id="download" hidden>PDF speichern</a>
            <p id="druckInfo" role="status">PDF wird auf diesem Gerät erstellt …</p>
        </div>
        <h2>TimeBalance Bericht</h2>
        ${d.person.map(zeile=>`<div>${text(zeile)}</div>`).join("")}
        <h3>${text(d.titel)}</h3>
        <h3>Monatsübersicht</h3>
        <table class="monatsTabelle"><thead><tr>${d.uebersicht[0].map(s=>`<th>${text(s)}</th>`).join("")}</tr></thead>
        <tbody>${d.uebersicht.slice(1).map(row=>`<tr>${row.map((z,i)=>`<td data-label="${text(d.uebersicht[0][i])}">${text(z)}</td>`).join("")}</tr>`).join("")}</tbody></table>
        <small>${text(d.details)}</small>
        <h3>Einträge</h3>
        <table><thead><tr>${d.spalten.map(s=>`<th>${text(s)}</th>`).join("")}</tr></thead>
        <tbody>${d.zeilen.map(zeile=>`<tr>${zeile.map((z,i)=>`<td data-label="${d.spalten[i]}">${text(z)}</td>`).join("")}</tr>`).join("")}</tbody></table>
        <div class="berichtAbschluss">
        <h3>${text(d.saldoTitel)} <strong>${text(d.saldo)}</strong></h3>
        <small>${text(d.erstellt)}</small>
        <div class="signatur">Ort, Datum ____________________
            <div class="paar">${d.signaturen.map(s=>`<span>${text(s)}</span>`).join("")}</div>
        </div></div>`;
    const position = window.scrollY;
    document.body.append(seite);
    document.body.classList.add("berichtOffen");
    window.scrollTo(0,0);
    const info = element("druckInfo"), teilen = element("teilen"), download = element("download");
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
    const mobilDruck = ios || navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    const druck = element("drucken");
    druck.disabled = !!mobilDruck;
    let url;
    element("zurueck").onclick = ()=>{
        seite.remove();
        document.body.classList.remove("berichtOffen");
        window.scrollTo(0,position);
        if (url) URL.revokeObjectURL(url);
    };
    element("drucken").onclick = ()=>{
        info.textContent = "Kein Druckdialog? PDF speichern und in Dateien über Teilen → Drucken ausdrucken.";
        window.print();
    };
    try {
        await ladePdfBibliothek();
        if (!seite.isConnected) return;
        pdfMake.createPdf(pdfVorlage(d)).getBlob(blob=>{
            if (!seite.isConnected) return;
            url = URL.createObjectURL(blob);
            download.href = url;
            element("pdfOeffnen").href = url;
            element("pdfOeffnen").hidden = false;
            download.download = d.datei;
            download.hidden = false;
            druck.disabled = false;
            if (mobilDruck) druck.onclick = ()=>{
                info.textContent = "Öffne die PDF in Dateien und wähle Teilen → Drucken.";
                download.click();
            };
            info.textContent = "Öffne die gespeicherte PDF zum Drucken.";
            const file = new File([blob],d.datei,{type:"application/pdf"});
            const daten = {files:[file]};
            if (!navigator.share || !navigator.canShare?.(daten)) return;
            // Die Datei steht vor dem Tippen bereit, damit iOS die Nutzeraktion erkennt.
            info.textContent = "Zum Drucken auf dem iPhone „PDF teilen“ und dann „Drucken“ auswählen.";
            teilen.hidden = false;
            teilen.onclick = async ()=>{
                try { await navigator.share(daten); }
                catch (fehler) {
                    if (fehler.name!=="AbortError") info.textContent = "Teilen nicht möglich. Bitte PDF speichern und in Dateien öffnen.";
                }
            };
            if (mobilDruck) {
                element("drucken").onclick = teilen.onclick;
            }
        });
    } catch {
        druck.disabled = false;
        info.textContent = "PDF konnte nicht erstellt werden. Bitte die App online neu laden oder direkt drucken.";
    }
}
