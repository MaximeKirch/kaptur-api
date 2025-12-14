#!/bin/bash

# Configuration
API_URL="http://localhost:3000/process-voice"
FILE_PATH="/Users/maxime/Downloads/test_court.m4a" # Mets un fichier LÉGER (< 500ko si possible)
CONCURRENCY=1000
BATCH_SIZE=50 # On envoie par vagues de 50 pour épargner ton Mac

# Couleurs
GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m'

# 1. Vérification du Token
if [ -z "$1" ]; then
  echo -e "${RED}Erreur : Token manquant.${NC}"
  echo "Usage : ./stress_test.sh <VOTRE_TOKEN_JWT>"
  exit 1
fi

TOKEN=$1

# Vérification du fichier
if [ ! -f "$FILE_PATH" ]; then
  echo -e "${RED}Erreur : Fichier audio introuvable à : $FILE_PATH${NC}"
  exit 1
fi

echo -e "${GREEN}🚀 Démarrage du Stress Test : $CONCURRENCY requêtes...${NC}"
echo "---------------------------------------------------"

START_TIME=$(date +%s)

# 2. La Boucle Infernale
for (( i=1; i<=CONCURRENCY; i++ ))
do
   # Envoi silencieux (-s), output uniquement le HTTP Code
   # On utilise & pour mettre en arrière-plan (parallèle)
   response=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API_URL" \
     -H "Authorization: Bearer $TOKEN" \
     -F "audio=@$FILE_PATH") &

   # Affichage minimaliste pour suivre
   if [ $response == "202" ]; then
      echo -n "."
   else
      echo -n "!"
   fi

   # 3. Gestion de la charge Client (Batching)
   # Tous les 50 envois, on attend que le système souffle un peu (0.1s)
   # pour éviter l'erreur "fork: resource temporarily unavailable"
   if (( $i % BATCH_SIZE == 0 )); then
       echo -e " [$i / $CONCURRENCY envoyés]"
       sleep 0.2
   fi
done

wait # On attend que tous les processus curl soient finis

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

echo ""
echo "---------------------------------------------------"
echo -e "${GREEN}✅ Test terminé en $DURATION secondes.${NC}"
echo "👉 Vérifie maintenant :"
echo "   1. 'docker stats' : Voir la RAM de Redis et Node exploser."
echo "   2. 'docker compose logs -f api-gateway' : Voir la queue dépiler tranquillement."
echo "   3. TablePlus : Voir le nombre de Jobs dans la table 'Job'."
