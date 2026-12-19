import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BogenServer } from '../src/http/server.ts';
import { inbox } from '../src/inbox.ts';
import { startServer, type Harness } from './helpers.ts';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
});

async function bootPeerServer(): Promise<BogenServer> {
  const home = mkdtempSync(join(tmpdir(), 'bogen-audit-sec-'));
  const s = new BogenServer({ home, port: 0, insecureAllowAnyHost: true, peerCatchUpMs: 60_000 });
  await s.listen();
  cleanups.push(async () => {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  });
  return s;
}

describe('server security & reliability regressions', () => {
  it('binds per-peer tokens to device id, blocks X-Bogen-Device spoofing, and revokes on remove', async () => {
    const a = await bootPeerServer();
    const b = await bootPeerServer();
    const c = await bootPeerServer();

    const pairA = await (await fetch(`${a.localUrl()}/api/peers/pair`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ insecure: true }),
    })).json() as { url: string; token: string };

    // Pair both b and c with a using addPeer (negotiating per-peer tokens)
    expect((await fetch(`${b.localUrl()}/api/peers`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: pairA.url, token: pairA.token, name: 'B', insecure: true }),
    })).status).toBe(201);
    expect((await fetch(`${c.localUrl()}/api/peers`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: pairA.url, token: pairA.token, name: 'C', insecure: true }),
    })).status).toBe(201);

    // Read b's outbound per-peer token stored in b's config.json
    const cfgB = await b.storage.readConfig() as { peers?: { id: string; token: string }[] };
    const bTokenForA = cfgB.peers?.find((p) => p.id === a.peers.deviceId)?.token;
    expect(bTokenForA).toBeTruthy();
    expect(bTokenForA).not.toBe(pairA.token);

    // B using its own token with C's X-Bogen-Device header must be refused (403)
    const spoofed = await fetch(`${a.localUrl()}/api/peer/manifest`, {
      headers: { Authorization: `Bearer ${bTokenForA}`, 'X-Bogen-Device': c.peers.deviceId },
    });
    expect(spoofed.status).toBe(403);

    // Registering over an already-paired peer with the pairing token must be refused (409)
    const hijack = await fetch(`${a.localUrl()}/api/peer/register`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${pairA.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: c.peers.deviceId, name: 'Hijacked', url: 'http://127.0.0.1:9', token: 'x'.repeat(32) }),
    });
    expect(hijack.status).toBe(409);

    // Allow B for remote runs, then remove B -> B's token AND old pairing token stop working, and remote-runs drops B
    await a.remoteRuns.setAllowed(b.peers.deviceId, true);
    expect(a.remoteRuns.allowList().find((x) => x.deviceId === b.peers.deviceId)?.allowed).toBe(true);
    expect((await fetch(`${a.localUrl()}/api/peers/${b.peers.deviceId}`, { method: 'DELETE' })).status).toBe(200);

    // B's token is immediately invalid even though C is still paired
    const afterRemove = await fetch(`${a.localUrl()}/api/peer/manifest`, {
      headers: { Authorization: `Bearer ${bTokenForA}`, 'X-Bogen-Device': b.peers.deviceId },
    });
    expect(afterRemove.status).toBe(401);

    // Old pairing token was rotated too (since C uses per-peer token), so B cannot re-register
    const reReg = await fetch(`${a.localUrl()}/api/peer/register`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${pairA.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: b.peers.deviceId, name: 'B', url: b.localUrl(), token: 'y'.repeat(32) }),
    });
    expect(reReg.status).toBe(401);

    // C's per-peer token still works uninterrupted!
    const cfgC = await c.storage.readConfig() as { peers?: { id: string; token: string }[] };
    const cTokenForA = cfgC.peers?.find((p) => p.id === a.peers.deviceId)?.token;
    const cStillWorks = await fetch(`${a.localUrl()}/api/peer/manifest`, {
      headers: { Authorization: `Bearer ${cTokenForA}`, 'X-Bogen-Device': c.peers.deviceId },
    });
    expect(cStillWorks.status).toBe(200);
  });

  it('refuses remote proxied callers on /api/code/projects, /api/omarchy/reload, /api/runs/:id/stop, and local MCP tools', async () => {
    const h: Harness = await startServer({ token: 'secret-token-for-audit-test' });
    cleanups.push(() => h.cleanup());
    const remoteHeaders = { Authorization: 'Bearer secret-token-for-audit-test', 'X-Forwarded-For': '203.0.113.42' };

    expect((await fetch(`${h.base}/api/code/projects`, { headers: remoteHeaders })).status).toBe(403);
    expect((await fetch(`${h.base}/api/omarchy/reload`, { method: 'POST', headers: remoteHeaders })).status).toBe(403);
    expect((await fetch(`${h.base}/api/runs/run123/stop`, { method: 'POST', headers: remoteHeaders })).status).toBe(403);

    // Open a remote proxied MCP session and attempt to call export_file (local-only filesystem tool)
    const initRes = await fetch(`${h.base}/mcp`, {
      method: 'POST',
      headers: { ...remoteHeaders, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'remote-test', version: '1.0' } } }),
    });
    expect(initRes.status).toBe(200);
    const sid = initRes.headers.get('mcp-session-id');
    expect(sid).toBeTruthy();

    const callRes = await fetch(`${h.base}/mcp`, {
      method: 'POST',
      headers: { ...remoteHeaders, 'Mcp-Session-Id': sid!, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'file_import', arguments: { path: '/etc/passwd' } } }),
    });
    const callJson = await callRes.json() as { result?: { isError?: boolean; content?: { text?: string }[] } };
    expect(callJson.result?.isError).toBe(true);
    expect(callJson.result?.content?.[0]?.text).toMatch(/this machine alone/i);
  });

  it('includes brand-linked design files in inbox() instead of hiding them', async () => {
    const h: Harness = await startServer();
    cleanups.push(() => h.cleanup());
    const brand = h.server.storage.create('Acme Brand', undefined, 'brand');
    const file = h.server.storage.create('Landing Page');
    h.server.storage.update(file.id, { brandId: brand.id });
    const room = await h.server.rooms.get(file.id);
    const page = room.doc.getPages()[0]!.id;
    room.doc.addThread({ pageId: page, x: 10, y: 10, author: 'Tester', text: 'Check brand contrast' });

    const out = await inbox(h.server);
    expect(out.items.some((i) => i.kind === 'comment' && i.fileId === file.id)).toBe(true);
  });
});
