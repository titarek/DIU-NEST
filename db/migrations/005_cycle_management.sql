-- ============================================================================
-- Migration: 005_cycle_management.sql
-- Module:    5.3 Application Cycle Management (FR-CYC-01..05)
-- ============================================================================

ALTER TYPE cycle_status ADD VALUE IF NOT EXISTS 'scheduled';
ALTER TYPE cycle_status ADD VALUE IF NOT EXISTS 'archived';

ALTER TABLE application_cycles
  ADD COLUMN IF NOT EXISTS target_halls JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS seat_quotas JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS cycle_deadline_extensions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES application_cycles(id) ON DELETE CASCADE,
  previous_close_at TIMESTAMPTZ NOT NULL,
  new_close_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL,
  extended_by UUID REFERENCES users(id) ON DELETE SET NULL,
  extended_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cycle_deadline_ext_cycle
  ON cycle_deadline_extensions (cycle_id, extended_at DESC);
