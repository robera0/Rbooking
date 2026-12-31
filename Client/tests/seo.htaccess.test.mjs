// Tries public/.htaccess in the Apache that comes with macOS, on a free local
// port with its own settings in a temp folder. A small script stands in for PHP,
// so this shows which address goes where. LiteSpeed reads the same file.
// Run: node --test tests/seo.htaccess.test.mjs
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const HTTPD = "/usr/sbin/httpd";
const skip = existsSync(HTTPD) ? false : "no Apache on this computer";
const temp = mkdtempSync(path.join(os.tmpdir(), "seo-apache-"));
const site = path.join(temp, "site");
let server;
let ports;

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const file = (name, text) => {
  mkdirSync(path.dirname(path.join(site, name)), { recursive: true });
  writeFileSync(path.join(site, name), text);
};

function makeSite() {
  mkdirSync(site, { recursive: true });
  copyFileSync(new URL("../public/.htaccess", import.meta.url), path.join(site, ".htaccess"));
  for (const name of ["index.html", "telegram.html", "robots.txt", "share.jpg", "assets/index-AbCd1234.js", ".well-known/token"]) file(name, `FILE ${name}`);
  for (const name of ["page", "sitemap", "check"]) {
    file(`seo/${name}.php`, `#!/bin/sh\nprintf 'Content-Type: text/plain\\r\\n\\r\\nPHP ${name} %s' "$REQUEST_URI"\n`);
    chmodSync(path.join(site, `seo/${name}.php`), 0o755);
  }
}

function settings(plain, secure) {
  const lib = "/usr/libexec/apache2";
  const modules = ["mpm_prefork", "unixd", "authz_core", "dir", "mime", "rewrite", "headers", "cgi", "ssl", "socache_shmcb"];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=paysso.test", "-keyout", `${temp}/key.pem`, "-out", `${temp}/cert.pem`], { stdio: "ignore" });
  return [
    ...modules.map((m) => `LoadModule ${m}_module ${lib}/mod_${m}.so`),
    `ServerRoot "${temp}"`, `PidFile "${temp}/httpd.pid"`, `ErrorLog "${temp}/error.log"`, `Mutex file:${temp} default`,
    "ServerName paysso.test", `Listen 127.0.0.1:${plain}`, `Listen 127.0.0.1:${secure}`,
    `DocumentRoot "${site}"`, "DirectoryIndex index.html", "TypesConfig /etc/apache2/mime.types",
    "AddHandler cgi-script .php",
    `<Directory "${site}">`, "  Options +ExecCGI +FollowSymLinks", "  AllowOverride All", "  Require all granted", "</Directory>",
    `<VirtualHost 127.0.0.1:${secure}>`, "  SSLEngine on", `  SSLCertificateFile "${temp}/cert.pem"`, `  SSLCertificateKeyFile "${temp}/key.pem"`, "</VirtualHost>",
    "",
  ].join("\n");
}

const request = (url, host = "paysso.et", secure = true) =>
  new Promise((resolve, reject) => {
    const options = { host: "127.0.0.1", port: secure ? ports[1] : ports[0], path: url, headers: { Host: host }, rejectUnauthorized: false, servername: "paysso.test", agent: false };
    (secure ? https : http)
      .get(options, (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => resolve({ status: res.statusCode, text, headers: res.headers }));
      })
      .on("error", reject);
  });

before(async () => {
  if (skip) return;
  makeSite();
  ports = [await freePort(), await freePort()];
  writeFileSync(path.join(temp, "httpd.conf"), settings(...ports));
  // Its own process group: Apache signals its whole group when it stops.
  server = spawn(HTTPD, ["-f", path.join(temp, "httpd.conf"), "-DFOREGROUND"], { stdio: "ignore", detached: true });
  for (let i = 0; i < 50; i += 1) {
    if (await request("/robots.txt").catch(() => null)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Apache did not start");
});

after(async () => {
  if (server && server.exitCode === null) {
    const gone = new Promise((resolve) => server.once("exit", resolve));
    server.kill("SIGTERM");
    await gone;
  }
  rmSync(temp, { recursive: true, force: true });
});

const PUBLIC = ["/", "/?ref=A1", "/event", "/event?type=concert", "/events/a-night-6b1c0f851ee44857dc44e0b4", "/events/abc/tickets/def", "/organizers/linkup-6b1c0f851ee44857dc44e0b4", "/venues", "/contact/", "/event_sports", "/termsAndConditions"];
const PRIVATE = ["/login", "/sign_up", "/tickets_home", "/tickets_home/a/b", "/account/setting", "/admin/home", "/google-auth?code=1", "/complete-profile", "/reset-password", "/forgot-password", "/club/rsvp", "/club/register", "/superadmin/x"];
const UNKNOWN = ["/nope", "/events", "/events/a/b/c", "/wp-login.php", "/about"];
const UNTOUCHED = ["/index.html", "/index.html?v=1", "/robots.txt", "/share.jpg", "/assets/index-AbCd1234.js", "/.well-known/token"];

const expectFile = async (url, name) => {
  const res = await request(url);
  assert.equal(res.status, 200, url);
  assert.equal(res.text, `FILE ${name}`, url);
  return res;
};

test("without on.txt the site behaves as before", { skip }, async () => {
  for (const url of [...PUBLIC, ...PRIVATE, ...UNKNOWN.filter((u) => u !== "/wp-login.php"), "/wp-login.php"]) {
    const res = await expectFile(url, "index.html");
    assert.equal(res.headers["x-robots-tag"], undefined, url);
  }
  assert.equal((await request("/sitemap.xml")).status, 404);
  await expectFile("/telegram.html", "telegram.html");
});

test("with on.txt, public and unknown addresses go to the PHP page", { skip }, async () => {
  file("seo/on.txt", "");
  for (const url of [...PUBLIC, ...UNKNOWN]) assert.equal((await request(url)).text, `PHP page ${url}`, url);
  assert.equal((await request("/sitemap.xml")).text, "PHP sitemap /sitemap.xml");
  assert.match((await request("/seo/check.php")).text, /^PHP check/);
});

test("with on.txt, private pages stay plain and are marked noindex", { skip }, async () => {
  for (const url of PRIVATE) {
    const res = await expectFile(url, "index.html");
    assert.equal(res.headers["x-robots-tag"], "noindex", url);
    assert.equal(res.headers["cache-control"], "no-cache, must-revalidate", url);
  }
  assert.equal((await expectFile("/telegram.html", "telegram.html")).headers["x-robots-tag"], "noindex");
});

test("with on.txt, files are left alone", { skip }, async () => {
  for (const url of UNTOUCHED) {
    const res = await request(url);
    assert.match(res.text, /^FILE /, url);
    assert.equal(res.headers["x-robots-tag"], undefined, url);
  }
  const missing = await request("/assets/index-Gone0000.js");
  assert.equal(missing.status, 404);
  assert.doesNotMatch(missing.text, /FILE|PHP/);
  assert.equal((await request("/api/nothing")).text, "FILE index.html");
});

test("www and http are sent to https://paysso.et", { skip }, async () => {
  for (const secure of [true, false]) {
    const res = await request("/events/x?ref=B", "www.paysso.et", secure);
    assert.deepEqual([res.status, res.headers.location], [301, "https://paysso.et/events/x?ref=B"]);
  }
  const plain = await request("/venues", "paysso.et", false);
  assert.deepEqual([plain.status, plain.headers.location], [301, "https://paysso.et/venues"]);
  assert.equal((await request("/.well-known/token", "www.paysso.et")).status, 200);
});
