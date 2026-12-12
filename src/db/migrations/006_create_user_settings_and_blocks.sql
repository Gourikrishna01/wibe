-- Migration: 006_create_user_settings_and_blocks.sql
-- Creates user_settings and blocked_users tables for privacy, notification preferences, and blocking.

CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  show_online_status BOOLEAN NOT NULL DEFAULT TRUE,
  who_can_message VARCHAR(20) NOT NULL DEFAULT 'everyone',
  message_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  incoming_call_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  missed_call_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT user_settings_who_can_message_valid CHECK (
    who_can_message IN ('everyone', 'connections', 'nobody')
  )
);

CREATE TABLE IF NOT EXISTS blocked_users (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT blocked_users_not_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_blocked_users_blocked_id
  ON blocked_users (blocked_id);
