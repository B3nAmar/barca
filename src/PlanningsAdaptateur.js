/*
 * PlanningsAdaptateur.js — Personne 3 — lien avec le code des autres membres
 *
 * SEUL fichier de la Personne 3 qui dépend des parseurs et de la structure Planning :
 *   - PlaParser.lireFichier(chemin)                    (Personne 1, SPEC1)
 *   - IcsService.lireFichierIcs(chemin, { semaine })   (Personne 2, SPEC2)
 *   - IcsService.lireSemaine(texte)                    validation de --semaine
 * Les deux parseurs renvoient un objet Planning (src/Planning.js) :
 *   { name, type: 'intervenant' | 'domicile', detail, profession, adresse,
 *     fichier, avertissements, semaine (ics seulement), grille[jour 0..6][créneau 0..47] }
 *   - case d'un planning intervenant : { nom (bénéficiaire), adresse (objet { texte, … } ou null) }
 *   - case d'un planning domicile    : { profession, nom (intervenant) }
 *   - case libre : null
 * Si cette structure change, seul ce fichier est à adapter.
 *
 * Semaine : un .pla n'est pas daté (lundi … dimanche), un .ics l'est. Tous les .pla
 * chargés sont considérés comme décrivant la même semaine que les .ics. Les .ics
 * doivent tous porter sur la même semaine : sinon il faut la fixer avec --semaine.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const PlaParser = require('./PlaParser');
const IcsService = require('./IcsService');

/** Extensions lues dans un dossier. */
const EXTENSIONS = ['.pla', '.ics'];

/**
 * Erreur levée quand les plannings ne peuvent pas être chargés.
 * - code    : 'AUCUN_PLANNING' | 'FICHIERS_REFUSES' | 'SEMAINE_INVALIDE' | 'SEMAINES_DIFFERENTES'
 * - details : [{ fichier, message }] (fichiers refusés), vide sinon
 */
class ChargementErreur extends Error {
    constructor(code, message, details) {
        super(message);
        this.name = 'ChargementErreur';
        this.code = code;
        this.details = details || [];
    }
}

/**
 * Remplace chaque dossier par les fichiers .pla / .ics qu'il contient (sans
 * descendre dans les sous-dossiers). Les chemins en double sont retirés.
 * @returns {{fichiers: string[], erreurs: Array<{fichier: string, message: string}>}}
 */
function listerFichiers(chemins) {
    const fichiers = [];
    const erreurs = [];
    const dejaVus = new Set();
    const ajouter = function (fichier) {
        const absolu = path.resolve(fichier);
        if (!dejaVus.has(absolu)) {
            dejaVus.add(absolu);
            fichiers.push(fichier);
        }
    };
    chemins.forEach(function (chemin) {
        let infos;
        try {
            infos = fs.statSync(chemin);
        } catch (e) {
            erreurs.push({ fichier: chemin, message: 'fichier ou dossier introuvable' });
            return;
        }
        if (!infos.isDirectory()) {
            ajouter(chemin);
            return;
        }
        fs.readdirSync(chemin).filter(function (nom) {
            return EXTENSIONS.indexOf(path.extname(nom).toLowerCase()) !== -1;
        }).sort().forEach(function (nom) {
            ajouter(path.join(chemin, nom));
        });
    });
    return { fichiers: fichiers, erreurs: erreurs };
}

/**
 * Lit un fichier avec le parseur qui correspond à son extension.
 * @throws {PlaParser.PlaErreur|IcsService.IcsErreur|ChargementErreur}
 */
function lirePlanning(chemin, semaine) {
    const extension = path.extname(chemin).toLowerCase();
    if (extension === '.pla') {
        return PlaParser.lireFichier(chemin);
    }
    if (extension === '.ics') {
        return IcsService.lireFichierIcs(chemin, { semaine: semaine });
    }
    throw new ChargementErreur('FICHIERS_REFUSES',
        'extension non prise en charge « ' + extension + ' » (attendu : .pla ou .ics)');
}

/**
 * Charge tous les plannings désignés par des fichiers et/ou des dossiers.
 * Tout fichier refusé arrête l'analyse : une détection sur des données
 * incomplètes pourrait passer à côté d'un conflit.
 *
 * @param {string[]} chemins fichiers .pla / .ics ou dossiers
 * @param {{semaine?: string}} [options] semaine : lundi « AAAA-MM-JJ » utilisé pour les .ics
 * @returns {{plannings: Planning[], semaine: ?string, avertissements: Array<{fichier: string, message: string}>}}
 * @throws {ChargementErreur}
 */
function chargerPlannings(chemins, options) {
    const opts = options || {};
    if (opts.semaine !== undefined && opts.semaine !== null) {
        try {
            IcsService.lireSemaine(opts.semaine);
        } catch (e) {
            throw new ChargementErreur('SEMAINE_INVALIDE', e.message);
        }
    }

    const liste = listerFichiers((chemins || []).map(String));
    const erreurs = liste.erreurs.slice();
    const plannings = [];
    liste.fichiers.forEach(function (fichier) {
        try {
            plannings.push(lirePlanning(fichier, opts.semaine));
        } catch (e) {
            if (!(e instanceof PlaParser.PlaErreur || e instanceof IcsService.IcsErreur ||
                e instanceof ChargementErreur)) {
                throw e;
            }
            erreurs.push({ fichier: fichier, message: e.message });
        }
    });

    if (erreurs.length > 0) {
        throw new ChargementErreur('FICHIERS_REFUSES',
            erreurs.length + ' fichier(s) refusé(s), analyse impossible (corrigez-les ou retirez-les de la liste) :\n' +
            erreurs.map(function (e) { return '  - ' + e.fichier + ' : ' + e.message; }).join('\n'),
            erreurs);
    }
    if (plannings.length === 0) {
        throw new ChargementErreur('AUCUN_PLANNING',
            'Aucun planning chargé : importez au moins un fichier .pla ou .ics ' +
            '(ex. : conflits data/normal, ou conflits data/normal/01_Gross_Claire.pla data/ics/durand_normal.ics).');
    }

    const semaines = plannings.map(function (p) { return p.semaine; }).filter(function (s, index, toutes) {
        return s && toutes.indexOf(s) === index;
    });
    if (semaines.length > 1) {
        throw new ChargementErreur('SEMAINES_DIFFERENTES',
            'les fichiers .ics ne portent pas sur la même semaine (' + semaines.join(', ') +
            ') : précisez la semaine à analyser avec --semaine AAAA-MM-JJ (un lundi).');
    }

    const avertissements = [];
    plannings.forEach(function (p) {
        (p.avertissements || []).forEach(function (a) {
            avertissements.push({ fichier: p.fichier, message: (a.ligne ? 'ligne ' + a.ligne + ' ' : '') + a.message });
        });
    });

    return {
        plannings: plannings,
        semaine: opts.semaine || semaines[0] || null,
        avertissements: avertissements
    };
}

/** Texte d'une adresse (objet de PlaParser, texte simple ou null). */
function texteAdresse(adresse) {
    if (adresse === null || adresse === undefined) {
        return null;
    }
    return typeof adresse === 'object' && adresse.texte ? adresse.texte : String(adresse);
}

/**
 * Lit une case de grille. Accepte les objets des parseurs et, par robustesse,
 * un simple texte « Avant (Entre parenthèses) ».
 * @returns {{avant: string, entre: ?string, adresse: ?string}}
 */
function lireCase(contenu, typePlanning) {
    if (contenu && typeof contenu === 'object') {
        return typePlanning === 'domicile'
            ? { avant: contenu.profession, entre: contenu.nom, adresse: null }
            : { avant: contenu.nom, entre: null, adresse: texteAdresse(contenu.adresse) };
    }
    const morceaux = /^(.*?)\s*\((.*)\)$/.exec(String(contenu));
    const avant = morceaux ? morceaux[1].trim() : String(contenu).trim();
    const entre = morceaux ? morceaux[2].trim() : null;
    return typePlanning === 'domicile'
        ? { avant: avant, entre: entre, adresse: null }
        : { avant: avant, entre: null, adresse: entre };
}

/**
 * Convertit des Planning (parseurs .pla / .ics) en liste plate d'Interventions.
 * @param {Planning[]} plannings
 * @returns {Intervention[]} une entrée par case occupée (non dédupliquée)
 */
function planningsVersInterventions(plannings) {
    const interventions = [];
    plannings.forEach(function (planning) {
        const estDomicile = planning.type === 'domicile';
        planning.grille.forEach(function (colonne, indexJour) {
            colonne.forEach(function (contenu, creneau) {
                if (contenu === null || contenu === undefined) {
                    return;
                }
                const lu = lireCase(contenu, planning.type);
                interventions.push(estDomicile ? {
                    jour: PlaParser.JOURS[indexJour],
                    creneau: creneau,
                    intervenant: lu.entre || '',
                    profession: lu.avant || null,
                    domicile: planning.name,
                    adresse: texteAdresse(planning.adresse),
                    source: planning.fichier || null
                } : {
                    jour: PlaParser.JOURS[indexJour],
                    creneau: creneau,
                    intervenant: planning.name,
                    profession: planning.profession || planning.detail || null,
                    domicile: lu.avant || '',
                    adresse: lu.adresse,
                    source: planning.fichier || null
                });
            });
        });
    });
    return interventions;
}

/**
 * Domiciles dont le planning est chargé (même vide).
 * @param {Planning[]} plannings
 * @returns {Array<{nom: string, adresse: ?string}>}
 */
function domicilesDesPlannings(plannings) {
    return plannings.filter(function (p) { return p.type === 'domicile'; }).map(function (p) {
        return { nom: p.name, adresse: texteAdresse(p.adresse) };
    });
}

module.exports = {
    ChargementErreur: ChargementErreur,
    chargerPlannings: chargerPlannings,
    planningsVersInterventions: planningsVersInterventions,
    domicilesDesPlannings: domicilesDesPlannings
};
