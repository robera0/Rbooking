<?php
// Sends index.html with the right title, description and preview tags for the
// address asked for. Any problem at all: index.html as it is, with 200.
require __DIR__ . '/lib.php';

function paysso_request_path()
{
    $uri = isset($_SERVER['REQUEST_URI']) ? (string) $_SERVER['REQUEST_URI'] : '/';
    $parts = explode('?', $uri, 2);
    // Over 300 characters the API answers "not found".
    return substr($parts[0], 0, 301);
}

function paysso_text($page, $name)
{
    return isset($page->$name) && is_string($page->$name) ? $page->$name : '';
}

function paysso_is_ours($url)
{
    return strpos($url, PAYSSO_SITE . '/') === 0;
}

function paysso_decode($json)
{
    $page = json_decode($json);
    if (!is_object($page) || !isset($page->status) || ($page->status !== 200 && $page->status !== 404)) {
        return null;
    }
    $canonical = paysso_text($page, 'canonical');
    if (paysso_text($page, 'title') === '' || ($canonical !== '' && !paysso_is_ours($canonical))) {
        return null;
    }
    return $page;
}

function paysso_page($path)
{
    $keep = function ($body) {
        $page = paysso_decode($body);
        // Only real pages are kept, so made-up addresses cannot fill the disk.
        return $page !== null && $page->status === 200;
    };
    $body = paysso_get(PAYSSO_API . '/api/seo/page?path=' . rawurlencode($path), $keep);
    return $body === null ? null : paysso_decode($body);
}

function paysso_meta($attribute, $name, $value)
{
    return $value === '' ? '' : '<meta ' . $attribute . '="' . paysso_e($name) . '" content="' . paysso_e($value) . '" />';
}

function paysso_picture($page)
{
    $image = isset($page->image) && is_object($page->image) ? $page->image : new stdClass();
    $url = paysso_text($image, 'url');
    if (strpos($url, 'https://') !== 0) {
        return array();
    }
    $sized = isset($image->width, $image->height);
    return array(
        paysso_meta('property', 'og:image', $url),
        $sized ? paysso_meta('property', 'og:image:width', (string) (int) $image->width) : '',
        $sized ? paysso_meta('property', 'og:image:height', (string) (int) $image->height) : '',
        paysso_meta('property', 'og:image:alt', paysso_text($page, 'imageAlt')),
        paysso_meta('name', 'twitter:image', $url),
    );
}

// The event's main picture, asked for before the app's code has arrived.
function paysso_poster($page)
{
    $url = paysso_text($page, 'poster');
    if (strpos($url, 'https://res.cloudinary.com/') !== 0) {
        return '';
    }
    return '<link rel="preload" as="image" fetchpriority="high" href="' . paysso_e($url) . '" />';
}

// Decoded and written again here, so it can never close the script tag early.
function paysso_json_ld($page)
{
    $data = json_decode(paysso_text($page, 'jsonLd'));
    if ($data === null) {
        return '';
    }
    $flags = JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
    $json = json_encode($data, $flags);
    return $json === false ? '' : '<script type="application/ld+json">' . $json . '</script>';
}

function paysso_head($page)
{
    $title = paysso_text($page, 'title');
    $description = paysso_text($page, 'description');
    $canonical = paysso_text($page, 'canonical');
    $tags = array_merge(array(
        paysso_poster($page),
        '<title>' . paysso_e($title) . '</title>',
        paysso_meta('name', 'description', $description),
        $canonical === '' ? '' : '<link rel="canonical" href="' . paysso_e($canonical) . '" />',
        paysso_meta('name', 'robots', paysso_text($page, 'robots')),
        paysso_meta('property', 'og:type', paysso_text($page, 'ogType')),
        paysso_meta('property', 'og:site_name', 'Paysso'),
        paysso_meta('property', 'og:title', $title),
        paysso_meta('property', 'og:description', $description),
        paysso_meta('property', 'og:url', $canonical),
        paysso_meta('name', 'twitter:card', 'summary_large_image'),
        paysso_meta('name', 'twitter:title', $title),
        paysso_meta('name', 'twitter:description', $description),
    ), paysso_picture($page), array(paysso_json_ld($page)));
    return implode("\n    ", array_filter($tags));
}

// A short text copy of the page below the loading logo. The app replaces it.
function paysso_body($page)
{
    $body = isset($page->body) && is_object($page->body) ? $page->body : new stdClass();
    $html = '<h1>' . paysso_e(paysso_text($body, 'heading')) . '</h1>';
    foreach (isset($body->lines) && is_array($body->lines) ? $body->lines : array() as $line) {
        $html .= is_string($line) ? '<p>' . paysso_e($line) . '</p>' : '';
    }
    $items = '';
    foreach (isset($body->links) && is_array($body->links) ? $body->links : array() as $link) {
        $href = is_object($link) ? paysso_text($link, 'href') : '';
        if (paysso_is_ours($href)) {
            $items .= '<li><a style="color:#ff9d3d" href="' . paysso_e($href) . '">' . paysso_e(paysso_text($link, 'text')) . '</a></li>';
        }
    }
    $list = $items === '' ? '' : '<ul>' . $items . '</ul>';
    return '<div style="padding:24px;color:#9ca3af;font:16px system-ui,sans-serif">' . $html . $list . '</div>';
}

// Returns null when index.html has no place for the tags.
function paysso_render($index, $page)
{
    $open = '<!-- seo:start';
    $close = '<!-- seo:end -->';
    $start = strpos($index, $open);
    $end = strpos($index, $close);
    if ($start === false || $end === false || $end < $start) {
        return null;
    }
    $html = substr_replace($index, paysso_head($page), $start, $end + strlen($close) - $start);
    return str_replace('<!-- seo:body -->', paysso_body($page), $html);
}

$index = (string) @file_get_contents(__DIR__ . '/../index.html');
$out = $index;
$status = 200;
try {
    $page = paysso_page(paysso_request_path());
    $built = $page === null ? null : paysso_render($index, $page);
    if ($built !== null) {
        $out = $built;
        $status = $page->status;
    }
} catch (Throwable $e) {
    $out = $index;
    $status = 200;
}
header_remove('X-Powered-By');
header('Content-Type: text/html; charset=utf-8');
// The same as index.html gets, so a new deploy reaches everyone at once.
header('Cache-Control: no-cache, must-revalidate');
http_response_code($status);
echo $out;
