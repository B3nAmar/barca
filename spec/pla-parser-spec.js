/*
 * Tests unitaires de src/PlaParser.js — Personne 1 — SPEC 1 (import .pla)
 */

const path = require('path');
const PlaParser = require('../src/PlaParser');
const Planning = require('../src/Planning');
const PlaErreur = PlaParser.PlaErreur;

const DOSSIER_FIXTURES = path.join(__dirname, 'fixtures', 'import-pla');
const TITRE_COLONNE = 'lundi;mardi;mercredi;jeudi;vendredi;samedi;dimanche';
const LIGNE_VIDE = 'vide;vide;vide;vide;vide;vide;vide;';

/**
 * Construit le contenu d'un fichier .pla en mémoire.
 * - enTete    : ligne 1
 * - remplir   : fonction (jour, creneau) → texte de la case ou undefined (= « vide »)
 * - nbLignes  : nombre de lignes de créneaux (48 par défaut)
 * - finLigne  : '\r\n' (défaut) ou '\n'
 */
function construirePla(enTete, remplir, nbLignes, finLigne) {
    const lignes = [enTete, TITRE_COLONNE];
    for (let c = 0; c < (nbLignes === undefined ? 48 : nbLignes); c++) {
        const cases = [];
        for (let j = 0; j < 7; j++) {
            cases.push((remplir && remplir(j, c)) || 'vide');
        }
        lignes.push(cases.join(';') + ';');
    }
    return lignes.join(finLigne || '\r\n');
}

const EN_TETE_INTERVENANT = '### C. Gross -- Infirmière';
const EN_TETE_DOMICILE = '### M. Alberti -- 55 bis, rue Pinel, 99117 Tiloint';

/** Remplace la ligne numéro « numero » (à partir de 1) d'un contenu CRLF. */
function remplacerLigne(contenu, numero, nouvelleLigne) {
    const lignes = contenu.split('\r\n');
    lignes[numero - 1] = nouvelleLigne;
    return lignes.join('\r\n');
}

/** Vérifie qu'analyserContenu refuse le contenu avec une PlaErreur. */
function attendreRefus(contenu, ligneAttendue, motifMessage) {
    let erreur = null;
    try {
        PlaParser.analyserContenu(contenu, 'test.pla');
    } catch (e) {
        erreur = e;
    }
    expect(erreur).withContext('le fichier aurait dû être refusé').not.toBeNull();
    expect(erreur instanceof PlaErreur).toBe(true);
    expect(erreur.ligne).toBe(ligneAttendue);
    expect(erreur.message).toMatch(motifMessage);
    return erreur;
}

describe('PlaParser — import d\'un fichier .pla (SPEC 1)', function () {

    // -----------------------------------------------------------------------
    describe('fichiers valides', function () {

        it('importe un planning intervenant (fixture CRLF)', function () {
            const p = PlaParser.lireFichier(path.join(DOSSIER_FIXTURES, 'intervenant_valide.pla'));

            expect(p instanceof Planning).toBe(true);
            expect(p.type).toBe('intervenant');
            expect(p.name).toBe('C. Gross');
            expect(p.detail).toBe('Infirmière');
            expect(p.profession).toBe('Infirmière');
            expect(p.adresse).toBeNull();
            expect(p.fichier).toBe('intervenant_valide.pla');
            expect(p.avertissements).toEqual([]);

            // lundi 08:00 (créneau 16)
            const c = p.getCreneau(0, Planning.heureToCreneau('08:00'));
            expect(c).toEqual({
                nom: 'M. Alberti',
                adresse: { numero: '55', bis: true, rue: 'Pinel', codePostal: '99117',
                    ville: 'Tiloint', texte: '55 bis, rue Pinel, 99117 Tiloint' },
                texte: 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'
            });
            expect(String(c)).toBe('M. Alberti (55 bis, rue Pinel, 99117 Tiloint)');

            // mardi 08:30 : adresse sans « bis »
            expect(p.getCreneau(1, 17).adresse.bis).toBe(false);
            expect(p.getCreneau(1, 17).adresse.numero).toBe('32');

            // les cases « vide » valent null
            expect(p.getCreneau(0, 0)).toBeNull();
            expect(p.getCreneau(6, 47)).toBeNull();
        });

        it('importe un planning domicile (fixture CRLF)', function () {
            const p = PlaParser.lireFichier(path.join(DOSSIER_FIXTURES, 'domicile_valide.pla'));

            expect(p.type).toBe('domicile');
            expect(p.name).toBe('M. Alberti');
            expect(p.profession).toBeNull();
            expect(p.adresse).toEqual({ numero: '55', bis: true, rue: 'Pinel', codePostal: '99117',
                ville: 'Tiloint', texte: '55 bis, rue Pinel, 99117 Tiloint' });
            expect(p.avertissements).toEqual([]);

            expect(p.getCreneau(3, 16)).toEqual({ profession: 'Infirmière', nom: 'C. Gross',
                texte: 'Infirmière (C. Gross)' });
            // dimanche 11:30, avec caractères UTF-8 (T5)
            expect(String(p.getCreneau(6, 23))).toBe('Ménage (A. Marie)');
        });

        it('accepte les fins de ligne LF (en plus de CRLF)', function () {
            const contenu = construirePla(EN_TETE_INTERVENANT, null, 48, '\n');
            const p = PlaParser.analyserContenu(contenu, 'lf.pla');
            expect(p.type).toBe('intervenant');
        });

        it('accepte une fin de ligne après la dernière ligne et un BOM UTF-8', function () {
            const contenu = '﻿' + construirePla(EN_TETE_DOMICILE) + '\r\n';
            expect(PlaParser.analyserContenu(contenu).type).toBe('domicile');
        });

        it('les cases s\'exportent avec leur texte d\'origine (toString)', function () {
            const contenu = construirePla(EN_TETE_DOMICILE, function (j, c) {
                return (j === 2 && c === 5) ? 'Infirmière (C. Gross)' : undefined;
            });
            const p = PlaParser.analyserContenu(contenu);
            expect([p.getCreneau(2, 5), 'vide'].join(';')).toBe('Infirmière (C. Gross);vide');
            // toString n'est pas une propriété énumérable
            expect(Object.keys(p.getCreneau(2, 5))).toEqual(['profession', 'nom', 'texte']);
        });
    });

    // -----------------------------------------------------------------------
    describe('tolérances (acceptées avec avertissement)', function () {

        it('T1 : virgule après le numéro de rue', function () {
            const contenu = construirePla(EN_TETE_INTERVENANT, function (j, c) {
                return (j === 0 && c === 0) ? 'Mme. Val (32, rue Bel, 99120 Yers)' : undefined;
            });
            const p = PlaParser.analyserContenu(contenu);
            expect(p.getCreneau(0, 0).adresse.rue).toBe('Bel');
            expect(p.avertissements.length).toBe(1);
            expect(p.avertissements[0].ligne).toBe(3);
            expect(p.avertissements[0].message).toMatch(/T1/);
        });

        it('T2 : nom sans point (« Mme Auban »)', function () {
            const contenu = construirePla(EN_TETE_INTERVENANT, function (j, c) {
                return (j === 4 && c === 17) ? 'Mme Auban (53 rue Untel, 99117 Tiloint)' : undefined;
            });
            const p = PlaParser.analyserContenu(contenu);
            expect(p.getCreneau(4, 17).nom).toBe('Mme Auban');
            expect(p.avertissements.length).toBe(1);
            expect(p.avertissements[0].ligne).toBe(20);
            expect(p.avertissements[0].message).toMatch(/vendredi 08:30.*T2/);
        });

        it('T3 : pas d\'espace avant « ( » et nom d\'un seul mot (« Repas(Sodoxa) »)', function () {
            const contenu = construirePla(EN_TETE_DOMICILE, function (j, c) {
                return (j === 0 && c === 22) ? 'Repas(Sodoxa)' : undefined;
            });
            const p = PlaParser.analyserContenu(contenu);
            expect(p.getCreneau(0, 22)).toEqual({ profession: 'Repas', nom: 'Sodoxa', texte: 'Repas(Sodoxa)' });
            expect(p.avertissements.length).toBe(2);
            expect(p.avertissements.every(function (a) { return /T3/.test(a.message); })).toBe(true);
        });
    });

    // -----------------------------------------------------------------------
    describe('fichiers refusés', function () {

        it('refuse une mauvaise extension, même si le contenu est valide', function () {
            expect(function () {
                PlaParser.lireFichier(path.join(DOSSIER_FIXTURES, 'planning.txt'));
            }).toThrowMatching(function (e) {
                return e instanceof PlaErreur && /extension invalide/.test(e.message) && e.ligne === null;
            });
        });

        it('refuse un fichier introuvable', function () {
            expect(function () {
                PlaParser.lireFichier(path.join(DOSSIER_FIXTURES, 'absent.pla'));
            }).toThrowMatching(function (e) {
                return e instanceof PlaErreur && /introuvable/.test(e.message);
            });
        });

        it('refuse un fichier vide', function () {
            attendreRefus('', null, /vide/);
        });

        it('refuse un en-tête sans « ### »', function () {
            attendreRefus(construirePla('## C. Gross -- Infirmière'), 1, /commencer par « ### »/);
        });

        it('refuse un en-tête sans séparateur « -- »', function () {
            attendreRefus(construirePla('### C. Gross Infirmière'), 1, /« -- »/);
        });

        it('refuse un titre de colonnes incorrect', function () {
            const contenu = remplacerLigne(construirePla(EN_TETE_INTERVENANT), 2,
                'lundi;mardi;mercredi;jeudi;vendredi;samedi');
            attendreRefus(contenu, 2, /titre des colonnes invalide/);
        });

        it('refuse un titre de colonnes terminé par « ; »', function () {
            const contenu = remplacerLigne(construirePla(EN_TETE_INTERVENANT), 2, TITRE_COLONNE + ';');
            attendreRefus(contenu, 2, /ne doit pas se terminer par « ; »/);
        });

        it('refuse un fichier de 47 lignes de créneaux', function () {
            attendreRefus(construirePla(EN_TETE_INTERVENANT, null, 47), null, /47 ligne\(s\).*au lieu de 48/);
        });

        it('refuse un fichier de 49 lignes de créneaux', function () {
            attendreRefus(construirePla(EN_TETE_INTERVENANT, null, 49), 51, /ligne en trop/);
        });

        it('refuse une ligne de 6 cases', function () {
            const contenu = remplacerLigne(construirePla(EN_TETE_INTERVENANT), 10,
                'vide;vide;vide;vide;vide;vide;');
            attendreRefus(contenu, 10, /6 case\(s\).*au lieu de 7/);
        });

        it('refuse une ligne de 8 cases', function () {
            const contenu = remplacerLigne(construirePla(EN_TETE_INTERVENANT), 10, LIGNE_VIDE + 'vide;');
            attendreRefus(contenu, 10, /8 case\(s\).*au lieu de 7/);
        });

        it('refuse une ligne dont le « ; » final manque', function () {
            const contenu = remplacerLigne(construirePla(EN_TETE_INTERVENANT), 5,
                'vide;vide;vide;vide;vide;vide;vide');
            attendreRefus(contenu, 5, /« ; » manquant/);
        });

        it('refuse une case en trop sans « ; » (cas « …;vide;8h » des données réelles)', function () {
            const contenu = remplacerLigne(construirePla(EN_TETE_INTERVENANT), 18, LIGNE_VIDE + '8h');
            attendreRefus(contenu, 18, /« ; » manquant après la case « 8h »/);
        });

        it('refuse une case vide (« ;; »)', function () {
            const contenu = remplacerLigne(construirePla(EN_TETE_INTERVENANT), 4,
                'vide;;vide;vide;vide;vide;vide;');
            attendreRefus(contenu, 4, /mardi 00:30.*case vide/);
        });

        it('refuse une case sans parenthèses', function () {
            const contenu = construirePla(EN_TETE_DOMICILE, function (j, c) {
                return (j === 0 && c === 0) ? 'Infirmière C. Gross' : undefined;
            });
            attendreRefus(contenu, 3, /attendu « vide » ou « Profession \(Nom\) »/);
        });

        it('refuse une adresse dont le code postal n\'a pas 5 chiffres (4 chiffres)', function () {
            const contenu = construirePla(EN_TETE_INTERVENANT, function (j, c) {
                return (j === 2 && c === 16) ? 'M. Alberti (55 bis, rue Pinel, 9911 Tiloint)' : undefined;
            });
            attendreRefus(contenu, 19, /mercredi 08:00.*code postal à 5 chiffres attendu, trouvé « 9911 »/);
        });

        it('refuse une adresse dont le code postal a 6 chiffres', function () {
            const contenu = construirePla(EN_TETE_INTERVENANT, function (j, c) {
                return (j === 0 && c === 0) ? 'M. Alberti (55 bis, rue Pinel, 991170 Tiloint)' : undefined;
            });
            attendreRefus(contenu, 3, /code postal à 5 chiffres attendu, trouvé « 991170 » \(6 chiffres\)/);
        });

        it('refuse une adresse sans « rue »', function () {
            const contenu = construirePla(EN_TETE_INTERVENANT, function (j, c) {
                return (j === 0 && c === 0) ? 'M. Alberti (55 bis, avenue Pinel, 99117 Tiloint)' : undefined;
            });
            attendreRefus(contenu, 3, /« rue » est absent/);
        });

        it('refuse dès la ligne 1 un en-tête contenant « rue » mais dont l\'adresse est invalide', function () {
            // Les créneaux sont valides pour un domicile : seul l'en-tête doit provoquer le refus.
            const contenu = construirePla('### M. Alberti -- 55 bis, rue Pinel, 9911 Tiloint',
                function (j, c) { return (j === 0 && c === 0) ? 'Infirmière (C. Gross)' : undefined; });
            const e = attendreRefus(contenu, 1,
                /en-tête invalide : .*code postal à 5 chiffres attendu, trouvé « 9911 »/);
            expect(e.message).not.toMatch(/intervenant/);
        });

        it('refuse dès la ligne 1 un en-tête « rue » sans code postal', function () {
            attendreRefus(construirePla('### M. Alberti -- 55 bis, rue Pinel Tiloint'), 1,
                /en-tête invalide : .*code postal introuvable/);
        });

        it('un en-tête sans le mot « rue » reste une profession (mot « rue » isolé seulement)', function () {
            const p = PlaParser.analyserContenu(construirePla('### C. Gross -- Infirmière de quartier Ecrue'));
            expect(p.type).toBe('intervenant');
            expect(p.profession).toBe('Infirmière de quartier Ecrue');
        });

        it('en-tête commençant par un numéro mais sans « rue » : lu comme intervenant, l\'erreur le signale', function () {
            const contenu = construirePla('### M. Alberti -- 55 bis, avenue Pinel, 99117 Tiloint',
                function (j, c) { return (j === 0 && c === 0) ? 'Infirmière (C. Gross)' : undefined; });
            attendreRefus(contenu, 3, /lu comme « intervenant »/);
        });
    });

    // -----------------------------------------------------------------------
    describe('utilitaires', function () {

        it('analyserAdresse découpe une adresse valide et refuse une invalide', function () {
            expect(PlaParser.analyserAdresse('7 rue Tierce, 99120 Yers')).toEqual({
                numero: '7', bis: false, rue: 'Tierce', codePostal: '99120', ville: 'Yers',
                texte: '7 rue Tierce, 99120 Yers'
            });
            expect(PlaParser.analyserAdresse('Infirmière')).toBeNull();
            expect(PlaParser.analyserAdresse('7 rue Tierce, 9912 Yers')).toBeNull();
        });

        it('convertit jour ↔ index', function () {
            expect(PlaParser.JOURS.length).toBe(7);
            expect(PlaParser.indexToJour(0)).toBe('lundi');
            expect(PlaParser.indexToJour(6)).toBe('dimanche');
            expect(PlaParser.jourToIndex('Mercredi')).toBe(2);
            expect(function () { PlaParser.jourToIndex('lundy'); }).toThrow();
            expect(function () { PlaParser.indexToJour(7); }).toThrow();
        });

        it('le message d\'erreur contient le fichier et la ligne', function () {
            const e = attendreRefus(construirePla('pas un en-tête'), 1, /^test\.pla, ligne 1 : /);
            expect(e.fichier).toBe('test.pla');
        });
    });
});
