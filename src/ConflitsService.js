/*
 * ConflitsService.js — Personne 3 — SPEC3 (conflits entre intervenants)
 *                                    et SPEC4 (conflits entre domiciles)
 *
 * Fonctions pures : elles prennent un tableau d'Interventions (voir Interventions.js)
 * et renvoient la liste des conflits. Aucune lecture de fichier ici.
 *
 * ---------------------------------------------------------------------------
 * Interprétation retenue pour SPEC3 (la spécification est ambiguë)
 * ---------------------------------------------------------------------------
 * Le CDC dit : « quand deux intervenants ont été programmés au même créneau dans
 * le calendrier ». Pris au pied de la lettre, deux intervenants qui travaillent
 * en même temps chez deux bénéficiaires différents seraient « en conflit » : c'est
 * pourtant la situation normale d'une association de 300 bénéficiaires, le message
 * serait inutilisable. Le scénario principal de SPEC3 parle d'ailleurs « du
 * domicile impacté », au singulier.
 * Interprétation retenue : conflit entre intervenants = MÊME domicile + MÊME
 * créneau (jour et demi-heure) + intervenants DIFFÉRENTS.
 * Un planning domicile .pla ne peut contenir qu'un intervenant par case : ce
 * conflit apparaît donc en croisant plusieurs fichiers (plannings d'intervenants,
 * .ics d'un libéral, planning du domicile).
 *
 * SPEC4 : conflit entre domiciles = MÊME intervenant + MÊME créneau + domiciles DIFFÉRENTS.
 *
 * Règles communes
 *   - Un rendez-vous présent à la fois dans le planning de l'intervenant et dans
 *     celui du domicile est dédupliqué : ce n'est pas un conflit.
 *   - Les créneaux consécutifs d'un même conflit (mêmes personnes, même jour)
 *     forment UN seul conflit : « mardi 09h00–10h30 ».
 *   - Les noms sont comparés sans tenir compte de la casse, des points et des espaces.
 */

'use strict';

const Interventions = require('./Interventions');

/** Valeurs acceptées pour le type de conflits à rechercher. */
const TYPES = ['intervenants', 'domiciles', 'tous'];

/**
 * Conflit entre intervenants (SPEC3).
 * @typedef {Object} ConflitIntervenants
 * @property {'intervenants'} type
 * @property {string} jour
 * @property {number} debut   premier créneau en conflit
 * @property {number} fin     dernier créneau en conflit (inclus)
 * @property {string} plage   ex. « mardi 09h00–10h30 »
 * @property {string} domicile
 * @property {?string} adresse
 * @property {Array<{nom: string, profession: ?string}>} intervenants  au moins 2
 */

/**
 * Conflit entre domiciles (SPEC4).
 * @typedef {Object} ConflitDomiciles
 * @property {'domiciles'} type
 * @property {string} jour
 * @property {number} debut
 * @property {number} fin
 * @property {string} plage
 * @property {string} intervenant
 * @property {?string} profession
 * @property {Array<{nom: string, adresse: ?string}>} domiciles  au moins 2
 */

/** Regroupe les éléments par clé, en conservant l'ordre d'arrivée. */
function grouperPar(elements, cle) {
    const groupes = new Map();
    elements.forEach(function (element) {
        const valeur = cle(element);
        if (!groupes.has(valeur)) {
            groupes.set(valeur, []);
        }
        groupes.get(valeur).push(element);
    });
    return Array.from(groupes.values());
}

/** Première valeur non nulle d'un champ dans un groupe d'interventions. */
function premiereValeur(groupe, champ) {
    const trouvee = groupe.find(function (element) { return element[champ]; });
    return trouvee ? trouvee[champ] : null;
}

/** Trie des interventions selon le nom normalisé d'un de leurs champs. */
function trierSelon(groupe, champ) {
    return groupe.slice().sort(function (a, b) {
        const cleA = Interventions.normaliserNom(a[champ]);
        const cleB = Interventions.normaliserNom(b[champ]);
        return cleA < cleB ? -1 : (cleA > cleB ? 1 : 0);
    });
}

/** Tri final : chronologique, puis par nom (pour un ordre stable). */
function comparerConflits(a, b) {
    const ecart = Interventions.comparerPositions(a, b);
    if (ecart !== 0) {
        return ecart;
    }
    const nomA = Interventions.normaliserNom(a.domicile || a.intervenant);
    const nomB = Interventions.normaliserNom(b.domicile || b.intervenant);
    return nomA < nomB ? -1 : (nomA > nomB ? 1 : 0);
}

/**
 * SPEC3 — Détecte les conflits entre intervenants : plusieurs intervenants
 * différents dans le même domicile au même créneau.
 * @param {Intervention[]} interventions
 * @returns {ConflitIntervenants[]} triés par jour puis heure
 * @throws {TypeError} si les données sont mal formées
 */
function detecterConflitsIntervenants(interventions) {
    const uniques = Interventions.dedupliquer(interventions);
    const parCreneauEtDomicile = grouperPar(uniques, function (i) {
        return i.jour + '|' + i.creneau + '|' + Interventions.normaliserNom(i.domicile);
    });

    // Après déduplication, chaque intervenant n'apparaît qu'une fois par groupe.
    const conflitsParCreneau = parCreneauEtDomicile.filter(function (groupe) {
        return groupe.length >= 2;
    }).map(function (groupe) {
        return {
            jour: groupe[0].jour,
            creneau: groupe[0].creneau,
            domicile: groupe[0].domicile,
            adresse: premiereValeur(groupe, 'adresse'),
            intervenants: trierSelon(groupe, 'intervenant').map(function (i) {
                return { nom: i.intervenant, profession: i.profession };
            })
        };
    });

    return Interventions.regrouperConsecutifs(conflitsParCreneau, function (conflit) {
        return Interventions.normaliserNom(conflit.domicile) + '#' + conflit.intervenants.map(function (i) {
            return Interventions.normaliserNom(i.nom);
        }).join('|');
    }).map(function (plage) {
        return {
            type: 'intervenants',
            jour: plage.jour,
            debut: plage.debut,
            fin: plage.fin,
            plage: Interventions.formaterPlage(plage.jour, plage.debut, plage.fin),
            domicile: plage.element.domicile,
            adresse: plage.element.adresse,
            intervenants: plage.element.intervenants
        };
    }).sort(comparerConflits);
}

/**
 * SPEC4 — Détecte les conflits entre domiciles : un même intervenant
 * programmé dans plusieurs domiciles différents au même créneau.
 * @param {Intervention[]} interventions
 * @returns {ConflitDomiciles[]} triés par jour puis heure
 * @throws {TypeError} si les données sont mal formées
 */
function detecterConflitsDomiciles(interventions) {
    const uniques = Interventions.dedupliquer(interventions);
    const parCreneauEtIntervenant = grouperPar(uniques, function (i) {
        return i.jour + '|' + i.creneau + '|' + Interventions.normaliserNom(i.intervenant);
    });

    // Après déduplication, chaque domicile n'apparaît qu'une fois par groupe.
    const conflitsParCreneau = parCreneauEtIntervenant.filter(function (groupe) {
        return groupe.length >= 2;
    }).map(function (groupe) {
        return {
            jour: groupe[0].jour,
            creneau: groupe[0].creneau,
            intervenant: groupe[0].intervenant,
            profession: premiereValeur(groupe, 'profession'),
            domiciles: trierSelon(groupe, 'domicile').map(function (i) {
                return { nom: i.domicile, adresse: i.adresse };
            })
        };
    });

    return Interventions.regrouperConsecutifs(conflitsParCreneau, function (conflit) {
        return Interventions.normaliserNom(conflit.intervenant) + '#' + conflit.domiciles.map(function (d) {
            return Interventions.normaliserNom(d.nom);
        }).join('|');
    }).map(function (plage) {
        return {
            type: 'domiciles',
            jour: plage.jour,
            debut: plage.debut,
            fin: plage.fin,
            plage: Interventions.formaterPlage(plage.jour, plage.debut, plage.fin),
            intervenant: plage.element.intervenant,
            profession: plage.element.profession,
            domiciles: plage.element.domiciles
        };
    }).sort(comparerConflits);
}

/**
 * Détecte les conflits demandés.
 * @param {Intervention[]} interventions
 * @param {string} [type='tous'] « intervenants », « domiciles » ou « tous »
 * @returns {{intervenants: ?ConflitIntervenants[], domiciles: ?ConflitDomiciles[]}}
 *          une liste vaut null si ce type de conflit n'a pas été demandé
 * @throws {TypeError} type inconnu ou données mal formées
 */
function detecterConflits(interventions, type) {
    const choix = type === undefined ? 'tous' : type;
    if (TYPES.indexOf(choix) === -1) {
        throw new TypeError('type de conflits inconnu « ' + choix + ' » (attendu : ' + TYPES.join(', ') + ')');
    }
    return {
        intervenants: choix === 'domiciles' ? null : detecterConflitsIntervenants(interventions),
        domiciles: choix === 'intervenants' ? null : detecterConflitsDomiciles(interventions)
    };
}

/** « Nom (complément) », ou « Nom » seul si le complément est inconnu. */
function avecComplement(nom, complement) {
    return complement ? nom + ' (' + complement + ')' : nom;
}

/** Colonnes « jour » et « horaire » d'un conflit. */
function colonnesCreneau(conflit) {
    return [
        conflit.jour,
        Interventions.formaterHeure(conflit.debut) + '–' + Interventions.formaterHeure(conflit.fin + 1)
    ];
}

/** Section de texte d'une liste de conflits. */
function formaterSection(titre, conflits, entetes, colonnes) {
    if (conflits.length === 0) {
        return titre + ' : aucun conflit détecté.';
    }
    return titre + ' : ' + conflits.length + ' conflit(s)\n' +
        Interventions.formaterTableau(entetes, conflits.map(colonnes));
}

/**
 * Texte lisible (français, colonnes alignées) du résultat de detecterConflits.
 * @param {{intervenants: ?ConflitIntervenants[], domiciles: ?ConflitDomiciles[]}} resultat
 * @returns {string}
 */
function formaterConflits(resultat) {
    const listes = [resultat.intervenants, resultat.domiciles].filter(function (liste) {
        return liste !== null;
    });
    const total = listes.reduce(function (somme, liste) { return somme + liste.length; }, 0);
    if (total === 0) {
        const portee = resultat.intervenants === null ? 'entre domiciles'
            : (resultat.domiciles === null ? 'entre intervenants' : 'ni entre intervenants, ni entre domiciles');
        return 'Aucun conflit détecté (' + portee + ').';
    }

    const sections = [];
    if (resultat.intervenants !== null) {
        sections.push(formaterSection('Conflits entre intervenants (SPEC3)', resultat.intervenants,
            ['Jour', 'Horaire', 'Domicile impacté', 'Intervenants programmés en même temps'],
            function (conflit) {
                return colonnesCreneau(conflit).concat([
                    avecComplement(conflit.domicile, conflit.adresse),
                    conflit.intervenants.map(function (i) {
                        return avecComplement(i.nom, i.profession);
                    }).join(', ')
                ]);
            }));
    }
    if (resultat.domiciles !== null) {
        sections.push(formaterSection('Conflits entre domiciles (SPEC4)', resultat.domiciles,
            ['Jour', 'Horaire', 'Intervenant', 'Domiciles programmés en même temps'],
            function (conflit) {
                return colonnesCreneau(conflit).concat([
                    avecComplement(conflit.intervenant, conflit.profession),
                    conflit.domiciles.map(function (d) {
                        return avecComplement(d.nom, d.adresse);
                    }).join(' / ')
                ]);
            }));
    }
    sections.push('Total : ' + total + ' conflit(s).');
    return sections.join('\n\n');
}

module.exports = {
    TYPES: TYPES,
    detecterConflits: detecterConflits,
    detecterConflitsIntervenants: detecterConflitsIntervenants,
    detecterConflitsDomiciles: detecterConflitsDomiciles,
    formaterConflits: formaterConflits
};
