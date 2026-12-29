import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { betterAuth } from 'better-auth'
import { setTokenUtil } from 'better-auth/oauth2'
import pg from 'pg'

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL_UNPOOLED,
})
const userId = `test-${randomUUID()}`
const accountId = `test-${randomUUID()}`
const fakeAccess = `synthetic-access-${randomUUID()}`
const fakeRefresh = `synthetic-refresh-${randomUUID()}`
try {
  const auth = betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    database: pool,
    account: { encryptOAuthTokens: true },
    socialProviders: { google: { clientId: 'test', clientSecret: 'test' } },
  })
  const ctx = await auth.$context
  const encryptedAccess = await setTokenUtil(fakeAccess, ctx)
  const encryptedRefresh = await setTokenUtil(fakeRefresh, ctx)
  assert.notEqual(encryptedAccess, fakeAccess)
  assert.notEqual(encryptedRefresh, fakeRefresh)
  await pool.query(
    'INSERT INTO "user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES ($1,$2,$3,true,now(),now())',
    [userId, 'Synthetic Test', `${userId}@example.invalid`],
  )
  await pool.query(
    'INSERT INTO "account" (id,"accountId","providerId","userId","accessToken","refreshToken","accessTokenExpiresAt",scope,"createdAt","updatedAt") VALUES ($1,$2,$3,$4,$5,$6,now()+interval \'1 hour\',$7,now(),now())',
    [
      accountId,
      `google-${userId}`,
      'google',
      userId,
      encryptedAccess,
      encryptedRefresh,
      'https://www.googleapis.com/auth/drive.file',
    ],
  )
  const stored = await pool.query(
    'SELECT "accessToken","refreshToken" FROM "account" WHERE id=$1',
    [accountId],
  )
  assert.notEqual(stored.rows[0].accessToken, fakeAccess)
  assert.notEqual(stored.rows[0].refreshToken, fakeRefresh)
  const token = await auth.api.getAccessToken({ body: { userId, accountId } })
  assert.equal(token.accessToken, fakeAccess)
  assert(token.scopes.includes('https://www.googleapis.com/auth/drive.file'))
  console.log(
    'Synthetic encrypted OAuth account: storage and server-side read passed',
  )
} finally {
  await pool.query('DELETE FROM "account" WHERE id=$1 AND "userId"=$2', [
    accountId,
    userId,
  ])
  await pool.query('DELETE FROM "user" WHERE id=$1', [userId])
  await pool.end()
}
