import type { Server } from 'socket.io'

let ioInstance: Server | null = null

export function setChatIo(io: Server | null): void {
  ioInstance = io
}

export function getChatIo(): Server | null {
  return ioInstance
}

export function isUserConnected(userId: string): boolean {
  if (!ioInstance) {
    return false
  }
  const room = ioInstance.sockets.adapter.rooms.get(`user:${userId}`)
  return Boolean(room && room.size > 0)
}

export function isUserVisibleOnline(
  userId: string,
  showOnlineStatus: boolean,
): boolean {
  return showOnlineStatus && isUserConnected(userId)
}

export function emitPresenceUpdate(userId: string, isOnline: boolean): void {
  ioInstance?.emit('presence:update', { userId, isOnline })
}
