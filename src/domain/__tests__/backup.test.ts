import { BACKUP_PASSPHRASE_MIN, backupFileName, validateNewPassphrase } from '../backup';

describe('backup rules (O-028)', () => {
  it('needs a password of the minimum length, counted in characters', () => {
    const shortest = 'ş'.repeat(BACKUP_PASSPHRASE_MIN);
    expect(() => validateNewPassphrase(shortest, shortest)).not.toThrow();
    // The decomposed form has twice the code points but is the same password.
    expect(() => validateNewPassphrase(shortest.normalize('NFD'), shortest)).not.toThrow();
    const short = 'ş'.repeat(BACKUP_PASSPHRASE_MIN - 1);
    expect(() => validateNewPassphrase(short.normalize('NFD'), short)).toThrow(
      expect.objectContaining({
        code: 'passphrase-too-short',
        values: { min: BACKUP_PASSPHRASE_MIN },
      }),
    );
  });

  it('needs the same password twice; case and spaces count', () => {
    for (const other of ['Synthetic pass', 'synthetic pass ', '']) {
      expect(() => validateNewPassphrase('synthetic pass', other)).toThrow(
        expect.objectContaining({ code: 'passphrase-mismatch' }),
      );
    }
  });

  it('names files by local date and time', () => {
    expect(backupFileName(new Date(2026, 0, 5, 7, 3))).toBe('Memento-2026-01-05-0703.memento');
    expect(backupFileName(new Date(2026, 0, 5, 7, 3), 'collection')).toBe(
      'Memento-collection-2026-01-05-0703.memento',
    );
  });
});
