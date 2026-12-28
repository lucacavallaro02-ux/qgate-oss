# qGATE + reCAPTCHA v2, Next.js (App Router)

```sh
npm run build -w packages/server              # from the repo root, once
cd examples/nextjs && npm install
npx qgate keygen --out .env.local             # mode 0600; .env.local is git-ignored; never commit it
npm run dev                                   # http://localhost:3000 (copies qgate.js into public/qgate/)
```

What qGATE adds:

- `public/qgate/qgate.js` and `qgate-worker.js` (copied from the package by `scripts/copy-qgate.mjs`).
- `app/qgate/challenge/route.ts`: `export const GET = (req) => qgate.challengeHandler(req)`.
- One `<Script src="/qgate/qgate.js" data-endpoint="/qgate/challenge">` next to reCAPTCHA's.
- `qgate.verifyWithRecaptcha(...)` in `app/login/route.ts`.

On serverless hosting (several instances) use a shared store, e.g.
`store: redisStore(new Redis(process.env.REDIS_URL))`, otherwise single use holds only per instance.
Set `QGATE_TRUST_PROXY=1` behind your host's proxy so per-IP limits see the real client.
The reCAPTCHA keys are Google's public test keys.
