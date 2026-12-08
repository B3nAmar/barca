/*
 * Tests unitaires de src/IcsService.js — Personne 2 — SPEC 2 (import .ics) et SPEC 5 (export .ics)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const IcsService = require('../src/IcsService');
const PlaParser = require('../src/PlaParser');
const Planning = require('../src/Planning');
const IcsErreur = IcsService.IcsErreur;

const DOSSIER_FIXTURES = path.join(__dirname, 'fixtures', 'ics');
const fixture = function (nom) { return path.join(DOSSIER_FIXTURES, nom); };

const LUNDI = '2026-12-07';
const MAINTENANT = new Date(Date.UTC(2026, 11, 5, 10, 0, 0));

const LUNDI_ = 0, MARDI = 1, MERCREDI = 2, JEUDI = 3, SAMEDI = 5, DIMANCHE = 6;

/** Construit un .ics minimal (CRLF) autour des lignes VEVENT données. */
function construireIcs(lignesEvenements, entete) {
    return [
        'BEGIN:VCALENDAR',
        ...(entete || ['VERSION:2.0', 'PRODID:-//Test//Test//FR']),
        ...lignesEvenements,
        'END:VCALENDAR'
    ].join('\r\n') + '\r\n';
}

/** Un VEVENT complet (UID et DTSTAMP fournis), plus les lignes données. */
function evenement(uid, lignes) {
    return ['BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:20261201T080000Z', ...lignes, 'END:VEVENT'];
}

/** Texte des cases occupées : { 'jour-creneau': texte }. */
function casesOccupees(planning) {
    const resultat = {};
    planning.grille.forEach(function (jour, j) {
        jour.forEach(function (contenu, c) {
            if (contenu !== null) {
                resultat[j + '-' + c] = String(contenu);
            }
        });
    });
    return resultat;
}

/** Vérifie qu'une fonction lève une IcsErreur dont le message correspond au motif. */
function attendreIcsErreur(fonction, motif) {
    let erreur = null;
    try {
        fonction();
    } catch (e) {
        erreur = e;
    }
    expect(erreur).withContext('une IcsErreur était attendue').not.toBeNull();
    expect(erreur instanceof IcsErreur).withContext(String(erreur)).toBe(true);
    expect(erreur.message).toMatch(motif);
    return erreur;
}

describe('IcsService — import d\'un fichier .ics (SPEC 2)', function () {

    describe('fichier valide', function () {
        let planning;

        beforeEach(function () {
            planning = IcsService.lireFichierIcs(fixture('liberal_valide.ics'), { semaine: LUNDI });
        });

        it('renvoie un Planning « intervenant » avec la même structure que PlaParser', function () {
            expect(planning instanceof Planning).toBe(true);
            expect(planning.type).toBe('intervenant');
            expect(planning.name).toBe('M. Durand'); // X-WR-CALNAME
            expect(planning.detail).toBe('Professionnel libéral');
            expect(planning.profession).toBe('Professionnel libéral');
            expect(planning.adresse).toBeNull();
            expect(planning.fichier).toBe('liberal_valide.ics');
            expect(planning.semaine).toBe(LUNDI);
            expect(planning.grille.length).toBe(7);
            planning.grille.forEach(function (jour) { expect(jour.length).toBe(48); });
        });

        it('place chaque événement sur les bons créneaux (heure de Paris)', function () {
            expect(casesOccupees(planning)).toEqual({
                // lundi 08:00–09:00, TZID=Europe/Paris
                '0-16': 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)',
                '0-17': 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)',
                // mardi 13:30Z–14:30Z → 14:30–15:30 à Paris
                '1-29': 'Mme. Val (32 rue Bel, 99120 Yers)',
                '1-30': 'Mme. Val (32 rue Bel, 99120 Yers)',
                // série hebdomadaire (RRULE) : occurrence du mercredi 10:00
                '2-20': 'M. Jeannot (5, rue Parnas, 99117 Tiloint)',
                // jeudi 08:10–08:50 : à cheval sur 08:00 et 08:30
                '3-16': 'M. Dumont (7, rue Tierce, 99120 Yers)',
                '3-17': 'M. Dumont (7, rue Tierce, 99120 Yers)',
                // samedi 09:00–10:00, lieu non conforme accepté
                '5-18': 'Mme Auban (Cabinet)',
                '5-19': 'Mme Auban (Cabinet)'
            });
        });

        it('les cases sont des objets { nom, adresse, texte } lisibles comme une case .pla', function () {
            const contenu = planning.getCreneau(LUNDI_, 16);
            expect(contenu.nom).toBe('M. Alberti');
            expect(contenu.adresse.codePostal).toBe('99117');
            expect(contenu.adresse.ville).toBe('Tiloint');
            expect(String(contenu)).toBe('M. Alberti (55 bis, rue Pinel, 99117 Tiloint)');
            expect(Object.keys(contenu)).toEqual(['nom', 'adresse', 'texte']);
            expect(planning.getCreneau(SAMEDI, 18).adresse).toBeNull();
        });

        it('signale l\'arrondi, la journée entière et le lieu non conforme par des avertissements', function () {
            const messages = planning.avertissements.map(function (a) { return a.message; });
            expect(messages.length).toBe(3);
            expect(messages[0]).toMatch(/kine-4.*jeudi 08:10.*arrondis/);
            expect(messages[1]).toMatch(/kine-6.*journée entière/);
            expect(messages[2]).toMatch(/kine-7.*« Cabinet ».*accepté/);
        });

        it('ignore les événements d\'une autre semaine', function () {
            const semaineSuivante = IcsService.lireFichierIcs(fixture('liberal_valide.ics'), { semaine: '2026-12-14' });
            expect(casesOccupees(semaineSuivante)).toEqual({
                '0-16': 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)', // kine-5
                '0-17': 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)',
                '2-20': 'M. Jeannot (5, rue Parnas, 99117 Tiloint)'      // la série continue
            });
        });

        it('les options --nom et --profession remplacent l\'en-tête par défaut', function () {
            const p = IcsService.lireFichierIcs(fixture('liberal_valide.ics'),
                { semaine: LUNDI, nom: 'M. Durand', profession: 'Kinésithérapeute' });
            expect(p.name).toBe('M. Durand');
            expect(p.detail).toBe('Kinésithérapeute');
        });

        it('sans --semaine, retient la semaine du premier événement', function () {
            const p = IcsService.lireFichierIcs(fixture('liberal_valide.ics'));
            expect(p.semaine).toBe('2026-11-02'); // première occurrence de la série : mercredi 4 novembre
        });
    });

    describe('conversion des horaires', function () {

        it('un événement à cheval sur deux créneaux occupe les deux', function () {
            const p = IcsService.analyserContenuIcs(construireIcs(evenement('a', [
                'DTSTART;TZID=Europe/Paris:20261208T081000',
                'DTEND;TZID=Europe/Paris:20261208T085000',
                'SUMMARY:M. Alberti',
                'LOCATION:55 bis\\, rue Pinel\\, 99117 Tiloint'
            ])), { semaine: LUNDI });
            expect(Object.keys(casesOccupees(p))).toEqual(['1-16', '1-17']);
            expect(p.avertissements[0].message).toMatch(/arrondis/);
        });

        it('convertit l\'UTC en heure d\'été de Paris (UTC+2)', function () {
            const p = IcsService.analyserContenuIcs(construireIcs(evenement('ete', [
                'DTSTART:20260602T060000Z', 'DTEND:20260602T063000Z', 'SUMMARY:M. Alberti'
            ])), { semaine: '2026-06-01' });
            expect(Object.keys(casesOccupees(p))).toEqual(['1-16']); // mardi 08:00
        });

        it('comprend TZID=Europe/Paris même sans bloc VTIMEZONE dans le fichier', function () {
            const p = IcsService.analyserContenuIcs(construireIcs(evenement('tz', [
                'DTSTART;TZID=Europe/Paris:20261209T090000', 'DURATION:PT1H', 'SUMMARY:M. Alberti'
            ])), { semaine: LUNDI });
            expect(Object.keys(casesOccupees(p))).toEqual(['2-18', '2-19']);
        });

        it('développe une récurrence en tenant compte d\'EXDATE et des exceptions (RECURRENCE-ID)', function () {
            const p = IcsService.analyserContenuIcs(construireIcs([].concat(
                evenement('serie', [
                    'DTSTART;TZID=Europe/Paris:20261130T100000', 'DTEND;TZID=Europe/Paris:20261130T103000',
                    'RRULE:FREQ=DAILY', 'EXDATE;TZID=Europe/Paris:20261208T100000', 'SUMMARY:M. Alberti'
                ]),
                // l'occurrence du mercredi est déplacée à 15:00
                evenement('serie', [
                    'RECURRENCE-ID;TZID=Europe/Paris:20261209T100000',
                    'DTSTART;TZID=Europe/Paris:20261209T150000', 'DTEND;TZID=Europe/Paris:20261209T153000',
                    'SUMMARY:M. Alberti'
                ])
            )), { semaine: LUNDI });
            expect(Object.keys(casesOccupees(p))).toEqual(['0-20', '2-30', '3-20', '4-20', '5-20', '6-20']);
        });

        it('coupe un événement qui dépasse la fin de la semaine', function () {
            const p = IcsService.analyserContenuIcs(construireIcs(evenement('nuit', [
                'DTSTART;TZID=Europe/Paris:20261213T230000', 'DTEND;TZID=Europe/Paris:20261214T010000',
                'SUMMARY:M. Alberti'
            ])), { semaine: LUNDI });
            expect(Object.keys(casesOccupees(p))).toEqual(['6-46', '6-47']);
            expect(p.avertissements.some(function (a) { return /coupé/.test(a.message); })).toBe(true);
        });

        it('deux événements sur le même créneau : garde le premier et avertit', function () {
            const p = IcsService.analyserContenuIcs(construireIcs([].concat(
                evenement('a', ['DTSTART:20261207T080000', 'DTEND:20261207T083000', 'SUMMARY:M. Alberti']),
                evenement('b', ['DTSTART:20261207T080000', 'DTEND:20261207T083000', 'SUMMARY:Mme. Val'])
            )), { semaine: LUNDI });
            expect(String(p.getCreneau(LUNDI_, 16))).toBe('M. Alberti (adresse inconnue)');
            expect(p.avertissements.some(function (a) { return /déjà occupé/.test(a.message); })).toBe(true);
        });

        it('remplace « ; » et les parenthèses qui casseraient le format .pla', function () {
            const p = IcsService.analyserContenuIcs(construireIcs(evenement('a', [
                'DTSTART:20261207T080000', 'DTEND:20261207T083000', 'SUMMARY:M. Alberti (bilan)\\; suivi'
            ])), { semaine: LUNDI });
            expect(p.getCreneau(LUNDI_, 16).nom).toBe('M. Alberti [bilan], suivi');
        });
    });

    describe('fichiers refusés', function () {

        it('refuse un fichier qui n\'est pas en .ics', function () {
            attendreIcsErreur(function () {
                IcsService.lireFichierIcs(fixture('pas_un_agenda.txt'));
            }, /pas_un_agenda\.txt : extension invalide/);
        });

        it('refuse un fichier .ics corrompu (bloc non fermé)', function () {
            attendreIcsErreur(function () {
                IcsService.lireFichierIcs(fixture('corrompu.ics'));
            }, /corrompu\.ics : ce n'est pas un fichier iCalendar valide/);
        });

        it('refuse un fichier introuvable', function () {
            attendreIcsErreur(function () {
                IcsService.lireFichierIcs(fixture('absent.ics'));
            }, /fichier introuvable/);
        });

        it('refuse un contenu vide ou du texte quelconque', function () {
            attendreIcsErreur(function () { IcsService.analyserContenuIcs('  '); }, /vide/);
            attendreIcsErreur(function () { IcsService.analyserContenuIcs('bonjour'); }, /iCalendar valide/);
        });

        it('refuse un fichier qui ne commence pas par BEGIN:VCALENDAR', function () {
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs('BEGIN:VEVENT\r\nUID:a\r\nEND:VEVENT\r\n');
            }, /BEGIN:VCALENDAR/);
        });

        it('refuse un calendrier sans VERSION:2.0 ou sans PRODID', function () {
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs(construireIcs([], ['PRODID:-//T//T//FR']));
            }, /VERSION manquante/);
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs(construireIcs([], ['VERSION:1.0', 'PRODID:-//T//T//FR']));
            }, /version iCalendar non prise en charge/);
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs(construireIcs([], ['VERSION:2.0']));
            }, /PRODID manquante/);
        });

        it('refuse un VEVENT sans UID, DTSTAMP ou DTSTART', function () {
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs(construireIcs(['BEGIN:VEVENT', 'DTSTAMP:20261201T080000Z',
                    'DTSTART:20261207T080000', 'END:VEVENT']));
            }, /événement n°1 : propriété UID manquante/);
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs(construireIcs(['BEGIN:VEVENT', 'UID:a',
                    'DTSTART:20261207T080000', 'END:VEVENT']));
            }, /DTSTAMP manquante/);
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs(construireIcs(evenement('a', ['SUMMARY:x'])));
            }, /UID a\) : propriété DTSTART manquante/);
        });

        it('refuse un VEVENT incohérent (DTEND avant DTSTART, ou DTEND et DURATION)', function () {
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs(construireIcs(evenement('a', [
                    'DTSTART:20261207T090000', 'DTEND:20261207T080000'])));
            }, /fin \(DTEND\) est avant le début/);
            attendreIcsErreur(function () {
                IcsService.analyserContenuIcs(construireIcs(evenement('a', [
                    'DTSTART:20261207T090000', 'DTEND:20261207T100000', 'DURATION:PT1H'])));
            }, /DTEND et DURATION/);
        });

        it('refuse une semaine qui n\'est pas un lundi valide', function () {
            attendreIcsErreur(function () { IcsService.lireSemaine('2026-12-09'); },
                /mercredi.*le lundi de cette semaine est le 2026-12-07/);
            attendreIcsErreur(function () { IcsService.lireSemaine('07/12/2026'); }, /format attendu AAAA-MM-JJ/);
            attendreIcsErreur(function () { IcsService.lireSemaine('2026-02-30'); }, /n'existe pas/);
            expect(IcsService.lireSemaine(LUNDI)).toEqual({ annee: 2026, mois: 12, jour: 7 });
        });
    });
});

describe('IcsService — export d\'un planning en .ics (SPEC 5)', function () {
    let planning, ics;

    beforeEach(function () {
        planning = PlaParser.lireFichier(fixture('intervenant.pla'));
        ics = IcsService.genererIcs(planning, { semaine: LUNDI, maintenant: MAINTENANT });
    });

    /** Découpe le .ics généré en blocs VEVENT (tableaux de lignes). */
    function blocsEvenements(contenu) {
        return contenu.split('BEGIN:VEVENT\r\n').slice(1).map(function (bloc) {
            return bloc.split('END:VEVENT')[0].split('\r\n').filter(Boolean);
        });
    }

    it('contient l\'enveloppe VCALENDAR obligatoire, en CRLF', function () {
        const lignes = ics.contenu.split('\r\n');
        expect(lignes[0]).toBe('BEGIN:VCALENDAR');
        expect(lignes).toContain('VERSION:2.0');
        expect(lignes.some(function (l) { return /^PRODID:.+/.test(l); })).toBe(true);
        expect(lignes).toContain('BEGIN:VTIMEZONE');
        expect(lignes).toContain('TZID:Europe/Paris');
        expect(ics.contenu.endsWith('END:VCALENDAR\r\n')).toBe(true);
        expect(/[^\r]\n/.test(ics.contenu)).toBe(false); // aucune fin de ligne LF seule
    });

    it('en-tête : X-WR-CALNAME = nom exact du planning, X-PLANINFO-PROFESSION = profession', function () {
        const lignes = ics.contenu.split('\r\n');
        expect(lignes).toContain('X-WR-CALNAME:C. Gross');
        expect(lignes).toContain('X-PLANINFO-PROFESSION:Infirmière');
    });

    it('un planning domicile n\'a pas de X-PLANINFO-PROFESSION', function () {
        const domicile = PlaParser.lireFichier(fixture('domicile.pla'));
        const contenu = IcsService.genererIcs(domicile, { semaine: LUNDI, maintenant: MAINTENANT }).contenu;
        expect(contenu.split('\r\n')).toContain('X-WR-CALNAME:' + domicile.name);
        expect(contenu).not.toContain('X-PLANINFO-PROFESSION');
    });

    it('chaque VEVENT contient UID, DTSTAMP, DTSTART, DTEND et SUMMARY', function () {
        const blocs = blocsEvenements(ics.contenu);
        expect(blocs.length).toBe(ics.nbEvenements);
        blocs.forEach(function (bloc) {
            ['UID:', 'DTSTAMP:', 'DTSTART;TZID=Europe/Paris:', 'DTEND;TZID=Europe/Paris:', 'SUMMARY:'].forEach(function (debut) {
                expect(bloc.some(function (l) { return l.startsWith(debut); }))
                    .withContext(debut + ' dans ' + bloc.join(' | ')).toBe(true);
            });
        });
        const uids = blocs.map(function (bloc) { return bloc.find(function (l) { return l.startsWith('UID:'); }); });
        expect(new Set(uids).size).toBe(uids.length); // UID uniques
    });

    it('regroupe les créneaux consécutifs identiques en un seul événement', function () {
        // intervenant.pla : lundi 08:00–09:00 (Alberti) + 09:00 (Val), mercredi 14:00–15:30,
        // vendredi 07:30, dimanche 23:30
        expect(ics.nbEvenements).toBe(5);
        const premier = blocsEvenements(ics.contenu)[0];
        expect(premier).toContain('UID:20261207-c-gross-lundi-0800@adom-planning.barca');
        expect(premier).toContain('DTSTAMP:20261205T100000Z');
        expect(premier).toContain('DTSTART;TZID=Europe/Paris:20261207T080000');
        expect(premier).toContain('DTEND;TZID=Europe/Paris:20261207T090000');
        expect(premier).toContain('SUMMARY:M. Alberti');
        expect(premier).toContain('LOCATION:55 bis\\, rue Pinel\\, 99117 Tiloint');
        expect(premier).toContain('DESCRIPTION:Infirmière — C. Gross');
    });

    it('le créneau du dimanche 23:30 se termine le lundi suivant à 00:00', function () {
        const dernier = blocsEvenements(ics.contenu).pop();
        expect(dernier).toContain('DTSTART;TZID=Europe/Paris:20261213T233000');
        expect(dernier).toContain('DTEND;TZID=Europe/Paris:20261214T000000');
    });

    it('aller-retour .pla → .ics → planning : on retrouve la même grille', function () {
        const reimporte = IcsService.analyserContenuIcs(ics.contenu, { semaine: LUNDI });
        expect(reimporte.avertissements).toEqual([]);
        expect(casesOccupees(reimporte)).toEqual(casesOccupees(planning));
        expect(Object.keys(casesOccupees(planning)).length).toBe(8);
    });

    it('le même planning exporté deux fois garde les mêmes UID (pas de doublons dans l\'agenda)', function () {
        const encore = IcsService.genererIcs(planning, { semaine: LUNDI, maintenant: new Date() });
        const uids = function (c) { return c.split('\r\n').filter(function (l) { return l.startsWith('UID:'); }); };
        expect(uids(encore.contenu)).toEqual(uids(ics.contenu));
    });

    it('exporte un planning domicile : SUMMARY « Profession (Nom) », LOCATION = adresse du domicile', function () {
        const domicile = PlaParser.lireFichier(fixture('domicile.pla'));
        const resultat = IcsService.genererIcs(domicile, { semaine: LUNDI, maintenant: MAINTENANT });
        const blocs = blocsEvenements(resultat.contenu);
        expect(blocs.length).toBe(2);
        expect(blocs[0]).toContain('SUMMARY:Infirmière (C. Gross)');
        expect(blocs[0]).toContain('LOCATION:55 bis\\, rue Pinel\\, 99117 Tiloint');
        expect(blocs[0]).toContain('DTSTART;TZID=Europe/Paris:20261208T080000');
        expect(blocs[0]).toContain('DTEND;TZID=Europe/Paris:20261208T090000');
        expect(blocs[1]).toContain('SUMMARY:Repas (Sodoxa)');
    });

    it('sans --semaine, exporte la semaine en cours', function () {
        // samedi 5 décembre 2026 → semaine du lundi 30 novembre
        expect(IcsService.genererIcs(planning, { maintenant: MAINTENANT }).semaine).toBe('2026-11-30');
    });

    describe('écriture sur le disque', function () {
        let dossier;

        beforeEach(function () {
            dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'ics-spec-'));
        });

        afterEach(function () {
            fs.rmSync(dossier, { recursive: true, force: true });
        });

        it('écrit un .ics réimportable à partir d\'un fichier .pla', function () {
            const sortie = path.join(dossier, 'gross.ics');
            const resultat = IcsService.exporterPlaVersIcs(fixture('intervenant.pla'), sortie, { semaine: LUNDI });
            expect(resultat.nbEvenements).toBe(5);
            expect(resultat.planning.name).toBe('C. Gross');
            const reimporte = IcsService.lireFichierIcs(sortie, { semaine: LUNDI });
            expect(casesOccupees(reimporte)).toEqual(casesOccupees(resultat.planning));
        });

        it('aller-retour .pla → .ics → import : même nom et même profession', function () {
            const sortie = path.join(dossier, 'gross.ics');
            IcsService.exporterPlaVersIcs(fixture('intervenant.pla'), sortie, { semaine: LUNDI });
            const reimporte = IcsService.lireFichierIcs(sortie, { semaine: LUNDI });
            expect(reimporte.name).toBe('C. Gross');
            expect(reimporte.profession).toBe('Infirmière');
            expect(reimporte.detail).toBe('Infirmière');
        });

        it('les options --nom et --profession restent prioritaires sur l\'en-tête exporté', function () {
            const sortie = path.join(dossier, 'gross.ics');
            IcsService.exporterPlaVersIcs(fixture('intervenant.pla'), sortie, { semaine: LUNDI });
            const reimporte = IcsService.lireFichierIcs(sortie,
                { semaine: LUNDI, nom: 'Mme. Gross Claire', profession: 'Kinésithérapeute' });
            expect(reimporte.name).toBe('Mme. Gross Claire');
            expect(reimporte.profession).toBe('Kinésithérapeute');
        });

        it('refuse l\'export d\'un .pla invalide avec l\'erreur de PlaParser, sans rien écrire', function () {
            const sortie = path.join(dossier, 'x.ics');
            let erreur = null;
            try {
                IcsService.exporterPlaVersIcs(fixture('invalide.pla'), sortie, { semaine: LUNDI });
            } catch (e) {
                erreur = e;
            }
            expect(erreur instanceof PlaParser.PlaErreur).toBe(true);
            expect(erreur.message).toMatch(/invalide\.pla.*47 ligne\(s\) de créneaux/);
            expect(fs.existsSync(sortie)).toBe(false);
        });

        it('refuse une sortie qui n\'est pas en .ics ou une semaine invalide', function () {
            attendreIcsErreur(function () {
                IcsService.exporterPlaVersIcs(fixture('intervenant.pla'), path.join(dossier, 'x.txt'));
            }, /extension « \.ics »/);
            attendreIcsErreur(function () {
                IcsService.exporterPlaVersIcs(fixture('intervenant.pla'), path.join(dossier, 'x.ics'), { semaine: '2026-12-08' });
            }, /mardi/);
        });

        it('refuse un planning absent', function () {
            attendreIcsErreur(function () { IcsService.genererIcs(null); }, /aucun planning/);
        });
    });
});
