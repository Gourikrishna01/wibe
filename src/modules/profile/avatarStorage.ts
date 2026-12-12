import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { RequestHandler } from 'express'
import multer from 'multer'
import { UserValidationError } from '../users/user.types'

export const UPLOADS_ROOT_DIR = path.resolve(process.cwd(), 'uploads')
export const AVATARS_DIR = path.join(UPLOADS_ROOT_DIR, 'avatars')
const AVATAR_URL_PREFIX = '/uploads/avatars/'
const MAX_AVATAR_BYTES = 5 * 1024 * 1024

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AVATAR_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new UserValidationError('Profile picture must be a JPEG, PNG, WebP, or GIF image'))
      return
    }
    cb(null, true)
  },
})

function detectImageExtension(buffer: Buffer): string | null {
  if (buffer.length < 12) {
    return null
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return '.jpg'
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return '.png'
  }

  // GIF87a / GIF89a
  const gifHeader = buffer.subarray(0, 6).toString('ascii')
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return '.gif'
  }

  // WebP: RIFF....WEBP
  const riff = buffer.subarray(0, 4).toString('ascii')
  const webp = buffer.subarray(8, 12).toString('ascii')
  if (riff === 'RIFF' && webp === 'WEBP') {
    return '.webp'
  }

  return null
}

/**
 * Parses an optional multipart file upload from field "avatar" without blocking JSON requests.
 */
export const optionalAvatarUpload: RequestHandler = (req, res, next) => {
  if (!req.is('multipart/form-data')) {
    next()
    return
  }

  upload.single('avatar')(req, res, (err) => {
    if (!err) {
      next()
      return
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new UserValidationError('Profile picture must be 5 MB or smaller'))
        return
      }
      next(new UserValidationError(`Invalid upload: ${err.message}`))
      return
    }

    next(err)
  })
}

export const requiredAvatarUpload: RequestHandler = (req, res, next) => {
  upload.single('avatar')(req, res, (err) => {
    if (!err) {
      next()
      return
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new UserValidationError('Profile picture must be 5 MB or smaller'))
        return
      }
      next(new UserValidationError(`Invalid upload: ${err.message}`))
      return
    }

    next(err)
  })
}

export async function saveAvatarBuffer(file: Express.Multer.File): Promise<string> {
  const ext = detectImageExtension(file.buffer)
  if (!ext) {
    throw new UserValidationError(
      'Uploaded file content is not a valid JPEG, PNG, WebP, or GIF image',
    )
  }

  await fs.mkdir(AVATARS_DIR, { recursive: true })
  const filename = `${crypto.randomUUID()}${ext}`
  const targetPath = path.join(AVATARS_DIR, filename)
  await fs.writeFile(targetPath, file.buffer)

  return `${AVATAR_URL_PREFIX}${filename}`
}

export async function removeManagedAvatar(profileImage: string | null): Promise<void> {
  if (!profileImage || !profileImage.startsWith(AVATAR_URL_PREFIX)) {
    return
  }

  const filename = path.basename(profileImage)
  if (!filename || filename === '.' || filename === '..') {
    return
  }

  const resolvedPath = path.resolve(AVATARS_DIR, filename)
  if (!resolvedPath.startsWith(AVATARS_DIR + path.sep)) {
    return
  }

  try {
    await fs.unlink(resolvedPath)
  } catch {
    // Ignore missing files on cleanup
  }
}
