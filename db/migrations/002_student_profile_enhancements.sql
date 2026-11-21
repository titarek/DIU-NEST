-- ============================================================================
-- Migration: 002_student_profile_enhancements.sql
-- Module:    5.2 Student Profile Management (FR-PROF-01..05)
-- ============================================================================

ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS blood_group VARCHAR(10),
  ADD COLUMN IF NOT EXISTS nid_or_birth_reg VARCHAR(40),
  ADD COLUMN IF NOT EXISTS nationality VARCHAR(60) DEFAULT 'Bangladeshi',
  ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS guardian_relationship VARCHAR(60),
  ADD COLUMN IF NOT EXISTS guardian_occupation VARCHAR(80),
  ADD COLUMN IF NOT EXISTS guardian_address TEXT,
  ADD COLUMN IF NOT EXISTS home_division VARCHAR(60),
  ADD COLUMN IF NOT EXISTS post_office VARCHAR(80),
  ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20),
  ADD COLUMN IF NOT EXISTS distance_km DECIMAL(7, 2),
  ADD COLUMN IF NOT EXISTS distance_category VARCHAR(40),
  ADD COLUMN IF NOT EXISTS academic_data_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS academic_data_source VARCHAR(30) NOT NULL DEFAULT 'student';

CREATE TABLE IF NOT EXISTS student_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doc_type VARCHAR(40) NOT NULL,
  file_key VARCHAR(500) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL CHECK (size_bytes > 0),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, doc_type)
);

CREATE INDEX IF NOT EXISTS idx_student_documents_user
  ON student_documents (user_id, doc_type);

CREATE TABLE IF NOT EXISTS distance_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district VARCHAR(80) NOT NULL,
  upazila VARCHAR(80) NOT NULL,
  distance_km DECIMAL(7, 2) NOT NULL,
  distance_category VARCHAR(40) NOT NULL,
  provider VARCHAR(40) NOT NULL DEFAULT 'osrm',
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (district, upazila)
);
