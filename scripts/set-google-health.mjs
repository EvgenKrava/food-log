// Saves the Google Health sign-in client in SSM /foodlog/google-health, next to a fresh key that seals
// people's refresh tokens. Run once: node scripts/set-google-health.mjs <client_secret_….json from Google Cloud>.
// A later run keeps the sealing key (a new one would cut everyone off) and only replaces the client. Never prints secrets.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const Name = '/foodlog/google-health';
const aws = (args) => execFileSync('aws', args, { encoding: 'utf8' });

const file = process.argv[2];
if (!file) throw new Error('Pass the client JSON downloaded from Google Cloud');
const client = JSON.parse(readFileSync(file, 'utf8')).web;
if (!client?.client_id || !client?.client_secret)
  throw new Error('Not a "Web application" client JSON');

const found = JSON.parse(
  aws(['ssm', 'get-parameters', '--names', Name, '--with-decryption', '--output', 'json']),
);
const old = found.Parameters.length > 0 ? JSON.parse(found.Parameters[0].Value) : null;
const Value = JSON.stringify({
  clientId: client.client_id,
  clientSecret: client.client_secret,
  vaultKey: old?.vaultKey ?? randomBytes(32).toString('base64url'),
});
// Through a private file, so the secret never shows up in the process list.
const dir = mkdtempSync(join(tmpdir(), 'foodlog-health-'));
try {
  const input = join(dir, 'parameter.json');
  writeFileSync(
    input,
    JSON.stringify({ Name, Value, Type: 'SecureString', Tier: 'Standard', Overwrite: true }),
    { mode: 0o600 },
  );
  aws(['ssm', 'put-parameter', '--cli-input-json', `file://${input}`]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${Name}: ${old ? 'client replaced, sealing key kept' : 'created'}`);
