-- ============================================================================
-- Migration: 003_document_verification.sql
-- Module:    Document Verification (FR-VER-01, FR-VER-02, FR-VER-03, FR-VER-05)
-- ============================================================================

ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS assigned_verifier_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resubmission_deadline TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resubmitted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_applications_assigned_verifier
  ON applications (assigned_verifier_id, status);

ALTER TABLE application_documents
  ADD COLUMN IF NOT EXISTS sha256_hash VARCHAR(64),
  ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1;

ALTER TABLE student_documents
  ADD COLUMN IF NOT EXISTS sha256_hash VARCHAR(64),
  ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_student_documents_sha256
  ON student_documents (sha256_hash)
  WHERE sha256_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_application_documents_sha256
  ON application_documents (sha256_hash)
  WHERE sha256_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS document_review_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL,
  application_id UUID REFERENCES applications(id) ON DELETE CASCADE,
  version INT NOT NULL DEFAULT 1,
  previous_status VARCHAR(40),
  new_status VARCHAR(40) NOT NULL,
  remarks TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_doc_review_history_app
  ON document_review_history (application_id, reviewed_at DESC);

CREATE TABLE IF NOT EXISTS verification_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  document_id UUID,
  flag_type VARCHAR(60) NOT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'high',
  reason TEXT NOT NULL,
  linked_record_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_verification_flags_app_status
  ON verification_flags (application_id, status);

INSERT INTO settings (key, value, description)
VALUES (
  'correctionWindowHours',
  '72'::jsonb,
  'Configurable resubmission window in hours when a verifier marks documents as needs_correction'
)
ON CONFLICT (key) DO NOTHING;
