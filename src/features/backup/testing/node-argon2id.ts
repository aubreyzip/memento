import { argon2 } from 'node:crypto';

import type { Argon2id } from '../ports';

/** Argon2id from Node, for tests and for computing the vector the on-device check compares. */
export const nodeArgon2id: Argon2id = (input) =>
  new Promise((resolve, reject) =>
    argon2(
      'argon2id',
      {
        message: input.password,
        nonce: input.salt,
        parallelism: input.parallelism,
        tagLength: input.tagBytes,
        memory: input.memoryKiB,
        passes: input.passes,
        ...(input.secret && { secret: input.secret }),
        ...(input.associatedData && { associatedData: input.associatedData }),
      },
      (error, key) => (error ? reject(error) : resolve(new Uint8Array(key))),
    ),
  );
