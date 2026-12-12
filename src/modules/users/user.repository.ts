import { getDbPool } from '../../config/db'
import { isUserVisibleOnline } from '../messaging/presenceRegistry'
import {
  UserConflictError,
  UserValidationError,
  type CreateUserRecord,
  type DiscoverUser,
  type PublicUser,
  type UpdateUserProfileRecord,
  type UserWithPassword,
} from './user.types'

interface DbUserRow {
  id: string
  full_name: string
  username: string
  email: string
  profile_image: string | null
  date_of_birth: string | null
  gender: string | null
  location: string | null
  bio: string | null
  interests: string[] | null
  created_at: Date | string
  updated_at: Date | string
}

interface DbUserWithPasswordRow extends DbUserRow {
  password_hash: string
}

interface DbDiscoverUserRow {
  id: string
  full_name: string
  username: string
  profile_image: string | null
  gender: string | null
  location: string | null
  bio: string | null
  interests: string[] | null
  created_at: Date | string
  show_online_status: boolean | null
}

const PUBLIC_USER_COLUMNS = `id, full_name, username, email, profile_image, TO_CHAR(date_of_birth, 'YYYY-MM-DD') AS date_of_birth, gender, location, bio, interests, created_at, updated_at`
const DISCOVER_USER_COLUMNS = `
  u.id,
  u.full_name,
  u.username,
  u.profile_image,
  u.gender,
  u.location,
  u.bio,
  u.interests,
  u.created_at,
  COALESCE(us.show_online_status, TRUE) AS show_online_status
`

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function mapPublicUser(row: DbUserRow): PublicUser {
  return {
    id: row.id,
    fullName: row.full_name,
    username: row.username,
    email: row.email,
    profileImage: row.profile_image,
    dateOfBirth: row.date_of_birth ?? null,
    gender: row.gender ?? null,
    location: row.location ?? null,
    bio: row.bio ?? null,
    interests: Array.isArray(row.interests) ? row.interests : [],
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

function mapDiscoverUser(row: DbDiscoverUserRow): DiscoverUser {
  const showOnline = row.show_online_status ?? true
  return {
    id: row.id,
    fullName: row.full_name,
    username: row.username,
    profileImage: row.profile_image,
    gender: row.gender ?? null,
    location: row.location ?? null,
    bio: row.bio ?? null,
    interests: Array.isArray(row.interests) ? row.interests : [],
    createdAt: toIsoString(row.created_at),
    isOnline: isUserVisibleOnline(row.id, showOnline),
  }
}

function getPgErrorDetails(err: unknown): { code?: string; constraint?: string } {
  if (typeof err !== 'object' || err === null) {
    return {}
  }
  const record = err as { code?: unknown; constraint?: unknown }
  return {
    code: typeof record.code === 'string' ? record.code : undefined,
    constraint: typeof record.constraint === 'string' ? record.constraint : undefined,
  }
}

function mapConstraintError(err: unknown): never {
  const { code, constraint } = getPgErrorDetails(err)

  if (code === '23505') {
    if (constraint?.includes('email')) {
      throw new UserConflictError('Email is already registered')
    }
    if (constraint?.includes('username')) {
      throw new UserConflictError('Username is already taken')
    }
    throw new UserConflictError('User already exists')
  }

  if (code === '23514' || code === '22007' || code === '22008') {
    throw new UserValidationError('User profile data violates database constraints')
  }

  throw err
}

export async function createUserRecord(input: CreateUserRecord): Promise<PublicUser> {
  const pool = getDbPool()

  try {
    const result = await pool.query<DbUserRow>(
      `INSERT INTO users (full_name, username, email, password_hash, profile_image, bio)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${PUBLIC_USER_COLUMNS}`,
      [
        input.fullName,
        input.username,
        input.email,
        input.passwordHash,
        input.profileImage,
        input.bio,
      ],
    )

    return mapPublicUser(result.rows[0])
  } catch (err) {
    mapConstraintError(err)
  }
}

export async function updateUserProfileRecord(
  userId: string,
  input: UpdateUserProfileRecord,
): Promise<PublicUser | null> {
  const pool = getDbPool()

  try {
    const result = await pool.query<DbUserRow>(
      `UPDATE users
       SET full_name = $1,
           username = $2,
           date_of_birth = $3::date,
           gender = $4,
           location = $5,
           bio = $6,
           interests = $7::text[],
           profile_image = $8
       WHERE id = $9
       RETURNING ${PUBLIC_USER_COLUMNS}`,
      [
        input.fullName,
        input.username,
        input.dateOfBirth,
        input.gender,
        input.location,
        input.bio,
        input.interests,
        input.profileImage,
        userId,
      ],
    )

    return result.rows[0] ? mapPublicUser(result.rows[0]) : null
  } catch (err) {
    mapConstraintError(err)
  }
}

export async function updateUserProfileImageRecord(
  userId: string,
  profileImage: string | null,
): Promise<PublicUser | null> {
  const pool = getDbPool()
  const result = await pool.query<DbUserRow>(
    `UPDATE users
     SET profile_image = $1
     WHERE id = $2
     RETURNING ${PUBLIC_USER_COLUMNS}`,
    [profileImage, userId],
  )
  return result.rows[0] ? mapPublicUser(result.rows[0]) : null
}

export async function findUserById(id: string): Promise<PublicUser | null> {
  const pool = getDbPool()

  try {
    const result = await pool.query<DbUserRow>(
      `SELECT ${PUBLIC_USER_COLUMNS}
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [id],
    )
    return result.rows[0] ? mapPublicUser(result.rows[0]) : null
  } catch (err) {
    const { code } = getPgErrorDetails(err)
    if (code === '22P02') {
      throw new UserValidationError('Invalid user id format')
    }
    throw err
  }
}

export async function findUserByUsername(username: string): Promise<PublicUser | null> {
  const pool = getDbPool()
  const result = await pool.query<DbUserRow>(
    `SELECT ${PUBLIC_USER_COLUMNS}
     FROM users
     WHERE LOWER(username) = LOWER($1)
     LIMIT 1`,
    [username],
  )
  return result.rows[0] ? mapPublicUser(result.rows[0]) : null
}

export async function findUserByEmail(email: string): Promise<PublicUser | null> {
  const pool = getDbPool()
  const result = await pool.query<DbUserRow>(
    `SELECT ${PUBLIC_USER_COLUMNS}
     FROM users
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [email],
  )
  return result.rows[0] ? mapPublicUser(result.rows[0]) : null
}

export async function findUserWithPasswordByEmail(
  email: string,
): Promise<UserWithPassword | null> {
  const pool = getDbPool()
  const result = await pool.query<DbUserWithPasswordRow>(
    `SELECT ${PUBLIC_USER_COLUMNS}, password_hash
     FROM users
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [email],
  )

  const row = result.rows[0]
  if (!row) {
    return null
  }

  return {
    ...mapPublicUser(row),
    passwordHash: row.password_hash,
  }
}

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, '\\$&')
}

export async function findDiscoverableUsers(
  excludeUserId: string,
  search?: string,
  limit = 50,
): Promise<DiscoverUser[]> {
  const pool = getDbPool()
  const trimmedSearch = search?.trim() ?? ''

  if (trimmedSearch.length > 0) {
    const pattern = `%${escapeLikePattern(trimmedSearch)}%`
    const result = await pool.query<DbDiscoverUserRow>(
      `SELECT ${DISCOVER_USER_COLUMNS}
       FROM users u
       LEFT JOIN user_settings us ON us.user_id = u.id
       WHERE u.id <> $1
         AND NOT EXISTS (
           SELECT 1 FROM blocked_users b
           WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
              OR (b.blocker_id = u.id AND b.blocked_id = $1)
         )
         AND (
           u.full_name ILIKE $2 ESCAPE '\\'
           OR u.username ILIKE $2 ESCAPE '\\'
         )
       ORDER BY u.created_at DESC
       LIMIT $3`,
      [excludeUserId, pattern, limit],
    )
    return result.rows.map(mapDiscoverUser)
  }

  const result = await pool.query<DbDiscoverUserRow>(
    `SELECT ${DISCOVER_USER_COLUMNS}
     FROM users u
     LEFT JOIN user_settings us ON us.user_id = u.id
     WHERE u.id <> $1
       AND NOT EXISTS (
         SELECT 1 FROM blocked_users b
         WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
            OR (b.blocker_id = u.id AND b.blocked_id = $1)
       )
     ORDER BY u.created_at DESC
     LIMIT $2`,
    [excludeUserId, limit],
  )

  return result.rows.map(mapDiscoverUser)
}

export async function findPublicProfileById(id: string): Promise<DiscoverUser | null> {
  const pool = getDbPool()

  try {
    const result = await pool.query<DbDiscoverUserRow>(
      `SELECT ${DISCOVER_USER_COLUMNS}
       FROM users u
       LEFT JOIN user_settings us ON us.user_id = u.id
       WHERE u.id = $1
       LIMIT 1`,
      [id],
    )
    return result.rows[0] ? mapDiscoverUser(result.rows[0]) : null
  } catch (err) {
    const { code } = getPgErrorDetails(err)
    if (code === '22P02') {
      throw new UserValidationError('Invalid user id format')
    }
    throw err
  }
}
