-- ============================================================================
-- Migration: 011_co_curriculum_activities.sql
-- Purpose:   Collect optional co-curricular & leadership details directly
--            on student hall seat applications for transparent merit marking.
-- ============================================================================

ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS co_curricular_level TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS co_curricular_details TEXT;
