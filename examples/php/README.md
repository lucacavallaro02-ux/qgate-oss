# qGATE + reCAPTCHA v2, PHP (via the sidecar)

PHP cannot run the qGATE library, so qGATE runs next to it as a small local service:
`npx qgate serve` on `127.0.0.1:8787`. Your web server routes `/qgate/*` to it, and PHP calls its
`POST /verify` (loopback only), which answers in the same shape as Google's siteverify.

## Run it locally

```sh
npm run build -w packages/server              # from the repo root, once
npx qgate keygen --out .env.qgate             # mode 0600, refuses to overwrite; never commit it
set -a; . ./.env.qgate; set +a
QGATE_HOSTNAMES=localhost npx qgate serve &   # the sidecar
php -S localhost:8000 router.php              # router.php forwards /qgate/* (dev only)
# open http://localhost:8000
```

## Production: route /qgate/* to the sidecar

nginx:

```nginx
location /qgate/ {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;   # one hop: the sidecar reads the right-most value
}
```

Caddy: `reverse_proxy /qgate/* 127.0.0.1:8787`.

The sidecar binds to 127.0.0.1 by default. `/verify` answers only loopback callers unless you set
`QGATE_VERIFY_SECRET` (then PHP must send it as `secret`). With more than one sidecar, set
`REDIS_URL` so single use holds across them.

The rule in `index.php`: accept only if reCAPTCHA **and** qGATE pass, and treat an unreachable
service as a failure. The reCAPTCHA keys are Google's public test keys.
