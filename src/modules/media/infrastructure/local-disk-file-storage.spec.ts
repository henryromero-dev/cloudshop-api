import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalDiskFileStorage } from './local-disk-file-storage.js';

describe('LocalDiskFileStorage', () => {
  let root: string;
  let storage: LocalDiskFileStorage;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'baddies-storage-'));
    storage = new LocalDiskFileStorage(root);
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes, reads and removes files, creating folders as needed', async () => {
    await storage.write('images/2026/11/a.webp', Buffer.from('hello'));

    expect(existsSync(join(root, 'images', '2026', '11', 'a.webp'))).toBe(true);
    expect((await storage.read('images/2026/11/a.webp'))?.toString()).toBe('hello');

    await storage.remove('images/2026/11/a.webp');
    expect(await storage.read('images/2026/11/a.webp')).toBeNull();
  });

  it('lists the files under a prefix, from every folder, with their size and date', async () => {
    await storage.write('images/2026/10/a.webp', Buffer.from('12345'));
    await storage.write('images/2026/11/b.webp', Buffer.from('123'));
    await storage.write('invoices/2026/11/BD-1.pdf', Buffer.from('pdf'));

    const files = await storage.list('images');
    expect(files.map((file) => file.key).sort()).toEqual(['images/2026/10/a.webp', 'images/2026/11/b.webp']);
    expect(files.find((file) => file.key.endsWith('a.webp'))?.bytes).toBe(5);
    expect(files[0].modifiedAt).toBeInstanceOf(Date);
  });

  it('lists nothing for a prefix that has no files yet', async () => {
    expect(await storage.list('images')).toEqual([]);
  });

  it('refuses a prefix that tries to leave the root', async () => {
    await expect(storage.list('../outside')).rejects.toThrow();
  });

  it('overwrites atomically and leaves no temporary files behind', async () => {
    await storage.write('invoices/2026/11/BD-1.pdf', Buffer.from('one'));
    await storage.write('invoices/2026/11/BD-1.pdf', Buffer.from('two'));

    expect((await storage.read('invoices/2026/11/BD-1.pdf'))?.toString()).toBe('two');
    expect(await readdir(join(root, 'invoices', '2026', '11'))).toEqual(['BD-1.pdf']);
  });

  it('treats a missing file as null and removing it as a no-op', async () => {
    expect(await storage.read('images/nothing.webp')).toBeNull();
    await expect(storage.remove('images/nothing.webp')).resolves.toBeUndefined();
  });

  it.each(['../outside.txt', 'images/../../outside.txt', '/etc/passwd', 'C:/Windows/win.ini', 'images//x', '..', '', 'images/.hidden/../x', 'a\\b'])(
    'refuses the unsafe key %j',
    async (key) => {
      await expect(storage.write(key, Buffer.from('x'))).rejects.toThrow(/Invalid storage key/);
      await expect(storage.read(key)).rejects.toThrow(/Invalid storage key/);
      await expect(storage.remove(key)).rejects.toThrow(/Invalid storage key/);
    },
  );
});
