-- ============================================================================
-- Migration: 006_seat_management.sql
-- Module:    5.7 Hall, Room and Seat Management (FR-SEAT-01..09)
-- ============================================================================

ALTER TYPE transfer_status ADD VALUE IF NOT EXISTS 'pending_peer_consent';
ALTER TYPE transfer_status ADD VALUE IF NOT EXISTS 'pending_approval';

ALTER TABLE halls
  ADD COLUMN IF NOT EXISTS code VARCHAR(30),
  ADD COLUMN IF NOT EXISTS description TEXT;

CREATE TABLE IF NOT EXISTS floors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id UUID NOT NULL REFERENCES halls(id) ON DELETE CASCADE,
  floor_no INT NOT NULL CHECK (floor_no >= 0),
  label VARCHAR(60) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hall_id, floor_no)
);

ALTER TABLE rooms
  ADD COLUMN IF NOT EXISTS floor_id UUID REFERENCES floors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS maintenance_reason TEXT,
  ADD COLUMN IF NOT EXISTS maintenance_until TIMESTAMPTZ;

ALTER TABLE seats
  ADD COLUMN IF NOT EXISTS maintenance_reason TEXT,
  ADD COLUMN IF NOT EXISTS maintenance_until TIMESTAMPTZ;

ALTER TABLE transfer_requests
  ADD COLUMN IF NOT EXISTS request_type VARCHAR(20) NOT NULL DEFAULT 'transfer',
  ADD COLUMN IF NOT EXISTS target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS peer_consent_status VARCHAR(30) NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS peer_consented_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS residency_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  allocation_id UUID NOT NULL REFERENCES allocations(id) ON DELETE RESTRICT,
  request_type VARCHAR(20) NOT NULL CHECK (request_type IN ('renewal', 'vacate')),
  planned_date DATE,
  reason TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_residency_requests_student
  ON residency_requests (student_id, status);
