/*
 * StatsService.js — Personne 3 — statistiques d'un domicile (introduction du CDC)
 *
 * « Le chef de secteur doit avoir une vue d'ensemble […] : le nombre d'interventions
 * par semaine et le nombre d'intervenants chaque jour pour un domicile par semaine. »
 *
 * Fonctions pures : elles prennent un tableau d'Interventions (voir Interventions.js).
 *
 * Définitions retenues
 *   - Une « intervention » = une visite : créneaux consécutifs d'un même intervenant,
 *     le même jour, dans le domicile. Ménage 10h00–12h00 = 1 intervention (4 créneaux).
 *   - « Intervenants par jour » = nombre d'intervenants DISTINCTS venus ce jour-là.
 *   - Les doublons intervenant/domicile sont dédupliqués avant le comptage.
 */

'use strict';

const Interventions = require('./Interventions');

/**
 * Erreur levée quand le domicile demandé n'apparaît dans aucun planning chargé.
 * - domicile : nom demandé
 * - connus   : noms des domiciles présents dans les plannings
 */
class DomicileInconnuErreur extends Error {
    constructor(domicile, connus) {
        super('domicile inconnu « ' + domicile + ' » : il n\'apparaît dans aucun planning chargé' +
            (connus.length > 0 ? ' (domiciles connus : ' + connus.join(', ') + ')' : ''));
        this.name = 'DomicileInconnuErreur';
        this.domicile = domicile;
        this.connus = connus;
    }
}

/**
 * Statistiques hebdomadaires d'un domicile.
 * @typedef {Object} StatsDomicile
 * @property {string} domicile
 * @property {?string} adresse
 * @property {number} nbInterventions          visites dans la semaine
 * @property {number} nbCreneaux               créneaux de 30 min occupés
 * @property {number} dureeMinutes
 * @property {number} nbIntervenantsSemaine    intervenants distincts sur la semaine
 * @property {Array<{jour: string, nbIntervenants: number, intervenants: string[], nbInterventions: number}>} parJour
 *           7 entrées, du lundi au dimanche
 * @property {Array<{jour: string, debut: number, fin: number, plage: string, intervenant: string, profession: ?string}>} interventions
 *           visites, triées par jour puis heure
 */

/**
 * Calcule les statistiques d'un domicile pour la semaine.
 * @param {Intervention[]} interventions
 * @param {string} nomDomicile  comparé sans tenir compte de la casse, des points et des espaces
 * @param {Array<{nom: string, adresse: ?string}>} [domicilesConnus]
 *        domiciles dont le planning est chargé ; permet de reconnaître un domicile
 *        qui n'a aucune intervention (ses statistiques valent alors 0)
 * @returns {StatsDomicile}
 * @throws {DomicileInconnuErreur} si le domicile n'apparaît nulle part
 * @throws {TypeError} si les données sont mal formées
 */
function calculerStatsDomicile(interventions, nomDomicile, domicilesConnus) {
    const cle = Interventions.normaliserNom(nomDomicile === undefined || nomDomicile === null ? '' : nomDomicile);
    if (cle === '') {
        throw new TypeError('nom du domicile manquant');
    }
    const uniques = Interventions.dedupliquer(interventions);

    // Domiciles connus : plannings domicile chargés + domiciles cités dans les interventions.
    const connus = new Map();
    const retenir = function (nom, adresse) {
        const cleDomicile = Interventions.normaliserNom(nom);
        if (!connus.has(cleDomicile)) {
            connus.set(cleDomicile, { nom: String(nom).trim(), adresse: adresse || null });
        } else if (!connus.get(cleDomicile).adresse && adresse) {
            connus.get(cleDomicile).adresse = adresse;
        }
    };
    (domicilesConnus || []).forEach(function (d) { retenir(d.nom, d.adresse); });
    uniques.forEach(function (i) { retenir(i.domicile, i.adresse); });

    if (!connus.has(cle)) {
        const noms = Array.from(connus.values()).map(function (d) { return d.nom; }).sort();
        throw new DomicileInconnuErreur(String(nomDomicile).trim(), noms);
    }
    const domicile = connus.get(cle);

    const chezLeDomicile = uniques.filter(function (i) {
        return Interventions.normaliserNom(i.domicile) === cle;
    });
    const visites = Interventions.regrouperConsecutifs(chezLeDomicile, function (i) {
        return Interventions.normaliserNom(i.intervenant);
    }).map(function (plage) {
        return {
            jour: plage.jour,
            debut: plage.debut,
            fin: plage.fin,
            plage: Interventions.formaterPlage(plage.jour, plage.debut, plage.fin),
            intervenant: plage.element.intervenant,
            profession: plage.element.profession
        };
    });

    const parJour = Interventions.JOURS.map(function (jour) {
        const noms = nomsDistincts(chezLeDomicile.filter(function (i) { return i.jour === jour; }));
        return {
            jour: jour,
            nbIntervenants: noms.length,
            intervenants: noms,
            nbInterventions: visites.filter(function (v) { return v.jour === jour; }).length
        };
    });

    return {
        domicile: domicile.nom,
        adresse: domicile.adresse,
        nbInterventions: visites.length,
        nbCreneaux: chezLeDomicile.length,
        dureeMinutes: chezLeDomicile.length * Interventions.MINUTES_PAR_CRENEAU,
        nbIntervenantsSemaine: nomsDistincts(chezLeDomicile).length,
        parJour: parJour,
        interventions: visites
    };
}

/** Noms d'intervenants distincts (premier libellé rencontré), triés. */
function nomsDistincts(interventions) {
    const parCle = new Map();
    interventions.forEach(function (i) {
        const cle = Interventions.normaliserNom(i.intervenant);
        if (!parCle.has(cle)) {
            parCle.set(cle, i.intervenant);
        }
    });
    return Array.from(parCle.keys()).sort().map(function (cle) { return parCle.get(cle); });
}

/**
 * Texte lisible (français, colonnes alignées) des statistiques d'un domicile.
 * @param {StatsDomicile} stats
 * @returns {string}
 */
function formaterStats(stats) {
    const lignes = [];
    lignes.push('Statistiques du domicile ' + stats.domicile + (stats.adresse ? ' — ' + stats.adresse : ''));
    lignes.push('  Interventions dans la semaine : ' + stats.nbInterventions +
        ' (' + stats.nbCreneaux + ' créneau(x) de 30 min, soit ' + Interventions.formaterDuree(stats.dureeMinutes) + ')');
    lignes.push('  Intervenants distincts sur la semaine : ' + stats.nbIntervenantsSemaine);
    lignes.push('');
    lignes.push('Intervenants par jour');
    lignes.push(Interventions.formaterTableau(
        ['Jour', 'Intervenants', 'Interventions', 'Qui'],
        stats.parJour.map(function (j) {
            return [j.jour, String(j.nbIntervenants), String(j.nbInterventions), j.intervenants.join(', ') || '-'];
        })
    ));
    lignes.push('');
    if (stats.interventions.length === 0) {
        lignes.push('Aucune intervention programmée dans ce domicile cette semaine.');
    } else {
        lignes.push('Détail des interventions');
        lignes.push(Interventions.formaterTableau(
            ['Jour', 'Horaire', 'Intervenant', 'Profession'],
            stats.interventions.map(function (v) {
                return [
                    v.jour,
                    Interventions.formaterHeure(v.debut) + '–' + Interventions.formaterHeure(v.fin + 1),
                    v.intervenant,
                    v.profession || '-'
                ];
            })
        ));
    }
    return lignes.join('\n');
}

module.exports = {
    DomicileInconnuErreur: DomicileInconnuErreur,
    calculerStatsDomicile: calculerStatsDomicile,
    formaterStats: formaterStats
};
