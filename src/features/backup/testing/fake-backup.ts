import { createHash, randomBytes } from 'node:crypto';

import { nodeAesGcm } from '@/features/photos/testing/node-aes-gcm';

import type { BackupCrypto, BackupFiles, BackupSource } from '../ports';

import { nodeArgon2id } from './node-argon2id';

/** The same primitives as on the device, from Node's OpenSSL. */
export const nodeBackupCrypto: BackupCrypto = {
  argon2id: nodeArgon2id,
  aes: nodeAesGcm,
  sha256: async (bytes) => new Uint8Array(createHash('sha256').update(bytes).digest()),
  randomBytes: (count) => new Uint8Array(randomBytes(count)),
};

export const memorySource = (bytes: Uint8Array): BackupSource => ({
  size: bytes.length,
  async read(offset, length) {
    if (offset + length > bytes.length) throw new Error('Backup file ended early');
    return bytes.slice(offset, offset + length);
  },
});

/** The temporary backup folder in memory, with a scripted share sheet and folder picker. */
export class MemoryBackupFiles implements BackupFiles {
  readonly files = new Map<string, Uint8Array>();
  readonly shared: string[] = [];
  /** What the folder picker does next. */
  folder: 'picked' | 'cancelled' | 'fails' = 'picked';
  readonly saved = new Map<string, Uint8Array>();
  /** Fails writes once the file would be larger than this. */
  capacity = Infinity;
  /** Changes the file after it is written, as failing storage would. */
  corrupt: ((bytes: Uint8Array) => void) | null = null;
  openHandles = 0;

  create(name: string) {
    this.files.set(name, new Uint8Array());
    this.openHandles++;
    return {
      write: async (bytes: Uint8Array) => {
        const before = this.files.get(name);
        if (!before) throw new Error('file was deleted');
        if (before.length + bytes.length > this.capacity) throw new Error('disk full');
        this.files.set(name, new Uint8Array(Buffer.concat([before, bytes])));
      },
      close: () => {
        this.openHandles--;
      },
    };
  }
  open(name: string) {
    const bytes = this.files.get(name);
    if (!bytes) throw new Error('no such file');
    this.corrupt?.(bytes);
    this.openHandles++;
    return {
      ...memorySource(bytes),
      close: () => {
        this.openHandles--;
      },
    };
  }
  /** What the file picker does next: a file's content, or null for cancelled. */
  picked: Uint8Array | null = null;
  async pick() {
    if (!this.picked) return null;
    this.files.set('Picked.memento', this.picked.slice());
    return { fileName: 'Picked.memento', displayName: 'My backup.memento' };
  }
  async remove(name: string) {
    this.files.delete(name);
  }
  async purge() {
    this.files.clear();
  }
  async share(name: string) {
    this.shared.push(name);
  }
  async saveToFolder(name: string) {
    if (this.folder === 'fails') throw new Error('cannot write there');
    if (this.folder === 'cancelled') return false;
    this.saved.set(name, this.files.get(name)!);
    return true;
  }
}

export function createFakeBackupPorts() {
  return { crypto: nodeBackupCrypto, files: new MemoryBackupFiles() };
}
