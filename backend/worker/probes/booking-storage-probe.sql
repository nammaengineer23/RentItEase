PRAGMA foreign_keys = ON;
CREATE TABLE booking_probe_user (
  id TEXT PRIMARY KEY
);
CREATE TABLE booking_probe_property (
  id TEXT PRIMARY KEY,
  price_paise INTEGER NOT NULL CHECK(price_paise BETWEEN 0 AND 9999999999),
  security_deposit_paise INTEGER NOT NULL CHECK(security_deposit_paise BETWEEN 0 AND 9999999999),
  lifecycle_status TEXT NOT NULL CHECK(lifecycle_status IN ('PUBLISHED','BOOKED','ARCHIVED')),
  is_available INTEGER NOT NULL CHECK(is_available IN (0,1))
);
CREATE TABLE booking_probe_visit (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES booking_probe_property(id) ON DELETE RESTRICT,
  tenant_id TEXT NOT NULL REFERENCES booking_probe_user(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK(status IN ('PENDING','APPROVED','REJECTED','CANCELLED','COMPLETED'))
);
CREATE TABLE booking_probe_booking (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES booking_probe_property(id) ON DELETE RESTRICT,
  tenant_id TEXT NOT NULL REFERENCES booking_probe_user(id) ON DELETE RESTRICT,
  visit_id TEXT NOT NULL UNIQUE REFERENCES booking_probe_visit(id) ON DELETE RESTRICT,
  active_property_key TEXT UNIQUE,
  monthly_rent_paise INTEGER NOT NULL CHECK(monthly_rent_paise BETWEEN 0 AND 9999999999),
  security_deposit_paise INTEGER NOT NULL CHECK(security_deposit_paise BETWEEN 0 AND 9999999999),
  status TEXT NOT NULL CHECK(status IN ('PENDING','APPROVED','REJECTED','PAYMENT_PENDING','PAID','CANCELLED','COMPLETED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX booking_probe_property_idx ON booking_probe_booking(property_id);
CREATE INDEX booking_probe_tenant_idx ON booking_probe_booking(tenant_id);
CREATE INDEX booking_probe_status_idx ON booking_probe_booking(status);
CREATE INDEX booking_probe_booking_date_idx ON booking_probe_booking(created_at);
CREATE INDEX booking_probe_tenant_created_idx ON booking_probe_booking(tenant_id, created_at);
CREATE INDEX booking_probe_property_status_idx ON booking_probe_booking(property_id, status);
