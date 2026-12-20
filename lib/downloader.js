const DOWNLOADER_URL = (
  process.env.DOWNLOADER_URL || "http://127.0.0.1:27822"
).replace(/\/+$/, "");

export function isAppleUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return (
      url.protocol === "https:" &&
      (host === "music.apple.com" || host.endsWith(".music.apple.com"))
    );
  } catch {
    return false;
  }
}

async function call(pathname, options) {
  const res = await fetch(`${DOWNLOADER_URL}${pathname}`, {
    cache: "no-store",
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Downloader returned ${res.status}`);
  }
  return data;
}

export async function startDownload(url) {
  if (!isAppleUrl(url)) {
    throw new Error("Only https://music.apple.com links are allowed");
  }
  const data = await call("/api/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  return data.id;
}

export function getJob(id) {
  return call(`/api/job/${encodeURIComponent(id)}`);
}

export async function notify(text) {
  try {
    await call("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(5000),
    });
    return true;
  } catch {
    return false;
  }
}
