# qGATE + reCAPTCHA v2, Express

A login form that keeps its reCAPTCHA exactly as it is and adds qGATE next to it. The server accepts
the form only if **both** pass.

```sh
npm run build -w packages/server   # from the repo root, once (builds the qgate package)
cd examples/node-express
npm install
npm start                          # creates .env.qgate with a new secret on the first run
# open http://localhost:3000
```

The reCAPTCHA keys are Google's **public test keys**: the widget always passes and shows a red
"for testing purposes only" banner. Set `RECAPTCHA_SITE_KEY` and `RECAPTCHA_SECRET` to use yours.

What qGATE adds, and nothing else:

1. `GET /qgate/qgate.js` and `/qgate/qgate-worker.js`, served from your origin.
2. `GET /qgate/challenge` → `qgate.node.challengeHandler`.
3. One `<script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" defer>` tag.
4. `qgate.verifyWithRecaptcha(...)` in the POST handler instead of your own call to Google.

Behind a reverse proxy, set `trustProxy: true` (or the number of proxies) so the per-IP limits see
the real client address.
