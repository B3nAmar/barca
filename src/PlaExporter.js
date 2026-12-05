const fs = require('fs');

var PlaExporter = function() {};

// SPEC 6 : generer le contenu du fichier .pla
PlaExporter.prototype.genererContenuPla = function(planning, detail) {
    if (!planning) {
        throw new Error("Erreur : aucun planning fourni");
    }

    var lignes = [];
    var info = "";
    if (detail) {
        info = detail;
    } else if (planning.detail) {
        info = planning.detail;
    }

    lignes.push("### " + planning.name + " -- " + info);
    lignes.push("lundi;mardi;mercredi;jeudi;vendredi;samedi;dimanche");

    for (var c = 0; c < 48; c++) {
        var ligneJour = [];
        for (var j = 0; j < 7; j++) {
            var valeur = planning.getCreneau(j, c);
            if (valeur === null) {
                ligneJour.push("vide");
            } else {
                ligneJour.push(valeur);
            }
        }
        lignes.push(ligneJour.join(";") + ";");
    }

    return lignes.join("\n");
};

PlaExporter.prototype.exporterFichier = function(planning, detail, cheminSortie) {
    var contenu = this.genererContenuPla(planning, detail);
    fs.writeFileSync(cheminSortie, contenu, "utf8");
};

// SPEC 7 : exporter le planning d'un domicile
PlaExporter.prototype.exporterDomicile = function(listePlannings, nomDomicile, cheminSortie, adresse) {
    var domicile = null;

    for (var i = 0; i < listePlannings.length; i++) {
        if (listePlannings[i].name === nomDomicile && (listePlannings[i].type === "domicile" || listePlannings[i].type === "")) {
            domicile = listePlannings[i];
            break;
        }
    }

    if (domicile === null) {
        throw new Error("Erreur : domicile introuvable (" + nomDomicile + ")");
    }

    this.exporterFichier(domicile, adresse, cheminSortie);
};

// SPEC 8 : exporter le planning d'un intervenant
PlaExporter.prototype.exporterIntervenant = function(listePlannings, nomIntervenant, cheminSortie, profession) {
    var intervenant = null;

    for (var i = 0; i < listePlannings.length; i++) {
        if (listePlannings[i].name === nomIntervenant && (listePlannings[i].type === "intervenant" || listePlannings[i].type === "")) {
            intervenant = listePlannings[i];
            break;
        }
    }

    if (intervenant === null) {
        throw new Error("Erreur : intervenant introuvable (" + nomIntervenant + ")");
    }

    this.exporterFichier(intervenant, profession, cheminSortie);
};

module.exports = PlaExporter;