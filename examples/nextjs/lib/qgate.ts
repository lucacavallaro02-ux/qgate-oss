// One qGATE instance per server process. QGATE_SECRET comes from `npx qgate keygen` (never commit it).
// On a platform with several instances (Vercel, Netlify...) pass a shared store: redisStore(client).
import { createQgate } from "qgate";

export const qgate = createQgate({
  secret: process.env.QGATE_SECRET,
  hostnames: (process.env.QGATE_HOSTNAMES ?? "localhost").split(","),
  // Behind your host's proxy the client IP is in X-Forwarded-For (one hop on Vercel).
  trustProxy: process.env.QGATE_TRUST_PROXY === "1",
});

export const RECAPTCHA_SITE_KEY = process.env.RECAPTCHA_SITE_KEY ?? "6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI"; // Google test key
export const RECAPTCHA_SECRET = process.env.RECAPTCHA_SECRET ?? "6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe"; // Google test key
export const USING_TEST_KEYS = !process.env.RECAPTCHA_SECRET;
