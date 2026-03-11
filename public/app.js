/* Claude Code Mobile Approvals — PWA Client */

(function () {
  'use strict';

  // ── State ──
  let token = null;
  let socket = null;
  let serverUrl = '';
  const pendingApprovals = new Map();
  const history = [];

  // ── DOM refs ──
  const setupView = document.getElementById('setup-view');
  const mainView = document.getElementById('main-view');
  const tokenInput = document.getElementById('token-input');
  const connectBtn = document.getElementById('connect-btn');
  const disconnectBtn = document.getElementById('disconnect-btn');
  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const emptyState = document.getElementById('empty-state');
  const approvalList = document.getElementById('approval-list');
  const historySection = document.getElementById('history-section');
  const historyList = document.getElementById('history-list');

  // ── Init ──
  function init() {
    // Check URL for token param (from QR code)
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token');
    if (urlToken) {
      localStorage.setItem('cc_token', urlToken);
      // Clean URL
      window.history.replaceState({}, '', '/');
    }

    token = localStorage.getItem('cc_token');
    serverUrl = window.location.origin;

    if (token) {
      showMainView();
      connect();
    } else {
      showSetupView();
    }

    connectBtn.addEventListener('click', onConnect);
    disconnectBtn.addEventListener('click', onDisconnect);
    tokenInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') onConnect();
    });

    // Register service worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then(() => {
        subscribeToPush();
      });
    }
  }

  // ── Views ──
  function showSetupView() {
    setupView.classList.remove('hidden');
    mainView.classList.add('hidden');
  }

  function showMainView() {
    setupView.classList.add('hidden');
    mainView.classList.remove('hidden');
  }

  // ── Connection ──
  function onConnect() {
    const val = tokenInput.value.trim();
    if (!val) return;
    token = val;
    localStorage.setItem('cc_token', token);
    showMainView();
    connect();
  }

  function onDisconnect() {
    localStorage.removeItem('cc_token');
    token = null;
    if (socket) socket.disconnect();
    pendingApprovals.clear();
    showSetupView();
  }

  function connect() {
    if (socket) socket.disconnect();

    socket = io(serverUrl, { auth: { token } });

    socket.on('connect', () => {
      statusDot.className = 'dot connected';
      statusText.textContent = 'Connected';
    });

    socket.on('disconnect', () => {
      statusDot.className = 'dot disconnected';
      statusText.textContent = 'Disconnected — reconnecting...';
    });

    socket.on('connect_error', (err) => {
      statusDot.className = 'dot disconnected';
      if (err.message === 'Authentication failed') {
        statusText.textContent = 'Invalid token';
        onDisconnect();
      } else {
        statusText.textContent = 'Connection error — retrying...';
      }
    });

    // Receive pending approvals on connect
    socket.on('pending-approvals', (approvals) => {
      pendingApprovals.clear();
      approvals.forEach((a) => pendingApprovals.set(a.id, a));
      renderApprovals();
    });

    // New approval arrives
    socket.on('new-approval', (approval) => {
      pendingApprovals.set(approval.id, approval);
      renderApprovals();
      vibrate();
    });

    // Approval decided (by another device or this one)
    socket.on('approval-decided', ({ id, decision, reason }) => {
      const approval = pendingApprovals.get(id);
      if (approval) {
        pendingApprovals.delete(id);
        addToHistory(approval, decision);
        renderApprovals();
      }
    });
  }

  // ── Push Notifications ──
  async function subscribeToPush() {
    if (!token || !('PushManager' in window)) return;

    try {
      const resp = await fetch('/api/push/vapid-public-key', {
        headers: { Authorization: 'Bearer ' + token },
      });
      const { key } = await resp.json();
      if (!key) return;

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key),
        });
      }

      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
        },
        body: JSON.stringify(sub),
      });
    } catch (e) {
      console.warn('Push subscription failed:', e);
    }
  }

  // ── Rendering ──
  function renderApprovals() {
    const items = [...pendingApprovals.values()].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    if (items.length === 0) {
      emptyState.classList.remove('hidden');
      approvalList.innerHTML = '';
    } else {
      emptyState.classList.add('hidden');
      approvalList.innerHTML = items.map(renderCard).join('');
      // Bind buttons
      items.forEach((item) => {
        const card = document.getElementById('card-' + item.id);
        if (!card) return;
        card.querySelector('.btn-approve').addEventListener('click', () => decide(item.id, 'allow'));
        card.querySelector('.btn-deny').addEventListener('click', () => decide(item.id, 'deny'));
        card.querySelector('.btn-approve-all').addEventListener('click', () => decide(item.id, 'allow', true));
      });
    }

    renderHistory();
  }

  function renderCard(approval) {
    const toolClass = getToolClass(approval.toolName);
    const details = formatToolInput(approval);
    const time = formatTime(approval.createdAt);

    return `
      <div class="approval-card" id="card-${approval.id}">
        <div class="card-header">
          <span class="tool-badge ${toolClass}">${approval.toolName}</span>
          <span class="card-time">${time}</span>
        </div>
        <div class="card-body">
          <pre>${escapeHtml(details)}</pre>
        </div>
        <div class="card-meta">${escapeHtml(approval.cwd || '')}</div>
        <div class="card-actions">
          <button class="btn-deny">Deny</button>
          <button class="btn-approve">Approve</button>
          <button class="btn-approve-all">All ${approval.toolName}</button>
        </div>
      </div>
    `;
  }

  function renderHistory() {
    if (history.length === 0) {
      historySection.classList.add('hidden');
      return;
    }
    historySection.classList.remove('hidden');
    historyList.innerHTML = history
      .slice(0, 20)
      .map(
        (h) => `
        <div class="history-item">
          <span class="decision-badge ${h.decision}">${h.decision === 'allow' ? 'Approved' : 'Denied'}</span>
          <span class="tool">${escapeHtml(h.toolName)}</span>
          <span class="time">${formatTime(h.time)}</span>
        </div>
      `
      )
      .join('');
  }

  // ── Actions ──
  async function decide(id, decision, approveAllSimilar = false) {
    try {
      await fetch(`/api/approvals/${id}/decide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
        },
        body: JSON.stringify({ decision, approveAllSimilar }),
      });

      const approval = pendingApprovals.get(id);
      if (approval) {
        pendingApprovals.delete(id);
        addToHistory(approval, decision);
        renderApprovals();
      }
    } catch (e) {
      console.error('Failed to send decision:', e);
    }
  }

  function addToHistory(approval, decision) {
    history.unshift({
      toolName: approval.toolName,
      decision,
      time: new Date().toISOString(),
    });
    if (history.length > 50) history.pop();
  }

  // ── Helpers ──
  function getToolClass(toolName) {
    const map = { Bash: 'bash', Edit: 'edit', Write: 'write', Agent: 'agent' };
    return map[toolName] || 'other';
  }

  function formatToolInput(approval) {
    const input = approval.toolInput;
    if (!input) return 'No details';

    switch (approval.toolName) {
      case 'Bash':
        return input.command || 'Shell command';
      case 'Edit':
        let out = input.file_path || 'Unknown file';
        if (input.old_string) out += '\n\n- ' + input.old_string.slice(0, 200);
        if (input.new_string) out += '\n+ ' + input.new_string.slice(0, 200);
        return out;
      case 'Write':
        let w = input.file_path || 'Unknown file';
        if (input.content) w += '\n\n' + input.content.slice(0, 300);
        return w;
      case 'Agent':
        return input.prompt ? input.prompt.slice(0, 300) : 'Agent task';
      default:
        return JSON.stringify(input, null, 2).slice(0, 500);
    }
  }

  function formatTime(iso) {
    const d = new Date(iso);
    const now = new Date();
    const diff = (now - d) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function vibrate() {
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    return arr;
  }

  // ── Service Worker Messages ──
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'notification-action') {
        decide(event.data.approvalId, event.data.decision);
      }
    });
  }

  // ── Boot ──
  init();
})();
