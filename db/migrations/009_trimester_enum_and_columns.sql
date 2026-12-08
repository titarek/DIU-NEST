-- ============================================================================
-- Migration: 009_trimester_enum_and_columns.sql
-- Purpose:   Transition DIU Nest hall payments from monthly rent to
--            4-month trimester-based billing and seat validity tracking.
-- ============================================================================

-- 1. Extend fee_type_enum with trimester_rent and trimester_renewal
ALTER TYPE fee_type_enum ADD VALUE IF NOT EXISTS 'trimester_rent';
ALTER TYPE fee_type_enum ADD VALUE IF NOT EXISTS 'trimester_renewal';

-- 2. Add trimester period & validity columns to payments
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS trimester_name TEXT,
  ADD COLUMN IF NOT EXISTS payment_period_start DATE,
  ADD COLUMN IF NOT EXISTS payment_period_end DATE,
  ADD COLUMN IF NOT EXISTS seat_valid_until DATE;

CREATE INDEX IF NOT EXISTS idx_payments_trimester_valid
  ON payments (trimester_name, seat_valid_until DESC);

-- 3. Add trimester validity tracking to allocations
ALTER TABLE allocations
  ADD COLUMN IF NOT EXISTS current_trimester TEXT,
  ADD COLUMN IF NOT EXISTS seat_valid_until DATE,
  ADD COLUMN IF NOT EXISTS last_payment_id UUID REFERENCES payments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_allocations_seat_valid_until
  ON allocations (seat_valid_until);

-- 4. Add trimester_fee_bdt to halls and rooms (4 months = 18000 BDT default)
ALTER TABLE halls
  ADD COLUMN IF NOT EXISTS trimester_fee_bdt INT DEFAULT 18000;

ALTER TABLE rooms
  ADD COLUMN IF NOT EXISTS trimester_rent DECIMAL(10, 2);
