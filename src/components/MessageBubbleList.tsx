import { useMemo } from 'react'
import { formatMessageTime } from '../features/messaging/formatTime'
import { isMessageSentByUser } from '../features/messaging/messageOwnership'
import type { ChatMessage, ChatParticipant } from '../types/chat'
import { UserAvatar } from './UserAvatar'

interface MessageBubbleListProps {
  messages: ChatMessage[]
  currentUserId: string | null | undefined
  participant: Pick<ChatParticipant, 'fullName' | 'profileImage'> | null
  highlightedUnreadIds?: string[]
}

export function MessageBubbleList({
  messages,
  currentUserId,
  participant,
  highlightedUnreadIds = [],
}: MessageBubbleListProps) {
  const firstUnreadIndex = useMemo(
    () => messages.findIndex((item) => highlightedUnreadIds.includes(item.id)),
    [messages, highlightedUnreadIds],
  )

  return (
    <div className="flex w-full flex-col gap-3">
      {messages.map((msg, index) => {
        const isSentByMe = isMessageSentByUser(msg, currentUserId)
        const isHighlightedUnread = highlightedUnreadIds.includes(msg.id)
        const showUnreadDivider =
          firstUnreadIndex >= 0 && index === firstUnreadIndex

        return (
          <div
            key={msg.id}
            data-message-alignment={isSentByMe ? 'right' : 'left'}
            className="w-full space-y-2"
          >
            {showUnreadDivider && (
              <div className="flex items-center gap-3 py-1">
                <div className="h-px flex-1 bg-violet-300/70 dark:bg-violet-500/35" />
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-violet-700 uppercase dark:bg-violet-500/20 dark:text-violet-300">
                  Unread messages
                </span>
                <div className="h-px flex-1 bg-violet-300/70 dark:bg-violet-500/35" />
              </div>
            )}

            <div
              className={`flex w-full items-end gap-2.5 ${
                isSentByMe ? 'justify-end' : 'justify-start'
              }`}
            >
              {!isSentByMe && (
                <UserAvatar
                  fullName={participant?.fullName ?? 'Member'}
                  profileImage={participant?.profileImage ?? null}
                  size="sm"
                />
              )}

              <div
                className={`min-w-0 rounded-2xl px-4 py-2.5 shadow-md ${
                  isSentByMe
                    ? 'ml-auto max-w-[82%] rounded-br-sm bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 text-white sm:max-w-[70%]'
                    : isHighlightedUnread
                      ? 'mr-auto max-w-[78%] rounded-bl-sm border border-violet-300 bg-violet-50/90 text-slate-900 ring-1 ring-violet-400/40 sm:max-w-[66%] dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-slate-100'
                      : 'mr-auto max-w-[78%] rounded-bl-sm border border-slate-200 bg-white text-slate-900 sm:max-w-[66%] dark:border-white/10 dark:bg-slate-800/95 dark:text-slate-100'
                }`}
              >
                <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
                  {msg.message}
                </p>
                <div
                  className={`mt-1 flex items-center gap-1.5 text-[10px] ${
                    isSentByMe
                      ? 'justify-end text-indigo-100/85'
                      : 'justify-start text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isHighlightedUnread && (
                    <span className="rounded bg-violet-600/15 px-1.5 py-0.5 text-[9px] font-bold text-violet-700 uppercase dark:bg-violet-400/20 dark:text-violet-200">
                      New
                    </span>
                  )}
                  <span>{formatMessageTime(msg.createdAt)}</span>
                  {isSentByMe && (
                    <span>{msg.isRead ? '· Read' : '· Sent'}</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
