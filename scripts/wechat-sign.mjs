#!/usr/bin/env node
import { createHash } from 'node:crypto';

const token = process.env.WECHAT_TOKEN || 'local-dev-token';
const timestamp = process.argv[2] || String(Math.floor(Date.now() / 1000));
const nonce = process.argv[3] || 'nonce123';
const signature = createHash('sha1')
  .update([token, timestamp, nonce].sort().join(''))
  .digest('hex');

process.stdout.write(
  JSON.stringify({ token, timestamp, nonce, signature }, null, 2) + '\n',
);
