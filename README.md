# Generation du calendrier des matchs de l'Azurea Basket

## 1. Objectif

L'objectif de ce projet est de proposer une génération automatique du calendrier de tous les matchs des équipes de Basket de l'Azurea en se basant sur l'API de la FFBB.

## 2. Workflow
- Le NAS exécute tous les jours un script qui interroge l'API FFBB, génère les rencontres (`matchs.json`), signale les nouvelles competitions (`ajout-competition.json`) et met à jour les onglets futurs du classeur `GRILLES_PAR_JOURNEE_2026-2027.xlsx`, puis publie les modifications sur GitHub.

- Le fichier `index.html` s'appuie sur le fichier `matchs.json` pour mettre à jour le calendrier.
- Le classeur `.xlsx` est mis à jour à partir de la semaine en cours. Les entraîneurs sont définis dans un tableau de `scripts/update-weekly-grids.mjs`, indexé par le code `CATEG` de l'onglet `EQUIPES` ; la poule n'entre pas dans la correspondance. Le script conserve une ligne vide avant `EXTERIEUR` et applique le format des lignes de rencontre aux lignes ajoutées ou non formatées.

- Le dépôt Git local du NAS est le répertoire de travail unique. Le fichier `matchs.json` est généré directement à la racine du projet.

- 2 workflow GithubAction pour gérer les anomalies:
    - Envoyer une notification si le fichier `matchs.json` n'est pas généré toutes les 24h
    - Envoyer une notification si une nouvelle competition est trouvée via le fichier `ajout-competition.json`

## 2. Configuration 

- Le guide développeur pour la publication automatique depuis le `NAS` se trouve sous [Guide Developpeur](./GuideDeveloppeur.md):
    - Configuration du NAS
    - Configuration Github
    - Gestion de l'API FFBB
    - Explication du fichier `publication-automatique.sh` 
- Le script à saisir dans le Planificateur de tâches DSM est conservé dans [TacheNasPublicationMatchs.txt](./TacheNasPublicationMatchs.txt). Il supprime et re-clone le dépôt, installe les dépendances Node.js, puis lance la génération et la publication.
- La configuration de `GithubAction` se trouve sous [Configuration GithubAction](./Config-GithubAction.md)
- La configuration du `PC Windows` pour le developpement:
    - Installation de VsCode
    - Installation d'un client Git
    - Utilisation de Git bash pour executer le script `publication-automatique.sh`
        - bien penser a faire un git Pull avant de l'executer

## index.html

- Le fichier `index.html` a été généré par l'IA
- A retenir:
    - Création de plusieurs tableau correspondant:
        - Aux rencontres des équipes engagées (par exemple: const U15_MATCHES = [];). Les tableaux de rencontres sont alimentés automatiquement par `matchs.json`
            - Le tableau `DIVERS` permet de récupérer toutes les rencontres non catégorisées dans `competition-config.json`. Normalement on ne récupère que les matchs de Coupe
        - EVENTS : événements du club. A renseigner à la main
        - HOLIDAYS : jours fériés. A renseigner à la main
        - SCHOOL_HOLIDAYS : vacances scolairesAux evenements du club. A renseigner à la main
        - `competition-config.json` centralise la correspondance entre les libellés FFBB, les tableaux du calendrier, les codes CATEG du classeur Excel et les entraîneurs.
            - Ajouter une nouvelle compétition dans ce fichier unique dès qu'elle est détectée par `generate-matchs.mjs`.

## generate-matchs.mjs
- Création du fichier des rencontres dans `matchs.json`
- Mise à jour du fihcier `ajout-competition.json` si une nouvelle competition est detectée
- Interroge l'API REST publique `https://ffbb-api.desimone.fr` sans jeton d'API
- Recupere le numero officiel via `/api/v1/rencontre/{rencontre_id}` pour remplir la colonne B des grilles
- Récupère les organismes FFBB `10141` (Azurea) et `10145` (CTC / Antibes) sur la saison en cours
- A retenir:
    - Toutes les compétitions connues sont référencées dans `competition-config.json`.
    - Le script détecte une nouvelle compétition absente de cette configuration et l'inscrit dans une log et dans le fichier `ajout-competition.json`.

## workflow github Action
- 2 workflow GithubAction pour gérer les anomalies:
    - **matchs-erreurGeneration.yml**: Envoyer une notification si le fichier `matchs.json` n'est pas généré toutes les 24h (lancé à 3h00 du matin)
    - **ajout-competition.yml**:Envoyer une notification si une nouvelle competition est trouvée via le fichier `ajout-competition.json`