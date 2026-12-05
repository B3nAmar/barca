/*
 * PlaParser.js — Personne 1 — SPEC 1 : importer un planning au format .pla
 *
 * Lit un fichier .pla (PlanInfo), vérifie sa conformité à la grammaire du
 * cahier des charges (p. 10) et renvoie un objet Planning (src/Planning.js) rempli.
 * Tout fichier non conforme est refusé par une PlaErreur qui indique le fichier,
 * la ligne et le problème.
 *
 * ---------------------------------------------------------------------------
 * Grammaire de référence (ABNF, CDC p. 10)
 * ---------------------------------------------------------------------------
 *   Planning            = PlanningIntervenant / PlanningDomicile
 *   PlanningIntervenant = TitreIntervenant CRLF TitreColonne 48*LigneIntervenant
 *   PlanningDomicile    = TitreDomicile CRLF TitreColonne 48*LigneDomicile
 *   TitreIntervenant    = Titre WSP Profession
 *   TitreDomicile       = Titre WSP Adresse
 *   Titre               = '###' WSP Nom WSP '--'
 *   Nom                 = 1*VCHAR '.' WSP TEXT
 *   Adresse             = 1*DIGIT WSP 0*1('bis,' WSP) 'rue' WSP TEXT ',' WSP 5*DIGIT WSP TEXT
 *   Profession          = TEXT
 *   TitreColonne        = 'lundi;mardi;mercredi;jeudi;vendredi;samedi;dimanche'
 *   LigneIntervenant    = CRLF 7*CrénauIntervenant
 *   LigneDomicile       = CRLF 7*CrénauDomicile
 *   CrénauIntervenant   = ('vide' / TitreCrénauIntervenant) ';'
 *   TitreCrénauIntervenant = Nom WSP '(' Adresse ')'
 *   CrénauDomicile      = ('vide' / TitreCrénauDomicile) ';'
 *   TitreCrénauDomicile = Profession WSP '(' Nom ')'
 *   TEXT                = 1*(WSP / VCHAR)
 *
 * ---------------------------------------------------------------------------
 * Interprétations retenues (validées par l'équipe)
 * ---------------------------------------------------------------------------
 *   - Exactement 48 lignes de créneaux (ligne 1 = 00:00 … ligne 48 = 23:30),
 *     soit 50 lignes au total dans le fichier.
 *   - Exactement 7 cases par ligne (l'ABNF « 7* » voudrait dire « au moins 7 »),
 *     chacune terminée par « ; ». TitreColonne n'a PAS de « ; » final.
 *   - Code postal d'exactement 5 chiffres (l'ABNF « 5*DIGIT » voudrait dire « au moins 5 »).
 *   - Type du planning : si le texte après « -- » est une Adresse valide, c'est un
 *     planning domicile ; sinon c'est un planning intervenant (texte = profession).
 *     Exception : si ce texte contient le mot « rue » sans être une Adresse valide,
 *     le fichier est refusé dès la ligne 1 avec la raison précise (adresse mal écrite).
 *   - Fins de ligne : la grammaire impose CRLF ; on accepte aussi LF seul.
 *     Une fin de ligne finale après la dernière ligne de créneaux est acceptée.
 *   - L'extension « .pla » est vérifiée sans tenir compte de la casse (.pla / .PLA).
 *
 * ---------------------------------------------------------------------------
 * TOLÉRANCES (écarts à la grammaire acceptés, car présents dans les vrais
 * fichiers PlanInfo de data/). Chaque tolérance utilisée produit un
 * avertissement dans planning.avertissements, sans bloquer l'import.
 * ---------------------------------------------------------------------------
 *   T1 - Virgule après le numéro de rue : « 32, rue Bel, 99120 Yers »
 *        (la grammaire attend « 32 rue Bel, ... » ; seul « 55 bis, rue » est conforme).
 *   T2 - Nom sans point : « Mme Auban » (la grammaire exige « Mme. Auban »).
 *   T3 - Case domicile sans espace avant « ( » : « Repas(Sodoxa) », et nom d'un
 *        seul mot sans point entre parenthèses : « (Sodoxa) », « (Ambi2000) ».
 *   T5 - Caractères UTF-8 hors ASCII (« Infirmière », « Ménage ») : l'ABNF VCHAR
 *        ne couvre que l'ASCII, on accepte tout caractère imprimable.
 *        (Pas d'avertissement pour T5 : c'est le cas normal des fichiers français.)
 *
 *   NON toléré : une case non terminée par « ; » (ex. « …;vide;8h » en fin de
 *   ligne) → le fichier est refusé.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const Planning = require('./Planning');

// ---------------------------------------------------------------------------
// Constantes et utilitaires partagés
// ---------------------------------------------------------------------------

/** Noms des jours, dans l'ordre des colonnes (index 0 = lundi … 6 = dimanche). */
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/** Ligne d'en-tête des colonnes, exactement comme dans la grammaire. */
const TITRE_COLONNE = JOURS.join(';');

const NB_JOURS = 7;
const NB_CRENEAUX = 48;
/** Nombre total de lignes d'un fichier : en-tête + titre des colonnes + 48 créneaux. */
const NB_LIGNES_FICHIER = 2 + NB_CRENEAUX;

/** Index du jour (0..6) → nom (« lundi »…). */
function indexToJour(index) {
    if (!Number.isInteger(index) || index < 0 || index >= NB_JOURS) {
        throw new Error('Erreur : index de jour invalide (' + index + '), attendu 0 à 6');
    }
    return JOURS[index];
}

/** Nom du jour (insensible à la casse) → index (0..6). */
function jourToIndex(nomJour) {
    const index = JOURS.indexOf(String(nomJour).trim().toLowerCase());
    if (index === -1) {
        throw new Error('Erreur : jour inconnu « ' + nomJour + ' »');
    }
    return index;
}

// ---------------------------------------------------------------------------
// Erreur dédiée
// ---------------------------------------------------------------------------

/**
 * Erreur levée quand un fichier .pla est refusé.
 * - fichier : nom du fichier (ou null)
 * - ligne   : numéro de ligne dans le fichier, à partir de 1 (ou null si l'erreur
 *             concerne le fichier entier, ex. mauvaise extension)
 * - detail  : description du problème, sans le préfixe fichier/ligne
 */
class PlaErreur extends Error {
    constructor(detail, ligne, fichier) {
        let prefixe = fichier ? fichier : 'Fichier .pla';
        if (ligne) {
            prefixe += ', ligne ' + ligne;
        }
        super(prefixe + ' : ' + detail);
        this.name = 'PlaErreur';
        this.detail = detail;
        this.ligne = ligne || null;
        this.fichier = fichier || null;
    }
}

// ---------------------------------------------------------------------------
// Objets « case » et « adresse »
// ---------------------------------------------------------------------------

/**
 * Ajoute une méthode toString() non énumérable qui renvoie le texte d'origine.
 * Ainsi PlaExporter (qui écrit les cases telles quelles) reproduit le texte du
 * fichier, et toEqual / JSON.stringify ne voient pas cette méthode.
 */
function avecTexte(objet, texte) {
    objet.texte = texte;
    Object.defineProperty(objet, 'toString', {
        value: function () { return this.texte; },
        enumerable: false
    });
    return objet;
}

// Expressions régulières. WSP = espace ou tabulation (ABNF).
const WSP = '[ \\t]';

// Adresse, en version tolérante (T1). Groupes :
//   1 numéro, 2 « bis », 3 virgule après le numéro/bis, 4 nom de la rue,
//   5 code postal, 6 ville
const REGEX_ADRESSE = new RegExp(
    '^(\\d+)(?:' + WSP + '+(bis))?(,)?' + WSP + '+rue' + WSP + '+(\\S.*?),' +
    WSP + '+(\\d{5})' + WSP + '+(\\S.*)$'
);

// Le mot « rue » isolé (début de texte, espace ou virgule avant ; espace ou fin après).
// Sensible à la casse, comme la grammaire ('rue').
const REGEX_MOT_RUE = /(^|[\s,])rue(\s|$)/;

// Nom strict : « 1*VCHAR '.' WSP TEXT », ex. « M. Alberti ».
const REGEX_NOM_STRICT = new RegExp('^\\S+\\.' + WSP + '+\\S');

// Contenu d'une case non vide : « <avant> (<entre parenthèses>) ».
// Groupes : 1 avant, 2 espaces avant « ( », 3 entre parenthèses.
const REGEX_CASE = new RegExp('^(.*?)(' + WSP + '*)\\((.*)\\)$');

/**
 * Analyse une adresse (« 55 bis, rue Pinel, 99117 Tiloint »).
 * Renvoie { numero, bis, rue, codePostal, ville, texte } ou null si invalide.
 * Si une tolérance est utilisée, l'objet porte un champ non énumérable
 * « tolerance » décrivant l'écart (lu par le parser pour les avertissements).
 */
function analyserAdresse(texte) {
    const propre = String(texte).trim();
    const morceaux = REGEX_ADRESSE.exec(propre);
    if (!morceaux) {
        return null;
    }
    const estBis = morceaux[2] === 'bis';
    const aVirgule = morceaux[3] === ',';
    const adresse = avecTexte({
        numero: morceaux[1],
        bis: estBis,
        rue: morceaux[4].trim(),
        codePostal: morceaux[5],
        ville: morceaux[6].trim()
    }, propre);

    // Forme stricte : « 55 bis, rue » ou « 32 rue ». Tout le reste relève de T1.
    if (estBis !== aVirgule) {
        Object.defineProperty(adresse, 'tolerance', {
            value: estBis
                ? 'T1 : virgule manquante après « bis » dans l\'adresse « ' + propre + ' »'
                : 'T1 : virgule après le numéro dans l\'adresse « ' + propre + ' »',
            enumerable: false
        });
    }
    return adresse;
}

/**
 * Explique pourquoi une adresse est invalide (message d'erreur lisible).
 */
function diagnostiquerAdresse(texte) {
    const propre = String(texte).trim();
    const format = 'format attendu « numéro [bis], rue <nom>, <code postal à 5 chiffres> <ville> »';
    if (!/^\d/.test(propre)) {
        return 'adresse invalide « ' + propre + ' » : elle doit commencer par un numéro (' + format + ')';
    }
    if (!new RegExp(WSP + 'rue' + WSP).test(propre)) {
        return 'adresse invalide « ' + propre + ' » : le mot « rue » est absent (' + format + ')';
    }
    const codePostal = new RegExp(',' + WSP + '+(\\d+)(' + WSP + '|$)').exec(propre);
    if (!codePostal) {
        return 'adresse invalide « ' + propre + ' » : code postal introuvable après la virgule (' + format + ')';
    }
    if (codePostal[1].length !== 5) {
        return 'adresse invalide « ' + propre + ' » : code postal à 5 chiffres attendu, trouvé « ' +
            codePostal[1] + ' » (' + codePostal[1].length + ' chiffres)';
    }
    return 'adresse invalide « ' + propre + ' » (' + format + ')';
}

/**
 * Vérifie un Nom (« M. Alberti »). Renvoie null si conforme, un texte de
 * tolérance (T2/T3) si accepté avec écart, ou lève une erreur via « refuser ».
 */
function verifierNom(nom, refuser) {
    if (nom === '') {
        refuser('nom manquant');
    }
    if (/[;()]/.test(nom)) {
        refuser('le nom « ' + nom + ' » contient un caractère interdit (« ; », « ( » ou « ) »)');
    }
    if (REGEX_NOM_STRICT.test(nom)) {
        return null;
    }
    return /\s/.test(nom)
        ? 'T2 : nom sans point « ' + nom + ' » (attendu par ex. « Mme. Nom »)'
        : 'T3 : nom d\'un seul mot sans point « ' + nom + ' »';
}

// ---------------------------------------------------------------------------
// Étape 1 : en-tête (ligne 1) et titre des colonnes (ligne 2)
// ---------------------------------------------------------------------------

/**
 * Analyse la ligne 1 : « ### <Nom> -- <Profession ou Adresse> ».
 * Renvoie { nom, type, detail, profession, adresse }.
 */
function analyserEnTete(ligne, refuser, avertir) {
    if (!ligne.startsWith('###')) {
        refuser('en-tête invalide : la première ligne doit commencer par « ### » (trouvé « ' +
            ligne.slice(0, 20) + ' »)');
    }
    const morceaux = new RegExp('^###' + WSP + '+(.*?)' + WSP + '+--' + WSP + '+(.*)$').exec(ligne);
    if (!morceaux) {
        refuser('en-tête invalide : format attendu « ### <Nom> -- <Profession ou Adresse> » ' +
            '(séparateur « -- » entouré d\'espaces introuvable)');
    }
    const nom = morceaux[1].trim();
    const detail = morceaux[2].trim();

    const toleranceNom = verifierNom(nom, function (message) {
        refuser('en-tête invalide : ' + message);
    });
    if (toleranceNom) {
        avertir(toleranceNom);
    }
    if (detail === '') {
        refuser('en-tête invalide : profession ou adresse manquante après « -- »');
    }

    // Règle E : une adresse valide après « -- » → domicile, sinon intervenant.
    const adresse = analyserAdresse(detail);
    // Exception : si le texte contient le mot « rue » sans être une adresse valide,
    // c'est une adresse mal écrite (et non une profession) → refus dès la ligne 1.
    if (!adresse && REGEX_MOT_RUE.test(detail)) {
        refuser('en-tête invalide : ' + diagnostiquerAdresse(detail));
    }
    if (adresse) {
        if (adresse.tolerance) {
            avertir(adresse.tolerance);
        }
        return { nom: nom, type: 'domicile', detail: detail, profession: null, adresse: adresse };
    }
    return { nom: nom, type: 'intervenant', detail: detail, profession: detail, adresse: null };
}

/** Vérifie la ligne 2 : exactement « lundi;mardi;…;dimanche ». */
function verifierTitreColonne(ligne, refuser) {
    if (ligne === TITRE_COLONNE) {
        return;
    }
    if (ligne === TITRE_COLONNE + ';') {
        refuser('titre des colonnes invalide : il ne doit pas se terminer par « ; »');
    }
    refuser('titre des colonnes invalide : attendu « ' + TITRE_COLONNE + ' », trouvé « ' + ligne + ' »');
}

// ---------------------------------------------------------------------------
// Étape 2 : lignes de créneaux (lignes 3 à 50)
// ---------------------------------------------------------------------------

/** Analyse une case d'un planning intervenant : « Nom (Adresse) ». */
function analyserCaseIntervenant(texte, refuser, avertir, enTete) {
    const morceaux = REGEX_CASE.exec(texte);
    if (!morceaux) {
        refuser('case « ' + texte + ' » invalide : attendu « vide » ou « Nom (Adresse) »');
    }
    const nom = morceaux[1].trim();
    const toleranceNom = verifierNom(nom, refuser);
    if (toleranceNom) {
        avertir(toleranceNom);
    }
    if (morceaux[2] === '') {
        avertir('T3 : pas d\'espace avant « ( » dans la case « ' + texte + ' »');
    }
    const adresse = analyserAdresse(morceaux[3]);
    if (!adresse) {
        let message = diagnostiquerAdresse(morceaux[3]);
        // Aide : l'en-tête ressemblait peut-être à une adresse mal écrite, d'où le type « intervenant ».
        if (/^\d/.test(enTete.detail)) {
            message += ' — remarque : le planning a été lu comme « intervenant » car « ' +
                enTete.detail + ' » (en-tête) n\'est pas une adresse valide';
        }
        refuser(message);
    }
    if (adresse.tolerance) {
        avertir(adresse.tolerance);
    }
    return avecTexte({ nom: nom, adresse: adresse }, texte);
}

/** Analyse une case d'un planning domicile : « Profession (Nom) ». */
function analyserCaseDomicile(texte, refuser, avertir) {
    const morceaux = REGEX_CASE.exec(texte);
    if (!morceaux) {
        refuser('case « ' + texte + ' » invalide : attendu « vide » ou « Profession (Nom) »');
    }
    const profession = morceaux[1].trim();
    if (profession === '') {
        refuser('case « ' + texte + ' » invalide : profession manquante avant « ( »');
    }
    if (morceaux[2] === '') {
        avertir('T3 : pas d\'espace avant « ( » dans la case « ' + texte + ' »');
    }
    const nom = morceaux[3].trim();
    const toleranceNom = verifierNom(nom, refuser);
    if (toleranceNom) {
        avertir(toleranceNom);
    }
    return avecTexte({ profession: profession, nom: nom }, texte);
}

/**
 * Découpe une ligne de créneaux en exactement 7 cases terminées par « ; ».
 */
function decouperLigne(ligne, refuser) {
    if (ligne === '') {
        refuser('ligne de créneaux vide : 7 cases terminées par « ; » attendues');
    }
    const morceaux = ligne.split(';');
    const dernier = morceaux.pop(); // ce qui suit le dernier « ; » : doit être vide
    if (dernier !== '') {
        // Cas « …;vide;8h » ou « …;vide » sans « ; » final : refusé (point 4).
        refuser('« ; » manquant après la case « ' + dernier + ' » en fin de ligne (' +
            (morceaux.length + 1) + ' case(s) trouvée(s), 7 attendues, chacune terminée par « ; »)');
    }
    if (morceaux.length !== NB_JOURS) {
        refuser(morceaux.length + ' case(s) trouvée(s) au lieu de 7 (une par jour, chacune terminée par « ; »)');
    }
    return morceaux;
}

// ---------------------------------------------------------------------------
// Point d'entrée : analyse d'un contenu texte
// ---------------------------------------------------------------------------

/**
 * Analyse le contenu d'un fichier .pla et renvoie un Planning rempli.
 *
 * Champs du Planning renvoyé :
 *   name, type ('intervenant' | 'domicile'), detail, grille   (src/Planning.js)
 *   profession    : texte ou null           (ajouté par ce parser)
 *   adresse       : objet adresse ou null   (ajouté par ce parser)
 *   fichier       : nom du fichier ou null  (ajouté par ce parser)
 *   avertissements: [{ ligne, message }]    (tolérances utilisées)
 *
 * @param {string} contenu    texte du fichier
 * @param {string} [nomFichier] nom utilisé dans les messages d'erreur
 * @throws {PlaErreur} si le contenu ne respecte pas la grammaire
 */
function analyserContenu(contenu, nomFichier) {
    const fichier = nomFichier || null;
    const avertissements = [];
    let numeroLigne = 0;

    const refuser = function (detail) {
        throw new PlaErreur(detail, numeroLigne || null, fichier);
    };
    const avertir = function (message) {
        avertissements.push({ ligne: numeroLigne, message: message });
    };

    if (typeof contenu !== 'string' || contenu.trim() === '') {
        refuser('le fichier est vide');
    }

    // On retire un éventuel BOM UTF-8 en tête de fichier.
    let texte = contenu.replace(/^﻿/, '');
    // Une seule fin de ligne finale est tolérée (la grammaire n'en prévoit pas).
    texte = texte.replace(/\r?\n$/, '');
    // CRLF imposé par la grammaire, LF seul accepté aussi.
    const lignes = texte.split(/\r?\n/);

    // Ligne 1 : en-tête
    numeroLigne = 1;
    const enTete = analyserEnTete(lignes[0], refuser, avertir);

    // Ligne 2 : titre des colonnes
    numeroLigne = 2;
    if (lignes.length < 2) {
        refuser('titre des colonnes manquant (« ' + TITRE_COLONNE + ' » attendu)');
    }
    verifierTitreColonne(lignes[1], refuser);

    // Nombre de lignes de créneaux : exactement 48.
    const nbLignesCreneaux = lignes.length - 2;
    if (nbLignesCreneaux < NB_CRENEAUX) {
        numeroLigne = 0;
        refuser(nbLignesCreneaux + ' ligne(s) de créneaux trouvée(s) au lieu de 48 ' +
            '(fichier trop court : il doit y avoir une ligne par demi-heure, de 00:00 à 23:30)');
    }
    if (nbLignesCreneaux > NB_CRENEAUX) {
        numeroLigne = NB_LIGNES_FICHIER + 1;
        refuser('ligne en trop : le fichier doit contenir exactement 48 lignes de créneaux ' +
            '(' + nbLignesCreneaux + ' trouvées)');
    }

    const planning = new Planning(enTete.nom, enTete.type, enTete.detail);
    planning.profession = enTete.profession;
    planning.adresse = enTete.adresse;
    planning.fichier = fichier;
    planning.avertissements = avertissements;

    const analyserCase = enTete.type === 'domicile' ? analyserCaseDomicile : analyserCaseIntervenant;

    // Lignes 3 à 50 : une ligne par créneau, une case par jour.
    for (let creneau = 0; creneau < NB_CRENEAUX; creneau++) {
        numeroLigne = creneau + 3;
        const cases = decouperLigne(lignes[numeroLigne - 1], refuser);

        for (let jour = 0; jour < NB_JOURS; jour++) {
            const contenuCase = cases[jour];
            // Messages situés précisément : « (mardi 08:30) ».
            const position = '(' + JOURS[jour] + ' ' + Planning.creneauToHeure(creneau) + ') ';
            const refuserCase = function (detail) { refuser(position + detail); };
            const avertirCase = function (message) { avertir(position + message); };

            if (contenuCase === '') {
                refuserCase('case vide : attendu « vide » ou un créneau renseigné');
            }
            if (contenuCase === 'vide') {
                continue; // la grille est déjà initialisée à null
            }
            planning.definirCreneau(jour, creneau,
                analyserCase(contenuCase, refuserCase, avertirCase, enTete));
        }
    }
    return planning;
}

// ---------------------------------------------------------------------------
// Point d'entrée : lecture d'un fichier sur le disque
// ---------------------------------------------------------------------------

/**
 * Lit un fichier .pla sur le disque et renvoie le Planning correspondant.
 * @param {string} chemin chemin du fichier
 * @throws {PlaErreur} mauvaise extension, fichier illisible ou non conforme
 */
function lireFichier(chemin) {
    const nomFichier = path.basename(String(chemin));
    if (path.extname(nomFichier).toLowerCase() !== '.pla') {
        throw new PlaErreur('extension invalide : seuls les fichiers « .pla » peuvent être importés',
            null, nomFichier);
    }
    let contenu;
    try {
        contenu = fs.readFileSync(chemin, 'utf8');
    } catch (e) {
        const raison = e.code === 'ENOENT' ? 'fichier introuvable' : 'lecture impossible (' + e.code + ')';
        throw new PlaErreur(raison + ' : ' + chemin, null, nomFichier);
    }
    return analyserContenu(contenu, nomFichier);
}

module.exports = {
    lireFichier: lireFichier,
    analyserContenu: analyserContenu,
    analyserAdresse: analyserAdresse,
    PlaErreur: PlaErreur,
    JOURS: JOURS,
    TITRE_COLONNE: TITRE_COLONNE,
    indexToJour: indexToJour,
    jourToIndex: jourToIndex
};
