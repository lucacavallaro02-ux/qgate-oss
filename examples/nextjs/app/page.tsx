import Script from "next/script";
import { RECAPTCHA_SITE_KEY } from "../lib/qgate";

export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <main>
      <h1>Sign in</h1>
      <form id="login" action="/login" method="post" data-qgate-action="login">
        <p>
          <label>
            Email <input name="email" type="email" required autoComplete="username" />
          </label>
        </p>
        <p>
          <label>
            Password <input name="password" type="password" required autoComplete="current-password" />
          </label>
        </p>
        {/* your existing reCAPTCHA, unchanged */}
        <div className="g-recaptcha" data-sitekey={RECAPTCHA_SITE_KEY} />
        <p>
          <button type="submit">Sign in</button>
        </p>
      </form>
      <Script src="https://www.google.com/recaptcha/api.js" strategy="afterInteractive" />
      {/* the only tag qGATE adds; it attaches to forms containing .g-recaptcha */}
      <Script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" strategy="afterInteractive" />
    </main>
  );
}
