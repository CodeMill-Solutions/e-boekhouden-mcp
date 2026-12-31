import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function rpc(id: number, method: string, params?: unknown): string {
  return JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
}

async function withServer(
  env: NodeJS.ProcessEnv,
  fn: (send: (msg: string) => void, read: () => Promise<string>) => Promise<void>,
): Promise<void> {
  const child = spawn(process.execPath, ['dist/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdout = '';
  const pending: Array<(line: string) => void> = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    stdout += chunk;
    let idx;
    while ((idx = stdout.indexOf('\n')) >= 0) {
      const line = stdout.slice(0, idx);
      stdout = stdout.slice(idx + 1);
      pending.shift()?.(line);
    }
  });

  const read = () =>
    new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for MCP response')), 5000);
      pending.push((line) => {
        clearTimeout(timer);
        resolve(line);
      });
    });

  try {
    await fn((msg) => child.stdin.write(msg), read);
  } finally {
    child.kill();
  }
}

describe('stdio reload_credentials', () => {
  it('ignores a caller path and does not leak file contents', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'eboekhouden-stdio-'));
    const configured = join(dir, 'credentials.json');
    writeFileSync(configured, JSON.stringify({ demo: { apiToken: 'stdio-token' } }));

    await withServer(
      {
        EBOEKHOUDEN_API_TOKEN: '',
        EBOEKHOUDEN_CREDENTIALS_FILE: configured,
        EBOEKHOUDEN_ADMINISTRATION: 'demo',
      },
      async (send, read) => {
        send(
          rpc(1, 'initialize', {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'test', version: '0' },
          }),
        );
        const init = JSON.parse(await read()) as { result?: { serverInfo?: { name?: string } } };
        assert.equal(init.result?.serverInfo?.name, 'e-boekhouden-mcp');
        send(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

        send(rpc(2, 'tools/call', { name: 'reload_credentials', arguments: { path: '/etc/passwd' } }));
        const reload = await read();
        assert.equal(reload.includes('root:'), false);
        assert.equal(reload.includes('/etc/passwd'), false);
        const body = JSON.parse(reload) as { result?: { content?: Array<{ text?: string }>; isError?: boolean } };
        const text = body.result?.content?.[0]?.text ?? '';
        // Unknown `path` is stripped; reload uses the configured file and succeeds.
        assert.equal(body.result?.isError ?? false, false);
        assert.match(text, /"success": true/);
        assert.equal(text.includes('stdio-token'), false);
      },
    );

    rmSync(dir, { recursive: true, force: true });
  });

  it('starts when the credentials file contains skippable invalid entries', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'eboekhouden-stdio-skip-'));
    const configured = join(dir, 'credentials.json');
    writeFileSync(
      configured,
      JSON.stringify({
        demo: { apiToken: 'stdio-token' },
        empty: { apiToken: '' },
        _comment: 'ignore me',
      }),
    );

    await withServer(
      {
        EBOEKHOUDEN_API_TOKEN: '',
        EBOEKHOUDEN_CREDENTIALS_FILE: configured,
        EBOEKHOUDEN_ADMINISTRATION: 'demo',
      },
      async (send, read) => {
        send(
          rpc(1, 'initialize', {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'test', version: '0' },
          }),
        );
        const init = JSON.parse(await read()) as { result?: { serverInfo?: { name?: string } } };
        assert.equal(init.result?.serverInfo?.name, 'e-boekhouden-mcp');
      },
    );

    rmSync(dir, { recursive: true, force: true });
  });

  it('rejects maxItems above 1000', async () => {
    await withServer(
      {
        EBOEKHOUDEN_API_TOKEN: 'ci-placeholder',
        EBOEKHOUDEN_ADMINISTRATION: 'default',
      },
      async (send, read) => {
        send(
          rpc(1, 'initialize', {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'test', version: '0' },
          }),
        );
        await read();
        send(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
        send(rpc(2, 'tools/call', { name: 'get_ledgers', arguments: { maxItems: 1001 } }));
        const answer = await read();
        assert.match(answer, /1000|too big|Invalid|error/i);
      },
    );
  });
});
