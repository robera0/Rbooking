<?php
// Shared by page.php, sitemap.php and check.php. It only defines things.

// Written here on purpose: nothing a visitor sends can change where we call.
const PAYSSO_API = 'https://api.paysso.et';
const PAYSSO_SITE = 'https://paysso.et';
const PAYSSO_LIMIT = 204800;
const PAYSSO_CACHE_SECONDS = 300;

// A warning printed into the page would break it.
ini_set('display_errors', '0');

function paysso_e($value)
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function paysso_curl($url)
{
    $body = '';
    $curl = curl_init($url);
    curl_setopt_array($curl, array(
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 2,
        CURLOPT_TIMEOUT => 2,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_WRITEFUNCTION => function ($handle, $chunk) use (&$body) {
            // Returning a wrong length stops an answer that is too large.
            if (strlen($body) + strlen($chunk) > PAYSSO_LIMIT) {
                return 0;
            }
            $body .= $chunk;
            return strlen($chunk);
        },
    ));
    $done = curl_exec($curl);
    return $done && curl_getinfo($curl, CURLINFO_HTTP_CODE) === 200 ? $body : null;
}

// For hosting without the curl extension.
function paysso_stream($url)
{
    $context = stream_context_create(array(
        'http' => array('timeout' => 2, 'follow_location' => 0),
        'ssl' => array('verify_peer' => true, 'verify_peer_name' => true),
    ));
    $body = @file_get_contents($url, false, $context, 0, PAYSSO_LIMIT + 1);
    if ($body === false || strlen($body) > PAYSSO_LIMIT) {
        return null;
    }
    $first = isset($http_response_header[0]) ? $http_response_header[0] : '';
    return preg_match('#^HTTP/\S+ 200\b#', $first) ? $body : null;
}

function paysso_fetch($url)
{
    return function_exists('curl_init') ? paysso_curl($url) : paysso_stream($url);
}

function paysso_cache_read($file)
{
    if (!is_file($file) || is_link($file) || time() - filemtime($file) >= PAYSSO_CACHE_SECONDS) {
        return null;
    }
    // The temp folder can be shared: a file another account made is ignored.
    if (function_exists('posix_geteuid') && fileowner($file) !== posix_geteuid()) {
        return null;
    }
    $body = @file_get_contents($file);
    return $body === false ? null : $body;
}

// Written aside and renamed, so a half written file is never read.
function paysso_cache_write($file, $body)
{
    $aside = @tempnam(sys_get_temp_dir(), 'paysso');
    if ($aside === false) {
        return;
    }
    if (@file_put_contents($aside, $body) === false || !@rename($aside, $file)) {
        @unlink($aside);
    }
}

// $keep says whether an answer is good enough to remember.
function paysso_get($url, $keep)
{
    $file = rtrim(sys_get_temp_dir(), '/\\') . '/paysso-seo-' . hash('sha256', __DIR__ . '|' . $url);
    $cached = paysso_cache_read($file);
    if ($cached !== null) {
        return $cached;
    }
    $body = paysso_fetch($url);
    if ($body !== null && $keep($body)) {
        paysso_cache_write($file, $body);
    }
    return $body;
}
