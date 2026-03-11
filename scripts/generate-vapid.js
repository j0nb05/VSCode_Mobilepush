#!/usr/bin/env node
const webPush = require('web-push');
const fs = require('fs');
const path = require('path');

const vapidKeys = webPush.generateVAPIDKeys();
const envPath = path.join(__dirname, '..', '.env');

let envContent = '';
if (fs.existsSync(envPath)) {
  envContent = fs.readFileSync(envPath, 'utf8');
}

// Replace or append VAPID keys
const lines = envContent.split('\n').filter(
  (l) => !l.startsWith('VAPID_PUBLIC_KEY=') && !l.startsWith('VAPID_PRIVATE_KEY=')
);

lines.push(`VAPID_PUBLIC_KEY=${vapidKeys.publicKey}`);
lines.push(`VAPID_PRIVATE_KEY=${vapidKeys.privateKey}`);

fs.writeFileSync(envPath, lines.filter(Boolean).join('\n') + '\n');

console.log('VAPID keys generated and written to .env');
console.log('Public key:', vapidKeys.publicKey);
