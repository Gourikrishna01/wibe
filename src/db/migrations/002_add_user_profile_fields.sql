-- Migration: 002_add_user_profile_fields.sql
-- Adds extended profile columns (date_of_birth, gender, location, interests) to users.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS gender VARCHAR(40),
  ADD COLUMN IF NOT EXISTS location VARCHAR(120),
  ADD COLUMN IF NOT EXISTS interests TEXT[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'users_dob_reasonable'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_dob_reasonable
      CHECK (
        date_of_birth IS NULL
        OR (date_of_birth >= DATE '1900-01-01' AND date_of_birth <= CURRENT_DATE)
      );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'users_interests_max_count'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_interests_max_count
      CHECK (cardinality(interests) <= 20);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_location
  ON users (LOWER(location))
  WHERE location IS NOT NULL;
