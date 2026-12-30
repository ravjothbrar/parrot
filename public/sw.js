// Offline support. Files whose names carry a version never change, so they come from the cache; the page itself comes
// from the network when there is one. The language model's weights have their own cache (see src/ai/gemma.worker.ts).
const CACHE = "parrot-v1"
const FIXED = /\/(assets|runtime|speech\/v\d+)\//

self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()))
self.addEventListener("fetch", event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== location.origin || request.headers.has("range")) return
  event.respondWith(FIXED.test(url.pathname) ? cacheFirst(request) : networkFirst(request))
})

self.addEventListener("message", event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(event.data.map(async url => {
    if (!(await cache.match(url, { ignoreVary: true }))) await cache.add(url).catch(() => {})
  }))))
})

async function store(request, response) {
  if (response.status !== 200) return
  const copy = response.clone()
  const cache = await caches.open(CACHE)
  await cache.put(request, copy).catch(() => {})
}
async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreVary: true })
  if (cached) return cached
  const response = await fetch(request)
  void store(request, response)
  return response
}
async function networkFirst(request) {
  try {
    const response = await fetch(request)
    void store(request, response)
    return response
  } catch (error) {
    const cached = await caches.match(request, { ignoreSearch: true, ignoreVary: true })
    if (cached) return cached
    throw error
  }
}
