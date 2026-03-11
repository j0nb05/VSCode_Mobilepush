const express = require('express');
const { addSubscription } = require('../push');
const config = require('../config');

const router = express.Router();

// Mobile registers for push notifications
router.post('/subscribe', (req, res) => {
  const subscription = req.body;
  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ error: 'Invalid push subscription' });
  }
  addSubscription(subscription);
  res.json({ ok: true });
});

// Mobile fetches VAPID public key for subscription
router.get('/vapid-public-key', (req, res) => {
  res.json({ key: config.vapidPublicKey || null });
});

module.exports = router;
