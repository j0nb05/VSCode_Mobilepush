const { v4: uuidv4 } = require('uuid');

class ApprovalStore {
  constructor() {
    this.requests = new Map();   // id -> ApprovalRequest
    this.waiters = new Map();    // id -> { resolve }
    this.rules = [];             // auto-approve rules
  }

  create(hookInput) {
    const id = uuidv4();
    const request = {
      id,
      sessionId: hookInput.session_id,
      toolName: hookInput.tool_name,
      toolInput: hookInput.tool_input,
      cwd: hookInput.cwd,
      hookEventName: hookInput.hook_event_name,
      createdAt: new Date().toISOString(),
      status: 'pending',
      decidedAt: null,
      reason: null,
    };
    this.requests.set(id, request);
    return request;
  }

  get(id) {
    return this.requests.get(id) || null;
  }

  getPending() {
    return [...this.requests.values()].filter(r => r.status === 'pending');
  }

  decide(id, decision, reason) {
    const request = this.requests.get(id);
    if (!request || request.status !== 'pending') return null;

    request.status = decision;
    request.decidedAt = new Date().toISOString();
    request.reason = reason || null;

    const waiter = this.waiters.get(id);
    if (waiter) {
      waiter.resolve({ decision, reason: reason || '' });
      this.waiters.delete(id);
    }

    return request;
  }

  waitForDecision(id) {
    return new Promise((resolve) => {
      this.waiters.set(id, { resolve });
    });
  }

  checkRules(hookInput) {
    return this.rules.find(rule =>
      rule.sessionId === hookInput.session_id &&
      rule.toolName === hookInput.tool_name
    );
  }

  addRule(sessionId, toolName) {
    if (!this.rules.find(r => r.sessionId === sessionId && r.toolName === toolName)) {
      this.rules.push({ sessionId, toolName, createdAt: new Date().toISOString() });
    }
  }

  cleanup(maxAgeMs = 600000) {
    const cutoff = Date.now() - maxAgeMs;
    for (const [id, req] of this.requests) {
      if (req.status !== 'pending' && new Date(req.decidedAt).getTime() < cutoff) {
        this.requests.delete(id);
      }
    }
  }
}

module.exports = new ApprovalStore();
