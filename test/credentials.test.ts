import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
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

  it('rejects non-object JSON, arrays, and entries without a string apiToken', () => {
    assert.throws(() => parseCredentialsJson('[]'), CredentialsFileError);
    assert.throws(() => parseCredentialsJson('"nope"'), CredentialsFileError);
    assert.throws(() => parseCredentialsJson('{'), CredentialsFileError);
    assert.throws(() => parseCredentialsJson(JSON.stringify({ demo: { apiToken: 1 } })), CredentialsFileError);
    assert.throws(() => parseCredentialsJson(JSON.stringify({ demo: 'token' })), CredentialsFileError);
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

  it('rejects a directory, an oversized file, and invalid JSON without throwing path details', () => {
    const dir = tempDir();
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = dir;
    assert.throws(
      () => loadCredentialsFile(),
      (err: unknown) => {
        assert.ok(err instanceof CredentialsFileError);
        assert.equal(String(err.message).includes(dir), false);
        return true;
      },
    );

    const huge = join(dir, 'huge.json');
    writeFileSync(huge, 'x'.repeat(CREDENTIALS_FILE_MAX_BYTES + 1));
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = huge;
    assert.throws(() => loadCredentialsFile(), CredentialsFileError);

    const bad = join(dir, 'bad.json');
    writeFileSync(bad, 'root:x:0:0:root:/root:/bin/bash\n');
    process.env['EBOEKHOUDEN_CREDENTIALS_FILE'] = bad;
    assert.throws(
      () => loadCredentialsFile(),
      (err: unknown) => {
        assert.ok(err instanceof CredentialsFileError);
        assert.equal(String((err as Error).message).includes('root:'), false);
        return true;
      },
    );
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

    assert.throws(() => resolveCredentialsForReload(), CredentialsFileError);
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
});
