const fs = require('fs');
const colors = require('colors');
const cli = require("@caporal/core").default;
const PlaExporter = require('./src/PlaExporter');

cli
    .version('adom-planning-cli')
    .version('1.0.0')

    // Import .pla (SPEC 1)
    .command('import-pla', 'Importer et valider un fichier .pla')
    .argument('<file>', 'Le fichier .pla a importer')
    .action(({ args, options, logger }) => {
        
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

    // Import & Export .ics (SPEC 2 et SPEC 5)
    .command('import-ics', 'Importer un fichier .ics')
    .argument('<file>', 'Le fichier .ics a importer')
    .option('--semaine <date>', 'Lundi de la semaine a importer (AAAA-MM-JJ), par defaut celle du premier evenement')
    .option('--nom <nom>', 'Nom du professionnel (par defaut : nom de l agenda ou du fichier)')
    .option('--profession <profession>', 'Profession du professionnel (par defaut : Professionnel liberal)')
    .option('--pla <fichier>', 'Ecrire aussi le planning importe dans un fichier .pla')
    .action(({ args, options, logger }) => {
        // require local : seules les .action de Personne 2 sont modifiées dans ce fichier
        const IcsService = require('./src/IcsService');
        try {
            const planning = IcsService.lireFichierIcs(args.file, {
                semaine: options.semaine,
                nom: options.nom,
                profession: options.profession
            });

            let nbInterventions = 0;
            planning.grille.forEach(function (jour) {
                jour.forEach(function (c) { if (c !== null) { nbInterventions++; } });
            });

            logger.info(("Fichier .ics valide : " + planning.fichier).green);
            logger.info("Type          : " + planning.type);
            logger.info("Nom           : " + planning.name);
            logger.info("Profession    : " + planning.detail);
            logger.info("Semaine du    : " + planning.semaine + " (lundi)");
            logger.info("Interventions : " + nbInterventions + " creneau(x) de 30 min sur la semaine");

            if (planning.avertissements.length > 0) {
                logger.warn((planning.avertissements.length + " avertissement(s)").yellow);
                planning.avertissements.forEach(function (a) {
                    logger.warn("  " + a.message);
                });
            }

            if (options.pla) {
                if (!/\.pla$/i.test(String(options.pla))) {
                    throw new IcsService.IcsErreur("le fichier --pla doit avoir l'extension « .pla »", null);
                }
                const PlaExporter = require('./src/PlaExporter');
                new PlaExporter().exporterFichier(planning, planning.detail, options.pla);
                logger.info(("Planning ecrit au format .pla : " + options.pla).green);
                const sansAdresse = planning.grille.some(function (jour) {
                    return jour.some(function (c) { return c !== null && c.adresse === null; });
                });
                if (sansAdresse) {
                    logger.warn(("Attention : certains lieux ne sont pas des adresses conformes, " +
                        "ce fichier .pla sera refuse par import-pla tant qu'ils ne sont pas corriges").yellow);
                }
            }
        } catch (e) {
            if (e instanceof IcsService.IcsErreur) {
                logger.error(("Fichier refuse. " + e.message).red);
            } else {
                logger.error(("Import impossible : " + e.message).red);
            }
            process.exitCode = 1;
        }
    })

    .command('export-ics', 'Exporter un planning vers un fichier .ics')
    .argument('<source>', 'Fichier source')
    .argument('<sortie>', 'Fichier .ics de sortie')
    .option('--semaine <date>', 'Lundi de la semaine exportee (AAAA-MM-JJ), par defaut la semaine en cours')
    .action(({ args, options, logger }) => {
        
        const IcsService = require('./src/IcsService');
        const PlaParser = require('./src/PlaParser');
        try {
            const resultat = IcsService.exporterPlaVersIcs(args.source, args.sortie, {
                semaine: options.semaine
            });
            logger.info(("Export .ics termine : " + resultat.sortie).green);
            logger.info("Planning      : " + resultat.planning.name + " (" + resultat.planning.type + ")");
            logger.info("Semaine du    : " + resultat.semaine + " (lundi)");
            logger.info("Evenements    : " + resultat.nbEvenements + " (creneaux consecutifs regroupes)");
        } catch (e) {
            if (e instanceof PlaParser.PlaErreur) {
                logger.error(("Export refuse, planning source invalide. " + e.message).red);
            } else if (e instanceof IcsService.IcsErreur) {
                logger.error(("Export refuse. " + e.message).red);
            } else {
                logger.error(("Export impossible : " + e.message).red);
            }
            process.exitCode = 1;
        }
    })

    // Conflits + Statistiques (SPEC 3 et SPEC 4)
    .command('conflits', 'Detecter les conflits entre intervenants (SPEC3) et entre domiciles (SPEC4)')
    .argument('<fichiers...>', 'Fichiers .pla / .ics, ou dossiers qui en contiennent')
    .option('-t, --type <type>', 'Conflits a detecter', { validator: ['intervenants', 'domiciles', 'tous'], default: 'tous' })
    .option('-s, --semaine <date>', 'Lundi de la semaine des fichiers .ics (AAAA-MM-JJ)', { validator: cli.STRING })
    .option('--json', 'Sortie au format JSON')
    .action(({ args, options, logger }) => {
        // require local : seules les .action de Personne 3 sont modifiées dans ce fichier
        const AnalyseCommandes = require('./src/AnalyseCommandes');
        const resultat = AnalyseCommandes.executerConflits(args.fichiers, options);
        if (resultat.erreur) {
            logger.error(resultat.erreur.red);
        } else {
            process.stdout.write(resultat.sortie + '\n');
        }
        process.exitCode = resultat.code;
    })

    .command('stats', 'Statistiques d un domicile : interventions de la semaine, intervenants par jour')
    .argument('<fichiers...>', 'Fichiers .pla / .ics, ou dossiers qui en contiennent')
    .option('-d, --domicile <nom>', 'Nom du domicile (beneficiaire), ex. "M. Alberti Jean"', { validator: cli.STRING, required: true })
    .option('-s, --semaine <date>', 'Lundi de la semaine des fichiers .ics (AAAA-MM-JJ)', { validator: cli.STRING })
    .option('--json', 'Sortie au format JSON')
    .action(({ args, options, logger }) => {
        
        const AnalyseCommandes = require('./src/AnalyseCommandes');
        const resultat = AnalyseCommandes.executerStats(args.fichiers, options);
        if (resultat.erreur) {
            logger.error(resultat.erreur.red);
        } else {
            process.stdout.write(resultat.sortie + '\n');
        }
        process.exitCode = resultat.code;
    })


    // Personne 4 : Export .pla filtre (SPEC 6, 7 et 8)
    .command('export-pla', 'Exporter le planning filtre d un domicile ou d un intervenant en .pla')
    .argument('<dossier>', 'Dossier source des plannings')
    .argument('<sortie>', 'Fichier .pla de sortie')
    .option('-d, --domicile <nom>', 'Filtrer par nom de domicile')
    .option('-i, --intervenant <nom>', 'Filtrer par nom d intervenant')
    .action(({ args, options, logger }) => {
        const PlanningsAdaptateur = require('./src/PlanningsAdaptateur');
        var exporter = new PlaExporter();

        try {
            var charge = PlanningsAdaptateur.chargerPlannings([args.dossier]);
            var listePlannings = charge.plannings;

            if (options.domicile) {
                exporter.exporterDomicile(listePlannings, options.domicile, args.sortie);
                logger.info(("Export domicile termine : " + args.sortie).green);
            } else if (options.intervenant) {
                exporter.exporterIntervenant(listePlannings, options.intervenant, args.sortie);
                logger.info(("Export intervenant termine : " + args.sortie).green);
            } else {
                logger.error("Il faut preciser -d <domicile> ou -i <intervenant>".red);
                process.exitCode = 1;
            }
        } catch (e) {
            logger.error(("Export impossible : " + e.message).red);
            process.exitCode = 1;
        }
    });

cli.run(process.argv.slice(2));