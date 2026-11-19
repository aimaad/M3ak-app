#!/bin/bash
# Captures réelles de l'app (jeu de démonstration « Atlas Location ») pour la vidéo.
cd /tmp/claude-0/shots
OUT=/tmp/claude-0/video/shots
run() { node shots.js "$1" "$OUT/$2.png" owner "$3" standard "${4:-[]}" ; }
for L in fr ar; do
  LOC=$([ "$L" = fr ] && echo fr-FR || echo ar)
  run /accueil home-$L $LOC
  run /flotte fleet-$L $LOC
  run /flotte/v1 vehicle-$L $LOC
  run /flotte/v1 vehicle2-$L $LOC '[{"scroll":760}]'
  run /locations rentals-$L $LOC
  run /locations/nouveau newrental-$L $LOC
  run /clients clients-$L $LOC
  run /contrats contracts-$L $LOC
  run /rapports reports-$L $LOC
  run /notifications notifs-$L $LOC
  run /locations/calendrier calendar-$L $LOC
  run /flotte/nouveau addcar-$L $LOC
  run /entreprise company-$L $LOC
  run /equipe team-$L $LOC
  run /journal journal-$L $LOC
done
run /flotte/v1/modifier dues-fr fr-FR '[{"label":"Échéances"}]'
run /flotte/v1/modifier dues-ar ar '[{"label":"المواعيد"}]'
echo DONE
