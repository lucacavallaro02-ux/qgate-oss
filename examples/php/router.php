<?php
// Development only: lets `php -S` forward /qgate/* to the sidecar, like nginx/Caddy do in production.
declare(strict_types=1);
// Only these fixed paths are forwarded; the request URI is never used to build the upstream URL.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
if (str_starts_with($path, '/qgate/')) {
    $upstream = null; // assigned only from literals below
    if ($path === '/qgate/qgate.js') $upstream = '/qgate/qgate.js';
    elseif ($path === '/qgate/qgate-worker.js') $upstream = '/qgate/qgate-worker.js';
    elseif ($path === '/qgate/challenge') $upstream = '/qgate/challenge';
    if ($upstream === null) { http_response_code(404); exit; }
    // This example's only action; forward it as a literal, never the client's string.
    if ($upstream === '/qgate/challenge' && ($_GET['action'] ?? '') === 'login') $upstream .= '?action=login';
    // The sidecar is always on loopback; only the port is configurable, and only as a number.
    $port = (int) (getenv('QGATE_SIDECAR_PORT') ?: 8787);
    if ($port < 1 || $port > 65535) { http_response_code(500); exit; }
    $sidecar = 'http://127.0.0.1:' . $port;
    $clean = static fn (string $v): string => str_replace(["\r", "\n", "\0"], '', $v); // no header injection
    $headers = [
        'Host: ' . $clean($_SERVER['HTTP_HOST'] ?? 'localhost'),
        'X-Forwarded-For: ' . $clean($_SERVER['REMOTE_ADDR'] ?? ''),
        'X-Forwarded-Host: ' . $clean($_SERVER['HTTP_HOST'] ?? ''),
    ];
    foreach (['HTTP_ORIGIN' => 'Origin', 'HTTP_SEC_FETCH_SITE' => 'Sec-Fetch-Site'] as $k => $name) {
        if (isset($_SERVER[$k])) $headers[] = "$name: " . $clean((string) $_SERVER[$k]);
    }
    $ctx = stream_context_create(['http' => ['method' => 'GET', 'header' => implode("\r\n", $headers), 'ignore_errors' => true, 'timeout' => 5]]);
    $body = @file_get_contents($sidecar . $upstream, false, $ctx);
    if ($body === false) { http_response_code(502); exit; }
    foreach ($http_response_header as $i => $line) {
        if ($i === 0) { preg_match('/\s(\d{3})\s/', $line, $m); http_response_code((int)($m[1] ?? 502)); continue; }
        if (preg_match('/^(content-type|cache-control|x-content-type-options):/i', $line)) header($line);
    }
    echo $body;
    return true;
}
return false; // let php -S serve index.php
