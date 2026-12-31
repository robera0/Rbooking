// The real cases for seo.php.run.sh: API up, slow, down and answering rubbish.
// Copies of the PHP files are pointed at a made-up API on 127.0.0.1.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const PAGE = {
  status: 200, title: `Night "<b>" | Paysso`, description: "ሰላም", canonical: "https://paysso.et/events/x",
  image: { url: "https://paysso.et/share.jpg", width: 1200, height: 630 }, robots: "index,follow",
  jsonLd: JSON.stringify([{ name: "</script><script>alert(1)" }]),
  body: { heading: "<img>", lines: ["a&b"], links: [{ href: "javascript:alert(1)", text: "bad" }] },
};
let mode = "up";
const api = http.createServer((req, res) => {
  if (mode === "slow") return void setTimeout(() => res.end("{}"), 4000);
  if (mode === "rubbish") return void res.end("<html>oops");
  if (mode === "redirect") return void res.writeHead(302, { Location: "/elsewhere" }).end();
  if (req.url.startsWith("/api/seo/sitemap")) return void res.end('<?xml version="1.0"?><urlset><url><loc>https://paysso.et/events/x</loc></url></urlset>');
  const missing = req.url.includes("gone");
  return void res.end(JSON.stringify(missing ? { ...PAGE, status: 404, canonical: "", robots: "noindex" } : PAGE));
});
const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const freePort = async () => {
  const probe = net.createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  return port;
};

const apiPort = await listen(api);
const root = mkdtempSync(path.join(os.tmpdir(), "seo-php-"));
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
writeFileSync(path.join(root, "index.html"), index);
mkdirSync(path.join(root, "seo"));
mkdirSync(path.join(root, "tmp"));
for (const name of ["lib.php", "page.php", "sitemap.php", "check.php"]) {
  const source = readFileSync(new URL(`../public/seo/${name}`, import.meta.url), "utf8");
  writeFileSync(path.join(root, "seo", name), source.replace("https://api.paysso.et", `http://127.0.0.1:${apiPort}`).replace("CURLPROTO_HTTPS", "CURLPROTO_HTTP"));
}
const port = await freePort();
const php = spawn("php", ["-d", `sys_temp_dir=${path.join(root, "tmp")}`, "-S", `127.0.0.1:${port}`, "-t", root], { stdio: "ignore" });
const get = async (file) => {
  const res = await fetch(`http://127.0.0.1:${port}${file}`, { redirect: "manual" });
  return { status: res.status, headers: res.headers, text: await res.text() };
};
const clearCache = () => {
  rmSync(path.join(root, "tmp"), { recursive: true, force: true });
  mkdirSync(path.join(root, "tmp"));
};

try {
  for (let i = 0; i < 50 && !(await fetch(`http://127.0.0.1:${port}/index.html`).catch(() => null)); i += 1) await new Promise((r) => setTimeout(r, 100));
  const good = await get("/seo/page.php?a=1");
  assert.equal(good.status, 200);
  assert.equal(good.headers.get("cache-control"), "no-cache, must-revalidate");
  assert.equal(good.headers.get("set-cookie"), null);
  assert.ok(good.text.includes("<title>Night &quot;&lt;b&gt;&quot; | Paysso</title>"));
  assert.ok(good.text.includes("&lt;img&gt;") && !good.text.includes("javascript:alert"));
  assert.ok(!good.text.includes("</script><script>alert"));
  assert.equal(good.text.split("<title>").length, 2);
  assert.match((await get("/seo/check.php")).text, /PHP works\.[\s\S]*API was reached[\s\S]*First event:[\s\S]*OK\./);
  assert.match((await get("/seo/sitemap.php")).text, /<urlset>/);
  for (const bad of ["slow", "rubbish", "redirect"]) {
    mode = bad;
    clearCache();
    const started = Date.now();
    const out = await get("/seo/page.php");
    assert.deepEqual([out.status, out.text], [200, index], bad);
    assert.ok(Date.now() - started < 3500, bad);
    assert.equal((await get("/seo/sitemap.php")).status, 503, bad);
  }
  mode = "up";
  clearCache();
  api.close();
  api.closeAllConnections();
  const down = await get("/seo/page.php");
  assert.deepEqual([down.status, down.text], [200, index], "down");
  assert.match((await get("/seo/check.php")).text, /could not be reached/);
  process.stdout.write("PHP cases passed\n");
} finally {
  php.kill();
  api.close();
  api.closeAllConnections();
  rmSync(root, { recursive: true, force: true });
}
