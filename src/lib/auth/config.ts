import { betterAuth } from 'better-auth'
import { sql } from '@/lib/db'

export function isAuthConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL &&
    process.env.BETTER_AUTH_SECRET &&
    process.env.BETTER_AUTH_SECRET.length >= 32 &&
    process.env.BETTER_AUTH_URL &&
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET,
  )
}

function createAuth() {
  return betterAuth({
    appName: 'Contractor',
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: sql,
    account: { encryptOAuthTokens: true, storeAccountCookie: false },
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        accessType: 'offline',
        prompt: 'select_account consent',
      },
    },
  })
}

// Lazily created so builds and the unavailable-state page work without secrets.
let instance: ReturnType<typeof createAuth> | undefined
export function getAuth(): ReturnType<typeof createAuth> {
  if (!isAuthConfigured())
    throw new Error('La autenticación de Google no está configurada.')
  return (instance ??= createAuth())
}

