#!/usr/bin/env bash
# Runs the SQL tests in this folder, each on a fresh database in a throwaway
# Postgres container: schema.sql (the tables the functions read), then the
# migrations the test names on its "-- migrations:" line, in that order
# (a "test-fixtures:<name>" there runs fixtures/<name>.sql at that point, for
# rows a later migration changes), then the test itself, whose ASSERTs stop it at the first failure. Needs Docker;
# the container is removed when the run ends. Nothing reaches Supabase.
#
#   pnpm --filter tulum-api test:sql        every *.test.sql
#   bash supabase/tests/run.sh swipe-deck   one of them
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
migrations="$here/../migrations"
image="${TULUM_SQL_TEST_IMAGE:-postgres:17-alpine}"
container="tulum-sql-tests-$$"

docker run -d --rm --name "$container" -e POSTGRES_PASSWORD=tulum "$image" >/dev/null
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT

# The image restarts Postgres once it has set up the cluster; only the final
# server listens on TCP.
for _ in $(seq 1 60); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

psql() {
  docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"
}

# Supabase's roles, which the migrations grant to and revoke from.
psql -c "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;"

status=0
for test in "$here"/${1:-*}.test.sql; do
  name="$(basename "$test" .test.sql)"
  db="test_${name//-/_}"
  psql -c "CREATE DATABASE $db"
  psql -d "$db" < "$here/schema.sql"
  for migration in $(sed -n 's/^-- migrations: //p' "$test"); do
    case "$migration" in
      test-fixtures:*) psql -d "$db" < "$here/fixtures/${migration#test-fixtures:}.sql" ;;
      *) psql -d "$db" < "$migrations/$migration" ;;
    esac
  done
  if psql -d "$db" < "$test"; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    status=1
  fi
done
exit "$status"
