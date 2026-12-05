# Fichiers d'exemple (`data/`)

Jeux de plannings fictifs pour essayer les commandes et pour les tests d'intégration
(`spec/analyse-commandes-spec.js`). Tous les fichiers décrivent **la même semaine** :
celle du lundi **2026-12-07** (date utilisée par les `.ics`, les `.pla` ne sont pas datés).

Tous les `.pla` respectent exactement la grammaire du cahier des charges : en-tête,
titre des colonnes, 48 lignes de créneaux de 7 cases terminées par `;`, fins de ligne
CRLF, pas de fin de ligne finale. Ils passent `import-pla` **sans aucun avertissement**.
Nom de fichier : `Numéro_Nom_Prénom.pla` (01–04 = intervenants, 11–14 = domiciles).

## Personnes

| Intervenant         | Profession       | Fichier                                       |
|---------------------|------------------|-----------------------------------------------|
| Mme. Gross Claire   | Infirmière       | `normal/01_Gross_Claire.pla`                  |
| M. Marie Antoine    | Aide à domicile  | `normal/02_Marie_Antoine.pla`                 |
| M. Champs Michel    | Kinésithérapeute | `normal/03_Champs_Michel.pla`                 |
| Mme. Petit Laura    | Aide-soignante   | `conflit-intervenants/04_Petit_Laura.pla`     |
| Mme. Durand Lucie   | Orthophoniste libérale (agenda .ics) | `ics/durand_normal.ics`, `ics/durand_conflit.ics` |

| Domicile (bénéficiaire) | Adresse                          | Fichier                                   |
|-------------------------|----------------------------------|-------------------------------------------|
| M. Alberti Jean         | 55 bis, rue Pinel, 99117 Tiloint | `normal/11_Alberti_Jean.pla`              |
| Mme. Val Sophie         | 32 rue Bel, 99120 Yers           | `normal/12_Val_Sophie.pla`                |
| M. Dumont Louis         | 7 rue Tierce, 99120 Yers         | `normal/13_Dumont_Louis.pla`              |
| Mme. Auban Marthe       | 53 rue Untel, 99117 Tiloint      | `conflit-domiciles/14_Auban_Marthe.pla`   |

## Contenu

### `normal/` — 3 intervenants + 3 domiciles, sans conflit

Chaque rendez-vous figure **à la fois** dans le planning de l'intervenant et dans celui
du domicile (doublon à ignorer, ce n'est pas un conflit).

| Intervenant       | Jour     | Horaire     | Domicile        |
|-------------------|----------|-------------|-----------------|
| Mme. Gross Claire | lundi    | 08h00–08h30 | M. Alberti Jean |
| Mme. Gross Claire | lundi    | 08h30–09h00 | Mme. Val Sophie |
| Mme. Gross Claire | mercredi | 08h00–08h30 | M. Alberti Jean |
| Mme. Gross Claire | vendredi | 08h00–08h30 | M. Alberti Jean |
| Mme. Gross Claire | vendredi | 09h00–09h30 | M. Dumont Louis |
| Mme. Gross Claire | dimanche | 00h00–00h30 | M. Dumont Louis (créneau 0) |
| Mme. Gross Claire | dimanche | 23h30–24h00 | M. Alberti Jean (créneau 47) |
| M. Marie Antoine  | mardi    | 10h00–12h00 | M. Alberti Jean |
| M. Marie Antoine  | jeudi    | 14h00–16h00 | Mme. Val Sophie |
| M. Marie Antoine  | samedi   | 09h00–11h00 | M. Dumont Louis |
| M. Champs Michel  | lundi    | 14h00–15h00 | M. Dumont Louis |
| M. Champs Michel  | mercredi | 10h00–11h00 | Mme. Val Sophie |
| M. Champs Michel  | vendredi | 14h00–15h00 | M. Alberti Jean |

### `conflit-intervenants/` — à charger AVEC `normal/` (SPEC3)

`04_Petit_Laura.pla` : Mme. Petit Laura, absente des plannings domicile.

| Jour     | Horaire     | Domicile        | Effet |
|----------|-------------|-----------------|-------|
| mardi    | 10h00–11h00 | M. Alberti Jean | conflit avec M. Marie Antoine (2 créneaux → 1 seul conflit) |
| mercredi | 08h00–08h30 | M. Alberti Jean | conflit avec Mme. Gross Claire |
| jeudi    | 09h00–10h00 | M. Dumont Louis | aucun |

### `conflit-domiciles/` — à charger AVEC `normal/` (SPEC4)

`14_Auban_Marthe.pla` : planning du domicile de Mme. Auban Marthe.

| Jour     | Horaire     | Intervenant       | Effet |
|----------|-------------|-------------------|-------|
| lundi    | 08h00–08h30 | Mme. Gross Claire | conflit : elle est chez M. Alberti Jean |
| vendredi | 14h30–15h30 | M. Champs Michel  | conflit 14h30–15h00 : il est chez M. Alberti Jean jusqu'à 15h00 |
| mardi    | 14h00–15h00 | M. Marie Antoine  | aucun |

### `ics/` — agenda d'une professionnelle libérale (RFC 5545, CRLF)

`X-WR-CALNAME:Mme. Durand Lucie` donne le nom de l'intervenante. Sa profession, absente du `.ics`, s'affiche donc
« Professionnel libéral » (valeur par défaut de l'import `.ics`).

| Fichier              | Événements (semaine du 2026-12-07) | Effet avec `normal/` |
|----------------------|------------------------------------|----------------------|
| `durand_normal.ics`  | mardi 14h00–15h00 chez Mme. Val Sophie ; jeudi 09h00–09h30 chez M. Dumont Louis | aucun conflit |
| `durand_conflit.ics` | lundi 14h00–15h00 chez M. Dumont Louis ; vendredi 10h00–11h00 chez Mme. Val Sophie | conflit SPEC3 lundi 14h00–15h00 chez M. Dumont Louis avec M. Champs Michel |

### `invalide/` — fichier volontairement refusé

`99_Gross_Claire_invalide.pla` : copie de `01_Gross_Claire.pla` dont la ligne 21
(créneau 09h00) ne contient que 6 cases. `import-pla` le refuse :
`ligne 21 : 6 case(s) trouvée(s) au lieu de 7`. Toute analyse qui l'inclut s'arrête (code 1).

### `planningDom/`, `planningInterv/` — fichiers PlanInfo d'origine

Fichiers fournis avec le sujet, conservés tels quels. Leurs noms ne sont pas cohérents
entre eux (« C. Gross », « M. Champs »…) et certains ne respectent pas la grammaire
(ex. `S20_Int_Gross.pla` : case « 8h » sans « ; » final). Ils ne servent pas aux tests de la Personne 3.

## Résultats attendus

| Commande | Résultat |
|----------|----------|
| `conflits data/normal` | Aucun conflit détecté, code 0 |
| `conflits data/normal data/ics/durand_normal.ics` | Aucun conflit détecté (semaine du 2026-12-07) |
| `conflits data/normal data/conflit-intervenants` | SPEC3 : 2 conflits chez M. Alberti Jean (mardi 10h00–11h00 : Marie / Petit ; mercredi 08h00–08h30 : Gross / Petit) ; SPEC4 : aucun |
| `conflits data/normal data/conflit-domiciles` | SPEC3 : aucun ; SPEC4 : 2 conflits (lundi 08h00–08h30 Gross : Alberti / Auban ; vendredi 14h30–15h00 Champs : Alberti / Auban) |
| `conflits data/normal data/ics/durand_conflit.ics` | SPEC3 : 1 conflit, lundi 14h00–15h00 chez M. Dumont Louis (Champs / Durand) |
| `conflits data/normal data/conflit-intervenants data/conflit-domiciles data/ics/durand_conflit.ics` | 3 conflits SPEC3 + 2 conflits SPEC4 |
| `conflits data/normal data/invalide` | Analyse refusée : fichier et ligne 21 cités, code 1 |
| `conflits <dossier vide>` | « Aucun planning chargé : importez au moins un fichier .pla ou .ics », code 1 |
| `stats data/normal --domicile "M. Alberti Jean"` | 6 interventions (10 créneaux, 5h00) ; intervenants par jour lun→dim : 1, 1, 1, 0, 2, 0, 1 |
| `stats data/normal --domicile "Mme. Val Sophie"` | 3 interventions ; par jour : 1, 0, 1, 1, 0, 0, 0 |
| `stats data/normal --domicile "M. Dumont Louis"` | 4 interventions ; par jour : 1, 0, 0, 0, 1, 1, 1 |
| `stats data/normal data/ics/durand_normal.ics --domicile "Mme. Val Sophie"` | 4 interventions (+ Mme. Durand Lucie le mardi) |
| `stats data/normal data/conflit-domiciles --domicile "Mme. Auban Marthe"` | 3 interventions ; par jour : 1, 1, 0, 0, 1, 0, 0 |
| `stats data/normal --domicile "M. Inconnu"` | Domicile inconnu, liste des domiciles connus, code 1 |
