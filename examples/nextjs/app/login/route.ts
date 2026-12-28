// POST /login: accepts the form only if reCAPTCHA AND qGATE pass.
import { qgate, RECAPTCHA_SECRET, USING_TEST_KEYS } from "../../lib/qgate";

export const dynamic = "force-dynamic";

const html = (title: string, text: string, ok: boolean) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1><p id="result" data-ok="${ok}">${text}</p><p><a href="/">Back</a></p></body></html>`;

export async function POST(req: Request) {
  const form = await req.formData();
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const r = await qgate.verifyWithRecaptcha({
    qgateResponse: form.get("qgate-response"),
    recaptchaResponse: form.get("g-recaptcha-response"),
    recaptchaSecret: RECAPTCHA_SECRET,
    remoteip: ip,
    action: "login",
    checkRecaptchaHostname: !USING_TEST_KEYS, // Google's test keys report "testkey.google.com"
  });
  const headers = { "content-type": "text/html; charset=utf-8" };
  if (!r.success) return new Response(html("Rejected", r["error-codes"].join(", "), false), { status: 403, headers });
  // ...your real login logic goes here...
  return new Response(html("Welcome", "reCAPTCHA and qGATE both passed.", true), { headers });
}
