const fs = require('fs');
const colors = require('colors');
const cli = require("@caporal/core").default;
const PlaExporter = require('./src/PlaExporter');

cli
    .version('adom-planning-cli')
    .version('1.0.0')

    // Personne 1 : Import .pla (SPEC 1)
    .command('import-pla', 'Importer et valider un fichier .pla')
    .argument('<file>', 'Le fichier .pla a importer')
    .action(({ args, options, logger }) => {
        // require local : seule la .action de Personne 1 est modifiée dans ce fichier
        const PlaParser = require('./src/PlaParser');
        let planning;
        try {
            planning = PlaParser.lireFichier(args.file);
        } catch (e) {
            if (!(e instanceof PlaParser.PlaErreur)) {
                throw e;
            }
            logger.error(("Fichier refuse. " + e.message).red);
            process.exitCode = 1;
            return;
        }

        // Nombre de creneaux occupes sur la semaine
        let nbInterventions = 0;
        planning.grille.forEach(function (jour) {
            jour.forEach(function (c) { if (c !== null) { nbInterventions++; } });
        });

        logger.info(("Fichier .pla valide : " + planning.fichier).green);
        logger.info("Type          : " + planning.type);
        logger.info("Nom           : " + planning.name);
        logger.info((planning.type === 'domicile' ? "Adresse       : " : "Profession    : ") + planning.detail);
        logger.info("Interventions : " + nbInterventions + " creneau(x) de 30 min sur la semaine");

        if (planning.avertissements.length > 0) {
            logger.warn((planning.avertissements.length +
                " avertissement(s) : ecarts a la grammaire toleres").yellow);
            planning.avertissements.forEach(function (a) {
                logger.warn("  ligne " + a.ligne + " " + a.message);
            });
        }
    })

    // Personne 2 : Import & Export .ics (SPEC 2 et SPEC 5)
    .command('import-ics', 'Importer un fichier .ics')
    .argument('<file>', 'Le fichier .ics a importer')
    .action(({ args, options, logger }) => {
        logger.info("TODO Personne 2 : import-ics sur " + args.file);
    })

    .command('export-ics', 'Exporter un planning vers un fichier .ics')
    .argument('<source>', 'Fichier source')
    .argument('<sortie>', 'Fichier .ics de sortie')
    .action(({ args, options, logger }) => {
        logger.info("TODO Personne 2 : export-ics vers " + args.sortie);
    })

    // Personne 3 : Conflits + Statistiques (SPEC 3 et SPEC 4)
    .command('conflits', 'Detecter les conflits dans les plannings')
    .argument('<dossier>', 'Dossier contenant les plannings')
    .action(({ args, options, logger }) => {
        logger.info("TODO Personne 3 : conflits dans " + args.dossier);
    })

    .command('stats', 'Afficher les statistiques des interventions')
    .argument('<dossier>', 'Dossier contenant les plannings')
    .action(({ args, options, logger }) => {
        logger.info("TODO Personne 3 : stats dans " + args.dossier);
    })


    // Personne 4 : Export .pla filtre (SPEC 6, 7 et 8)
    .command('export-pla', 'Exporter le planning filtre d un domicile ou d un intervenant en .pla')
    .argument('<dossier>', 'Dossier source des plannings')
    .argument('<sortie>', 'Fichier .pla de sortie')
    .option('-d, --domicile <nom>', 'Filtrer par nom de domicile')
    .option('-i, --intervenant <nom>', 'Filtrer par nom d intervenant')
    .action(({ args, options, logger }) => {
        var exporter = new PlaExporter();
        var listePlannings = []; 

        if (options.domicile) {
            exporter.exporterDomicile(listePlannings, options.domicile, args.sortie);
            logger.info("Export domicile termine : " + args.sortie);
        } else if (options.intervenant) {
            exporter.exporterIntervenant(listePlannings, options.intervenant, args.sortie);
            logger.info("Export intervenant termine : " + args.sortie);
        } else {
            logger.info("Il faut preciser -d <domicile> ou -i <intervenant>");
        }
    });

cli.run(process.argv.slice(2));