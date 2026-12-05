/*
 * Tests unitaires — Personne 3 — statistiques d'un domicile (src/StatsService.js)
 * Données en mémoire uniquement : aucun fichier n'est lu.
 */

'use strict';

const StatsService = require('../src/StatsService');

function intervention(jour, creneau, intervenant, domicile, complement) {
    return Object.assign({
        jour: jour,
        creneau: creneau,
        intervenant: intervenant,
        profession: 'Infirmière',
        domicile: domicile,
        adresse: null
    }, complement || {});
}

function plage(jour, debut, fin, intervenant, domicile) {
    const liste = [];
    for (let creneau = debut; creneau <= fin; creneau++) {
        liste.push(intervention(jour, creneau, intervenant, domicile));
    }
    return liste;
}

/** Nombre d'intervenants distincts par jour, du lundi au dimanche. */
function intervenantsParJour(stats) {
    return stats.parJour.map(function (j) { return j.nbIntervenants; });
}

describe('StatsService', function () {

    const ALBERTI = 'M. Alberti Jean';
    const semaine = [].concat(
        [intervention('lundi', 16, 'Mme. Gross Claire', ALBERTI, { adresse: '55 bis, rue Pinel, 99117 Tiloint' })],
        plage('mardi', 20, 23, 'M. Marie Antoine', ALBERTI),
        [intervention('vendredi', 16, 'Mme. Gross Claire', ALBERTI)],
        plage('vendredi', 28, 29, 'M. Champs Michel', ALBERTI),
        [intervention('vendredi', 30, 'Mme. Gross Claire', ALBERTI)],
        // Autre domicile : ne doit pas être compté
        plage('lundi', 16, 20, 'M. Marie Antoine', 'Mme. Val Sophie')
    );

    describe('nombre d\'interventions dans la semaine', function () {
        it('compte une intervention par visite (créneaux consécutifs regroupés)', function () {
            const stats = StatsService.calculerStatsDomicile(semaine, ALBERTI);
            expect(stats.domicile).toBe(ALBERTI);
            expect(stats.adresse).toBe('55 bis, rue Pinel, 99117 Tiloint');
            expect(stats.nbInterventions).toBe(5);
            expect(stats.nbCreneaux).toBe(9);
            expect(stats.dureeMinutes).toBe(270);
        });

        it('donne le détail des visites, triées par jour puis heure', function () {
            const stats = StatsService.calculerStatsDomicile(semaine, ALBERTI);
            expect(stats.interventions.map(function (v) { return v.plage + ' ' + v.intervenant; })).toEqual([
                'lundi 08h00–08h30 Mme. Gross Claire',
                'mardi 10h00–12h00 M. Marie Antoine',
                'vendredi 08h00–08h30 Mme. Gross Claire',
                'vendredi 14h00–15h00 M. Champs Michel',
                'vendredi 15h00–15h30 Mme. Gross Claire'
            ]);
        });
    });

    describe('intervenants distincts par jour', function () {
        it('compte les intervenants distincts pour chaque jour, du lundi au dimanche', function () {
            const stats = StatsService.calculerStatsDomicile(semaine, ALBERTI);
            expect(stats.parJour.map(function (j) { return j.jour; }))
                .toEqual(['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']);
            expect(intervenantsParJour(stats)).toEqual([1, 1, 0, 0, 2, 0, 0]);
            expect(stats.parJour[4].intervenants).toEqual(['M. Champs Michel', 'Mme. Gross Claire']);
            expect(stats.parJour[4].nbInterventions).toBe(3);
            expect(stats.nbIntervenantsSemaine).toBe(3);
        });

        it('compte une seule fois un intervenant venu deux fois le même jour', function () {
            const donnees = [
                intervention('jeudi', 16, 'Mme. Gross Claire', ALBERTI),
                intervention('jeudi', 40, 'Mme Gross Claire', ALBERTI)
            ];
            const stats = StatsService.calculerStatsDomicile(donnees, ALBERTI);
            expect(stats.parJour[3].nbIntervenants).toBe(1);
            expect(stats.parJour[3].nbInterventions).toBe(2);
        });

        it('compte le dimanche et les créneaux 0 et 47', function () {
            const donnees = [
                intervention('dimanche', 0, 'Mme. Gross Claire', ALBERTI),
                intervention('dimanche', 47, 'M. Champs Michel', ALBERTI)
            ];
            const stats = StatsService.calculerStatsDomicile(donnees, ALBERTI);
            expect(intervenantsParJour(stats)).toEqual([0, 0, 0, 0, 0, 0, 2]);
            expect(stats.interventions.map(function (v) { return v.plage; }))
                .toEqual(['dimanche 00h00–00h30', 'dimanche 23h30–24h00']);
        });
    });

    describe('doublons', function () {
        it('ne compte qu\'une fois un rendez-vous présent dans deux plannings', function () {
            const donnees = [
                intervention('lundi', 16, 'Mme. Gross Claire', ALBERTI, { source: 'intervenant.pla' }),
                intervention('lundi', 16, 'Mme. Gross Claire', 'M Alberti Jean', { source: 'domicile.pla' })
            ];
            const stats = StatsService.calculerStatsDomicile(donnees, ALBERTI);
            expect(stats.nbInterventions).toBe(1);
            expect(stats.nbCreneaux).toBe(1);
        });
    });

    describe('domicile sans intervention ou inconnu', function () {
        it('renvoie des statistiques à 0 pour un domicile chargé mais sans intervention', function () {
            const stats = StatsService.calculerStatsDomicile(semaine, 'Mme. Auban Marthe',
                [{ nom: 'Mme. Auban Marthe', adresse: '53 rue Untel, 99117 Tiloint' }]);
            expect(stats.domicile).toBe('Mme. Auban Marthe');
            expect(stats.adresse).toBe('53 rue Untel, 99117 Tiloint');
            expect(stats.nbInterventions).toBe(0);
            expect(stats.nbIntervenantsSemaine).toBe(0);
            expect(intervenantsParJour(stats)).toEqual([0, 0, 0, 0, 0, 0, 0]);
            expect(stats.interventions).toEqual([]);
        });

        it('lève DomicileInconnuErreur pour un domicile absent de tous les plannings', function () {
            let erreur = null;
            try {
                StatsService.calculerStatsDomicile(semaine, 'M. Inconnu');
            } catch (e) {
                erreur = e;
            }
            expect(erreur instanceof StatsService.DomicileInconnuErreur).toBe(true);
            expect(erreur.connus).toEqual([ALBERTI, 'Mme. Val Sophie']);
            expect(erreur.message).toContain('domicile inconnu « M. Inconnu »');
        });

        it('lève DomicileInconnuErreur quand aucune donnée n\'est chargée', function () {
            expect(function () { StatsService.calculerStatsDomicile([], ALBERTI); })
                .toThrowError(StatsService.DomicileInconnuErreur);
        });

        it('trouve le domicile sans tenir compte de la casse, des points et des espaces', function () {
            expect(StatsService.calculerStatsDomicile(semaine, '  m alberti   JEAN ').nbInterventions).toBe(5);
        });

        it('refuse un nom de domicile vide', function () {
            expect(function () { StatsService.calculerStatsDomicile(semaine, ''); })
                .toThrowError(TypeError, /nom du domicile manquant/);
        });
    });

    describe('formaterStats', function () {
        it('présente le total, le tableau par jour et le détail', function () {
            const texte = StatsService.formaterStats(StatsService.calculerStatsDomicile(semaine, ALBERTI));
            expect(texte).toContain('Statistiques du domicile M. Alberti Jean — 55 bis, rue Pinel, 99117 Tiloint');
            expect(texte).toContain('Interventions dans la semaine : 5 (9 créneau(x) de 30 min, soit 4h30)');
            expect(texte).toMatch(/vendredi\s+2\s+3\s+M\. Champs Michel, Mme\. Gross Claire/);
            expect(texte).toMatch(/jeudi\s+0\s+0\s+-/);
            expect(texte).toMatch(/mardi\s+10h00–12h00\s+M\. Marie Antoine/);
        });

        it('l\'indique quand le domicile n\'a aucune intervention', function () {
            const texte = StatsService.formaterStats(StatsService.calculerStatsDomicile([], 'Mme. Auban Marthe',
                [{ nom: 'Mme. Auban Marthe', adresse: null }]));
            expect(texte).toContain('Aucune intervention programmée dans ce domicile cette semaine.');
        });
    });
});
