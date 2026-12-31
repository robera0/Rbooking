<?php
// Open this once on the website before creating seo/on.txt. If you see this
// text in the browser instead of "PHP works", do not create on.txt.
require __DIR__ . '/lib.php';

// Returns the lines to show, in plain words.
function paysso_check()
{
    $index = (string) @file_get_contents(__DIR__ . '/../index.html');
    $lines = array('PHP works.');
    $ready = strpos($index, '<!-- seo:start') !== false && strpos($index, '<!-- seo:end -->') !== false;
    $lines[] = $ready ? 'The page file is ready.' : 'PROBLEM: the page file is not the new one. Upload the whole site again.';

    $sitemap = paysso_fetch(PAYSSO_API . '/api/seo/sitemap.xml');
    if ($sitemap === null) {
        $lines[] = 'PROBLEM: the API could not be reached. Do not create on.txt yet.';
        return $lines;
    }
    $lines[] = 'The API was reached.';
    if (!preg_match('#<loc>' . preg_quote(PAYSSO_SITE, '#') . '(/events/[^<&]+)</loc>#', $sitemap, $found)) {
        $lines[] = 'There is no published event to try yet.';
    } else {
        $page = json_decode((string) paysso_fetch(PAYSSO_API . '/api/seo/page?path=' . rawurlencode($found[1])));
        $title = is_object($page) && isset($page->title) && is_string($page->title) ? $page->title : '';
        if ($title === '') {
            $lines[] = 'PROBLEM: the first event could not be read. Do not create on.txt yet.';
            return $lines;
        }
        $lines[] = 'First event: ' . $title;
    }
    if ($ready) {
        $lines[] = 'OK. You can now create an empty file named on.txt in the seo folder.';
    }
    return $lines;
}

header_remove('X-Powered-By');
// Plain text: nothing shown here can run in the browser.
header('Content-Type: text/plain; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');
try {
    echo implode("\n", paysso_check()) . "\n";
} catch (Throwable $e) {
    echo "PHP works.\nPROBLEM: the check could not finish. Do not create on.txt yet.\n";
}
