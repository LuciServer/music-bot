import fs from "node:fs";

export class AppleAuthError extends Error {}

export function mediaUserTokenFromCookies(file: string): string {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    throw new AppleAuthError(`Cookies file not found at ${file}`);
  }
  for (let line of text.split(/\r?\n/)) {
    if (line.startsWith("#HttpOnly_")) line = line.slice("#HttpOnly_".length);
    else if (!line || line.startsWith("#")) continue;
    const parts = line.split("\t");
    if (parts.length < 7) continue;
    const [domain, , , , , name, value] = parts;
    if (
      name === "media-user-token" &&
      domain.replace(/^\./, "").toLowerCase() === "music.apple.com" &&
      value
    ) {
      return value;
    }
  }
  throw new AppleAuthError("media-user-token cookie missing from cookies.txt");
}

export function jwtExpired(token: string): boolean {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    ) as { exp?: number };
    return (
      typeof payload.exp === "number" &&
      payload.exp * 1000 < Date.now() + 60_000
    );
  } catch {
    return false;
  }
}
