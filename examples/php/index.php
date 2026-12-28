<?php
// qGATE next to reCAPTCHA v2, plain PHP. qGATE runs as a sidecar (npx qgate serve) on 127.0.0.1:8787;
// your web server routes /qgate/* to it (see README). PHP verifies both: reCAPTCHA AND qGATE.
// The reCAPTCHA keys are Google's PUBLIC TEST KEYS (always pass). Replace them with yours.
declare(strict_types=1);

const RECAPTCHA_TEST_SITE_KEY = '6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI';
const RECAPTCHA_TEST_SECRET = '6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe';
$siteKey = getenv('RECAPTCHA_SITE_KEY') ?: RECAPTCHA_TEST_SITE_KEY;
$secret = getenv('RECAPTCHA_SECRET') ?: RECAPTCHA_TEST_SECRET;
$sidecar = 'http://127.0.0.1:' . (int) (getenv('QGATE_SIDECAR_PORT') ?: 8787); // loopback only

header("Content-Security-Policy: default-src 'self'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/; connect-src 'self' https://www.google.com/recaptcha/; img-src 'self' https://www.gstatic.com/recaptcha/; worker-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'");

/** POSTs form fields and decodes the JSON answer; null when unreachable (treated as failure). */
function post_form(string $url, array $fields): ?array
{
    $ctx = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => "Content-Type: application/x-www-form-urlencoded\r\n",
        'content' => http_build_query($fields),
        'timeout' => 5,
        'ignore_errors' => true,
    ]]);
    $body = @file_get_contents($url, false, $ctx);
    if ($body === false) return null;
    $json = json_decode($body, true);
    return is_array($json) ? $json : null;
}

function h(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

$result = null;
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    // 1) Google, exactly as before.
    $google = post_form('https://www.google.com/recaptcha/api/siteverify', [
        'secret' => $secret,
        'response' => (string)($_POST['g-recaptcha-response'] ?? ''),
        'remoteip' => $ip,
    ]);
    // 2) qGATE, same shape as Google's answer.
    $qgate = post_form($sidecar . '/verify', [
        'response' => (string)($_POST['qgate-response'] ?? ''),
        'action' => 'login',
    ]);
    // Rule: accept only if BOTH pass (unreachable = fail).
    $ok = ($google['success'] ?? false) === true
        && ($qgate['success'] ?? false) === true
        && ($qgate['score'] ?? 0) >= 0.5;
    $codes = array_merge(
        ($google['success'] ?? false) === true ? [] : ['recaptcha-failed'],
        $qgate === null ? ['qgate-unreachable'] : ($qgate['error-codes'] ?? []),
    );
    if (!$ok && $qgate !== null && ($qgate['success'] ?? false) === true && ($qgate['score'] ?? 0) < 0.5) $codes[] = 'low-score';
    http_response_code($ok ? 200 : 403);
    $result = ['ok' => $ok, 'codes' => $codes];
}
?><!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>qGATE + reCAPTCHA (PHP example)</title></head><body>
<?php if ($result !== null): ?>
  <h1><?= $result['ok'] ? 'Welcome' : 'Rejected' ?></h1>
  <?php $message = $result['codes'] ? implode(', ', $result['codes']) : 'reCAPTCHA and qGATE both passed.'; ?>
  <p id="result" data-ok="<?= $result['ok'] ? 'true' : 'false' ?>"><?= htmlentities($message, ENT_QUOTES | ENT_HTML5, 'UTF-8') ?></p>
  <p><a href="/">Back</a></p>
<?php else: ?>
  <h1>Sign in</h1>
  <form id="login" action="/" method="post" data-qgate-action="login">
    <p><label>Email <input name="email" type="email" required autocomplete="username"></label></p>
    <p><label>Password <input name="password" type="password" required autocomplete="current-password"></label></p>
    <div class="g-recaptcha" data-sitekey="<?= h($siteKey) ?>"></div>
    <p><button type="submit">Sign in</button></p>
  </form>
  <script src="https://www.google.com/recaptcha/api.js" async defer></script>
  <script src="/qgate/qgate.js" data-endpoint="/qgate/challenge" defer></script>
<?php endif ?>
</body></html>
