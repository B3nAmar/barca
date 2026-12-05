/*
 * Tests unitaires — Personne 3 — SPEC3 / SPEC4 (src/ConflitsService.js)
 * Données en mémoire uniquement : aucun fichier n'est lu.
 */

'use strict';

const ConflitsService = require('../src/ConflitsService');

/** Fabrique une intervention de test. */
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

/** Plusieurs interventions identiques sur des créneaux consécutifs. */
function plage(jour, debut, fin, intervenant, domicile, complement) {
    const liste = [];
    for (let creneau = debut; creneau <= fin; creneau++) {
        liste.push(intervention(jour, creneau, intervenant, domicile, complement));
    }
    return liste;
}

describe('ConflitsService', function () {

    describe('cas nominal', function () {
        it('ne trouve aucun conflit dans un planning cohérent', function () {
            const donnees = [
                intervention('lundi', 16, 'Mme. Gross Claire', 'M. Alberti Jean'),
                intervention('lundi', 17, 'Mme. Gross Claire', 'Mme. Val Sophie'),
                intervention('lundi', 16, 'M. Champs Michel', 'Mme. Val Sophie')
            ];
            const resultat = ConflitsService.detecterConflits(donnees);
            expect(resultat.intervenants).toEqual([]);
            expect(resultat.domiciles).toEqual([]);
        });

        it('ne voit pas de conflit SPEC3 entre deux intervenants au même créneau dans deux domiciles différents', function () {
            const donnees = [
                intervention('mardi', 20, 'Mme. Gross Claire', 'M. Alberti Jean'),
                intervention('mardi', 20, 'M. Marie Antoine', 'Mme. Val Sophie')
            ];
            expect(ConflitsService.detecterConflitsIntervenants(donnees)).toEqual([]);
        });

        it('accepte un tableau vide (plannings chargés mais sans aucune intervention)', function () {
            expect(ConflitsService.detecterConflits([])).toEqual({ intervenants: [], domiciles: [] });
        });
    });

    describe('SPEC3 — conflits entre intervenants', function () {
        it('détecte deux intervenants dans le même domicile au même créneau', function () {
            const donnees = [
                intervention('mardi', 20, 'M. Marie Antoine', 'M. Alberti Jean',
                    { profession: 'Aide à domicile', adresse: '55 bis, rue Pinel, 99117 Tiloint' }),
                intervention('mardi', 20, 'Mme. Petit Laura', 'M. Alberti Jean', { profession: 'Aide-soignante' })
            ];
            const conflits = ConflitsService.detecterConflitsIntervenants(donnees);
            expect(conflits).toEqual([{
                type: 'intervenants',
                jour: 'mardi',
                debut: 20,
                fin: 20,
                plage: 'mardi 10h00–10h30',
                domicile: 'M. Alberti Jean',
                adresse: '55 bis, rue Pinel, 99117 Tiloint',
                intervenants: [
                    { nom: 'M. Marie Antoine', profession: 'Aide à domicile' },
                    { nom: 'Mme. Petit Laura', profession: 'Aide-soignante' }
                ]
            }]);
        });

        it('liste les trois intervenants quand trois personnes sont au même créneau', function () {
            const donnees = [
                intervention('jeudi', 30, 'A. Un', 'M. Alberti Jean'),
                intervention('jeudi', 30, 'B. Deux', 'M. Alberti Jean'),
                intervention('jeudi', 30, 'C. Trois', 'M. Alberti Jean')
            ];
            const conflits = ConflitsService.detecterConflitsIntervenants(donnees);
            expect(conflits.length).toBe(1);
            expect(conflits[0].intervenants.map(function (i) { return i.nom; }))
                .toEqual(['A. Un', 'B. Deux', 'C. Trois']);
        });

        it('compare les domiciles sans tenir compte de la casse, des points et des espaces', function () {
            const donnees = [
                intervention('lundi', 10, 'Mme. Gross Claire', 'M. Alberti Jean'),
                intervention('lundi', 10, 'M. Champs Michel', 'm alberti  jean')
            ];
            expect(ConflitsService.detecterConflitsIntervenants(donnees).length).toBe(1);
        });
    });

    describe('SPEC4 — conflits entre domiciles', function () {
        it('détecte un intervenant programmé dans deux domiciles au même créneau', function () {
            const donnees = [
                intervention('lundi', 16, 'Mme. Gross Claire', 'M. Alberti Jean', { adresse: '55 bis, rue Pinel, 99117 Tiloint' }),
                intervention('lundi', 16, 'Mme. Gross Claire', 'Mme. Auban Marthe', { adresse: '53 rue Untel, 99117 Tiloint' })
            ];
            const conflits = ConflitsService.detecterConflitsDomiciles(donnees);
            expect(conflits).toEqual([{
                type: 'domiciles',
                jour: 'lundi',
                debut: 16,
                fin: 16,
                plage: 'lundi 08h00–08h30',
                intervenant: 'Mme. Gross Claire',
                profession: 'Infirmière',
                domiciles: [
                    { nom: 'M. Alberti Jean', adresse: '55 bis, rue Pinel, 99117 Tiloint' },
                    { nom: 'Mme. Auban Marthe', adresse: '53 rue Untel, 99117 Tiloint' }
                ]
            }]);
        });

        it('ne confond pas deux intervenants différents', function () {
            const donnees = [
                intervention('lundi', 16, 'Mme. Gross Claire', 'M. Alberti Jean'),
                intervention('lundi', 16, 'M. Gross Paul', 'Mme. Auban Marthe')
            ];
            expect(ConflitsService.detecterConflitsDomiciles(donnees)).toEqual([]);
        });
    });

    describe('conflits multiples', function () {
        it('renvoie tous les conflits, des deux types, triés par jour puis heure', function () {
            const donnees = [].concat(
                // SPEC3 vendredi puis mardi (ordre volontairement inversé)
                intervention('vendredi', 28, 'A. Un', 'M. Alberti Jean'),
                intervention('vendredi', 28, 'B. Deux', 'M. Alberti Jean'),
                intervention('mardi', 20, 'A. Un', 'Mme. Val Sophie'),
                intervention('mardi', 20, 'C. Trois', 'Mme. Val Sophie'),
                // SPEC4 mercredi
                intervention('mercredi', 10, 'D. Quatre', 'M. Alberti Jean'),
                intervention('mercredi', 10, 'D. Quatre', 'Mme. Val Sophie')
            );
            const resultat = ConflitsService.detecterConflits(donnees, 'tous');
            expect(resultat.intervenants.map(function (c) { return c.plage; }))
                .toEqual(['mardi 10h00–10h30', 'vendredi 14h00–14h30']);
            expect(resultat.domiciles.map(function (c) { return c.plage; }))
                .toEqual(['mercredi 05h00–05h30']);
        });

        it('un même rendez-vous peut être à la fois en conflit SPEC3 et SPEC4', function () {
            const donnees = [
                intervention('jeudi', 18, 'A. Un', 'M. Alberti Jean'),
                intervention('jeudi', 18, 'B. Deux', 'M. Alberti Jean'),
                intervention('jeudi', 18, 'A. Un', 'Mme. Val Sophie')
            ];
            const resultat = ConflitsService.detecterConflits(donnees);
            expect(resultat.intervenants.length).toBe(1);
            expect(resultat.domiciles.length).toBe(1);
        });
    });

    describe('créneaux consécutifs', function () {
        it('regroupe trois demi-heures consécutives en UN conflit « mardi 09h00–10h30 »', function () {
            const donnees = [].concat(
                plage('mardi', 18, 20, 'M. Marie Antoine', 'M. Alberti Jean'),
                plage('mardi', 18, 20, 'Mme. Petit Laura', 'M. Alberti Jean')
            );
            const conflits = ConflitsService.detecterConflitsIntervenants(donnees);
            expect(conflits.length).toBe(1);
            expect(conflits[0].debut).toBe(18);
            expect(conflits[0].fin).toBe(20);
            expect(conflits[0].plage).toBe('mardi 09h00–10h30');
        });

        it('regroupe aussi les conflits SPEC4 consécutifs', function () {
            const donnees = [].concat(
                plage('samedi', 28, 31, 'M. Champs Michel', 'M. Alberti Jean'),
                plage('samedi', 30, 33, 'M. Champs Michel', 'Mme. Val Sophie')
            );
            const conflits = ConflitsService.detecterConflitsDomiciles(donnees);
            expect(conflits.length).toBe(1);
            expect(conflits[0].plage).toBe('samedi 15h00–16h00');
        });

        it('sépare deux conflits non consécutifs', function () {
            const donnees = [
                intervention('mardi', 18, 'A. Un', 'M. Alberti Jean'),
                intervention('mardi', 18, 'B. Deux', 'M. Alberti Jean'),
                intervention('mardi', 20, 'A. Un', 'M. Alberti Jean'),
                intervention('mardi', 20, 'B. Deux', 'M. Alberti Jean')
            ];
            expect(ConflitsService.detecterConflitsIntervenants(donnees).map(function (c) { return c.plage; }))
                .toEqual(['mardi 09h00–09h30', 'mardi 10h00–10h30']);
        });

        it('ne fusionne pas le même créneau de deux jours différents', function () {
            const donnees = [
                intervention('lundi', 47, 'A. Un', 'M. Alberti Jean'),
                intervention('lundi', 47, 'B. Deux', 'M. Alberti Jean'),
                intervention('mardi', 0, 'A. Un', 'M. Alberti Jean'),
                intervention('mardi', 0, 'B. Deux', 'M. Alberti Jean')
            ];
            expect(ConflitsService.detecterConflitsIntervenants(donnees).length).toBe(2);
        });

        it('sépare les plages quand l\'ensemble des intervenants change', function () {
            const donnees = [].concat(
                plage('mardi', 18, 19, 'A. Un', 'M. Alberti Jean'),
                plage('mardi', 18, 19, 'B. Deux', 'M. Alberti Jean'),
                [intervention('mardi', 19, 'C. Trois', 'M. Alberti Jean')]
            );
            const conflits = ConflitsService.detecterConflitsIntervenants(donnees);
            expect(conflits.map(function (c) { return c.plage + ' ' + c.intervenants.length; }))
                .toEqual(['mardi 09h00–09h30 2', 'mardi 09h30–10h00 3']);
        });
    });

    describe('doublons intervenant / domicile', function () {
        it('ignore un rendez-vous lu dans le planning de l\'intervenant ET dans celui du domicile', function () {
            const donnees = [
                intervention('lundi', 16, 'Mme. Gross Claire', 'M. Alberti Jean',
                    { source: '01_Gross_Claire.pla', adresse: '55 bis, rue Pinel, 99117 Tiloint' }),
                intervention('lundi', 16, 'Mme Gross Claire', 'M. Alberti Jean',
                    { source: '11_Alberti_Jean.pla' })
            ];
            expect(ConflitsService.detecterConflits(donnees)).toEqual({ intervenants: [], domiciles: [] });
        });

        it('ne compte qu\'une fois un rendez-vous dupliqué impliqué dans un vrai conflit', function () {
            const donnees = [
                intervention('lundi', 16, 'Mme. Gross Claire', 'M. Alberti Jean', { source: 'intervenant.pla' }),
                intervention('lundi', 16, 'Mme. Gross Claire', 'M. Alberti Jean', { source: 'domicile.pla' }),
                intervention('lundi', 16, 'Mme. Petit Laura', 'M. Alberti Jean', { source: 'petit.pla' })
            ];
            const conflits = ConflitsService.detecterConflitsIntervenants(donnees);
            expect(conflits.length).toBe(1);
            expect(conflits[0].intervenants.length).toBe(2);
        });
    });

    describe('bornes', function () {
        it('gère le créneau 0 (00h00)', function () {
            const donnees = [
                intervention('lundi', 0, 'A. Un', 'M. Alberti Jean'),
                intervention('lundi', 0, 'B. Deux', 'M. Alberti Jean')
            ];
            expect(ConflitsService.detecterConflitsIntervenants(donnees)[0].plage).toBe('lundi 00h00–00h30');
        });

        it('gère le créneau 47 (23h30) du dimanche', function () {
            const donnees = [
                intervention('dimanche', 47, 'Mme. Gross Claire', 'M. Alberti Jean'),
                intervention('dimanche', 47, 'Mme. Gross Claire', 'M. Dumont Louis')
            ];
            const conflit = ConflitsService.detecterConflitsDomiciles(donnees)[0];
            expect(conflit.jour).toBe('dimanche');
            expect(conflit.plage).toBe('dimanche 23h30–24h00');
        });

        it('regroupe une plage qui va jusqu\'à la fin de la journée', function () {
            const donnees = [].concat(
                plage('dimanche', 46, 47, 'A. Un', 'M. Alberti Jean'),
                plage('dimanche', 46, 47, 'B. Deux', 'M. Alberti Jean')
            );
            expect(ConflitsService.detecterConflitsIntervenants(donnees)[0].plage).toBe('dimanche 23h00–24h00');
        });
    });

    describe('données invalides', function () {
        it('refuse l\'absence de données (undefined)', function () {
            expect(function () { ConflitsService.detecterConflits(undefined); })
                .toThrowError(TypeError, /tableau d'interventions/);
        });

        it('refuse un créneau hors bornes (48)', function () {
            expect(function () {
                ConflitsService.detecterConflits([intervention('lundi', 48, 'A. Un', 'M. Alberti Jean')]);
            }).toThrowError(TypeError, /créneau invalide/);
        });

        it('refuse un jour inconnu', function () {
            expect(function () {
                ConflitsService.detecterConflits([intervention('Lundi', 3, 'A. Un', 'M. Alberti Jean')]);
            }).toThrowError(TypeError, /jour invalide/);
        });

        it('refuse un intervenant manquant', function () {
            expect(function () {
                ConflitsService.detecterConflits([intervention('lundi', 3, '  ', 'M. Alberti Jean')]);
            }).toThrowError(TypeError, /intervenant/);
        });

        it('refuse un type de conflit inconnu', function () {
            expect(function () { ConflitsService.detecterConflits([], 'patients'); })
                .toThrowError(TypeError, /type de conflits inconnu/);
        });
    });

    describe('type de conflits demandé', function () {
        const donnees = [
            intervention('lundi', 16, 'A. Un', 'M. Alberti Jean'),
            intervention('lundi', 16, 'B. Deux', 'M. Alberti Jean'),
            intervention('lundi', 16, 'A. Un', 'Mme. Val Sophie')
        ];

        it('« intervenants » ne calcule que SPEC3', function () {
            const resultat = ConflitsService.detecterConflits(donnees, 'intervenants');
            expect(resultat.intervenants.length).toBe(1);
            expect(resultat.domiciles).toBeNull();
        });

        it('« domiciles » ne calcule que SPEC4', function () {
            const resultat = ConflitsService.detecterConflits(donnees, 'domiciles');
            expect(resultat.intervenants).toBeNull();
            expect(resultat.domiciles.length).toBe(1);
        });
    });

    describe('formaterConflits', function () {
        it('affiche « Aucun conflit détecté » quand il n\'y en a pas', function () {
            expect(ConflitsService.formaterConflits({ intervenants: [], domiciles: [] }))
                .toBe('Aucun conflit détecté (ni entre intervenants, ni entre domiciles).');
            expect(ConflitsService.formaterConflits({ intervenants: [], domiciles: null }))
                .toBe('Aucun conflit détecté (entre intervenants).');
        });

        it('affiche le créneau, le domicile et les intervenants d\'un conflit SPEC3', function () {
            const resultat = ConflitsService.detecterConflits([].concat(
                plage('mardi', 18, 20, 'M. Marie Antoine', 'M. Alberti Jean'),
                plage('mardi', 18, 20, 'Mme. Petit Laura', 'M. Alberti Jean')
            ));
            const texte = ConflitsService.formaterConflits(resultat);
            expect(texte).toContain('Conflits entre intervenants (SPEC3) : 1 conflit(s)');
            expect(texte).toMatch(/mardi\s+09h00–10h30\s+M\. Alberti Jean\s+M\. Marie Antoine \(Infirmière\), Mme\. Petit Laura/);
            expect(texte).toContain('Conflits entre domiciles (SPEC4) : aucun conflit détecté.');
            expect(texte).toContain('Total : 1 conflit(s).');
        });

        it('affiche le créneau, l\'intervenant et les deux domiciles d\'un conflit SPEC4', function () {
            const resultat = ConflitsService.detecterConflits([
                intervention('lundi', 16, 'Mme. Gross Claire', 'M. Alberti Jean'),
                intervention('lundi', 16, 'Mme. Gross Claire', 'Mme. Auban Marthe')
            ], 'domiciles');
            const texte = ConflitsService.formaterConflits(resultat);
            expect(texte).toMatch(/lundi\s+08h00–08h30\s+Mme\. Gross Claire \(Infirmière\)\s+M\. Alberti Jean \/ Mme\. Auban Marthe/);
            expect(texte).not.toContain('SPEC3');
        });

        it('aligne les colonnes', function () {
            const resultat = ConflitsService.detecterConflits([
                intervention('lundi', 16, 'A. Un', 'M. Alberti Jean'),
                intervention('lundi', 16, 'B. Deux', 'M. Alberti Jean'),
                intervention('vendredi', 16, 'A. Un', 'Mme. Val Sophie'),
                intervention('vendredi', 16, 'B. Deux', 'Mme. Val Sophie')
            ], 'intervenants');
            const lignes = ConflitsService.formaterConflits(resultat).split('\n').slice(1, 4);
            const colonneHoraire = lignes.map(function (ligne) { return ligne.search(/Horaire|\d\dh/); });
            expect(new Set(colonneHoraire).size).toBe(1);
        });
    });
});
