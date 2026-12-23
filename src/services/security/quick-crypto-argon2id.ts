import type { Argon2id } from '@/features/backup/ports';

/**
 * Argon2id from `react-native-quick-crypto` (OpenSSL), run off the JS thread (O-007). Loaded on
 * first use, so the native crypto library costs nothing at app start. Its published parameter
 * names differ from the code; these are the code's, checked on a device by gate G10.
 */
export const quickCryptoArgon2id: Argon2id = async (input) => {
  const { argon2 } = await import('react-native-quick-crypto');
  return new Promise((resolve, reject) =>
    argon2(
      'argon2id',
      {
        message: input.password,
        nonce: input.salt,
        parallelism: input.parallelism,
        tagLength: input.tagBytes,
        memory: input.memoryKiB,
        passes: input.passes,
        secret: input.secret,
        associatedData: input.associatedData,
      },
      (error, key) => (error ? reject(error) : resolve(new Uint8Array(key))),
    ),
  );
};
