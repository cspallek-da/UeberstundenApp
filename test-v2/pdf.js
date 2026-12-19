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
