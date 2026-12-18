import { getVercelOidcToken } from '@vercel/oidc'
import { createHandler } from '../server/gateway.js'

// Resolve the rotating project identity inside each request, never at build time.
export default { fetch: createHandler({ getToken: () => getVercelOidcToken() }) }
