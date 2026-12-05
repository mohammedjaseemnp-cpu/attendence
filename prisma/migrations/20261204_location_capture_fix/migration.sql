-- ============================================================
-- Phase 7: SQL Migration — Desktop Location Capture & Office IP Verification
-- Adds server_time, latitude, longitude, accuracy_m, source, public_ip,
-- office_match, branch_name, status_label, error_message, selfie_ref, flags
-- ============================================================

DO $$ BEGIN
  CREATE TYPE "LocationSource" AS ENUM ('gps_wifi', 'cached', 'ip_estimate', 'none');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "LocationStatusLabel" AS ENUM ('IN_OFFICE', 'APPROXIMATE', 'OUTSIDE_OFFICE_REVIEW', 'NO_LOCATION');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "office_branch_ips" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "branch_id" TEXT NOT NULL,
  "branch_name" TEXT NOT NULL,
  "public_ip" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "office_branch_ips_branch_id_public_ip_key" UNIQUE ("branch_id", "public_ip")
);

CREATE INDEX IF NOT EXISTS "office_branch_ips_public_ip_idx" ON "office_branch_ips" ("public_ip");

ALTER TABLE "attendance_logs"
  ADD COLUMN IF NOT EXISTS "server_time" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "accuracy_m" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "source" "LocationSource" NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS "public_ip" TEXT,
  ADD COLUMN IF NOT EXISTS "office_match" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "branch_name" TEXT,
  ADD COLUMN IF NOT EXISTS "status_label" "LocationStatusLabel" NOT NULL DEFAULT 'NO_LOCATION',
  ADD COLUMN IF NOT EXISTS "error_message" TEXT,
  ADD COLUMN IF NOT EXISTS "selfie_ref" TEXT,
  ADD COLUMN IF NOT EXISTS "flags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "check_out_server_time" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "check_out_latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "check_out_longitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "check_out_accuracy_m" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "check_out_source" "LocationSource",
  ADD COLUMN IF NOT EXISTS "check_out_public_ip" TEXT,
  ADD COLUMN IF NOT EXISTS "check_out_office_match" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "check_out_branch_name" TEXT,
  ADD COLUMN IF NOT EXISTS "check_out_status_label" "LocationStatusLabel",
  ADD COLUMN IF NOT EXISTS "check_out_error_message" TEXT,
  ADD COLUMN IF NOT EXISTS "check_out_selfie_ref" TEXT,
  ADD COLUMN IF NOT EXISTS "check_out_flags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "attendance_logs_status_label_idx" ON "attendance_logs" ("status_label");
CREATE INDEX IF NOT EXISTS "attendance_logs_office_match_idx" ON "attendance_logs" ("office_match");
CREATE INDEX IF NOT EXISTS "attendance_logs_flags_gin_idx" ON "attendance_logs" USING GIN ("flags");
