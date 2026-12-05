/*
 * Interventions.js — Personne 3 — modèle normalisé commun à SPEC3, SPEC4 et aux statistiques
 *
 * Les détections de conflits et les statistiques ne travaillent pas sur les objets
 * Planning des parseurs, mais sur une liste plate d'« interventions » (une par
 * créneau de 30 min occupé). C'est PlanningsAdaptateur.js qui fabrique cette liste.
 * Toutes les fonctions de ce module sont pures : pas de fichier, pas d'affichage.
 */

'use strict';

const PlaParser = require('./PlaParser');

/** Jours de la semaine, dans l'ordre des colonnes .pla (lundi = 0 … dimanche = 6). */
const JOURS = PlaParser.JOURS;

/** Nombre de créneaux de 30 min dans une journée (00h00 → 23h30). */
const NB_CRENEAUX = 48;

/** Durée d'un créneau, en minutes. */
const MINUTES_PAR_CRENEAU = 30;

/**
 * Une intervention = un intervenant présent dans un domicile pendant un créneau de 30 min.
 * @typedef {Object} Intervention
 * @property {string} jour         « lundi » … « dimanche »
 * @property {number} creneau      0 … 47 (0 = 00h00, 47 = 23h30)
 * @property {string} intervenant  ex. « Mme. Gross Claire »
 * @property {?string} profession  ex. « Infirmière » (null si inconnue)
 * @property {string} domicile     nom du bénéficiaire, ex. « M. Alberti Jean »
 * @property {?string} adresse     adresse du domicile (null si inconnue)
 * @property {?string} [source]    fichier d'origine (facultatif)
 */

/**
 * Clé de comparaison d'un nom de personne : casse, points et espaces ignorés.
 * « Mme. Gross Claire », « Mme Gross  Claire » et « mme gross claire » sont la même personne.
 * @param {string} nom
 * @returns {string}
 */
function normaliserNom(nom) {
    return String(nom).normalize('NFC').toLowerCase()
        .replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Index du jour (0 = lundi … 6 = dimanche), -1 si le jour est inconnu.
 * @param {string} jour
 * @returns {number}
 */
function indexJour(jour) {
    return JOURS.indexOf(jour);
}

/**
 * Heure de début d'un créneau, au format « 09h30 ». Le créneau 48 donne « 24h00 »
 * (sert de borne de fin pour le créneau 47).
 * @param {number} creneau 0 … 48
 * @returns {string}
 */
function formaterHeure(creneau) {
    const heures = Math.floor(creneau / 2);
    return (heures < 10 ? '0' : '') + heures + 'h' + (creneau % 2 === 0 ? '00' : '30');
}

/**
 * Plage horaire lisible d'une suite de créneaux consécutifs : « mardi 09h00–10h30 ».
 * @param {string} jour
 * @param {number} debut premier créneau occupé
 * @param {number} fin   dernier créneau occupé (inclus)
 * @returns {string}
 */
function formaterPlage(jour, debut, fin) {
    return jour + ' ' + formaterHeure(debut) + '–' + formaterHeure(fin + 1);
}

/**
 * Durée lisible d'un nombre de minutes : « 5h00 », « 0h30 ».
 * @param {number} minutes
 * @returns {string}
 */
function formaterDuree(minutes) {
    const reste = minutes % 60;
    return Math.floor(minutes / 60) + 'h' + (reste < 10 ? '0' : '') + reste;
}

/** Tri chronologique : jour, puis créneau (ou début de plage). */
function comparerPositions(a, b) {
    const ecartJour = indexJour(a.jour) - indexJour(b.jour);
    if (ecartJour !== 0) {
        return ecartJour;
    }
    const debutA = a.debut !== undefined ? a.debut : a.creneau;
    const debutB = b.debut !== undefined ? b.debut : b.creneau;
    return debutA - debutB;
}

/**
 * Vérifie qu'une intervention a la forme attendue.
 * @throws {TypeError} champ manquant ou hors bornes
 */
function verifierIntervention(intervention, position) {
    const designation = 'intervention n°' + (position + 1);
    if (!intervention || typeof intervention !== 'object') {
        throw new TypeError(designation + ' : un objet est attendu');
    }
    if (indexJour(intervention.jour) === -1) {
        throw new TypeError(designation + ' : jour invalide « ' + intervention.jour +
            ' » (attendu : ' + JOURS.join(', ') + ')');
    }
    const creneau = intervention.creneau;
    if (!Number.isInteger(creneau) || creneau < 0 || creneau >= NB_CRENEAUX) {
        throw new TypeError(designation + ' : créneau invalide « ' + creneau + ' » (attendu : 0 à 47)');
    }
    ['intervenant', 'domicile'].forEach(function (champ) {
        const valeur = intervention[champ];
        if (typeof valeur !== 'string' || normaliserNom(valeur) === '') {
            throw new TypeError(designation + ' : champ « ' + champ + ' » manquant');
        }
    });
}

/**
 * Supprime les doublons : un même rendez-vous lu à la fois dans le planning de
 * l'intervenant et dans celui du domicile ne compte qu'une fois (ce n'est PAS un conflit).
 * Deux interventions sont identiques si elles ont le même jour, le même créneau,
 * le même intervenant et le même domicile (noms comparés avec normaliserNom).
 * Les informations manquantes d'une copie (profession, adresse) sont complétées
 * par l'autre ; les fichiers d'origine sont réunis dans « sources ».
 *
 * @param {Intervention[]} interventions
 * @returns {Array<Intervention & {sources: string[]}>} triées par jour puis créneau
 * @throws {TypeError} si le paramètre n'est pas un tableau ou si une intervention est mal formée
 */
function dedupliquer(interventions) {
    if (!Array.isArray(interventions)) {
        throw new TypeError('un tableau d\'interventions est attendu');
    }
    const parCle = new Map();
    interventions.forEach(function (intervention, position) {
        verifierIntervention(intervention, position);
        const cle = [
            intervention.jour,
            intervention.creneau,
            normaliserNom(intervention.intervenant),
            normaliserNom(intervention.domicile)
        ].join('|');
        const source = intervention.source || null;
        const existante = parCle.get(cle);
        if (!existante) {
            parCle.set(cle, {
                jour: intervention.jour,
                creneau: intervention.creneau,
                intervenant: intervention.intervenant.trim(),
                profession: intervention.profession || null,
                domicile: intervention.domicile.trim(),
                adresse: intervention.adresse || null,
                sources: source ? [source] : []
            });
            return;
        }
        existante.profession = existante.profession || intervention.profession || null;
        existante.adresse = existante.adresse || intervention.adresse || null;
        if (source && existante.sources.indexOf(source) === -1) {
            existante.sources.push(source);
        }
    });
    return Array.from(parCle.values()).sort(comparerPositions);
}

/**
 * Regroupe en une seule plage les éléments de même signature placés sur des
 * créneaux consécutifs du même jour (ex. 09h00, 09h30, 10h00 → « 09h00–10h30 »).
 * Chaque élément doit avoir « jour » et « creneau » ; on suppose au plus un
 * élément par signature et par créneau.
 *
 * @param {Array<{jour: string, creneau: number}>} elements
 * @param {function(Object): string} signature  deux éléments fusionnables ont la même signature
 * @returns {Array<{element: Object, jour: string, debut: number, fin: number}>}
 *          « element » est le premier élément de la plage ; « fin » est inclus.
 *          Résultat trié par jour puis début.
 */
function regrouperConsecutifs(elements, signature) {
    const tries = elements.map(function (element) {
        return { element: element, signature: signature(element) };
    }).sort(function (a, b) {
        if (a.signature !== b.signature) {
            return a.signature < b.signature ? -1 : 1;
        }
        return comparerPositions(a.element, b.element);
    });

    const plages = [];
    let courante = null;
    tries.forEach(function (entree) {
        const element = entree.element;
        if (courante && courante.signature === entree.signature &&
            courante.jour === element.jour && courante.fin + 1 === element.creneau) {
            courante.fin = element.creneau;
            return;
        }
        courante = {
            signature: entree.signature,
            element: element,
            jour: element.jour,
            debut: element.creneau,
            fin: element.creneau
        };
        plages.push(courante);
    });

    return plages.map(function (plage) {
        return { element: plage.element, jour: plage.jour, debut: plage.debut, fin: plage.fin };
    }).sort(comparerPositions);
}

/**
 * Met en forme un tableau de texte aligné (colonnes complétées par des espaces).
 * @param {string[]} entetes
 * @param {string[][]} lignes
 * @param {string} [marge] texte placé en début de chaque ligne
 * @returns {string}
 */
function formaterTableau(entetes, lignes, marge) {
    const prefixe = marge === undefined ? '  ' : marge;
    const largeurs = entetes.map(function (entete, colonne) {
        return lignes.reduce(function (max, ligne) {
            return Math.max(max, String(ligne[colonne]).length);
        }, entete.length);
    });
    const formaterLigne = function (cellules) {
        return prefixe + cellules.map(function (cellule, colonne) {
            // La dernière colonne n'est pas complétée : pas d'espaces en fin de ligne.
            return colonne === cellules.length - 1 ? String(cellule) : String(cellule).padEnd(largeurs[colonne]);
        }).join('  ');
    };
    return [formaterLigne(entetes)].concat(lignes.map(formaterLigne)).join('\n');
}

module.exports = {
    JOURS: JOURS,
    NB_CRENEAUX: NB_CRENEAUX,
    MINUTES_PAR_CRENEAU: MINUTES_PAR_CRENEAU,
    normaliserNom: normaliserNom,
    indexJour: indexJour,
    formaterHeure: formaterHeure,
    formaterPlage: formaterPlage,
    formaterDuree: formaterDuree,
    comparerPositions: comparerPositions,
    dedupliquer: dedupliquer,
    regrouperConsecutifs: regrouperConsecutifs,
    formaterTableau: formaterTableau
};
