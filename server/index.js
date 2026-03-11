const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');
const qrcode = require('qrcode-terminal');
const os = require('os');

const config = require('./config');
const { authMiddleware, socketAuth } = require('./auth');
const { init: initPush } = require('./push');
const store = require('./store');

const approvalsRouter = require('./routes/approvals');
const decideRouter = require('./routes/decide');
const pushRouter = require('./routes/push');

// Validate config
if (!config.authToken) {
  console.error('[server] AUTH_TOKEN not set. Run: npm run setup');
  process.exit(1);
}

const app = express();
const server = http.createServer(app);

// Socket.IO
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});
io.use(socketAuth);
app.set('io', io);

// Middleware
app.use(cors());
app.use(express.json());

// Serve PWA static files (no auth needed for the app itself)
app.use(express.static(path.join(__dirname, '..', 'public')));

// Pairing endpoint — returns config needed by mobile app
app.get('/api/pair', authMiddleware, (req, res) => {
  res.json({
    ok: true,
    vapidPublicKey: config.vapidPublicKey || null,
  });
});

// API routes (all authenticated)
app.use('/api/approvals', authMiddleware, approvalsRouter);
app.use('/api/approvals', authMiddleware, decideRouter);
app.use('/api/push', authMiddleware, pushRouter);

// Socket.IO events
io.on('connection', (socket) => {
  console.log('[socket] Mobile client connected');

  // Send pending approvals on connect
  socket.emit('pending-approvals', store.getPending());

  // Allow deciding via socket too
  socket.on('decide', ({ id, decision, reason, approveAllSimilar }) => {
    if (!id || !['allow', 'deny'].includes(decision)) return;

    const approval = store.get(id);
    if (!approval || approval.status !== 'pending') return;

    if (approveAllSimilar && decision === 'allow') {
      store.addRule(approval.sessionId, approval.toolName);
    }

    store.decide(id, decision, reason || `${decision === 'allow' ? 'Approved' : 'Denied'} from mobile`);
    io.emit('approval-decided', { id, decision, reason });
  });

  socket.on('disconnect', () => {
    console.log('[socket] Mobile client disconnected');
  });
});

// Initialize push notifications
initPush();

// Cleanup old completed requests every 10 minutes
setInterval(() => store.cleanup(), 600000);

// Start server
server.listen(config.port, () => {
  console.log(`\n  Mobile Approval Server running on port ${config.port}\n`);

  // Get local network IP
  const interfaces = os.networkInterfaces();
  let localIp = 'localhost';
  for (const iface of Object.values(interfaces)) {
    for (const addr of iface) {
      if (addr.family === 'IPv4' && !addr.internal) {
        localIp = addr.address;
        break;
      }
    }
  }

  const pairUrl = `http://${localIp}:${config.port}/?token=${config.authToken}`;

  console.log('  Scan this QR code on your phone to connect:\n');
  qrcode.generate(pairUrl, { small: true }, (qr) => {
    console.log(qr);
    console.log(`\n  Or open: ${pairUrl}\n`);
    console.log('  Waiting for mobile connections...\n');
  });
});
