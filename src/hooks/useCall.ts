import { useContext } from 'react'
import {
  CallContext,
  type CallContextValue,
} from '../context/callContextValue'

export function useCall(): CallContextValue {
  const context = useContext(CallContext)
  if (!context) {
    throw new Error('useCall must be used within CallProvider')
  }
  return context
}
