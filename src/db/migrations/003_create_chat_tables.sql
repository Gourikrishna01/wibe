-- Migration: 003_create_chat_tables.sql
-- Creates one-to-one conversations and messages tables with constraints and indexes.

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_one_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_two_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT conversations_distinct_users CHECK (user_one_id <> user_two_id),
  CONSTRAINT conversations_ordered_users CHECK (user_one_id < user_two_id),
  CONSTRAINT conversations_pair_unique UNIQUE (user_one_id, user_two_id)
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_one
  ON conversations (user_one_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversations_user_two
  ON conversations (user_two_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  message_type VARCHAR(20) NOT NULL DEFAULT 'text',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT messages_not_blank CHECK (char_length(btrim(message)) >= 1),
  CONSTRAINT messages_max_length CHECK (char_length(message) <= 4000),
  CONSTRAINT messages_valid_type CHECK (message_type IN ('text')),
  CONSTRAINT messages_distinct_participants CHECK (sender_id <> receiver_id)
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON messages (conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_messages_unread_receiver
  ON messages (receiver_id, conversation_id)
  WHERE is_read = FALSE;
