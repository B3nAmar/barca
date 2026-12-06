# Adom Planning CLI — Projet GL02 A26, Groupe Barça

Outil en ligne de commande (Node.js) qui complète le logiciel PlanInfo de l'association Adom
(aide au maintien à domicile de Tiloint). Il lit et contrôle les plannings hebdomadaires au
format `.pla` et iCalendar `.ics`, détecte les conflits, calcule des statistiques et exporte
les plannings vers `.ics` (agendas) ou `.pla`.

Un planning couvre une semaine : 7 jours (lundi → dimanche) × 48 créneaux d'une demi-heure
(00:00 → 23:30). Cahier des charges : *Projet GL02 A26 – Sujet A* (Groupe Étoile, v1.0).

| Personne | Rôle | SPEC | Commandes |
|---|---|---|---|
| Kais Zghal | Import et validation `.pla` | SPEC 1 | `import-pla` |
| Mohamed Ben Amar | Import et export iCalendar `.ics` | SPEC 2, SPEC 5 | `import-ics`, `export-ics` |
| Aymen Kacem | Conflits et statistiques | SPEC 3, SPEC 4, statistiques | `conflits`, `stats` |
|  Pierre Behidi | Exports `.pla` filtrés | SPEC 6, SPEC 7, SPEC 8 | `export-pla` |

---

## 1. Installation

Prérequis : **Node.js 18 ou plus récent** (développé et testé avec Node.js 22.17) et npm.

```bash
git clone https://github.com/B3nAmar/barca.git
cd barca
npm install
```

### Dépendances

| Paquet | Version | Rôle |
|---|---|---|
| `@caporal/core` | ^3.0.2 | Interface en ligne de commande (commandes, options, aide) |
| `colors` | ^1.4.0 | Couleurs des messages (vert = succès, jaune = avertissement, rouge = erreur) |
| `ical.js` | ^2.2.1 | Lecture et écriture du format iCalendar (RFC 5545) |
| `jasmine` (développement) | ^3.6.3 | Tests unitaires |

Les `overrides` de `package.json` (`ajv`, `whatwg-url`) corrigent des dépendances indirectes
de Caporal signalées par `npm audit`.

## 2. Aide et utilisation

Toutes les commandes se lancent depuis le dossier du projet :

```bash
node caporalCli.js --help              # liste des commandes
node caporalCli.js help <commande>     # aide détaillée d'une commande (arguments, options)
```

| Commande | Usage |
|---|---|
| `import-pla` | `node caporalCli.js import-pla <fichier.pla>` |
| `import-ics` | `node caporalCli.js import-ics <fichier.ics> [--semaine AAAA-MM-JJ] [--nom <nom>] [--profession <profession>] [--pla <sortie.pla>]` |
| `export-ics` | `node caporalCli.js export-ics <source.pla> <sortie.ics> [--semaine AAAA-MM-JJ]` |
| `conflits` | `node caporalCli.js conflits <fichiers ou dossiers...> [-t intervenants\|domiciles\|tous] [-s AAAA-MM-JJ] [--json]` |
| `stats` | `node caporalCli.js stats <fichiers ou dossiers...> -d "<domicile>" [-s AAAA-MM-JJ] [--json]` |
| `export-pla` | `node caporalCli.js export-pla <dossier> <sortie.pla> [-d <domicile>] [-i <intervenant>]` |

Codes de sortie : `0` = succès, `1` = fichier refusé ou erreur (message en rouge, qui cite le
fichier et, quand c'est possible, la ligne).

## 3. Tests

```bash
npm test                                   # toute la suite : 137 tests, 0 échec
npx jasmine spec/pla-parser-spec.js        # un seul fichier de tests
npx jasmine spec/ics-service-spec.js --filter="aller-retour"   # tests dont le nom contient un mot
```

Dans la sortie de Jasmine, chaque `.` est un test réussi et chaque `F` un échec (avec la valeur
attendue et la valeur obtenue).

| Personne | Fichiers de tests | Nombre de tests |
|---|---|---|
| Personne 1 | `spec/pla-parser-spec.js` | 33 |
| Personne 2 | `spec/ics-service-spec.js` | 35 |
| Personne 3 | `spec/conflits-spec.js`, `spec/stats-spec.js`, `spec/analyse-commandes-spec.js` | 31 + 13 + 23 = 67 |
| Personne 4 | `spec/pla-exporter-spec.js` | 2 |
| **Total** | | **137** |

`spec/planning-spec.js` (modèle commun `Planning`) est encore vide.

## 4. Jeux de données fournis

| Dossier | Contenu | Utilisé par |
|---|---|---|
| `data/normal/` | 3 intervenants + 3 domiciles cohérents, sans conflit (semaine du 2026-12-07) | Démonstrations, tests de la Personne 3 |
| `data/conflit-intervenants/` | 1 intervenant qui crée 2 conflits SPEC 3 avec `normal/` | `conflits` |
| `data/conflit-domiciles/` | 1 domicile qui crée 2 conflits SPEC 4 avec `normal/` | `conflits` |
| `data/ics/` | Agenda d'une orthophoniste libérale : `durand_normal.ics` (sans conflit), `durand_conflit.ics` (1 conflit) | `conflits`, `stats`, `import-ics` |
| `data/invalide/` | `.pla` volontairement faux (ligne 21 : 6 cases au lieu de 7) | Refus des fichiers non conformes |
| `data/planningDom/`, `data/planningInterv/` | Fichiers PlanInfo d'origine fournis avec le sujet, conservés tels quels | `import-pla` (tolérances) |
| `spec/fixtures/import-pla/` | Fichiers de test de la Personne 1 | `pla-parser-spec.js` |
| `spec/fixtures/ics/` | Fichiers de test de la Personne 2 (`.ics` valide, corrompu, `.pla` valides et invalide) | `ics-service-spec.js` |

Le détail des personnes, des rendez-vous et des résultats attendus de chaque commande est dans
[`data/README.md`](data/README.md).

## 5. Architecture

```
caporalCli.js              point d'entrée : déclaration des commandes (Caporal)
src/
  Planning.js              modèle commun : grille 7 jours × 48 créneaux
  PlaParser.js             Personne 1 : lecture et validation .pla
  IcsService.js            Personne 2 : import / export iCalendar
  Interventions.js         Personne 3 : modèle « une intervention par créneau »
  PlanningsAdaptateur.js   Personne 3 : charge .pla et .ics et les convertit en interventions
  ConflitsService.js       Personne 3 : détection des conflits SPEC 3 et SPEC 4
  StatsService.js          Personne 3 : statistiques d'un domicile
  AnalyseCommandes.js      Personne 3 : logique des commandes conflits et stats
  PlaExporter.js           Personne 4 : génération des fichiers .pla
spec/                      tests Jasmine (*-spec.js) et fichiers de test (fixtures/)
data/                      jeux de données
```

Modèle commun `Planning` : `name`, `type` (`'intervenant'` ou `'domicile'`), `detail`
(profession ou adresse), `grille[jour 0..6][créneau 0..47]` (`null` = libre), méthodes
`definirCreneau`, `getCreneau`, `Planning.heureToCreneau("08:30")` (→ 17) et
`Planning.creneauToHeure(17)` (→ `"08:30"`). Les parseurs ajoutent `profession`, `adresse`,
`fichier` et `avertissements`.

---

## 6. Personne 1 — Import et validation `.pla` (SPEC 1)

**Fichiers** : `src/PlaParser.js`, `spec/pla-parser-spec.js`, `spec/fixtures/import-pla/`,
commande `import-pla`.

`PlaParser.lireFichier(chemin)` contrôle la grammaire ABNF du cahier des charges (p. 10) et
renvoie un `Planning` rempli. Un fichier non conforme est refusé par une `PlaErreur` qui
indique le fichier, la ligne et la raison.

```bash
node caporalCli.js import-pla data/normal/01_Gross_Claire.pla              # valide
node caporalCli.js import-pla data/planningDom/S20_Dom_Alberti.pla         # valide, avec avertissements
node caporalCli.js import-pla data/planningInterv/S20_Int_Gross.pla        # refusé, ligne 18
node caporalCli.js import-pla spec/fixtures/import-pla/planning.txt        # refusé, extension
```

La commande affiche le type (intervenant ou domicile), le nom, la profession ou l'adresse,
le nombre de créneaux occupés et les avertissements.

### Écarts au cahier des charges

- **Précisions de la grammaire** : exactement 48 lignes de créneaux et exactement 7 cases par
  ligne (l'ABNF `7*` voudrait dire « au moins 7 ») ; code postal d'exactement 5 chiffres
  (`5*DIGIT` voudrait dire « au moins 5 »).
- **Type du planning** : déduit de l'en-tête. Une adresse valide après `--` donne un planning
  domicile, sinon c'est un planning intervenant. Un en-tête contenant « rue » sans être une
  adresse valide est refusé dès la ligne 1.
- **Fins de ligne** : la grammaire impose CRLF ; LF seul et une fin de ligne finale sont aussi
  acceptés. L'extension `.pla` est vérifiée sans tenir compte de la casse.
- **Tolérances** : les vrais fichiers PlanInfo (`data/planningDom/`, `data/planningInterv/`)
  ne respectent pas tous la grammaire. Ces écarts sont acceptés, chacun avec un avertissement :
  - T1 : virgule après le numéro de rue (`32, rue Bel, …`) ;
  - T2 : nom sans point (`Mme Auban` au lieu de `Mme. Auban`) ;
  - T3 : pas d'espace avant `(` et nom d'un seul mot (`Repas(Sodoxa)`) ;
  - T5 : lettres accentuées (`Infirmière`), hors du VCHAR ASCII de l'ABNF, sans avertissement.
- **Non toléré** : une case non terminée par `;`. C'est pourquoi `S20_Int_Gross.pla`
  (case `8h` en fin de ligne 18) est refusé.

## 7. Personne 2 — Import et export iCalendar `.ics` (SPEC 2 et SPEC 5)

**Fichiers** : `src/IcsService.js`, `spec/ics-service-spec.js`, `spec/fixtures/ics/`,
commandes `import-ics` et `export-ics`.

- **SPEC 2** : `IcsService.lireFichierIcs(chemin, options)` lit l'agenda d'un professionnel
  libéral (RFC 5545, avec ical.js) et renvoie un `Planning` de type `intervenant`, utilisable
  par les autres commandes (`conflits`, `stats`).
- **SPEC 5** : `IcsService.exporterPlaVersIcs(source, sortie, options)` lit un `.pla` avec
  `PlaParser` et écrit un `.ics` importable dans Google Agenda, Thunderbird ou Zimbra.

```bash
node caporalCli.js import-ics data/ics/durand_normal.ics --semaine 2026-12-07
node caporalCli.js import-ics spec/fixtures/ics/liberal_valide.ics --semaine 2026-12-07 --nom "M. Durand" --profession "Kinésithérapeute" --pla durand.pla
node caporalCli.js export-ics data/normal/01_Gross_Claire.pla gross.ics --semaine 2026-12-07
node caporalCli.js import-ics spec/fixtures/ics/corrompu.ics                # refusé
```

| Option | Commande | Effet |
|---|---|---|
| `--semaine AAAA-MM-JJ` | les deux | Lundi de la semaine concernée. Par défaut : semaine du premier événement (import), semaine en cours (export) |
| `--nom`, `--profession` | `import-ics` | En-tête du planning. Par défaut : `X-WR-CALNAME` ou nom du fichier, « Professionnel libéral » |
| `--pla <fichier>` | `import-ics` | Écrit aussi le planning importé au format `.pla` (avec `PlaExporter`) |

Le `.ics` produit contient `VERSION:2.0`, `PRODID`, un fuseau `VTIMEZONE` Europe/Paris, et
pour chaque événement `UID`, `DTSTAMP`, `DTSTART`, `DTEND`, `SUMMARY`, `LOCATION`,
`DESCRIPTION`. Les fins de ligne sont en CRLF et les lignes repliées à 75 octets.

### Écarts au cahier des charges

- **Dates** : un `.pla` n'a que des jours, un `.ics` de vraies dates. Le cahier des charges ne
  dit pas comment passer de l'un à l'autre : la semaine se choisit avec `--semaine`, qui doit
  être un lundi (sinon la commande propose le bon lundi).
- **Arrondi** : un rendez-vous qui ne tombe pas sur la demi-heure occupe tous les créneaux
  qu'il touche (08h10–08h50 → 08:00 et 08:30), avec un avertissement.
- **Correspondance des champs** : `SUMMARY` = nom du bénéficiaire, `LOCATION` = adresse ;
  une case devient « SUMMARY (LOCATION) ». Un lieu qui n'est pas une adresse conforme
  (ex. « Cabinet ») est accepté avec un avertissement, mais le `.pla` écrit avec `--pla` sera
  alors refusé par `import-pla`.
- **Ce qui n'est pas importé** : les événements « journée entière » (pas d'horaire) et ceux
  d'une autre semaine. Si deux événements tombent sur le même créneau, le premier est gardé
  avec un avertissement (la détection des conflits reste celle de la Personne 3).
- **Contrôle strict de la RFC 5545** : un fichier est refusé s'il manque `VERSION:2.0`,
  `PRODID`, ou, dans un événement, `UID`, `DTSTAMP` ou `DTSTART`.
- **Fuseau** : Europe/Paris. Les heures UTC sont converties ; les heures sans fuseau sont
  prises telles quelles. Les récurrences (`RRULE`, `EXDATE`, `RECURRENCE-ID`) sont développées
  sur la semaine choisie.
- **Export** : les créneaux consécutifs identiques d'un même jour forment un seul événement.
  L'UID est stable, donc réimporter un nouvel export met l'agenda à jour sans doublons.
- **Messages d'erreur** : ical.js ne donne pas de numéro de ligne ; les erreurs citent le
  numéro et l'UID de l'événement.

## 8. Personne 3 — Conflits et statistiques (SPEC 3, SPEC 4)

**Fichiers** : `src/Interventions.js`, `src/PlanningsAdaptateur.js`, `src/ConflitsService.js`,
`src/StatsService.js`, `src/AnalyseCommandes.js`, `spec/conflits-spec.js`,
`spec/stats-spec.js`, `spec/analyse-commandes-spec.js`, `data/` (sauf les fichiers PlanInfo
d'origine), commandes `conflits` et `stats`.

Les deux commandes acceptent des fichiers `.pla` et `.ics` ou des dossiers qui en contiennent.

```bash
node caporalCli.js conflits data/normal                                         # aucun conflit
node caporalCli.js conflits data/normal data/conflit-intervenants               # 2 conflits SPEC 3
node caporalCli.js conflits data/normal data/conflit-domiciles -t domiciles     # 2 conflits SPEC 4
node caporalCli.js conflits data/normal data/ics/durand_conflit.ics             # 1 conflit avec l'agenda .ics
node caporalCli.js stats data/normal -d "M. Alberti Jean"                       # 6 interventions
node caporalCli.js stats data/normal -d "M. Alberti Jean" --json                # même résultat en JSON
```

| Option | Effet |
|---|---|
| `-t, --type intervenants\|domiciles\|tous` | Conflits à détecter (`conflits`, par défaut `tous`) |
| `-d, --domicile "<nom>"` | Domicile étudié (`stats`, obligatoire) |
| `-s, --semaine AAAA-MM-JJ` | Lundi de la semaine des fichiers `.ics` |
| `--json` | Sortie au format JSON |

Sans aucun planning chargé, les commandes affichent « Aucun planning chargé : importez au
moins un fichier .pla ou .ics » (code 1). Un fichier invalide arrête l'analyse avec son nom
et sa ligne.

### Écarts au cahier des charges

- **SPEC 3, interprétation** : le cahier des charges parle de « deux intervenants programmés
  au même créneau ». Pris au pied de la lettre, deux intervenants chez deux bénéficiaires
  différents seraient en conflit, ce qui est la situation normale. Le scénario parle « du
  domicile impacté » : un conflit SPEC 3 est donc **même domicile + même créneau +
  intervenants différents**.
- **SPEC 4** : **même intervenant + même créneau + domiciles différents**.
- **Doublons** : un rendez-vous présent à la fois dans le planning de l'intervenant et dans
  celui du domicile est compté une seule fois, ce n'est pas un conflit.
- **Regroupement** : les créneaux consécutifs d'un même conflit forment un seul conflit
  (« mardi 10h00–11h00 »).
- **Noms** : comparés sans tenir compte de la casse, des points et des espaces.
- **Semaine** : les `.pla` ne sont pas datés ; ils sont considérés comme décrivant la même
  semaine que les `.ics` chargés. Si les `.ics` portent sur des semaines différentes, il faut
  fixer la semaine avec `--semaine`.
- **Statistiques** : une « intervention » = une visite (créneaux consécutifs d'un même
  intervenant le même jour). « Intervenants par jour » = nombre d'intervenants distincts.
- **Fichiers PlanInfo d'origine** : leurs noms ne sont pas cohérents entre eux (« C. Gross »,
  « M. Champs »…) et certains sont invalides. Les jeux `data/normal/` et suivants ont été
  créés pour les démonstrations et les tests.

## 9. Personne 4 — Exports `.pla` filtrés (SPEC 6, SPEC 7, SPEC 8)

**Fichiers** : `src/PlaExporter.js`, `spec/pla-exporter-spec.js`, commande `export-pla`.

`PlaExporter` génère un fichier `.pla` (en-tête `###`, ligne des jours, 48 lignes de 7 cases)
à partir d'un `Planning` :

- `genererContenuPla(planning, detail)` : contenu du fichier (SPEC 6) ;
- `exporterFichier(planning, detail, chemin)` : écriture sur le disque ;
- `exporterDomicile(plannings, nom, chemin)` : planning d'un domicile donné (SPEC 7) ;
- `exporterIntervenant(plannings, nom, chemin)` : planning d'un intervenant donné (SPEC 8).

Un domicile ou un intervenant introuvable lève une erreur. `exporterFichier` est déjà
utilisé par `import-ics --pla` (Personne 2).

```bash
node caporalCli.js export-pla data/normal alberti.pla -d "M. Alberti Jean"
node caporalCli.js export-pla data/normal gross.pla -i "Mme. Gross Claire"
```

### État au 6 décembre 2026 et écarts au cahier des charges

- **Commande `export-pla` pas encore branchée** : elle ne charge pas encore les plannings du
  dossier donné (la liste passée à `PlaExporter` est vide). Elle répond donc toujours
  « domicile introuvable » ou « intervenant introuvable », même pour un nom présent dans
  `data/normal/`. Les fonctions de `PlaExporter` fonctionnent quand on leur donne des
  plannings, comme le montrent les tests.
- **SPEC 6, export global** : sans `-d` ni `-i`, la commande demande de préciser l'un des deux ;
  l'export du planning complet n'est pas disponible.
- **Nom du fichier** : le cahier des charges prévoit `Numéro_Nom_Prénom.pla` ; le nom est
  choisi par l'utilisateur dans l'argument `<sortie>`.
- **Fins de ligne** : les fichiers produits sont en LF, la grammaire impose CRLF. `import-pla`
  les accepte quand même (voir Personne 1).
- **Tests** : 2 tests (format du fichier généré, domicile introuvable).

---

## 10. Règles de l'équipe

Chaque membre travaille sur sa branche, ne modifie que son module dans `src/`, ses tests
dans `spec/` et ses commandes dans `caporalCli.js`. La suite complète (`npm test`) doit
passer avant chaque envoi sur `main`.
