# qGATE + reCAPTCHA v2, Python / Flask (via the sidecar)

Python cannot run the qGATE library, so qGATE runs next to it as a small local service:
`npx qgate serve` on `127.0.0.1:8787`. Your reverse proxy routes `/qgate/*` to it and Flask calls
its `POST /verify` (loopback only), which answers in the same shape as Google's siteverify.

```sh
npm run build -w packages/server              # from the repo root, once
npx qgate keygen --out .env.qgate             # mode 0600, refuses to overwrite; never commit it
set -a; . ./.env.qgate; set +a
QGATE_HOSTNAMES=localhost npx qgate serve &   # the sidecar
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python app.py                                 # http://localhost:5000
```

`app.py` contains a small `/qgate/*` forwarder so this runs without nginx; in production route
`/qgate/` to the sidecar in nginx or Caddy instead (see `../php/README.md` for the config).

The rule: accept only if reCAPTCHA **and** qGATE pass, and treat an unreachable service as a
failure. The reCAPTCHA keys are Google's public test keys.
