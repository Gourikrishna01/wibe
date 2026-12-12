import bcrypt from 'bcrypt'

const BCRYPT_SALT_ROUNDS = 12

/**
 * Hashes a plain-text password using bcrypt.
 */
export async function hashPassword(plainTextPassword: string): Promise<string> {
  if (!plainTextPassword) {
    throw new Error('Password must not be empty')
  }
  return bcrypt.hash(plainTextPassword, BCRYPT_SALT_ROUNDS)
}

/**
 * Verifies a plain-text password against a stored bcrypt hash.
 */
export async function verifyPassword(
  plainTextPassword: string,
  passwordHash: string,
): Promise<boolean> {
  if (!plainTextPassword || !passwordHash) {
    return false
  }
  return bcrypt.compare(plainTextPassword, passwordHash)
}
