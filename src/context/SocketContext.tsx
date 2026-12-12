import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Socket } from 'socket.io-client'
import { useAuth } from '../hooks/useAuth'
import { createChatSocket } from '../services/chatSocket'
import { SocketContext } from './socketContextValue'

export function SocketProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth()
  const [socket, setSocket] = useState<Socket | null>(null)
  const [isConnected, setIsConnected] = useState(false)

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      return
    }

    const client = createChatSocket()
    if (!client) {
      return
    }

    const handleConnect = () => {
      setSocket(client)
      setIsConnected(true)
    }

    const handleDisconnect = () => {
      setIsConnected(false)
    }

    const handleConnectError = () => {
      setIsConnected(false)
    }

    client.on('connect', handleConnect)
    client.on('disconnect', handleDisconnect)
    client.on('connect_error', handleConnectError)

    return () => {
      client.off('connect', handleConnect)
      client.off('disconnect', handleDisconnect)
      client.off('connect_error', handleConnectError)
      client.disconnect()
      setSocket(null)
      setIsConnected(false)
    }
  }, [isAuthenticated, user?.id])

  const value = useMemo(
    () => ({
      socket,
      isConnected,
    }),
    [socket, isConnected],
  )

  return (
    <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
  )
}
