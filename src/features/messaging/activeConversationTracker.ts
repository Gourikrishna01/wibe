let activeOpenSenderId: string | null = null

export function setActiveOpenSenderId(senderId: string | null): void {
  activeOpenSenderId = senderId
}

export function getActiveOpenSenderId(): string | null {
  return activeOpenSenderId
}
