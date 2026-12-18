import { getVercelOidcToken } from '@vercel/oidc'
import { createHandler } from '../server/gateway.js'

// Resolve the rotating project identity inside each request, never at build time.
const ask = createHandler({ getToken: () => getVercelOidcToken() })

export default {
  fetch(request) {
    if (process.env.VITE_ENABLE_ASK_AI !== 'true') {
      return Response.json({ error: 'Use guided mode on this deployment.' }, { status: 503 })
    }
    return ask(request)
  },
}
