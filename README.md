# Adom Planning CLI

Ce projet complète PlanInfo, le logiciel utilisé par l'association Adom pour organiser
l'aide à domicile. Il permet de lire des plannings, de repérer les conflits et de consulter
des statistiques. Les plannings sont au format `.pla` ou iCalendar `.ics`.

Un planning couvre une semaine, du lundi au dimanche, avec des créneaux de 30 minutes.

## L'équipe

| Membre | Contribution |
|---|---|
| Kais Zghal | Import et validation des fichiers `.pla` |
| Mohamed Ben Amar | Import et export des agendas `.ics` |
| Aymen Kacem | Détection des conflits et statistiques |
| Pierre Behidi | Export des plannings `.pla` |

## Installation

Il faut installer [Node.js 18 ou une version plus récente](https://nodejs.org/).

```bash
git clone https://github.com/B3nAmar/barca.git
cd barca
npm install
```

## Utilisation

Toutes les commandes se lancent depuis le dossier du projet. Pour afficher l'aide :

```bash
node caporalCli.js --help
node caporalCli.js help <commande>
```

Quelques exemples :

```bash
# Lire un planning
node caporalCli.js import-pla data/normal/01_Gross_Claire.pla

# Importer un agenda .ics
node caporalCli.js import-ics data/ics/durand_normal.ics --semaine 2026-12-07

# Vérifier les conflits
node caporalCli.js conflits data/normal

# Consulter les statistiques d'un domicile
node caporalCli.js stats data/normal -d "M. Alberti Jean"

# Exporter un planning .pla
node caporalCli.js export-pla data/normal alberti.pla -d "M. Alberti Jean"
```

Les commandes `conflits` et `stats` acceptent des fichiers `.pla` ou `.ics`, ainsi que des
dossiers qui en contiennent. L'aide de chaque commande décrit ses options.

> **À savoir :** la commande `export-pla` n'est pas encore entièrement reliée au chargement
> des plannings. Elle peut donc indiquer qu'un domicile ou un intervenant est introuvable.

## Tests

Lancer toute la suite de tests :

```bash
npm test
```

Pour lancer les tests d'un module seulement :

```bash
npx jasmine spec/pla-parser-spec.js
```

## Fichiers du projet

- `src/` contient le code des commandes et des fonctionnalités.
- `spec/` contient les tests automatisés.
- `data/` contient des exemples de plannings et d'agendas.

Pour plus de détails sur les exemples de données, consultez [`data/README.md`](data/README.md).
