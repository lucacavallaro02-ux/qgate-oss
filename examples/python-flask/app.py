"""qGATE next to reCAPTCHA v2, Flask. qGATE runs as a sidecar (npx qgate serve) on 127.0.0.1:8787;
your reverse proxy routes /qgate/* to it (see README). Flask verifies both: reCAPTCHA AND qGATE.
The reCAPTCHA keys are Google's PUBLIC TEST KEYS (always pass). Replace them with yours."""

import json
import os
import urllib.error
import urllib.parse
import urllib.request

from flask import Flask, Response, render_template_string, request

RECAPTCHA_SITE_KEY = os.environ.get("RECAPTCHA_SITE_KEY", "6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI")  # Google test key
RECAPTCHA_SECRET = os.environ.get("RECAPTCHA_SECRET", "6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe")  # Google test key
SIDECAR = os.environ.get("QGATE_SIDECAR", "http://127.0.0.1:8787")

app = Flask(__name__)

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>qGATE + reCAPTCHA (Flask example)</title></head><body>
{% if result is none %}
  <h1>Sign in</h1>
  <form id="login" action="/" method="post" data-qgate-action="login">
    <p><label>Email <input name="email" type="email" required autocomplete="username"></label></p>
    <p><label>Password <input name="password" type="password" required autocomplete="current-password"></label></p>
    <div class="g-recaptcha" data-sitekey="{{ site_key }}"></div>
    <p><button type="submit">Sign in</button></p>
  </form>
  <script src="https://www.google.com/recaptcha/api.js" async defer></script>
  <script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" defer></script>
{% else %}
  <h1>{{ "Welcome" if result.ok else "Rejected" }}</h1>
  <p id="result" data-ok="{{ 'true' if result.ok else 'false' }}">{{ result.codes | join(", ") or "reCAPTCHA and qGATE both passed." }}</p>
  <p><a href="/">Back</a></p>
{% endif %}
</body></html>"""

CSP = (
    "default-src 'self'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; "
    "frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/; connect-src 'self' https://www.google.com/recaptcha/; img-src 'self' https://www.gstatic.com/recaptcha/; "
    "worker-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'"
)


def post_form(url, fields):
    """POSTs form fields and decodes the JSON answer; None when unreachable (treated as failure)."""
    data = urllib.parse.urlencode(fields).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method="POST"), timeout=5) as r:
            return json.loads(r.read().decode("utf-8"))
    except (urllib.error.URLError, ValueError, TimeoutError):
        return None


@app.after_request
def security_headers(resp):
    resp.headers["Content-Security-Policy"] = CSP
    return resp


@app.get("/")
def form():
    return render_template_string(PAGE, result=None, site_key=RECAPTCHA_SITE_KEY)


@app.post("/")
def login():
    google = post_form(
        "https://www.google.com/recaptcha/api/siteverify",
        {"secret": RECAPTCHA_SECRET, "response": request.form.get("g-recaptcha-response", ""), "remoteip": request.remote_addr or ""},
    )
    qgate = post_form(f"{SIDECAR}/verify", {"response": request.form.get("qgate-response", ""), "action": "login"})
    google_ok = bool(google and google.get("success") is True)
    qgate_ok = bool(qgate and qgate.get("success") is True and qgate.get("score", 0) >= 0.5)
    codes = ([] if google_ok else ["recaptcha-failed"]) + (["qgate-unreachable"] if qgate is None else qgate.get("error-codes", []))
    if qgate and qgate.get("success") is True and not qgate_ok:
        codes.append("low-score")
    ok = google_ok and qgate_ok  # rule: BOTH must pass; unreachable = fail
    return render_template_string(PAGE, result={"ok": ok, "codes": codes}, site_key=RECAPTCHA_SITE_KEY), (200 if ok else 403)


QGATE_ROUTES = {"qgate.js": "/qgate/qgate.js", "qgate-worker.js": "/qgate/qgate-worker.js", "challenge": "/qgate/challenge"}


@app.route("/qgate/<path:rest>", methods=["GET"])
def qgate_proxy(rest):
    """Development only: forwards a fixed allow-list to the sidecar. In production let nginx/Caddy do this."""
    if rest not in QGATE_ROUTES:
        return Response(status=404)
    url = SIDECAR + QGATE_ROUTES[rest]
    if rest == "challenge" and request.args.get("action") == "login":  # this example's only action, as a literal
        url += "?action=login"
    headers = {"Host": request.host, "X-Forwarded-For": request.remote_addr or "", "X-Forwarded-Host": request.host}
    for name in ("Origin", "Sec-Fetch-Site"):
        if name in request.headers:
            headers[name] = request.headers[name]
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=5) as r:
            body, status, ctype = r.read(), r.status, r.headers.get("Content-Type", "application/json")
    except urllib.error.HTTPError as e:
        body, status, ctype = e.read(), e.code, e.headers.get("Content-Type", "application/json")
    except urllib.error.URLError:
        return Response(status=502)
    return Response(body, status=status, headers={"Content-Type": ctype, "Cache-Control": "no-store"})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "5000")))
