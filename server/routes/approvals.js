const express = require('express');
const store = require('../store');
const config = require('../config');
const { sendNotification } = require('../push');

const router = express.Router();

// Hook calls this — long-polls until mobile user decides
router.post('/', async (req, res) => {
  const hookInput = req.body;

  // Check auto-approve rules
  const rule = store.checkRules(hookInput);
  if (rule) {
    return res.json({
      decision: 'allow',
      reason: `Auto-approved by rule (${rule.toolName})`,
    });
  }

  const approval = store.create(hookInput);

  // Notify connected mobile clients
  const io = req.app.get('io');
  io.emit('new-approval', approval);

  // Send push notification (fire-and-forget)
  sendNotification(approval).catch(() => {});

  // Long-poll: wait for mobile decision or timeout
  const decision = await Promise.race([
    store.waitForDecision(approval.id),
    new Promise((resolve) =>
      setTimeout(() => {
        // If still pending when timeout hits, mark as timed out
        if (store.get(approval.id)?.status === 'pending') {
          store.decide(approval.id, 'deny', 'Timed out waiting for mobile approval');
        }
        resolve({ decision: 'deny', reason: 'Timed out waiting for mobile approval' });
      }, config.approvalTimeoutMs)
    ),
  ]);

  res.json(decision);
});

// Mobile fetches pending approvals
router.get('/pending', (req, res) => {
  res.json(store.getPending());
});

// Mobile fetches a specific approval
router.get('/:id', (req, res) => {
  const approval = store.get(req.params.id);
  if (!approval) return res.status(404).json({ error: 'Not found' });
  res.json(approval);
});

module.exports = router;
