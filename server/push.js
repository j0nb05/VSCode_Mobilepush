const webPush = require('web-push');
const config = require('./config');

const subscriptions = [];

function init() {
  if (config.vapidPublicKey && config.vapidPrivateKey) {
    webPush.setVapidDetails(config.vapidEmail, config.vapidPublicKey, config.vapidPrivateKey);
    return true;
  }
  console.warn('[push] VAPID keys not configured — push notifications disabled');
  return false;
}

function addSubscription(sub) {
  const exists = subscriptions.find(s => s.endpoint === sub.endpoint);
  if (!exists) {
    subscriptions.push(sub);
  }
}

async function sendNotification(approval) {
  if (!config.vapidPublicKey) return;

  const summary = formatSummary(approval);
  const payload = JSON.stringify({
    id: approval.id,
    toolName: approval.toolName,
    summary,
    timestamp: approval.createdAt,
  });

  const expired = [];
  for (let i = 0; i < subscriptions.length; i++) {
    try {
      await webPush.sendNotification(subscriptions[i], payload);
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        expired.push(i);
      }
    }
  }
  // Remove expired subscriptions (reverse to keep indices valid)
  for (let i = expired.length - 1; i >= 0; i--) {
    subscriptions.splice(expired[i], 1);
  }
}

function formatSummary(approval) {
  const input = approval.toolInput;
  switch (approval.toolName) {
    case 'Bash':
      return input.command ? input.command.slice(0, 100) : 'Shell command';
    case 'Edit':
      return input.file_path ? `Edit ${input.file_path}` : 'Edit file';
    case 'Write':
      return input.file_path ? `Write ${input.file_path}` : 'Write file';
    default:
      return `${approval.toolName} tool`;
  }
}

module.exports = { init, addSubscription, sendNotification };
