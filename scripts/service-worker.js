// Template for dist/sw.js. offline-plugin.mjs fills in the version and file list at build time.
const PREFIX = "gem-blocks-";
const CACHE = `${PREFIX}__VERSION__`;
const FILES = __FILES__;
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(FILES.map(async (url) => {
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    if (url.endsWith("/")) await requireSameRelease(url, response.clone());
    await cache.put(url, withoutRedirect(response));
  }))).then(() => self.skipWaiting()));
});

/**
 * While a release is rolling out, a page can still be the previous one, whose script is not in FILES and would
 * never start offline. Failing here keeps the old version working; the browser installs again on the next visit.
 */
async function requireSameRelease(url, response) {
  const linked = (await response.text()).match(/assets\/[\w.-]+\.(?:js|css)/g) ?? [];
  const missing = linked.find((file) => !FILES.includes(`./${file}`));
  if (missing) throw new Error(`${url} is from another release: ${missing}`);
}

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(request.mode === "navigate" ? openPage(request) : openFile(request));
});

// Pages prefer the network so updates appear at once, but never keep an offline player waiting.
async function openPage(request) {
  const saved = await findSaved(request, { ignoreSearch: true }) ?? await findSaved("./");
  if (!saved) return fetch(request);
  // Abort on timeout: a request left hanging would also hold up the next launch.
  const stalled = new AbortController();
  const timer = setTimeout(() => stalled.abort(), NETWORK_TIMEOUT_MS);
  try {
    const response = await fetch(request, { signal: stalled.signal });
    return response.status < 500 ? response : saved;
  } catch {
    return saved;
  } finally {
    clearTimeout(timer);
  }
}

async function openFile(request) {
  return await findSaved(request) ?? fetch(request);
}

// Not caches.open: that would recreate this version's cache after a newer worker has deleted it.
function findSaved(request, options) {
  return caches.match(request, { ...options, cacheName: CACHE, ignoreVary: true });
}

// Browsers refuse a redirected response for a page load, so store a plain copy.
function withoutRedirect(response) {
  return response.redirected
    ? new Response(response.body, { status: response.status, headers: response.headers })
    : response;
}
