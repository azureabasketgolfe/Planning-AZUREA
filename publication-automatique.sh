#!/bin/sh
# ==================================================
# 1. Configuration
# ==================================================

# ==================================================
# Déterminer automatiquement la racine du projet Git
# ==================================================
REPO="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)" || exit 1
REPOLOG="$(CDPATH= cd -- "$REPO/.." && pwd)" || exit 1

HOME_DIR="${HOME:?ERREUR : variable HOME absente}"

export GIT_SSH_COMMAND="ssh -i $HOME_DIR/.ssh/github_azurea_multi -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes"

LOG="$REPOLOG/publication-automatique.log"
if [ "${GITHUB_ACTIONS:-}" != "true" ]; then
    exec >> "$LOG" 2>&1
fi
echo
echo "=================================================="
echo "DEBUT AUTOMATISATION : $(date)"
echo "Projet : $REPO"
echo "=================================================="

# ==================================================
# 2. Générer les matchs
# ==================================================
cd "$REPO" || exit 1

echo "=== GENERATION FFBB ==="
node "$REPO/scripts/generate-matchs.mjs"
RESULT=$?

if [ "$RESULT" -ne 0 ]; then
    echo "ERREUR : génération FFBB échouée."
    exit 1
fi

if [ ! -s "$REPO/matchs.json" ]; then
    echo "ERREUR : matchs.json absent ou vide."
    exit 1
fi

if [ ! -s "$REPO/GRILLES_PAR_JOURNEE_2026-2027.xlsx" ]; then
    echo "ERREUR : classeur GRILLES_PAR_JOURNEE_2026-2027.xlsx absent ou vide."
    exit 1
fi

echo "=== GENERATION TERMINEE ==="
ls -l "$REPO/matchs.json"
ls -l "$REPO/GRILLES_PAR_JOURNEE_2026-2027.xlsx"

# ==================================================
# 3. Commit et publication
# ==================================================
# Identite utilisee pour les commits Git
git config user.name "Azurea Basket Bot" || exit 1
git config user.email "azurea-basket-bot@users.noreply.github.com" || exit 1

echo "=== VERIFICATION DES MODIFICATIONS ==="
git status --short

git add matchs.json GRILLES_PAR_JOURNEE_2026-2027.xlsx || exit 1

if git diff --cached --quiet -- matchs.json GRILLES_PAR_JOURNEE_2026-2027.xlsx; then
    echo "Aucune modification : rien à publier."
    echo "FIN AUTOMATISATION : $(date)"
    exit 0
fi

# Ajout du fichier ajout-competition.json si il a changé
if ! git diff --quiet -- "$REPO/ajout-competition.json"; then
    echo "Le fichier $REPO/ajout-competition.json a été modifié."
    git add "$REPO/ajout-competition.json"
else
    echo "Aucune modification de ajout-competition.json"
fi

echo "=== COMMIT ==="
git commit -m "Mise a jour automatique des matchs" || exit 1

echo "=== PUSH GITHUB ==="
git push origin main || exit 1

echo "=== PUBLICATION REUSSIE ==="
echo "FIN AUTOMATISATION : $(date)"
