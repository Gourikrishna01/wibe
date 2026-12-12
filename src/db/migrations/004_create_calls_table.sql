-- Migration: 004_create_calls_table.sql
-- Creates one-to-one audio/video call history table with status tracking and indexes.

CREATE TABLE IF NOT EXISTS calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  caller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  call_type VARCHAR(10) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ringing',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  answered_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT calls_distinct_participants CHECK (caller_id <> receiver_id),
  CONSTRAINT calls_valid_type CHECK (call_type IN ('audio', 'video')),
  CONSTRAINT calls_valid_status CHECK (
    status IN ('ringing', 'accepted', 'rejected', 'missed', 'ended')
  ),
  CONSTRAINT calls_non_negative_duration CHECK (duration_seconds >= 0)
);

CREATE INDEX IF NOT EXISTS idx_calls_caller_created
  ON calls (caller_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_calls_receiver_created
  ON calls (receiver_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_calls_active_status
  ON calls (status)
  WHERE status IN ('ringing', 'accepted');
