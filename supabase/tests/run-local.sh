#!/usr/bin/env bash
# Rejoue TOUTES les migrations (0001 → dernière) sur une base PostgreSQL locale VIERGE, puis chaque
# scénario supabase/tests/*.test.sql dans sa propre base neuve.
#
# Usage (PostgreSQL local, sans Supabase) :
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres ./supabase/tests/run-local.sh            # toute la suite
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres ./supabase/tests/run-local.sh chat signatures   # quelques scénarios
#   VERBOSE=1 … ./supabase/tests/run-local.sh                                              # liste aussi les « OK »
#
# Le script se termine en ERREUR (code non nul) dès que :
#   * une vérification est en échec (« FAIL ») ;
#   * une erreur SQL apparaît dans un fichier (même une instruction isolée : elle fausse la suite du scénario) ;
#   * un fichier s'arrête avant sa dernière vérification (moins de résultats que de vérifications écrites, ou résumé final absent) ;
#   * une migration échoue.
# À la fin, il affiche le nombre de vérifications réussies et échouées par fichier.
# NE PAS lancer sur un vrai projet Supabase (il crée des bases de test).
set -uo pipefail
cd "$(dirname "$0")/../.."

if [ "$#" -gt 0 ]; then tests=(); for name in "$@"; do tests+=("supabase/tests/${name%.test.sql}.test.sql"); done; else tests=(supabase/tests/*.test.sql); fi

summary=()
total_ok=0; total_fail=0; problems=0
for test in "${tests[@]}"; do
  base=$(basename "$test" .test.sql)
  db="m3ak_test_$(echo "$base" | tr -c 'a-z0-9\n' '_')"
  psql -q -d postgres -c "drop database if exists $db" -c "create database $db" 2>&1 | grep -v NOTICE
  export PGDATABASE="$db"
  psql -q -v ON_ERROR_STOP=1 -f supabase/tests/stub.sql >/dev/null || exit 1
  for migration in supabase/migrations/*.sql; do
    out=$(psql -q -v ON_ERROR_STOP=1 -f "$migration" 2>&1 | grep -v NOTICE)
    if [ -n "$out" ]; then echo "ERREUR migration $migration"; echo "$out"; exit 1; fi
  done

  # Le fichier est suivi d'une ligne témoin : si elle n'apparaît pas, le scénario s'est arrêté en route.
  out=$({ cat "$test"; echo "select '##FIN-DU-FICHIER##' as fin;"; } | psql -q 2>&1)
  ok=$(echo "$out" | grep -cE "^ OK " || true)
  fail=$(echo "$out" | grep -cE "^ FAIL" || true)
  sql_errors=$(echo "$out" | grep -E "ERROR:" || true)
  # Nombre de vérifications écrites dans le fichier (appels de ck / try, hors définitions).
  expected=$(grep -vE "^(create function|grant execute|--)" "$test" | grep -oE "pg_temp\.(ck|try)\(" | wc -l)
  seen=$((ok + fail))
  status="ok"
  echo "== $base : $ok réussies, $fail en échec"
  [ "${VERBOSE:-0}" = "1" ] && echo "$out" | grep -E "^ OK "
  if [ "$fail" -gt 0 ]; then echo "$out" | grep -E "^ FAIL"; status="ÉCHEC"; fi
  if [ -n "$sql_errors" ]; then echo "  Erreurs SQL dans $test :"; echo "$sql_errors" | sed 's/^/    /'; status="ERREUR SQL"; fi
  if ! echo "$out" | grep -q "##FIN-DU-FICHIER##"; then echo "  Le fichier s'est arrêté avant la fin (ligne témoin absente)."; status="INCOMPLET"; fi
  if [ "$seen" -lt "$expected" ]; then echo "  Seulement $seen résultats pour $expected vérifications écrites : le fichier s'est arrêté avant sa dernière vérification."; status="INCOMPLET"; fi
  [ "$status" != "ok" ] && problems=$((problems + 1))
  total_ok=$((total_ok + ok)); total_fail=$((total_fail + fail))
  summary+=("$(printf '%-34s %4d réussies %3d échecs  %s' "$base" "$ok" "$fail" "$status")")
done
unset PGDATABASE

echo
echo "================ Résumé par fichier ================"
printf '%s\n' "${summary[@]}"
echo "Total : $total_ok vérifications réussies, $total_fail en échec, $problems fichier(s) à corriger."
exit $((problems > 0 ? 1 : 0))
