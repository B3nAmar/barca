/*
 * Tests d'intégration — Personne 3 — commandes « conflits » et « stats » sur les
 * fichiers de data/ (src/AnalyseCommandes.js, src/PlanningsAdaptateur.js).
 * Les résultats attendus sont ceux décrits dans data/README.md.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const AnalyseCommandes = require('../src/AnalyseCommandes');
const PlanningsAdaptateur = require('../src/PlanningsAdaptateur');
const PlaParser = require('../src/PlaParser');

const DATA = path.join(__dirname, '..', 'data');
const NORMAL = path.join(DATA, 'normal');
const CONFLIT_INTERVENANTS = path.join(DATA, 'conflit-intervenants');
const CONFLIT_DOMICILES = path.join(DATA, 'conflit-domiciles');
const ICS_NORMAL = path.join(DATA, 'ics', 'durand_normal.ics');
const ICS_CONFLIT = path.join(DATA, 'ics', 'durand_conflit.ics');
const INVALIDE = path.join(DATA, 'invalide', '99_Gross_Claire_invalide.pla');

/** Lance « conflits » en JSON et renvoie l'objet produit. */
function conflitsJson(chemins, options) {
    const resultat = AnalyseCommandes.executerConflits(chemins, Object.assign({ json: true }, options));
    expect(resultat.erreur).toBeNull();
    return JSON.parse(resultat.sortie);
}

function plages(conflits) {
    return conflits.map(function (c) { return c.plage; });
}

describe('PlanningsAdaptateur', function () {
    it('convertit un planning intervenant et un planning domicile en interventions identiques', function () {
        const intervenant = PlaParser.lireFichier(path.join(NORMAL, '01_Gross_Claire.pla'));
        const domicile = PlaParser.lireFichier(path.join(NORMAL, '11_Alberti_Jean.pla'));
        const interventions = PlanningsAdaptateur.planningsVersInterventions([intervenant, domicile]);

        const lundi8hDepuisIntervenant = interventions.find(function (i) {
            return i.source === '01_Gross_Claire.pla' && i.jour === 'lundi' && i.creneau === 16;
        });
        const lundi8hDepuisDomicile = interventions.find(function (i) {
            return i.source === '11_Alberti_Jean.pla' && i.jour === 'lundi' && i.creneau === 16;
        });
        expect(lundi8hDepuisIntervenant).toEqual({
            jour: 'lundi', creneau: 16, intervenant: 'Mme. Gross Claire', profession: 'Infirmière',
            domicile: 'M. Alberti Jean', adresse: '55 bis, rue Pinel, 99117 Tiloint', source: '01_Gross_Claire.pla'
        });
        expect(lundi8hDepuisDomicile).toEqual({
            jour: 'lundi', creneau: 16, intervenant: 'Mme. Gross Claire', profession: 'Infirmière',
            domicile: 'M. Alberti Jean', adresse: '55 bis, rue Pinel, 99117 Tiloint', source: '11_Alberti_Jean.pla'
        });
    });

    it('lit un dossier entier (.pla et .ics), sans doublon si un fichier est aussi cité seul', function () {
        const charge = PlanningsAdaptateur.chargerPlannings([NORMAL, path.join(NORMAL, '01_Gross_Claire.pla')]);
        expect(charge.plannings.length).toBe(6);
        expect(charge.semaine).toBeNull();
        expect(charge.avertissements).toEqual([]);
    });

    it('reprend la semaine des .ics', function () {
        expect(PlanningsAdaptateur.chargerPlannings([NORMAL, ICS_NORMAL]).semaine).toBe('2026-12-07');
    });

    it('refuse une option --semaine qui n\'est pas un lundi', function () {
        expect(function () { PlanningsAdaptateur.chargerPlannings([NORMAL], { semaine: '2026-12-08' }); })
            .toThrowError(PlanningsAdaptateur.ChargementErreur, /lundi/);
    });

    it('refuse une extension non prise en charge', function () {
        const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'gl02-ext-'));
        const fichierTexte = path.join(dossier, 'planning.txt');
        fs.writeFileSync(fichierTexte, 'pas un planning');
        let erreur = null;
        try {
            PlanningsAdaptateur.chargerPlannings([fichierTexte]);
        } catch (e) {
            erreur = e;
        } finally {
            fs.unlinkSync(fichierTexte);
            fs.rmdirSync(dossier);
        }
        expect(erreur.code).toBe('FICHIERS_REFUSES');
        expect(erreur.details[0].message).toContain('extension non prise en charge');
    });
});

describe('commande conflits (fichiers de data/)', function () {

    it('jeu normal : aucun conflit, code 0', function () {
        const resultat = AnalyseCommandes.executerConflits([NORMAL]);
        expect(resultat.code).toBe(0);
        expect(resultat.sortie).toContain('Plannings analysés : 6');
        expect(resultat.sortie).toContain('Aucun conflit détecté (ni entre intervenants, ni entre domiciles).');
    });

    it('jeu normal + .ics normal : aucun conflit', function () {
        const json = conflitsJson([NORMAL, ICS_NORMAL]);
        expect(json.semaine).toBe('2026-12-07');
        expect(json.conflits).toEqual({ intervenants: [], domiciles: [] });
    });

    it('jeu normal + conflit-intervenants : 2 conflits SPEC3 chez M. Alberti Jean', function () {
        const json = conflitsJson([NORMAL, CONFLIT_INTERVENANTS]);
        expect(plages(json.conflits.intervenants)).toEqual(['mardi 10h00–11h00', 'mercredi 08h00–08h30']);
        expect(json.conflits.intervenants[0].domicile).toBe('M. Alberti Jean');
        expect(json.conflits.intervenants[0].intervenants.map(function (i) { return i.nom; }))
            .toEqual(['M. Marie Antoine', 'Mme. Petit Laura']);
        expect(json.conflits.domiciles).toEqual([]);
    });

    it('jeu normal + conflit-domiciles : 2 conflits SPEC4', function () {
        const json = conflitsJson([NORMAL, CONFLIT_DOMICILES]);
        expect(json.conflits.intervenants).toEqual([]);
        expect(plages(json.conflits.domiciles)).toEqual(['lundi 08h00–08h30', 'vendredi 14h30–15h00']);
        expect(json.conflits.domiciles[0].intervenant).toBe('Mme. Gross Claire');
        expect(json.conflits.domiciles[0].domiciles.map(function (d) { return d.nom; }))
            .toEqual(['M. Alberti Jean', 'Mme. Auban Marthe']);
        expect(json.conflits.domiciles[1].intervenant).toBe('M. Champs Michel');
    });

    it('jeu normal + .ics en conflit : 1 conflit SPEC3 chez M. Dumont Louis (lundi 14h00–15h00)', function () {
        const json = conflitsJson([NORMAL, ICS_CONFLIT]);
        expect(json.conflits.intervenants.length).toBe(1);
        expect(json.conflits.intervenants[0].plage).toBe('lundi 14h00–15h00');
        expect(json.conflits.intervenants[0].domicile).toBe('M. Dumont Louis');
        expect(json.conflits.intervenants[0].intervenants.map(function (i) { return i.nom; }))
            .toEqual(['M. Champs Michel', 'Mme. Durand Lucie']);
        expect(json.conflits.domiciles).toEqual([]);
    });

    it('tous les jeux ensemble : 3 conflits SPEC3 et 2 conflits SPEC4', function () {
        const json = conflitsJson([NORMAL, CONFLIT_INTERVENANTS, CONFLIT_DOMICILES, ICS_CONFLIT]);
        expect(json.conflits.intervenants.length).toBe(3);
        expect(json.conflits.domiciles.length).toBe(2);
    });

    it('--type intervenants ne renvoie que les conflits SPEC3', function () {
        const json = conflitsJson([NORMAL, CONFLIT_DOMICILES], { type: 'intervenants' });
        expect(json.conflits.intervenants).toEqual([]);
        expect(json.conflits.domiciles).toBeNull();
    });

    it('affiche un texte lisible avec le créneau, le domicile et les intervenants', function () {
        const resultat = AnalyseCommandes.executerConflits([NORMAL, CONFLIT_INTERVENANTS]);
        expect(resultat.code).toBe(0);
        expect(resultat.sortie).toMatch(/mardi\s+10h00–11h00\s+M\. Alberti Jean \(55 bis, rue Pinel, 99117 Tiloint\)/);
    });

    describe('erreurs', function () {
        it('fichier invalide : analyse refusée, code 1, fichier et ligne cités', function () {
            const resultat = AnalyseCommandes.executerConflits([NORMAL, INVALIDE]);
            expect(resultat.code).toBe(1);
            expect(resultat.sortie).toBeNull();
            expect(resultat.erreur).toContain('99_Gross_Claire_invalide.pla, ligne 21');
        });

        it('dossier sans planning : message invitant à importer des fichiers, code 1', function () {
            const dossierVide = fs.mkdtempSync(path.join(os.tmpdir(), 'gl02-vide-'));
            try {
                const resultat = AnalyseCommandes.executerConflits([dossierVide]);
                expect(resultat.code).toBe(1);
                expect(resultat.erreur).toContain('Aucun planning chargé : importez au moins un fichier .pla ou .ics');
            } finally {
                fs.rmdirSync(dossierVide);
            }
        });

        it('aucun chemin donné : message invitant à importer des fichiers, code 1', function () {
            const resultat = AnalyseCommandes.executerConflits([]);
            expect(resultat.code).toBe(1);
            expect(resultat.erreur).toContain('Aucun planning chargé');
        });

        it('chemin introuvable : code 1', function () {
            const resultat = AnalyseCommandes.executerConflits([path.join(DATA, 'nexiste-pas')]);
            expect(resultat.code).toBe(1);
            expect(resultat.erreur).toContain('introuvable');
        });
    });
});

describe('commande stats (fichiers de data/)', function () {

    it('M. Alberti Jean (jeu normal) : 6 interventions, intervenants par jour', function () {
        const resultat = AnalyseCommandes.executerStats([NORMAL], { domicile: 'M. Alberti Jean', json: true });
        expect(resultat.code).toBe(0);
        const stats = JSON.parse(resultat.sortie).statistiques;
        expect(stats.nbInterventions).toBe(6);
        expect(stats.nbCreneaux).toBe(10);
        expect(stats.parJour.map(function (j) { return j.nbIntervenants; })).toEqual([1, 1, 1, 0, 2, 0, 1]);
    });

    it('Mme. Val Sophie et M. Dumont Louis (jeu normal)', function () {
        const val = JSON.parse(AnalyseCommandes.executerStats([NORMAL],
            { domicile: 'Mme. Val Sophie', json: true }).sortie).statistiques;
        expect(val.nbInterventions).toBe(3);
        expect(val.parJour.map(function (j) { return j.nbIntervenants; })).toEqual([1, 0, 1, 1, 0, 0, 0]);

        const dumont = JSON.parse(AnalyseCommandes.executerStats([NORMAL],
            { domicile: 'M. Dumont Louis', json: true }).sortie).statistiques;
        expect(dumont.nbInterventions).toBe(4);
        expect(dumont.parJour.map(function (j) { return j.nbIntervenants; })).toEqual([1, 0, 0, 0, 1, 1, 1]);
    });

    it('le .ics ajoute ses interventions au domicile', function () {
        const val = JSON.parse(AnalyseCommandes.executerStats([NORMAL, ICS_NORMAL],
            { domicile: 'Mme. Val Sophie', json: true }).sortie).statistiques;
        expect(val.nbInterventions).toBe(4);
        expect(val.parJour[1].intervenants).toEqual(['Mme. Durand Lucie']);
    });

    it('affiche un texte lisible', function () {
        const resultat = AnalyseCommandes.executerStats([NORMAL], { domicile: 'm alberti jean' });
        expect(resultat.code).toBe(0);
        expect(resultat.sortie).toContain('Interventions dans la semaine : 6 (10 créneau(x) de 30 min, soit 5h00)');
    });

    it('domicile inconnu : code 1 et liste des domiciles connus', function () {
        const resultat = AnalyseCommandes.executerStats([NORMAL], { domicile: 'M. Inconnu' });
        expect(resultat.code).toBe(1);
        expect(resultat.erreur).toContain('domicile inconnu « M. Inconnu »');
        expect(resultat.erreur).toContain('M. Alberti Jean, M. Dumont Louis, Mme. Val Sophie');
    });

    it('aucun planning : code 1', function () {
        const resultat = AnalyseCommandes.executerStats([], { domicile: 'M. Alberti Jean' });
        expect(resultat.code).toBe(1);
        expect(resultat.erreur).toContain('Aucun planning chargé');
    });
});
