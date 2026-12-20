import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  AppleAuthError,
  jwtExpired,
  mediaUserTokenFromCookies,
} from "./apple-music.js";
import { notify } from "./downloader.js";

function tmpCookies(contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "music-web-"));
  const file = path.join(dir, "cookies.txt");
  fs.writeFileSync(file, contents);
  return file;
}

test("extracts media-user-token from Netscape cookies", () => {
  const file = tmpCookies(
    [
      "# Netscape HTTP Cookie File",
      ".music.apple.com\tTRUE\t/\tTRUE\t0\tmedia-user-token\tTOKEN123",
    ].join("\n"),
  );
  assert.equal(mediaUserTokenFromCookies(file), "TOKEN123");
});

test("handles HttpOnly lines and ignores other domains", () => {
  const file = tmpCookies(
    [
      "#HttpOnly_.music.apple.com\tTRUE\t/\tTRUE\t0\tmedia-user-token\tTOKEN456",
      ".example.com\tTRUE\t/\tTRUE\t0\tmedia-user-token\tWRONG",
    ].join("\n"),
  );
  assert.equal(mediaUserTokenFromCookies(file), "TOKEN456");
});

test("throws when cookies file is missing or token absent", () => {
  assert.throws(
    () => mediaUserTokenFromCookies("/nonexistent/cookies.txt"),
    AppleAuthError,
  );
  const file = tmpCookies(
    ".music.apple.com\tTRUE\t/\tTRUE\t0\tother-cookie\tX\n",
  );
  assert.throws(() => mediaUserTokenFromCookies(file), AppleAuthError);
});

test("jwtExpired reads the exp claim", () => {
  const jwt = (payload) =>
    `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.y`;
  assert.equal(
    jwtExpired(jwt({ exp: Math.floor(Date.now() / 1000) - 60 })),
    true,
  );
  assert.equal(
    jwtExpired(jwt({ exp: Math.floor(Date.now() / 1000) + 3600 })),
    false,
  );
  assert.equal(jwtExpired("not-a-jwt"), false);
});

test("notify proxies to the Python downloader", async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ ok: true }) };
  };
  try {
    assert.equal(await notify("session expired"), true);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/api\/notify$/);
    assert.equal(calls[0].options.method, "POST");
  } finally {
    globalThis.fetch = original;
  }
});
