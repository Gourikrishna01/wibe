import { useState } from 'react'
import { resolveMediaUrl } from '../services/httpClient'

interface UserAvatarProps {
  fullName: string
  profileImage?: string | null
  size?: 'sm' | 'md' | 'lg' | 'xl'
  showPresence?: boolean
  isOnline?: boolean
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs rounded-xl',
  md: 'h-12 w-12 text-sm rounded-xl',
  lg: 'h-16 w-16 text-xl rounded-2xl',
  xl: 'h-24 w-24 text-2xl rounded-3xl',
}

const DOT_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  sm: 'h-2.5 w-2.5 -right-0.5 -bottom-0.5',
  md: 'h-3 w-3 -right-0.5 -bottom-0.5',
  lg: 'h-3.5 w-3.5 right-0 bottom-0',
  xl: 'h-4 w-4 right-0.5 bottom-0.5',
}

export function UserAvatar({
  fullName,
  profileImage,
  size = 'md',
  showPresence = false,
  isOnline = false,
}: UserAvatarProps) {
  const resolvedSrc = resolveMediaUrl(profileImage)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  const initials =
    fullName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'W'

  const showImage = Boolean(resolvedSrc) && failedSrc !== resolvedSrc

  return (
    <div className="relative inline-flex shrink-0">
      {showImage ? (
        <img
          src={resolvedSrc!}
          alt={`${fullName}'s profile`}
          onError={() => setFailedSrc(resolvedSrc)}
          className={`${SIZE_CLASSES[size]} border border-slate-200 object-cover shadow-lg dark:border-white/15`}
        />
      ) : (
        <div
          aria-label={`${fullName} avatar`}
          className={`${SIZE_CLASSES[size]} flex items-center justify-center bg-gradient-to-br from-violet-500 via-indigo-500 to-blue-500 font-bold text-white shadow-lg shadow-indigo-950/60`}
        >
          {initials}
        </div>
      )}

      {showPresence && (
        <span
          title={isOnline ? 'Online' : 'Offline'}
          className={`absolute rounded-full ring-2 ring-white dark:ring-[#060A1A] ${DOT_CLASSES[size]} ${
            isOnline ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-slate-400 dark:bg-slate-500'
          }`}
        />
      )}
    </div>
  )
}
