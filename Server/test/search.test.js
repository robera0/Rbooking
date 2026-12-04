import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import http from "node:http";
import { escapeRegex } from "../utils/escapeRegex.js";
import errorHandler from "../errors/errorHandler.js";
import AppError from "../errors/AppError.js";

test("search text is matched literally", () => {
  for (const input of ["jazz (", "[vip]", "a+b", "100% *", "c:\\x"]) {
    assert.ok(new RegExp(escapeRegex(input)).test(`x ${input} y`), input);
  }
});

test("an error still gets an answer when NODE_ENV is not set", async () => {
  const before = process.env.NODE_ENV;
  delete process.env.NODE_ENV;
  const app = express();
  app.get("/x", (_req, _res, next) => next(new AppError("User not found", 404)));
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const res = await fetch(`http://127.0.0.1:${server.address().port}/x`, { signal: AbortSignal.timeout(3000) });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).message, "User not found");
  await new Promise((r) => server.close(r));
  process.env.NODE_ENV = before;
});
