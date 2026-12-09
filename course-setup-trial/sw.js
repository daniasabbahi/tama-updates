// TAMA as an app on the computer (Dania 2026-12-09): lets Chrome and Edge offer "Install TAMA" (own icon, own window).
// It keeps NO copies of TAMA: every page and file still comes fresh from the internet, so updates (the ?v= stamps),
// the sign-in and the locked code work exactly as before. It only shows a friendly page when TAMA is opened with no internet.
const OFFLINE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>TAMA</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8f4ee;
font:16px "Segoe UI",system-ui,sans-serif;color:#1f2430}.c{background:#fff;border-radius:14px;padding:28px 32px;max-width:420px;
box-shadow:0 4px 20px rgba(20,30,50,.08);text-align:center;border-top:6px solid #8a5d80}h1{color:#14365d;font-size:22px;margin:0 0 10px}
button{margin-top:14px;background:#14365d;color:#fff;border:0;border-radius:9px;padding:10px 18px;font-size:15px;cursor:pointer}</style></head>
<body><div class="c"><h1>No internet connection</h1><p>TAMA needs the internet to open. Your courses are safe on this computer.</p>
<p>Connect to the internet, then press the button.</p><button onclick="location.reload()">Try again</button></div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();   // no extra wait when TAMA opens
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;   // files, sign-in and everything else go straight to the internet, untouched
  e.respondWith((async () => (await e.preloadResponse) || fetch(e.request))().catch(() =>
    new Response(OFFLINE, { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
