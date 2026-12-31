import { mkdtempSync, writeFileSync, mkdirSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CREDENTIALS_FILE_MAX_BYTES,
  CredentialsFileError,
  EboekhoudenClient,
  loadCredentialsFile,
  parseCredentialsJson,
  parseCredentialsJsonLenient,
  resolveCredentials,
  resolveCredentialsForReload,
} from '../src/eboekhouden-client.js';

const ORIGINAL_ENV = { ...process.env };

function restoreEnv(): void {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
}

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'eboekhouden-creds-'));
}

afterEach(() => {
  restoreEnv();
});

describe('credentials file loading', () => {
  it('parses a valid label → credentials map', () => {
    const map = parseCredentialsJson(
      JSON.stringify({
        demo: { apiToken: 'token-demo', source: 'codemill' },
      }),
    );
    assert.equal(map.get('demo')?.apiToken, 'token-demo');
    assert.equal(map.get('demo')?.source, 'codemill');
  });

  it('strict parse rejects non-object JSON, arrays, and entries without a string apiToken', () => {
    assert.throws(() => parseCredentialsJson('[]'), CredentialsFileError);
    assert.throws(() => parseCredentialsJson('"nope"'), CredentialsFileError);
    assert.throws(() => parseCredentialsJson('{'), CredentialsFileError);
    assert.throws(() => parseCredentialsJson(JSON.stringify({ demo: { apiToken: 1 } })), CredentialsFileError);
    assert.throws(() => parseCredentialsJson(JSON.stringify({ demo: 'token' })), CredentialsFileError);
  });

  it('startup parse skips invalid entries the old loader ignored', () => {
    const { map, warnings } = parseCredentialsJsonLenient(
      JSON.stringify({
        demo: { apiToken: 'tok' },
        empty: { apiToken: '' },
        _comment: 'not an object',
        badSource: { apiToken: 'x', source: null },
        ['x'.repeat(101)]: { apiToken: 'too-long-label' },
      }),
    );
    assert.equal(map.get('demo')?.apiToken, 'tok');
    assert.equal(map.size, 1);
    assert.equal(warnings.length, 4);
  });

  it('does not read a caller-supplied path; only the configured file is used', () => {
    const dir = tempDir();
    const configured = join(dir, 'credentials.json');
    writeFileSync(configured, JSON.stringify({ demo: { apiToken: 'from-file' } }));
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = configured;
    delete process.env['EBOEKHOUDEN_API_TOKEN'];

    const loaded = loadCredentialsFile();
    assert.equal(loaded.found, true);
    assert.equal(loaded.map.get('demo')?.apiToken, 'from-file');
    rmSync(dir, { recursive: true, force: true });
  });

  it('startup treats a directory, oversized file, and invalid JSON as warnings', () => {
    const dir = tempDir();
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = dir;
    const asDir = loadCredentialsFile();
    assert.equal(asDir.found, false);
    assert.ok(asDir.warnings.length > 0);
    assert.equal(asDir.warnings.join(' ').includes(dir), false);

    const huge = join(dir, 'huge.json');
    writeFileSync(huge, 'x'.repeat(CREDENTIALS_FILE_MAX_BYTES + 1));
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = huge;
    const oversized = loadCredentialsFile();
    assert.equal(oversized.found, false);
    assert.ok(oversized.warnings.some((w) => w.includes('size cap')));

    const bad = join(dir, 'bad.json');
    writeFileSync(bad, 'root:x:0:0:root:/root:/bin/bash\n');
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = bad;
    const invalid = loadCredentialsFile();
    assert.equal(invalid.found, false);
    assert.equal(invalid.warnings.join(' ').includes('root:'), false);
    rmSync(dir, { recursive: true, force: true });
  });

  it('strict load still rejects a directory, oversized file, and invalid JSON', () => {
    const dir = tempDir();
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = dir;
    assert.throws(() => loadCredentialsFile({ strict: true }), CredentialsFileError);

    const huge = join(dir, 'huge.json');
    writeFileSync(huge, 'x'.repeat(CREDENTIALS_FILE_MAX_BYTES + 1));
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = huge;
    assert.throws(() => loadCredentialsFile({ strict: true }), CredentialsFileError);

    const bad = join(dir, 'bad.json');
    writeFileSync(bad, 'not-json');
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = bad;
    assert.throws(() => loadCredentialsFile({ strict: true }), CredentialsFileError);
    rmSync(dir, { recursive: true, force: true });
  });

  it('startup still merges the env token when the credentials file is unreadable', () => {
    const dir = tempDir();
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = dir;
    process.env['EBOEKHOUDEN_API_TOKEN'] = 'env-token';
    process.env['EBOEKHOUDEN_ADMINISTRATION'] = 'default';
    const resolved = resolveCredentials();
    assert.equal(resolved.map.get('default')?.apiToken, 'env-token');
    assert.equal(resolved.fileFound, false);
    assert.ok(resolved.warnings.length > 0);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('reload_credentials merge and wipe protection', () => {
  it('re-merges EBOEKHOUDEN_API_TOKEN exactly like startup', () => {
    const dir = tempDir();
    const configured = join(dir, 'credentials.json');
    writeFileSync(configured, JSON.stringify({ fileAdmin: { apiToken: 'file-token' } }));
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = configured;
    process.env['EBOEKHOUDEN_API_TOKEN'] = 'env-token';
    process.env['EBOEKHOUDEN_ADMINISTRATION'] = 'envAdmin';
    process.env['EBOEKHOUDEN_SOURCE'] = 'codemill';

    const startup = resolveCredentials();
    const reload = resolveCredentialsForReload();
    assert.deepEqual([...reload.map.keys()].sort(), [...startup.map.keys()].sort());
    assert.equal(reload.map.get('envAdmin')?.apiToken, 'env-token');
    assert.equal(reload.map.get('fileAdmin')?.apiToken, 'file-token');
    assert.equal(reload.defaultAdministration, 'envAdmin');
    rmSync(dir, { recursive: true, force: true });
  });

  it('does not replace the in-memory map when the file is invalid', () => {
    const dir = tempDir();
    const configured = join(dir, 'credentials.json');
    writeFileSync(configured, JSON.stringify({ demo: { apiToken: 'live-token' } }));
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = configured;
    delete process.env['EBOEKHOUDEN_API_TOKEN'];

    const client = new EboekhoudenClient('demo', resolveCredentials().map);
    writeFileSync(configured, 'not-json');

    assert.throws(() => resolveCredentialsForReload(client.credentialsFileState()), CredentialsFileError);
    assert.equal(client.getCredentials('demo')?.apiToken, 'live-token');
    assert.equal(client.credentialsCount, 1);
    rmSync(dir, { recursive: true, force: true });
  });

  it('refuses to wipe credentials when reload would yield an empty map', () => {
    const dir = tempDir();
    mkdirSync(dir, { recursive: true });
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = join(dir, 'missing.json');
    delete process.env['EBOEKHOUDEN_API_TOKEN'];
    assert.throws(() => resolveCredentialsForReload(), CredentialsFileError);
    rmSync(dir, { recursive: true, force: true });
  });

  it('fails reload when the file disappears but file administrations are still live', () => {
    const dir = tempDir();
    const configured = join(dir, 'credentials.json');
    writeFileSync(
      configured,
      JSON.stringify({
        acme: { apiToken: 'acme-token' },
        demo: { apiToken: 'demo-token' },
      }),
    );
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = configured;
    process.env['EBOEKHOUDEN_API_TOKEN'] = 'env-token';
    process.env['EBOEKHOUDEN_ADMINISTRATION'] = 'default';

    const startup = resolveCredentials();
    const client = new EboekhoudenClient(startup.defaultAdministration, startup.map, {
      fileFound: startup.fileFound,
      fileLabels: startup.fileLabels,
    });
    unlinkSync(configured);

    assert.throws(() => resolveCredentialsForReload(client.credentialsFileState()), CredentialsFileError);
    assert.equal(client.getCredentials('acme')?.apiToken, 'acme-token');
    assert.equal(client.getCredentials('demo')?.apiToken, 'demo-token');
    rmSync(dir, { recursive: true, force: true });
  });
});
