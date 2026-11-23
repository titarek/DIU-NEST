-- ============================================================================
-- Migration: 007_hall_profile_details.sql
-- Adds editable display, media, contact, and structural fields to halls.
-- ============================================================================

ALTER TABLE halls
  ADD COLUMN IF NOT EXISTS campus VARCHAR(160) DEFAULT 'Daffodil Smart City, Ashulia',
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS warden_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(40),
  ADD COLUMN IF NOT EXISTS floors_count INT,
  ADD COLUMN IF NOT EXISTS rooms_count INT,
  ADD COLUMN IF NOT EXISTS amenities JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS fixed_rent_bdt INT DEFAULT 4500;
