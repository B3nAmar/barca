/*
 * IcsService.js — Personne 2 — SPEC 2 (import .ics) et SPEC 5 (export .ics)
 *
 * SPEC 2 : lit l'agenda iCalendar (RFC 5545) d'un professionnel libéral et le
 *          convertit en objet Planning (src/Planning.js) de type « intervenant ».
 * SPEC 5 : convertit un planning .pla (lu par src/PlaParser.js, Personne 1) en
 *          fichier .ics importable dans Google Agenda, Thunderbird, Zimbra…
 *
 * Lecture et écriture du format iCalendar : bibliothèque ical.js.
 *
 * ---------------------------------------------------------------------------
 * Règles retenues (validées par l'équipe)
 * ---------------------------------------------------------------------------
 *   - Semaine : un .pla n'a que des jours (lundi…dimanche), un .ics a de vraies
 *     dates. L'option « semaine » (AAAA-MM-JJ, obligatoirement un lundi) fixe la
 *     semaine concernée. Import : par défaut, la semaine du premier événement.
 *     Export : par défaut, la semaine en cours.
 *   - Fuseau horaire : Europe/Paris. Les heures UTC (« Z ») ou dans un autre
 *     fuseau sont converties en heure de Paris ; les heures « flottantes »
 *     (sans fuseau) sont prises telles quelles.
 *   - Arrondi à l'import : tout créneau de 30 min touché par un événement est
 *     occupé (08h10–08h50 → 08h00 et 08h30), avec un avertissement.
 *   - Récurrences (RRULE, EXDATE, RECURRENCE-ID) : développées sur la semaine.
 *   - Correspondance des champs (case intervenant = « Nom (Adresse) ») :
 *       SUMMARY  ↔ Nom du bénéficiaire
 *       LOCATION ↔ Adresse (adresse non conforme : acceptée avec avertissement)
 *     Pour un planning domicile exporté : SUMMARY = « Profession (Nom) »,
 *     LOCATION = adresse du domicile.
 *   - Deux événements sur le même créneau à l'import : le premier est gardé,
 *     avertissement (la détection des conflits reste le rôle de la Personne 3).
 *   - Export : les créneaux consécutifs identiques d'un même jour forment UN
 *     seul VEVENT. L'UID est stable (semaine + jour + heure + planning), pour
 *     qu'un nouvel export mette à jour l'agenda au lieu de créer des doublons.
 *   - En-tête : X-WR-CALNAME = nom exact du planning (sans préfixe), et pour
 *     un intervenant X-PLANINFO-PROFESSION = sa profession. À l'import, ces
 *     deux valeurs redonnent le même nom et la même profession (aller-retour
 *     .pla → .ics → import fidèle, sinon la même personne apparaît sous deux
 *     noms et crée de faux conflits SPEC3).
 *   - Fichier refusé (IcsErreur) si l'extension n'est pas .ics ou si le contenu
 *     ne respecte pas la RFC 5545 : VCALENDAR unique, VERSION:2.0, PRODID, et
 *     pour chaque VEVENT : UID, DTSTAMP, DTSTART, pas DTEND et DURATION à la
 *     fois, fin postérieure au début.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const ICAL = require('ical.js');
const Planning = require('./Planning');
const PlaParser = require('./PlaParser');

// ---------------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------------

const NB_JOURS = 7;
const NB_CRENEAUX = 48;
const MINUTES_PAR_CRENEAU = 30;
const MINUTES_PAR_JOUR = 24 * 60;
const MINUTES_PAR_SEMAINE = NB_JOURS * MINUTES_PAR_JOUR;
const MS_PAR_JOUR = 24 * 60 * 60 * 1000;

/** Garde-fou : nombre maximal d'occurrences parcourues pour une récurrence. */
const MAX_OCCURRENCES = 10000;

const TZID_PARIS = 'Europe/Paris';
const PRODID = '-//UTT GL02 Groupe Barca//Adom Planning CLI 1.0//FR';
const DOMAINE_UID = 'adom-planning.barca';
// Propriété non standard (préfixe X- autorisé par la RFC 5545) : profession de
// l'intervenant, écrite à l'export et relue à l'import pour un aller-retour fidèle.
const PROP_PROFESSION = 'x-planinfo-profession';

/** Définition du fuseau Europe/Paris (heure d'été / heure d'hiver). */
const VTIMEZONE_PARIS = [
    'BEGIN:VTIMEZONE',
    'TZID:' + TZID_PARIS,
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0200',
    'TZNAME:CEST',
    'DTSTART:19700329T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0100',
    'TZNAME:CET',
    'DTSTART:19701025T030000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'END:STANDARD',
    'END:VTIMEZONE'
].join('\r\n');

/** Composant VTIMEZONE de Paris (copié dans chaque export). */
function composantFuseauParis() {
    return new ICAL.Component(ICAL.parse(VTIMEZONE_PARIS));
}

const FUSEAU_PARIS = new ICAL.Timezone(composantFuseauParis());
// Enregistré une fois pour toutes : un DTSTART;TZID=Europe/Paris est compris
// même si le fichier importé ne contient pas de VTIMEZONE.
ICAL.TimezoneService.register(FUSEAU_PARIS);

// ---------------------------------------------------------------------------
// Erreur dédiée
// ---------------------------------------------------------------------------

/**
 * Erreur levée quand un fichier .ics est refusé ou qu'un export est impossible.
 * - fichier : nom du fichier concerné (ou null : le message est alors le détail seul)
 * - detail  : description du problème, sans le préfixe du fichier
 */
class IcsErreur extends Error {
    constructor(detail, fichier) {
        super(fichier ? fichier + ' : ' + detail : detail);
        this.name = 'IcsErreur';
        this.detail = detail;
        this.fichier = fichier || null;
    }
}

// ---------------------------------------------------------------------------
// Dates et semaines
// ---------------------------------------------------------------------------

const NOMS_JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

function deuxChiffres(n) {
    return (n < 10 ? '0' : '') + n;
}

/** { annee, mois, jour } → « AAAA-MM-JJ ». */
function dateVersTexte(date) {
    return date.annee + '-' + deuxChiffres(date.mois) + '-' + deuxChiffres(date.jour);
}

/** Nombre de millisecondes UTC à minuit d'une date civile (sert aux différences de jours). */
function dateVersMs(annee, mois, jour) {
    return Date.UTC(annee, mois - 1, jour);
}

/** Millisecondes UTC → { annee, mois, jour }. */
function msVersDate(ms) {
    const d = new Date(ms);
    return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate() };
}

/** Lundi de la semaine qui contient la date civile donnée. */
function lundiDeLaSemaine(annee, mois, jour) {
    const ms = dateVersMs(annee, mois, jour);
    const decalage = (new Date(ms).getUTCDay() + 6) % 7; // lundi = 0 … dimanche = 6
    return msVersDate(ms - decalage * MS_PAR_JOUR);
}

/**
 * Valide l'option « semaine » : « AAAA-MM-JJ », date réelle, et un lundi.
 * Renvoie { annee, mois, jour }.
 * @throws {IcsErreur} format, date ou jour de la semaine invalide
 */
function lireSemaine(texte) {
    const morceaux = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texte).trim());
    if (!morceaux) {
        throw new IcsErreur('semaine invalide « ' + texte + ' » : format attendu AAAA-MM-JJ ' +
            '(le lundi de la semaine, ex. 2026-12-07)', null);
    }
    const annee = Number(morceaux[1]);
    const mois = Number(morceaux[2]);
    const jour = Number(morceaux[3]);
    const date = msVersDate(dateVersMs(annee, mois, jour));
    if (date.annee !== annee || date.mois !== mois || date.jour !== jour) {
        throw new IcsErreur('semaine invalide : la date « ' + texte + ' » n\'existe pas', null);
    }
    const jourSemaine = new Date(dateVersMs(annee, mois, jour)).getUTCDay();
    if (jourSemaine !== 1) {
        throw new IcsErreur('semaine invalide : le ' + texte + ' est un ' + NOMS_JOURS_SEMAINE[jourSemaine] +
            ', il faut donner un lundi (le lundi de cette semaine est le ' +
            dateVersTexte(lundiDeLaSemaine(annee, mois, jour)) + ')', null);
    }
    return date;
}

/** Lundi de la semaine en cours, à l'heure de Paris. */
function lundiCourant(maintenant) {
    const ici = ICAL.Time.fromJSDate(maintenant || new Date(), true).convertToZone(FUSEAU_PARIS);
    return lundiDeLaSemaine(ici.year, ici.month, ici.day);
}

/** Vrai si l'heure est « flottante » (sans fuseau) : elle est alors prise telle quelle. */
function estFlottante(temps) {
    return !temps.zone || temps.zone.tzid === 'floating';
}

/** Ramène une heure ical.js à l'heure de Paris (sauf heure flottante). */
function versHeureParis(temps) {
    return estFlottante(temps) ? temps : temps.convertToZone(FUSEAU_PARIS);
}

/** Minutes écoulées entre le lundi 00:00 de la semaine et l'heure donnée (heure de Paris). */
function minutesDepuisLundi(temps, lundi) {
    const local = versHeureParis(temps);
    const jours = Math.round((dateVersMs(local.year, local.month, local.day) -
        dateVersMs(lundi.annee, lundi.mois, lundi.jour)) / MS_PAR_JOUR);
    return jours * MINUTES_PAR_JOUR + local.hour * 60 + local.minute;
}

/** Texte lisible d'une position dans la grille : « mardi 08:30 ». */
function position(jour, creneau) {
    return PlaParser.JOURS[jour] + ' ' + Planning.creneauToHeure(creneau);
}

/** Texte lisible d'un nombre de minutes depuis le lundi 00:00 : « mardi 08:10 ». */
function positionMinutes(minutes) {
    const jour = Math.floor(minutes / MINUTES_PAR_JOUR);
    const reste = minutes - jour * MINUTES_PAR_JOUR;
    const nomJour = jour >= 0 && jour < NB_JOURS ? PlaParser.JOURS[jour] : 'hors semaine';
    return nomJour + ' ' + deuxChiffres(Math.floor(reste / 60)) + ':' + deuxChiffres(reste % 60);
}

// ---------------------------------------------------------------------------
// Cases de la grille
// ---------------------------------------------------------------------------

/**
 * Crée une case sous la même forme que PlaParser (case intervenant) :
 * { nom, adresse, texte } avec un toString() non énumérable qui renvoie le texte.
 * Ainsi PlaExporter (Personne 4) et les autres modules la lisent comme une case .pla.
 */
function creerCaseIntervenant(nom, adresse, texte) {
    const objet = { nom: nom, adresse: adresse, texte: texte };
    Object.defineProperty(objet, 'toString', {
        value: function () { return this.texte; },
        enumerable: false
    });
    return objet;
}

/**
 * Nettoie un texte venant du .ics pour qu'il tienne dans une case .pla :
 * espaces et retours à la ligne regroupés, « ; » (séparateur de cases) remplacé
 * par « , », parenthèses remplacées par des crochets.
 * Renvoie { texte, modifie }.
 */
function nettoyerTexte(texte) {
    const brut = String(texte === null || texte === undefined ? '' : texte).replace(/\s+/g, ' ').trim();
    const propre = brut.replace(/;/g, ',').replace(/\(/g, '[').replace(/\)/g, ']');
    return { texte: propre, modifie: propre !== brut };
}

/**
 * Découpe le contenu d'une case en { titre, lieu } pour l'export.
 * Accepte les objets case de PlaParser et les simples textes « Titre (Lieu) ».
 */
function decouperCase(contenu) {
    if (contenu && typeof contenu === 'object' && contenu.nom !== undefined && contenu.adresse !== undefined) {
        return { titre: contenu.nom, lieu: contenu.adresse ? String(contenu.adresse) : '' };
    }
    const texte = String(contenu);
    const morceaux = /^(.*?)\s*\((.*)\)$/.exec(texte);
    return morceaux ? { titre: morceaux[1].trim(), lieu: morceaux[2].trim() } : { titre: texte, lieu: '' };
}

// ---------------------------------------------------------------------------
// SPEC 2 : import d'un fichier .ics
// ---------------------------------------------------------------------------

/** Analyse le texte iCalendar et renvoie le composant VCALENDAR. */
function lireCalendrier(contenu, refuser) {
    if (typeof contenu !== 'string' || contenu.trim() === '') {
        refuser('le fichier est vide');
    }
    let jcal;
    try {
        jcal = ICAL.parse(contenu.replace(/^﻿/, ''));
    } catch (e) {
        refuser('ce n\'est pas un fichier iCalendar valide (RFC 5545) : ' + e.message);
    }
    if (Array.isArray(jcal) && Array.isArray(jcal[0])) {
        refuser('un seul bloc BEGIN:VCALENDAR … END:VCALENDAR est attendu (' + jcal.length + ' trouvés)');
    }
    const calendrier = new ICAL.Component(jcal);
    if (calendrier.name !== 'vcalendar') {
        refuser('le fichier doit commencer par BEGIN:VCALENDAR (trouvé BEGIN:' + calendrier.name.toUpperCase() + ')');
    }
    const version = calendrier.getFirstPropertyValue('version');
    if (version === null) {
        refuser('propriété VERSION manquante (VERSION:2.0 attendue)');
    }
    if (String(version) !== '2.0') {
        refuser('version iCalendar non prise en charge « ' + version + ' » (VERSION:2.0 attendue)');
    }
    if (!calendrier.getFirstPropertyValue('prodid')) {
        refuser('propriété PRODID manquante (obligatoire selon la RFC 5545)');
    }
    return calendrier;
}

/** Contrôle les propriétés obligatoires d'un VEVENT (RFC 5545, section 3.6.1). */
function verifierEvenement(vevent, numero, refuser) {
    const uid = vevent.getFirstPropertyValue('uid');
    const designation = 'événement n°' + numero + (uid ? ' (UID ' + uid + ')' : '');
    ['uid', 'dtstamp', 'dtstart'].forEach(function (nom) {
        if (!vevent.hasProperty(nom)) {
            refuser(designation + ' : propriété ' + nom.toUpperCase() + ' manquante (obligatoire selon la RFC 5545)');
        }
    });
    if (vevent.hasProperty('dtend') && vevent.hasProperty('duration')) {
        refuser(designation + ' : DTEND et DURATION ne peuvent pas être présents ensemble');
    }
    let debut, fin;
    try {
        debut = vevent.getFirstPropertyValue('dtstart');
        fin = vevent.getFirstPropertyValue('dtend');
    } catch (e) {
        refuser(designation + ' : date invalide (' + e.message + ')');
    }
    if (!(debut instanceof ICAL.Time) || (fin !== null && !(fin instanceof ICAL.Time))) {
        refuser(designation + ' : DTSTART / DTEND doivent être des dates iCalendar');
    }
    if (fin !== null && fin.compare(debut) < 0) {
        refuser(designation + ' : la fin (DTEND) est avant le début (DTSTART)');
    }
    return designation;
}

/**
 * Liste les occurrences { debut, fin } d'un événement qui peuvent toucher la semaine.
 * Les récurrences sont développées jusqu'à la fin de la semaine.
 */
function occurrencesDansSemaine(evenement, lundi) {
    if (!evenement.isRecurring()) {
        return [{ debut: evenement.startDate, fin: evenement.endDate }];
    }
    const resultat = [];
    const iterateur = evenement.iterator();
    let suivante;
    let compteur = 0;
    while ((suivante = iterateur.next()) && compteur++ < MAX_OCCURRENCES) {
        if (minutesDepuisLundi(suivante, lundi) >= MINUTES_PAR_SEMAINE) {
            break; // les occurrences sont triées : plus rien à voir dans la semaine
        }
        const details = evenement.getOccurrenceDetails(suivante);
        if (minutesDepuisLundi(details.endDate, lundi) > 0) {
            resultat.push({ debut: details.startDate, fin: details.endDate });
        }
    }
    return resultat;
}

/** Semaine par défaut à l'import : celle du premier événement (non « journée entière »). */
function semaineDuPremierEvenement(evenements) {
    let premier = null;
    evenements.forEach(function (evenement) {
        const debut = evenement.startDate;
        if (debut.isDate) {
            return;
        }
        const local = versHeureParis(debut);
        if (premier === null || local.compare(premier) < 0) {
            premier = local;
        }
    });
    return premier ? lundiDeLaSemaine(premier.year, premier.month, premier.day) : null;
}

/**
 * Analyse le contenu d'un fichier .ics et renvoie un Planning de type « intervenant ».
 *
 * Champs du Planning renvoyé (mêmes noms que PlaParser) :
 *   name, type ('intervenant'), detail (= profession), grille
 *   profession, adresse (null), fichier, avertissements [{ ligne, message }]
 *   semaine : « AAAA-MM-JJ », lundi de la semaine importée (ajouté par ce module)
 * Chaque case occupée est un objet { nom, adresse, texte } (adresse = objet
 * adresse de PlaParser, ou null si LOCATION n'est pas une adresse conforme).
 *
 * @param {string} contenu  texte du fichier .ics
 * @param {object} [options] { semaine, nom, profession, nomFichier }
 * @throws {IcsErreur} si le contenu ne respecte pas la norme iCalendar
 */
function analyserContenuIcs(contenu, options) {
    const opts = options || {};
    const fichier = opts.nomFichier || null;
    const refuser = function (detail) {
        throw new IcsErreur(detail, fichier);
    };
    const avertissements = [];
    const avertir = function (message) {
        // Pas de numéro de ligne fiable avec ical.js : l'événement est cité dans le message.
        avertissements.push({ ligne: null, message: message });
    };

    const calendrier = lireCalendrier(contenu, refuser);

    // Fuseaux horaires définis dans le fichier (VTIMEZONE) : enregistrés pour ical.js.
    calendrier.getAllSubcomponents('vtimezone').forEach(function (vtimezone) {
        try {
            ICAL.TimezoneService.register(vtimezone);
        } catch (e) {
            refuser('fuseau horaire (VTIMEZONE) invalide : ' + e.message);
        }
    });

    // Contrôle des VEVENT, puis rattachement des exceptions (RECURRENCE-ID) à leur série.
    const vevents = calendrier.getAllSubcomponents('vevent');
    const designations = new Map();
    vevents.forEach(function (vevent, index) {
        designations.set(vevent, verifierEvenement(vevent, index + 1, refuser));
    });
    const series = new Map();
    const evenements = [];
    vevents.forEach(function (vevent) {
        if (!vevent.hasProperty('recurrence-id')) {
            const evenement = new ICAL.Event(vevent);
            evenement.designation = designations.get(vevent);
            evenements.push(evenement);
            series.set(evenement.uid, evenement);
        }
    });
    vevents.forEach(function (vevent) {
        if (vevent.hasProperty('recurrence-id')) {
            const exception = new ICAL.Event(vevent);
            const serie = series.get(exception.uid);
            if (serie) {
                serie.relateException(exception);
            } else {
                // Exception sans sa série : traitée comme un événement simple.
                exception.designation = designations.get(vevent);
                evenements.push(exception);
            }
        }
    });

    // Semaine importée.
    let lundi;
    if (opts.semaine) {
        lundi = lireSemaine(opts.semaine);
    } else {
        lundi = semaineDuPremierEvenement(evenements);
        if (lundi === null) {
            lundi = lundiCourant();
            avertir('aucun événement daté : semaine en cours retenue (' + dateVersTexte(lundi) + ')');
        }
    }

    // En-tête du planning : option, sinon nom de l'agenda, sinon nom du fichier.
    // Profession : option, sinon X-PLANINFO-PROFESSION (écrit par notre export),
    // sinon « Professionnel libéral ».
    const nomAgenda = calendrier.getFirstPropertyValue('x-wr-calname');
    const professionAgenda = calendrier.getFirstPropertyValue(PROP_PROFESSION);
    const nomParDefaut = fichier ? path.basename(fichier, path.extname(fichier)) : 'Agenda importé';
    const nom = nettoyerTexte(opts.nom || nomAgenda || nomParDefaut).texte;
    const profession = nettoyerTexte(opts.profession || professionAgenda || 'Professionnel libéral').texte;

    const planning = new Planning(nom, 'intervenant', profession);
    planning.profession = profession;
    planning.adresse = null;
    planning.fichier = fichier;
    planning.avertissements = avertissements;
    planning.semaine = dateVersTexte(lundi);

    evenements.forEach(function (evenement) {
        placerEvenement(planning, evenement, lundi, avertir);
    });
    return planning;
}

/** Place toutes les occurrences d'un événement dans la grille du planning. */
function placerEvenement(planning, evenement, lundi, avertir) {
    const designation = evenement.designation;
    const dansLaSemaine = function (debut, fin) {
        return fin > 0 && debut < MINUTES_PAR_SEMAINE;
    };

    if (evenement.startDate.isDate) {
        const jour = minutesDepuisLundi(evenement.startDate, lundi);
        if (dansLaSemaine(jour, jour + MINUTES_PAR_JOUR)) {
            avertir(designation + ' : événement « journée entière » ignoré (pas d\'horaire)');
        }
        return;
    }

    // Seules les occurrences qui touchent la semaine comptent (pas d'avertissement sinon).
    const occurrences = occurrencesDansSemaine(evenement, lundi).filter(function (occurrence) {
        const debut = minutesDepuisLundi(occurrence.debut, lundi);
        const fin = minutesDepuisLundi(occurrence.fin, lundi);
        // Durée nulle : gardée si elle commence dans la semaine, pour être signalée.
        return fin > debut ? dansLaSemaine(debut, fin) : (debut >= 0 && debut < MINUTES_PAR_SEMAINE);
    });
    if (occurrences.length === 0) {
        return;
    }

    // Contenu de la case : « SUMMARY (LOCATION) ».
    const titre = nettoyerTexte(evenement.summary);
    if (titre.texte === '') {
        avertir(designation + ' : pas de titre (SUMMARY), événement ignoré');
        return;
    }
    if (titre.modifie) {
        avertir(designation + ' : « ; » ou parenthèses du titre remplacés pour respecter le format .pla');
    }
    const lieu = nettoyerTexte(evenement.location);
    if (lieu.modifie) {
        avertir(designation + ' : « ; » ou parenthèses du lieu remplacés pour respecter le format .pla');
    }
    const adresse = lieu.texte === '' ? null : PlaParser.analyserAdresse(lieu.texte);
    if (lieu.texte === '') {
        avertir(designation + ' : pas de lieu (LOCATION), adresse inconnue');
    } else if (adresse === null) {
        avertir(designation + ' : le lieu « ' + lieu.texte + ' » n\'est pas une adresse conforme au format .pla ' +
            '(numéro [bis], rue <nom>, <code postal> <ville>) : accepté tel quel');
    }
    const texteCase = titre.texte + ' (' + (lieu.texte || 'adresse inconnue') + ')';

    occurrences.forEach(function (occurrence) {
        const debut = minutesDepuisLundi(occurrence.debut, lundi);
        const fin = minutesDepuisLundi(occurrence.fin, lundi);
        const quand = designation + ' (' + positionMinutes(debut) + ')';

        if (fin <= debut) {
            avertir(quand + ' : durée nulle, événement ignoré');
            return;
        }
        if (debut < 0 || fin > MINUTES_PAR_SEMAINE) {
            avertir(quand + ' : événement coupé aux limites de la semaine (lundi 00:00 – dimanche 24:00)');
        }
        if (debut % MINUTES_PAR_CRENEAU !== 0 || fin % MINUTES_PAR_CRENEAU !== 0) {
            avertir(quand + ' : horaires arrondis aux créneaux de 30 min (tout créneau touché est occupé)');
        }

        // Créneaux touchés, entre lundi 00:00 et dimanche 23:30.
        const premier = Math.floor(Math.max(debut, 0) / MINUTES_PAR_CRENEAU);
        const dernier = Math.ceil(Math.min(fin, MINUTES_PAR_SEMAINE) / MINUTES_PAR_CRENEAU) - 1;
        for (let indice = premier; indice <= dernier; indice++) {
            const jour = Math.floor(indice / NB_CRENEAUX);
            const creneau = indice % NB_CRENEAUX;
            const occupant = planning.getCreneau(jour, creneau);
            if (occupant !== null) {
                avertir(quand + ' : créneau ' + position(jour, creneau) + ' déjà occupé par « ' +
                    occupant + ' », événement non placé sur ce créneau');
                continue;
            }
            planning.definirCreneau(jour, creneau, creerCaseIntervenant(titre.texte, adresse, texteCase));
        }
    });
}

/**
 * Lit un fichier .ics sur le disque et renvoie le Planning correspondant.
 * @param {string} chemin   chemin du fichier
 * @param {object} [options] { semaine, nom, profession }
 * @throws {IcsErreur} mauvaise extension, fichier illisible ou non conforme
 */
function lireFichierIcs(chemin, options) {
    const nomFichier = path.basename(String(chemin));
    if (path.extname(nomFichier).toLowerCase() !== '.ics') {
        throw new IcsErreur('extension invalide : seuls les fichiers « .ics » (iCalendar) peuvent être importés',
            nomFichier);
    }
    let contenu;
    try {
        contenu = fs.readFileSync(chemin, 'utf8');
    } catch (e) {
        const raison = e.code === 'ENOENT' ? 'fichier introuvable' : 'lecture impossible (' + e.code + ')';
        throw new IcsErreur(raison + ' : ' + chemin, nomFichier);
    }
    return analyserContenuIcs(contenu, Object.assign({}, options, { nomFichier: nomFichier }));
}

// ---------------------------------------------------------------------------
// SPEC 5 : export d'un planning en .ics
// ---------------------------------------------------------------------------

/** Texte réduit à [a-z0-9-] (sert à construire les UID). */
function identifiant(texte) {
    return String(texte).normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'planning';
}

/** Heure de Paris : lundi de la semaine + nombre de minutes. */
function heureParis(lundi, minutes) {
    const temps = new ICAL.Time({
        year: lundi.annee, month: lundi.mois, day: lundi.jour,
        hour: 0, minute: 0, second: 0, isDate: false
    }, FUSEAU_PARIS);
    temps.addDuration(ICAL.Duration.fromSeconds(minutes * 60));
    return temps;
}

/** Ajoute une propriété date-heure avec son paramètre TZID=Europe/Paris. */
function ajouterHeureParis(vevent, nom, temps) {
    const propriete = new ICAL.Property(nom);
    propriete.setValue(temps);
    propriete.setParameter('tzid', TZID_PARIS);
    vevent.addProperty(propriete);
}

/**
 * Regroupe les créneaux consécutifs identiques d'un même jour.
 * Renvoie [{ jour, debut, fin, contenu }] (debut / fin en index de créneau, fin exclue).
 */
function regrouperCreneaux(planning) {
    const blocs = [];
    for (let jour = 0; jour < NB_JOURS; jour++) {
        let bloc = null;
        for (let creneau = 0; creneau < NB_CRENEAUX; creneau++) {
            const contenu = planning.getCreneau(jour, creneau);
            if (bloc !== null && contenu !== null && String(contenu) === String(bloc.contenu)) {
                bloc.fin = creneau + 1;
                continue;
            }
            if (bloc !== null) {
                blocs.push(bloc);
            }
            bloc = contenu === null ? null : { jour: jour, debut: creneau, fin: creneau + 1, contenu: contenu };
        }
        if (bloc !== null) {
            blocs.push(bloc);
        }
    }
    return blocs;
}

/**
 * Génère le texte iCalendar d'un planning (intervenant ou domicile).
 * @param {Planning} planning   planning rempli (ex. renvoyé par PlaParser)
 * @param {object} [options]    { semaine: 'AAAA-MM-JJ' (lundi), maintenant: Date (DTSTAMP) }
 * @returns {{ contenu: string, nbEvenements: number, semaine: string }}
 * @throws {IcsErreur} planning absent ou semaine invalide
 */
function genererIcs(planning, options) {
    const opts = options || {};
    if (!planning || !Array.isArray(planning.grille) || typeof planning.getCreneau !== 'function') {
        throw new IcsErreur('aucun planning valide à exporter', null);
    }
    const lundi = opts.semaine ? lireSemaine(opts.semaine) : lundiCourant(opts.maintenant);
    const horodatage = ICAL.Time.fromJSDate(opts.maintenant || new Date(), true);
    const estDomicile = planning.type === 'domicile';
    const prefixeUid = dateVersTexte(lundi).replace(/-/g, '') + '-' + identifiant(planning.name);

    const calendrier = new ICAL.Component(['vcalendar', [], []]);
    calendrier.addPropertyWithValue('prodid', PRODID);
    calendrier.addPropertyWithValue('version', '2.0');
    calendrier.addPropertyWithValue('calscale', 'GREGORIAN');
    calendrier.addPropertyWithValue('method', 'PUBLISH');
    calendrier.addPropertyWithValue('x-wr-calname', planning.name);
    if (!estDomicile && planning.detail) {
        calendrier.addPropertyWithValue(PROP_PROFESSION, planning.detail);
    }
    calendrier.addPropertyWithValue('x-wr-timezone', TZID_PARIS);
    calendrier.addSubcomponent(composantFuseauParis());

    const blocs = regrouperCreneaux(planning);
    blocs.forEach(function (bloc) {
        const vevent = new ICAL.Component('vevent');
        const heure = Planning.creneauToHeure(bloc.debut).replace(':', '');
        vevent.addPropertyWithValue('uid', prefixeUid + '-' + PlaParser.JOURS[bloc.jour] + '-' + heure + '@' + DOMAINE_UID);
        vevent.addPropertyWithValue('dtstamp', horodatage);
        ajouterHeureParis(vevent, 'dtstart', heureParis(lundi, bloc.jour * MINUTES_PAR_JOUR + bloc.debut * MINUTES_PAR_CRENEAU));
        ajouterHeureParis(vevent, 'dtend', heureParis(lundi, bloc.jour * MINUTES_PAR_JOUR + bloc.fin * MINUTES_PAR_CRENEAU));

        if (estDomicile) {
            // Case domicile « Profession (Nom) » : l'intervention a lieu au domicile.
            vevent.addPropertyWithValue('summary', String(bloc.contenu));
            if (planning.detail) {
                vevent.addPropertyWithValue('location', planning.detail);
            }
            vevent.addPropertyWithValue('description', 'Intervention au domicile de ' + planning.name);
        } else {
            // Case intervenant « Nom (Adresse) » : le bénéficiaire et son adresse.
            const morceaux = decouperCase(bloc.contenu);
            vevent.addPropertyWithValue('summary', morceaux.titre);
            if (morceaux.lieu) {
                vevent.addPropertyWithValue('location', morceaux.lieu);
            }
            vevent.addPropertyWithValue('description', (planning.detail ? planning.detail + ' — ' : '') + planning.name);
        }
        calendrier.addSubcomponent(vevent);
    });

    return {
        contenu: calendrier.toString() + '\r\n',
        nbEvenements: blocs.length,
        semaine: dateVersTexte(lundi)
    };
}

/**
 * SPEC 5 : lit un planning .pla (PlaParser, Personne 1) et l'écrit au format .ics.
 * @param {string} cheminPla    fichier .pla source
 * @param {string} cheminSortie fichier .ics à créer
 * @param {object} [options]    { semaine, maintenant }
 * @returns {{ planning, nbEvenements, semaine, sortie }}
 * @throws {PlaParser.PlaErreur} si le .pla source est invalide
 * @throws {IcsErreur} sortie non .ics, semaine invalide ou écriture impossible
 */
function exporterPlaVersIcs(cheminPla, cheminSortie, options) {
    const nomSortie = path.basename(String(cheminSortie));
    if (path.extname(nomSortie).toLowerCase() !== '.ics') {
        throw new IcsErreur('le fichier de sortie doit avoir l\'extension « .ics »', nomSortie);
    }
    // Vérifié avant la lecture du .pla : erreur de saisie signalée au plus tôt.
    if (options && options.semaine) {
        lireSemaine(options.semaine);
    }
    const planning = PlaParser.lireFichier(cheminPla);
    const resultat = genererIcs(planning, options);
    try {
        fs.writeFileSync(cheminSortie, resultat.contenu, 'utf8');
    } catch (e) {
        throw new IcsErreur('écriture impossible (' + e.code + ') : ' + cheminSortie, nomSortie);
    }
    return {
        planning: planning,
        nbEvenements: resultat.nbEvenements,
        semaine: resultat.semaine,
        sortie: cheminSortie
    };
}

module.exports = {
    IcsErreur: IcsErreur,
    lireFichierIcs: lireFichierIcs,
    analyserContenuIcs: analyserContenuIcs,
    genererIcs: genererIcs,
    exporterPlaVersIcs: exporterPlaVersIcs,
    lireSemaine: lireSemaine,
    TZID_PARIS: TZID_PARIS
};
