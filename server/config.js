require('dotenv').config();

module.exports = {
  port: parseInt(process.env.PORT, 10) || 3000,
  authToken: process.env.AUTH_TOKEN,
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY,
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY,
  vapidEmail: process.env.VAPID_EMAIL || 'mailto:admin@example.com',
  approvalTimeoutMs: parseInt(process.env.APPROVAL_TIMEOUT_MS, 10) || 300000,
};
