-- Migration: 007_add_calls_missed_seen.sql
-- Tracks whether the receiver has viewed or marked missed audio/video calls as read.

ALTER TABLE calls
  ADD COLUMN IF NOT EXISTS receiver_seen_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_calls_receiver_unseen_missed
  ON calls (receiver_id, created_at DESC)
  WHERE status = 'missed' AND receiver_seen_at IS NULL;
