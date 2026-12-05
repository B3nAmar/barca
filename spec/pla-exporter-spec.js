const Planning = require('../src/Planning');
const PlaExporter = require('../src/PlaExporter');

describe("Tests de PlaExporter (SPEC 6, 7 et 8)", function() {

    var exporter;
    var planningTest;

    beforeEach(function() {
        exporter = new PlaExporter();
        planningTest = new Planning("M. Alberti", "domicile");
        // Lundi (jour 0), créneau 13 (06h30)
        planningTest.definirCreneau(0, 13, "Infirmière (C. Gross)");
    });

    it("genere le bon format .pla avec en-tete, jours et 48 creneaux", function() {
        var resultat = exporter.genererContenuPla(planningTest, "55 bis, rue Pinel, 99117 Tiloint");
        var lignes = resultat.split("\n");

        // Il doit y avoir 50 lignes au total (1 en-tête + 1 jours + 48 créneaux)
        expect(lignes.length).toBe(50);

        // Vérification de la ligne 1 (index 0)
        expect(lignes[0]).toBe("### M. Alberti -- 55 bis, rue Pinel, 99117 Tiloint");

        // À COMPLÉTER 1 : vérifie que lignes[1] contient exactement la ligne des 7 jours
        expect(lignes[1]).toBe("lundi;mardi;mercredi;jeudi;vendredi;samedi;dimanche");

        // À COMPLÉTER 2 : vérifie que lignes[2] (créneau 0, tout vide) se termine bien par ';'
        expect(lignes[2]).toBe("vide;vide;vide;vide;vide;vide;vide;");

        // Vérification du créneau 13 (ligne d'index 2 + 13 = 15) où on a mis l'infirmière le lundi
        expect(lignes[15]).toBe("Infirmière (C. Gross);vide;vide;vide;vide;vide;vide;");
    });

    it("leve une erreur si le domicile recherche n'existe pas", function() {
        expect(function() {
            exporter.exporterDomicile([planningTest], "Mme Inconnue", "./test.pla", "1 rue Vide");
        }).toThrow();
    });

});