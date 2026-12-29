// Creates FoodLog's push (VAPID) key pair in SSM once; later runs leave it alone, because a new
// pair would silently cut off every phone that already turned reminders on. Never prints the keys.
import { execFileSync } from 'node:child_process';
import { createECDH } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const Name = '/foodlog/push-keys';
const aws = (args) => execFileSync('aws', args, { encoding: 'utf8' });

const found = JSON.parse(aws(['ssm', 'get-parameters', '--names', Name, '--output', 'json']));
if (found.Parameters.length > 0) {
  console.log(`${Name}: already there`);
} else {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  // The private key can come out shorter than 32 bytes when it starts with zeros.
  const privateKey = Buffer.concat([Buffer.alloc(32), ecdh.getPrivateKey()]).subarray(-32);
  const Value = JSON.stringify({
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: privateKey.toString('base64url'),
  });
  // Through a private file, so the key never shows up in the process list. No Overwrite: a race fails loudly.
  const dir = mkdtempSync(join(tmpdir(), 'foodlog-push-'));
  try {
    const file = join(dir, 'parameter.json');
    writeFileSync(file, JSON.stringify({ Name, Value, Type: 'SecureString', Tier: 'Standard' }), { mode: 0o600 });
    aws(['ssm', 'put-parameter', '--cli-input-json', `file://${file}`]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`${Name}: created`);
}
