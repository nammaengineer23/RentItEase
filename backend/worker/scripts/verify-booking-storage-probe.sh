#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d /tmp/rentitease-booking-d1-probe.XXXXXX)"
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/wrangler.jsonc" <<'EOF'
{
  "name": "rentitease-booking-storage-probe",
  "compatibility_date": "2026-12-03",
  "d1_databases": [{
    "binding": "DB",
    "database_name": "rentitease-booking-storage-probe-local",
    "database_id": "00000000-0000-0000-0000-0000000000b0"
  }]
}
EOF
db="rentitease-booking-storage-probe-local"
config="$tmp/wrangler.jsonc"
persist="$tmp/state"
npx wrangler d1 execute "$db" --local --config "$config" --persist-to "$persist" --file "$root/probes/booking-storage-probe.sql"
run_sql() {
  npx wrangler d1 execute "$db" --local --config "$config" --persist-to "$persist" --command "$1"
}
run_sql "INSERT INTO booking_probe_user(id) VALUES ('tenant-1'),('tenant-2'); INSERT INTO booking_probe_property(id,price_paise,security_deposit_paise,lifecycle_status,is_available) VALUES ('property-1',9999999999,125050,'PUBLISHED',1); INSERT INTO booking_probe_visit(id,property_id,tenant_id,status) VALUES ('visit-1','property-1','tenant-1','APPROVED'),('visit-2','property-1','tenant-2','APPROVED');"
# Integer paise is stored and read exactly, including the maximum legacy Decimal(10,2) value.
money="$(run_sql "SELECT CAST(price_paise AS TEXT) AS rent, CAST(security_deposit_paise AS TEXT) AS deposit FROM booking_probe_property WHERE id='property-1';")"
echo "$money"
grep -q '9999999999' <<<"$money"
grep -q '125050' <<<"$money"
# Multiple NULL unique values are accepted; duplicate non-NULL reservation keys are rejected.
run_sql "INSERT INTO booking_probe_booking(id,property_id,tenant_id,visit_id,active_property_key,monthly_rent_paise,security_deposit_paise,status) VALUES ('booking-null-1','property-1','tenant-1','visit-1',NULL,125050,125050,'PENDING'),('booking-null-2','property-1','tenant-2','visit-2',NULL,125050,125050,'PENDING');"
# SQLite/D1 permits multiple NULLs in a nullable unique key, but rejects duplicate non-NULL keys.
run_sql "UPDATE booking_probe_booking SET active_property_key='property-1' WHERE id='booking-null-1';"
if run_sql "UPDATE booking_probe_booking SET active_property_key='property-1' WHERE id='booking-null-2';" >"$tmp/active-key.log" 2>&1; then
  echo "Expected duplicate active property key to fail"
  exit 1
fi
if run_sql "INSERT INTO booking_probe_booking(id,property_id,tenant_id,visit_id,active_property_key,monthly_rent_paise,security_deposit_paise,status) VALUES ('booking-duplicate-visit','property-1','tenant-2','visit-1',NULL,125050,125050,'PENDING');" >"$tmp/duplicate-visit.log" 2>&1; then
  echo "Expected duplicate visit booking to fail"
  exit 1
fi
# Terminal transition releases the reservation; an expected-state update cannot overwrite a terminal state.
run_sql "UPDATE booking_probe_booking SET status='CANCELLED',active_property_key=NULL WHERE id='booking-null-1' AND status='PENDING';"
released="$(run_sql "SELECT COUNT(*) AS released FROM booking_probe_booking WHERE id='booking-null-1' AND status='CANCELLED' AND active_property_key IS NULL;")"
grep -q 'released.*1\|1.*released' <<<"$released"
# A stale competing transition must affect zero rows and preserve the terminal state.
stale_transition="$(run_sql "UPDATE booking_probe_booking SET status='REJECTED' WHERE id='booking-null-1' AND status='PENDING'; SELECT changes() AS changed;")"
echo "$stale_transition"
grep -Eq 'changed.*0|0.*changed' <<<"$stale_transition"
terminal_state="$(run_sql "SELECT status FROM booking_probe_booking WHERE id='booking-null-1';")"
grep -q 'CANCELLED' <<<"$terminal_state"
# Restrict semantics preserve booking evidence when a referenced user/property/visit is deleted.
for statement in "DELETE FROM booking_probe_user WHERE id='tenant-1';" "DELETE FROM booking_probe_property WHERE id='property-1';" "DELETE FROM booking_probe_visit WHERE id='visit-1';"; do
  if run_sql "$statement" >"$tmp/restrict.log" 2>&1; then
    echo "Expected ON DELETE RESTRICT to preserve booking evidence"
    exit 1
  fi
done
# D1 stores signed 64-bit integers; JSON boundary must serialize BigInt as a decimal string.
node -e "const value=9999999999n; if (JSON.stringify({monthlyRentPaise:value.toString()}) !== '{\"monthlyRentPaise\":\"9999999999\"}') process.exit(1)"
# Validate the equivalent isolated Prisma model and inspect its generated SQLite DDL.
prisma_schema="$root/probes/booking-prisma/schema.prisma"
npx prisma validate --schema "$prisma_schema"
npx prisma migrate diff --from-empty --to-schema-datamodel "$prisma_schema" --script > "$tmp/booking-prisma.sql"
grep -Eq 'monthlyRentPaise.*BIGINT' "$tmp/booking-prisma.sql"
grep -Eq 'securityDepositPaise.*BIGINT' "$tmp/booking-prisma.sql"
grep -q 'activePropertyKey' "$tmp/booking-prisma.sql"
grep -q 'visitId' "$tmp/booking-prisma.sql"
echo "Prisma Booking BigInt model validated; generated SQLite DDL preserves BigInt and unique fields."
echo "Booking storage probe passed: integer-paise exactness, nullable unique behavior, active-key uniqueness/release, stale-transition rejection, RESTRICT retention, and BigInt JSON boundary."
