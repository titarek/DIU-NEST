-- ============================================================================
-- Migration: 001_init_diu_nest_schema.sql
-- System:    DIU Nest — Smart Hall Seat Application & Allocation System
-- Target:    PostgreSQL 16+ on Neon.tech (run via DIRECT_URL)
-- Timezone:  All TIMESTAMPTZ columns store UTC; Asia/Dhaka (UTC+6) in app layer
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PostgreSQL ENUM Types
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_status') THEN
    CREATE TYPE user_status AS ENUM ('active', 'suspended', 'deactivated');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'role_name') THEN
    CREATE TYPE role_name AS ENUM (
      'student',
      'hall_admin',
      'verification_officer',
      'provost',
      'accounts_officer',
      'super_admin'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'gender_type') THEN
    CREATE TYPE gender_type AS ENUM ('male', 'female', 'other');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'hall_gender_type') THEN
    CREATE TYPE hall_gender_type AS ENUM ('male', 'female');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'income_band_type') THEN
    CREATE TYPE income_band_type AS ENUM (
      'below_15k',
      '15k_30k',
      '30k_50k',
      '50k_100k',
      'above_100k'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'cycle_status') THEN
    CREATE TYPE cycle_status AS ENUM (
      'draft',
      'open',
      'closed',
      'ranked',
      'published',
      'completed'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'room_type_enum') THEN
    CREATE TYPE room_type_enum AS ENUM ('single', 'double', 'triple', 'quad', 'dormitory');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'application_status') THEN
    CREATE TYPE application_status AS ENUM (
      'draft',
      'submitted',
      'under_verification',
      'correction_required',
      'verified',
      'scored_ranked',
      'shortlisted',
      'waitlisted',
      'seat_offered',
      'seat_accepted_payment',
      'allocated_checked_in',
      'rejected_ineligible',
      'offer_expired_declined'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'document_type') THEN
    CREATE TYPE document_type AS ENUM (
      'id_card',
      'admission_proof',
      'income_certificate',
      'photograph',
      'other'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'doc_verification_status') THEN
    CREATE TYPE doc_verification_status AS ENUM (
      'pending',
      'approved',
      'rejected',
      'needs_correction'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'waitlist_status') THEN
    CREATE TYPE waitlist_status AS ENUM ('waiting', 'promoted', 'expired');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'hall_status') THEN
    CREATE TYPE hall_status AS ENUM ('active', 'inactive', 'maintenance');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'room_status') THEN
    CREATE TYPE room_status AS ENUM ('available', 'full', 'maintenance');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'seat_status') THEN
    CREATE TYPE seat_status AS ENUM ('available', 'reserved', 'occupied', 'maintenance');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'allocation_status') THEN
    CREATE TYPE allocation_status AS ENUM (
      'offered',
      'accepted',
      'allocated',
      'checked_in',
      'vacated',
      'expired',
      'declined'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fee_type_enum') THEN
    CREATE TYPE fee_type_enum AS ENUM ('confirmation', 'monthly_rent', 'deposit', 'fine');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_status') THEN
    CREATE TYPE payment_status AS ENUM ('pending', 'success', 'failed', 'refunded');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_channel') THEN
    CREATE TYPE notification_channel AS ENUM ('in_app', 'email', 'sms');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'complaint_priority') THEN
    CREATE TYPE complaint_priority AS ENUM ('low', 'medium', 'high', 'urgent');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'complaint_status') THEN
    CREATE TYPE complaint_status AS ENUM ('open', 'in_progress', 'resolved', 'closed');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'transfer_status') THEN
    CREATE TYPE transfer_status AS ENUM ('pending', 'approved', 'rejected', 'completed', 'cancelled');
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 2. Trigger Helpers (updated_at & Append-Only Audit Log Protection)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE operations are prohibited';
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 3. Section A — Identity & RBAC
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id VARCHAR(20) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone VARCHAR(20) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  status user_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name role_name NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS student_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  department VARCHAR(120) NOT NULL,
  program VARCHAR(120) NOT NULL,
  batch VARCHAR(40) NOT NULL,
  semester INT NOT NULL CHECK (semester >= 1 AND semester <= 16),
  cgpa DECIMAL(3, 2) NOT NULL CHECK (cgpa >= 0.00 AND cgpa <= 4.00),
  gender gender_type NOT NULL,
  home_district VARCHAR(80) NOT NULL,
  home_upazila VARCHAR(80) NOT NULL,
  address TEXT NOT NULL,
  guardian_name VARCHAR(120) NOT NULL,
  guardian_phone VARCHAR(20) NOT NULL,
  income_band income_band_type,
  photo_url VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. Section C (Inventory Base) — Halls, Rooms, Seats
--    (Created before applications so applications.preferred_hall_id can reference halls)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS halls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL UNIQUE,
  gender_type hall_gender_type NOT NULL,
  capacity INT NOT NULL CHECK (capacity >= 0),
  warden_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status hall_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id UUID NOT NULL REFERENCES halls(id) ON DELETE CASCADE,
  floor_no INT NOT NULL CHECK (floor_no >= 0),
  room_no VARCHAR(20) NOT NULL,
  room_type VARCHAR(40) NOT NULL,
  capacity INT NOT NULL CHECK (capacity > 0),
  monthly_rent DECIMAL(10, 2) NOT NULL CHECK (monthly_rent >= 0),
  status room_status NOT NULL DEFAULT 'available',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hall_id, room_no)
);

CREATE TABLE IF NOT EXISTS seats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  seat_no VARCHAR(20) NOT NULL,
  status seat_status NOT NULL DEFAULT 'available',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, seat_no)
);

-- ----------------------------------------------------------------------------
-- 5. Section B — Application Cycles & Applications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS application_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  academic_term VARCHAR(60) NOT NULL,
  open_at TIMESTAMPTZ NOT NULL,
  close_at TIMESTAMPTZ NOT NULL,
  status cycle_status NOT NULL DEFAULT 'draft',
  rules_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_application_cycles_dates CHECK (close_at > open_at)
);

CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_no VARCHAR(40) NOT NULL UNIQUE,
  cycle_id UUID NOT NULL REFERENCES application_cycles(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES student_profiles(user_id) ON DELETE RESTRICT,
  preferred_hall_id UUID REFERENCES halls(id) ON DELETE SET NULL,
  room_type room_type_enum NOT NULL DEFAULT 'quad',
  status application_status NOT NULL DEFAULT 'draft',
  total_score DECIMAL(6, 2) CHECK (total_score IS NULL OR (total_score >= 0.00 AND total_score <= 100.00)),
  rank INT CHECK (rank IS NULL OR rank > 0),
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS application_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  doc_type document_type NOT NULL,
  file_key VARCHAR(500) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL CHECK (size_bytes > 0),
  verification_status doc_verification_status NOT NULL DEFAULT 'pending',
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  remarks TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS scoring_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES application_cycles(id) ON DELETE CASCADE,
  criterion VARCHAR(80) NOT NULL,
  weight DECIMAL(5, 2) NOT NULL CHECK (weight >= 0.00 AND weight <= 100.00),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cycle_id, criterion)
);

CREATE TABLE IF NOT EXISTS score_breakdowns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  criterion VARCHAR(80) NOT NULL,
  raw_value VARCHAR(120),
  normalized_points DECIMAL(5, 2) NOT NULL CHECK (normalized_points >= 0.00 AND normalized_points <= 100.00),
  weight DECIMAL(5, 2) NOT NULL CHECK (weight >= 0.00 AND weight <= 100.00),
  weighted_score DECIMAL(6, 2) NOT NULL CHECK (weighted_score >= 0.00),
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (application_id, criterion)
);

CREATE TABLE IF NOT EXISTS waitlist_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES application_cycles(id) ON DELETE CASCADE,
  application_id UUID NOT NULL UNIQUE REFERENCES applications(id) ON DELETE CASCADE,
  hall_id UUID NOT NULL REFERENCES halls(id) ON DELETE RESTRICT,
  rank_position INT NOT NULL CHECK (rank_position > 0),
  status waitlist_status NOT NULL DEFAULT 'waiting',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. Section C (Allocations) — Seat Allocations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE RESTRICT,
  seat_id UUID NOT NULL REFERENCES seats(id) ON DELETE RESTRICT,
  offered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  offer_expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  check_in_date DATE,
  check_out_date DATE,
  status allocation_status NOT NULL DEFAULT 'offered',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_allocations_offer_window CHECK (offer_expires_at > offered_at),
  CONSTRAINT chk_allocations_checkout CHECK (check_out_date IS NULL OR check_in_date IS NULL OR check_out_date >= check_in_date)
);

-- ----------------------------------------------------------------------------
-- 7. Section D — Finance, Operations & Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fee_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id UUID NOT NULL REFERENCES halls(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES application_cycles(id) ON DELETE RESTRICT,
  fee_type fee_type_enum NOT NULL,
  amount DECIMAL(10, 2) NOT NULL CHECK (amount >= 0.00),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hall_id, cycle_id, fee_type)
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id UUID NOT NULL REFERENCES allocations(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  fee_type fee_type_enum NOT NULL,
  amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0.00),
  gateway VARCHAR(60) NOT NULL,
  gateway_txn_id VARCHAR(120) NOT NULL UNIQUE,
  status payment_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel notification_channel NOT NULL DEFAULT 'in_app',
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id UUID REFERENCES halls(id) ON DELETE SET NULL,
  target_role role_name,
  title VARCHAR(200) NOT NULL,
  content TEXT NOT NULL,
  published_by UUID REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  hall_id UUID NOT NULL REFERENCES halls(id) ON DELETE RESTRICT,
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  category VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  priority complaint_priority NOT NULL DEFAULT 'medium',
  status complaint_status NOT NULL DEFAULT 'open',
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS transfer_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  current_allocation_id UUID NOT NULL REFERENCES allocations(id) ON DELETE RESTRICT,
  target_hall_id UUID REFERENCES halls(id) ON DELETE SET NULL,
  target_seat_id UUID REFERENCES seats(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  status transfer_status NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  description TEXT,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(100) NOT NULL,
  entity VARCHAR(80) NOT NULL,
  entity_id VARCHAR(80) NOT NULL,
  before_data JSONB,
  after_data JSONB,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. Critical Partial Unique Indexes (Database-Level Integrity Enforcement)
-- ----------------------------------------------------------------------------

-- Rule 1: One active application per student per cycle
CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_one_active_per_student_cycle
  ON applications (cycle_id, student_id)
  WHERE status NOT IN ('rejected_ineligible', 'offer_expired_declined');

-- Rule 2: One active allocation per seat
CREATE UNIQUE INDEX IF NOT EXISTS idx_allocations_one_active_per_seat
  ON allocations (seat_id)
  WHERE status IN ('offered', 'accepted', 'allocated', 'checked_in');

-- Rule 3: One active allocation per application
CREATE UNIQUE INDEX IF NOT EXISTS idx_allocations_one_active_per_application
  ON allocations (application_id)
  WHERE status IN ('offered', 'accepted', 'allocated', 'checked_in');

-- ----------------------------------------------------------------------------
-- 9. Performance & Analytical Indexes (B-tree & GIN)
-- ----------------------------------------------------------------------------

-- Verification queues: filter by cycle + status ordered by submission time
CREATE INDEX IF NOT EXISTS idx_applications_verification_queue
  ON applications (cycle_id, status, submitted_at);

-- Ranking & shortlisting: filter by cycle + status ordered by highest total_score
CREATE INDEX IF NOT EXISTS idx_applications_ranking
  ON applications (cycle_id, status, total_score DESC);

-- JSONB GIN indexes for rules_config and audit_logs snapshots
CREATE INDEX IF NOT EXISTS idx_application_cycles_rules_config_gin
  ON application_cycles USING GIN (rules_config);

CREATE INDEX IF NOT EXISTS idx_audit_logs_after_data_gin
  ON audit_logs USING GIN (after_data);

-- Supporting operational lookup indexes
CREATE INDEX IF NOT EXISTS idx_seats_room_status
  ON seats (room_id, status);

CREATE INDEX IF NOT EXISTS idx_payments_user_created
  ON payments (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications (user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_lookup
  ON audit_logs (entity, entity_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 10. Triggers
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_student_profiles_updated_at ON student_profiles;
CREATE TRIGGER trg_student_profiles_updated_at
  BEFORE UPDATE ON student_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_halls_updated_at ON halls;
CREATE TRIGGER trg_halls_updated_at
  BEFORE UPDATE ON halls
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_rooms_updated_at ON rooms;
CREATE TRIGGER trg_rooms_updated_at
  BEFORE UPDATE ON rooms
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_seats_updated_at ON seats;
CREATE TRIGGER trg_seats_updated_at
  BEFORE UPDATE ON seats
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_application_cycles_updated_at ON application_cycles;
CREATE TRIGGER trg_application_cycles_updated_at
  BEFORE UPDATE ON application_cycles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_applications_updated_at ON applications;
CREATE TRIGGER trg_applications_updated_at
  BEFORE UPDATE ON applications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_allocations_updated_at ON allocations;
CREATE TRIGGER trg_allocations_updated_at
  BEFORE UPDATE ON allocations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_payments_updated_at ON payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_waitlist_entries_updated_at ON waitlist_entries;
CREATE TRIGGER trg_waitlist_entries_updated_at
  BEFORE UPDATE ON waitlist_entries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_complaints_updated_at ON complaints;
CREATE TRIGGER trg_complaints_updated_at
  BEFORE UPDATE ON complaints
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_transfer_requests_updated_at ON transfer_requests;
CREATE TRIGGER trg_transfer_requests_updated_at
  BEFORE UPDATE ON transfer_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

DROP TRIGGER IF EXISTS trg_notices_updated_at ON notices;
CREATE TRIGGER trg_notices_updated_at
  BEFORE UPDATE ON notices
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();
