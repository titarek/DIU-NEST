-- ============================================================================
-- Migration: 004_hall_seat_application.sql
-- Module:    5.4 Hall Seat Application (FR-APP-01..08)
-- ============================================================================

ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS hall_preferences JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS special_category VARCHAR(60) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS special_category_notes TEXT,
  ADD COLUMN IF NOT EXISTS withdrawn_at TIMESTAMPTZ;

CREATE SEQUENCE IF NOT EXISTS app_number_seq START 1001;

CREATE TABLE IF NOT EXISTS application_status_history (
  id BIGSERIAL PRIMARY KEY,
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  from_status VARCHAR(40),
  to_status VARCHAR(40) NOT NULL,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role VARCHAR(40),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_status_history_app
  ON application_status_history (application_id, created_at ASC);
