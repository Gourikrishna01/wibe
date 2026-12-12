import { WibeChatClient } from '@wibechat/core'
import { env } from './env'

/**
 * Builds a server-side WibeChat client.
 * Call this from messaging or calling code when those features are added.
 * The API key stays in server environment variables and is never sent to the browser.
 */
export function createWibeChatClient(): WibeChatClient {
  if (!env.wibeChatApiKey) {
    throw new Error('WIBECHAT_API_KEY is not set')
  }

  return new WibeChatClient({
    apiKey: env.wibeChatApiKey,
    baseUrl: env.wibeChatBaseUrl,
  })
}
