/* Service Worker — Push notifications and offline support */

const CACHE_NAME = 'cc-approve-v1';
const STATIC_ASSETS = ['/', '/style.css', '/app.js', '/manifest.json'];

// Cache static assets on install
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// Clean old caches on activate
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Serve from cache, fall back to network
self.addEventListener('fetch', (event) => {
  // Skip non-GET and API requests
  if (event.request.method !== 'GET' || event.request.url.includes('/api/') || event.request.url.includes('/socket.io/')) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});

// Handle push notifications
self.addEventListener('push', (event) => {
  let data = { toolName: 'Tool', summary: 'Approval needed', id: '' };
  try {
    data = event.data.json();
  } catch (e) {}

  const options = {
    body: `${data.toolName}: ${data.summary}`,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: 'approval-' + data.id,
    requireInteraction: true,
    data: { id: data.id },
    actions: [
      { action: 'approve', title: 'Approve' },
      { action: 'deny', title: 'Deny' },
    ],
  };

  event.waitUntil(
    self.registration.showNotification('Claude Code Approval', options)
  );
});

// Handle notification actions (approve/deny from notification)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const approvalId = event.notification.data?.id;
  const action = event.action; // 'approve' or 'deny'

  if (action && approvalId) {
    const decision = action === 'approve' ? 'allow' : 'deny';
    const token = ''; // Will be handled by the client

    // Try to send decision via fetch
    event.waitUntil(
      self.clients.matchAll({ type: 'window' }).then((clients) => {
        // Post message to any open client to handle the decision
        for (const client of clients) {
          client.postMessage({
            type: 'notification-action',
            approvalId,
            decision,
          });
          return;
        }
        // If no client is open, open the app
        return self.clients.openWindow('/');
      })
    );
  } else {
    // No action button clicked — just open the app
    event.waitUntil(
      self.clients.matchAll({ type: 'window' }).then((clients) => {
        if (clients.length > 0) {
          return clients[0].focus();
        }
        return self.clients.openWindow('/');
      })
    );
  }
});
