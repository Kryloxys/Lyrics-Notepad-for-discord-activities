import test from 'node:test';
import assert from 'node:assert/strict';
import type { SavedWriting } from '../phonetics/storage';
import {
  createDriveClient,
  DriveApiError,
  syncLibraryWithDrive,
  type DriveFileRef,
  type DriveLibraryClient,
} from './googleDrive';
import { parseLibrary, serializeLibrary } from './library';

function writing(id: string, updatedAt: number, lyrics = `lyrics ${id}`): SavedWriting {
  return {
    id,
    title: id,
    lyrics,
    mode: 'end',
    filterStopwords: false,
    autoHighlightsEnabled: true,
    manualHighlights: [],
    suppressedHighlights: [],
    updatedAt,
  };
}

/** In-memory stand-in for the Drive appDataFolder. */
class FakeDrive implements DriveLibraryClient {
  files = new Map<string, { content: string; createdTime: string }>();
  calls: string[] = [];
  private nextId = 1;

  async listLibraryFiles(): Promise<DriveFileRef[]> {
    this.calls.push('list');
    return [...this.files.entries()]
      .sort((a, b) => a[1].createdTime.localeCompare(b[1].createdTime))
      .map(([id, f]) => ({ id, createdTime: f.createdTime }));
  }
  async download(id: string) {
    this.calls.push(`download:${id}`);
    return this.files.get(id)!.content;
  }
  async create(content: string) {
    const id = `f${this.nextId++}`;
    this.calls.push(`create:${id}`);
    this.files.set(id, { content, createdTime: new Date(this.nextId * 1000).toISOString() });
    return { id };
  }
  async update(id: string, content: string) {
    this.calls.push(`update:${id}`);
    this.files.get(id)!.content = content;
    return { id };
  }
  async remove(id: string) {
    this.calls.push(`remove:${id}`);
    this.files.delete(id);
  }
}

test('two devices converge through Drive, including deletions', async () => {
  const drive = new FakeDrive();

  // Device A syncs first and creates the library file.
  const deviceA = { writings: [writing('a1', 100), writing('shared', 100)], deleted: {} };
  const firstA = await syncLibraryWithDrive(drive, deviceA, 1000);
  assert.equal(drive.files.size, 1);
  assert.equal(firstA.localChanged, false);

  // Device B has its own writing plus a newer edit of a shared one.
  const deviceB = {
    writings: [writing('b1', 200), writing('shared', 300, 'edited on B')],
    deleted: {},
  };
  const resultB = await syncLibraryWithDrive(drive, deviceB, 2000);
  assert.deepEqual(resultB.writings.map((w) => w.id).sort(), ['a1', 'b1', 'shared']);
  assert.ok(drive.calls.includes('update:f1'));

  // Device B deletes a1; A then pulls and drops it, and gets B's edit.
  const afterDelete = {
    writings: resultB.writings.filter((w) => w.id !== 'a1'),
    deleted: { a1: 400 },
  };
  await syncLibraryWithDrive(drive, afterDelete, 3000);

  const resultA = await syncLibraryWithDrive(drive, deviceA, 4000);
  assert.deepEqual(resultA.writings.map((w) => w.id).sort(), ['b1', 'shared']);
  assert.deepEqual(resultA.removedIds, ['a1']);
  assert.ok(resultA.remoteWonIds.includes('shared'));
  assert.equal(
    resultA.writings.find((w) => w.id === 'shared')?.lyrics,
    'edited on B'
  );
});

test('sync skips the upload when Drive is already up to date', async () => {
  const drive = new FakeDrive();
  const lib = { writings: [writing('a', 1)], deleted: {} };
  await syncLibraryWithDrive(drive, lib);
  drive.calls = [];
  await syncLibraryWithDrive(drive, lib);
  assert.deepEqual(drive.calls, ['list', 'download:f1']);
});

test('duplicate library files from a first-sync race are merged and cleaned up', async () => {
  const drive = new FakeDrive();
  await drive.create(serializeLibrary({ writings: [writing('x', 1)], deleted: {} }));
  await drive.create(serializeLibrary({ writings: [writing('y', 1)], deleted: {} }));

  const result = await syncLibraryWithDrive(drive, { writings: [], deleted: {} });
  assert.deepEqual(result.writings.map((w) => w.id).sort(), ['x', 'y']);
  assert.equal(drive.files.size, 1);
  const kept = parseLibrary([...drive.files.values()][0].content);
  assert.deepEqual(kept?.writings.map((w) => w.id).sort(), ['x', 'y']);
});

test('an unreadable Drive file is never overwritten', async () => {
  const drive = new FakeDrive();
  await drive.create('{corrupt');
  drive.calls = [];
  await assert.rejects(
    syncLibraryWithDrive(drive, { writings: [writing('a', 1)], deleted: {} }),
    /unreadable/
  );
  assert.deepEqual(drive.calls, ['list', 'download:f1']);
  assert.equal([...drive.files.values()][0].content, '{corrupt');
});

test('Drive REST client sends authorised requests to the appDataFolder', async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const client = createDriveClient(
    () => 'token-123',
    async (url, init) => {
      requests.push({ url, init });
      if (url.includes('/files?') && !url.includes('upload')) {
        return new Response(JSON.stringify({ files: [{ id: 'abc' }] }), { status: 200 });
      }
      if (url.includes('alt=media')) return new Response('{"x":1}', { status: 200 });
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return new Response(JSON.stringify({ id: 'new' }), { status: 200 });
    }
  );

  assert.deepEqual(await client.listLibraryFiles(), [{ id: 'abc' }]);
  assert.equal(await client.download('abc'), '{"x":1}');
  await client.create('{"hello":true}');
  await client.update('abc', '{"hello":false}');
  await client.remove('abc');

  const list = new URL(requests[0].url);
  assert.equal(list.searchParams.get('spaces'), 'appDataFolder');
  assert.match(list.searchParams.get('q') ?? '', /name = 'cadence-library\.json'/);
  for (const r of requests) {
    assert.equal(new Headers(r.init?.headers).get('Authorization'), 'Bearer token-123');
  }

  const create = requests[2];
  assert.equal(create.init?.method, 'POST');
  assert.match(create.url, /upload\/drive\/v3\/files\?uploadType=multipart/);
  assert.match(String(create.init?.body), /"parents":\["appDataFolder"\]/);
  assert.match(String(create.init?.body), /\{"hello":true\}/);

  assert.equal(requests[3].init?.method, 'PATCH');
  assert.match(requests[3].url, /files\/abc\?uploadType=media/);
  assert.equal(requests[4].init?.method, 'DELETE');
});

test('Drive REST client surfaces HTTP status for auth handling', async () => {
  const client = createDriveClient(
    () => 'expired',
    async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), {
        status: 401,
      })
  );
  await assert.rejects(client.listLibraryFiles(), (err: unknown) => {
    assert.ok(err instanceof DriveApiError);
    assert.equal(err.status, 401);
    assert.match(err.message, /Invalid Credentials/);
    return true;
  });
});
