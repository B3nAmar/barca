/*
 * AnalyseCommandes.js — Personne 3 — logique des commandes CLI « conflits » et « stats »
 *
 * caporalCli.js se contente d'appeler ces fonctions et d'afficher le résultat :
 * la logique des commandes se teste ainsi sans lancer la CLI.
 * Chaque fonction renvoie { code, sortie, erreur } :
 *   - code   : code de sortie du programme (0 = succès, 1 = erreur)
 *   - sortie : texte à afficher (ou JSON), null en cas d'erreur
 *   - erreur : message d'erreur, null en cas de succès
 */

'use strict';

const PlanningsAdaptateur = require('./PlanningsAdaptateur');
const ConflitsService = require('./ConflitsService');
const StatsService = require('./StatsService');

/** Résultat d'erreur pour les erreurs attendues ; les autres sont relancées. */
function echec(e) {
    if (e instanceof PlanningsAdaptateur.ChargementErreur ||
        e instanceof StatsService.DomicileInconnuErreur ||
        e instanceof TypeError) {
        return { code: 1, sortie: null, erreur: e.message };
    }
    throw e;
}

/** Lignes d'en-tête communes : fichiers analysés, semaine, avertissements. */
function enTete(charge) {
    const lignes = [
        'Plannings analysés : ' + charge.plannings.length +
        ' — semaine ' + (charge.semaine ? 'du ' + charge.semaine + ' (lundi)' : 'non datée (fichiers .pla uniquement)')
    ];
    if (charge.avertissements.length > 0) {
        lignes.push('Avertissements à la lecture : ' + charge.avertissements.length +
            ' (détail avec import-pla / import-ics)');
    }
    return lignes.join('\n');
}

/** Description courte des fichiers chargés, pour la sortie JSON. */
function resumePlannings(plannings) {
    return plannings.map(function (p) {
        return { fichier: p.fichier, type: p.type, nom: p.name };
    });
}

/**
 * Commande « conflits ».
 * @param {string[]} chemins fichiers .pla / .ics ou dossiers
 * @param {{type?: string, semaine?: string, json?: boolean}} [options]
 * @returns {{code: number, sortie: ?string, erreur: ?string}}
 */
function executerConflits(chemins, options) {
    const opts = options || {};
    try {
        const charge = PlanningsAdaptateur.chargerPlannings(chemins, { semaine: opts.semaine });
        const interventions = PlanningsAdaptateur.planningsVersInterventions(charge.plannings);
        const conflits = ConflitsService.detecterConflits(interventions, opts.type || 'tous');

        if (opts.json) {
            return {
                code: 0,
                erreur: null,
                sortie: JSON.stringify({
                    semaine: charge.semaine,
                    plannings: resumePlannings(charge.plannings),
                    conflits: conflits,
                    avertissements: charge.avertissements
                }, null, 2)
            };
        }
        return {
            code: 0,
            erreur: null,
            sortie: enTete(charge) + '\n\n' + ConflitsService.formaterConflits(conflits)
        };
    } catch (e) {
        return echec(e);
    }
}

/**
 * Commande « stats ».
 * @param {string[]} chemins fichiers .pla / .ics ou dossiers
 * @param {{domicile: string, semaine?: string, json?: boolean}} options
 * @returns {{code: number, sortie: ?string, erreur: ?string}}
 */
function executerStats(chemins, options) {
    const opts = options || {};
    try {
        const charge = PlanningsAdaptateur.chargerPlannings(chemins, { semaine: opts.semaine });
        const stats = StatsService.calculerStatsDomicile(
            PlanningsAdaptateur.planningsVersInterventions(charge.plannings),
            opts.domicile,
            PlanningsAdaptateur.domicilesDesPlannings(charge.plannings)
        );

        if (opts.json) {
            return {
                code: 0,
                erreur: null,
                sortie: JSON.stringify({
                    semaine: charge.semaine,
                    plannings: resumePlannings(charge.plannings),
                    statistiques: stats,
                    avertissements: charge.avertissements
                }, null, 2)
            };
        }
        return {
            code: 0,
            erreur: null,
            sortie: enTete(charge) + '\n\n' + StatsService.formaterStats(stats)
        };
    } catch (e) {
        return echec(e);
    }
}

module.exports = {
    executerConflits: executerConflits,
    executerStats: executerStats
};
