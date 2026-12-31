<?php
// The list of public pages for search engines, made by the API.
require __DIR__ . '/lib.php';

function paysso_is_sitemap($body)
{
    return strpos($body, '<?xml') === 0 && strpos($body, '</urlset>') !== false;
}

$xml = null;
try {
    $xml = paysso_get(PAYSSO_API . '/api/seo/sitemap.xml', 'paysso_is_sitemap');
} catch (Throwable $e) {
    $xml = null;
}
header_remove('X-Powered-By');
if ($xml !== null && paysso_is_sitemap($xml)) {
    header('Content-Type: application/xml; charset=utf-8');
    header('Cache-Control: no-cache, must-revalidate');
    echo $xml;
} else {
    // "Try again later". The home page here would be read as a broken sitemap.
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    header('Retry-After: 600');
    echo 'The sitemap is not available right now.';
}
