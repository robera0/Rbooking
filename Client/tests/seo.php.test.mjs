// There may be no PHP on the developer's computer, so the rules that keep the
// PHP safe are checked in its text. tests/seo.php.run.sh runs it for real.
// Run: node --test tests/seo.php.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../public/seo/${name}`, import.meta.url), "utf8");
const files = Object.fromEntries(["lib.php", "page.php", "sitemap.php", "check.php"].map((n) => [n, read(n)]));
const all = Object.values(files).join("\n");

test("the API address is fixed and nothing from the visitor can change the host", () => {
  assert.match(files["lib.php"], /const PAYSSO_API = 'https:\/\/api\.paysso\.et';/);
  assert.doesNotMatch(all, /\$_(GET|POST|REQUEST|COOKIE)|HTTP_HOST|SERVER_NAME|HTTP_X_/);
  assert.match(files["page.php"], /rawurlencode\(\$path\)/);
});

test("requests are short, checked, limited and never follow a redirect", () => {
  const lib = files["lib.php"];
  for (const rule of [/CURLOPT_TIMEOUT => 2/, /CURLOPT_FOLLOWLOCATION => false/, /CURLOPT_SSL_VERIFYPEER => true/, /CURLOPT_SSL_VERIFYHOST => 2/, /CURLOPT_PROTOCOLS => CURLPROTO_HTTPS/, /'follow_location' => 0/, /'verify_peer' => true/, /PAYSSO_LIMIT = 204800/, /sys_get_temp_dir\(\)/, /hash\('sha256'/, /tempnam\(/, /rename\(/]) assert.match(lib, rule);
});

test("no session, cookie or server details", () => {
  assert.doesNotMatch(all, /session_start|setcookie|phpinfo|phpversion|PHP_VERSION|var_dump|print_r|getMessage/);
  assert.doesNotMatch(all, /\?>\s*$/m);
});

test("only PHP 7.4 features are used", () => {
  assert.doesNotMatch(all, /str_starts_with|str_contains|str_ends_with|\?->|\bmatch\s*\(/);
});

test("every value is escaped in PHP, and JSON-LD is written again", () => {
  const page = files["page.php"];
  assert.match(files["lib.php"], /htmlspecialchars\(\$value, ENT_QUOTES \| ENT_SUBSTITUTE, 'UTF-8'\)/);
  assert.match(page, /JSON_HEX_TAG \| JSON_HEX_AMP \| JSON_HEX_APOS \| JSON_HEX_QUOT/);
  // A tag is only ever built around escaped text.
  for (const line of page.split("\n").filter((l) => /'<(meta|link|title|h1|p|li)[ >]/.test(l))) assert.match(line, /paysso_e\(/, line);
});

test("any failure prints the page as it is, with 200", () => {
  const page = files["page.php"];
  assert.match(page, /\$out = \$index;\n\$status = 200;/);
  assert.match(page, /catch \(Throwable \$e\) \{\n    \$out = \$index;\n    \$status = 200;/);
  assert.match(page, /Cache-Control: no-cache, must-revalidate/);
  assert.match(files["sitemap.php"], /http_response_code\(503\)/);
});

test("index.html has the places page.php fills", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const mark of ["<!-- seo:start", "<!-- seo:end -->", "<!-- seo:body -->"]) {
    assert.equal(html.split(mark).length, 2, mark);
    assert.ok(files["page.php"].includes(mark), mark);
  }
  assert.doesNotMatch(html, /rel="canonical"/);
});
