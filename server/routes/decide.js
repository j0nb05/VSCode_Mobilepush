const express = require('express');
const store = require('../store');

const router = express.Router();

// Mobile calls this to approve/deny
router.post('/:id/decide', (req, res) => {
  const { id } = req.params;
  const { decision, reason, approveAllSimilar } = req.body;

  if (!decision || !['allow', 'deny'].includes(decision)) {
    return res.status(400).json({ error: 'decision must be "allow" or "deny"' });
  }

  const approval = store.get(id);
  if (!approval) {
    return res.status(404).json({ error: 'Approval request not found' });
  }
  if (approval.status !== 'pending') {
    return res.status(409).json({ error: 'Already decided' });
  }

  // Add auto-approve rule if requested
  if (approveAllSimilar && decision === 'allow') {
    store.addRule(approval.sessionId, approval.toolName);
  }

  store.decide(id, decision, reason || `${decision === 'allow' ? 'Approved' : 'Denied'} from mobile`);

  const io = req.app.get('io');
  io.emit('approval-decided', { id, decision, reason });

  res.json({ ok: true });
});

module.exports = router;
