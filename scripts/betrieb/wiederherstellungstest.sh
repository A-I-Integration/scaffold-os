#!/usr/bin/env bash
# SCAFFOLD OS – Wiederherstellungstest (Phase 223)
#
# Spielt die neueste Sicherung in eine TEMPORÄRE Testdatenbank ein, zählt Tabellen
# und Zeilen und löscht die Testdatenbank wieder. Die echte Datenbank wird nicht berührt.
#
# Einstellungen aus /etc/scaffold-os/sicherung.env (wie sicherung.sh) plus:
#   AGE_IDENTITAET    Pfad zur privaten age-Schlüsseldatei (nur für den Test, nicht auf dem Produktivserver aufbewahren)
#   TEST_ADMIN_URL    Verbindung zu einer Datenbank, in der Testdatenbanken angelegt werden dürfen
#                     (postgresql://benutzer:passwort@host:5432/postgres)
set -euo pipefail

ENV_DATEI="${SICHERUNG_ENV:-/etc/scaffold-os/sicherung.env}"
[ -r "$ENV_DATEI" ] || { echo "Einstellungen fehlen: $ENV_DATEI" >&2; exit 2; }
# shellcheck disable=SC1090
. "$ENV_DATEI"
: "${SICHERUNG_ZIEL:?SICHERUNG_ZIEL fehlt}"
: "${AGE_IDENTITAET:?AGE_IDENTITAET fehlt}"
: "${TEST_ADMIN_URL:?TEST_ADMIN_URL fehlt}"

NEUESTE="$(find "$SICHERUNG_ZIEL" -name 'scaffold-os_*.dump.age' -type f -printf '%T@ %p\n' | sort -n | tail -1 | cut -d' ' -f2-)"
[ -n "$NEUESTE" ] || { echo "Keine Sicherung gefunden in $SICHERUNG_ZIEL" >&2; exit 3; }
ALTER_MIN="$(( ( $(date +%s) - $(stat -c %Y "$NEUESTE") ) / 60 ))"
echo "Neueste Sicherung: $NEUESTE (vor $ALTER_MIN Minuten)"
if [ "$ALTER_MIN" -gt 1560 ]; then
  echo "WARNUNG: Die neueste Sicherung ist älter als 26 Stunden." >&2
fi

TESTDB="wiederherstellungstest_$(date +%Y%m%d_%H%M%S)"
TEST_URL="${TEST_ADMIN_URL%/*}/$TESTDB"
TEMP_DUMP="$(mktemp)"
cleanup() {
  rm -f "$TEMP_DUMP"
  psql "$TEST_ADMIN_URL" -qc "drop database if exists \"$TESTDB\"" >/dev/null 2>&1 || true
}
trap cleanup EXIT

age -d -i "$AGE_IDENTITAET" -o "$TEMP_DUMP" "$NEUESTE"
psql "$TEST_ADMIN_URL" -qc "create database \"$TESTDB\""
# Rollen und Erweiterungen der Supabase-Umgebung können in einer leeren Testdatenbank fehlen:
# Fehler dabei sind erwartbar und stoppen den Test nicht, entscheidend ist die Prüfung unten.
pg_restore --no-owner --no-privileges --dbname="$TEST_URL" "$TEMP_DUMP" 2>"$TEMP_DUMP.fehler" || true

TABELLEN="$(psql "$TEST_URL" -Atc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")"
KUNDEN="$(psql "$TEST_URL" -Atc "select count(*) from public.customers" 2>/dev/null || echo "-")"
RECHNUNGEN="$(psql "$TEST_URL" -Atc "select count(*) from public.invoices" 2>/dev/null || echo "-")"
echo "Tabellen in public: $TABELLEN"
echo "Zeilen customers: $KUNDEN, invoices: $RECHNUNGEN"
echo "Meldungen beim Einspielen: $(wc -l < "$TEMP_DUMP.fehler") Zeilen (Datei $TEMP_DUMP.fehler, wird mit gelöscht)"
rm -f "$TEMP_DUMP.fehler"

if [ "$TABELLEN" -lt 10 ]; then
  echo "FEHLER: Die Wiederherstellung enthält zu wenige Tabellen." >&2
  exit 4
fi
echo "Wiederherstellungstest bestanden. Testdatenbank wird gelöscht."
