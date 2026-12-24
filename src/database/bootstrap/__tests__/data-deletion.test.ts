import { startAfterDeletion } from '../data-deletion';
import type { DatabaseStartResult } from '../open-encrypted-database';

const opened = { status: 'ready' } as DatabaseStartResult;
const unfinished = { status: 'error', reason: 'deletion-unfinished' };

/** Records what happens, in order. `failing` parts reject. */
function fakeData(pending: boolean, failing: string[] = []) {
  const log: string[] = [];
  const step = (name: string) => async () => {
    if (failing.includes(name)) throw new Error(name);
    log.push(name);
  };
  const state = { pending };
  return {
    log,
    failing,
    state,
    data: {
      isDeletionPending: async () => state.pending,
      setDeletionPending: async (next: boolean) => {
        await step('clear')();
        state.pending = next;
      },
      deletions: ['database', 'photos', 'keys'].map(step),
    },
    open: async () => {
      log.push('open');
      return opened;
    },
  };
}

describe('startAfterDeletion (O-033)', () => {
  it('deletes nothing unless the user asked for it', async () => {
    const { log, data, open } = fakeData(false);
    expect(await startAfterDeletion(data, open)).toBe(opened);
    expect(log).toEqual(['open']);
  });

  it('deletes everything before it opens, and only once', async () => {
    const { log, data, open } = fakeData(true);
    expect(await startAfterDeletion(data, open)).toBe(opened);
    expect(log).toEqual(['database', 'photos', 'keys', 'clear', 'open']);
    await startAfterDeletion(data, open);
    expect(log.slice(5)).toEqual(['open']);
  });

  it.each(['database', 'photos', 'keys', 'clear'])(
    'opens nothing while "%s" fails, deletes the rest, and finishes on the next try',
    async (part) => {
      const { log, failing, state, data, open } = fakeData(true, [part]);
      expect(await startAfterDeletion(data, open)).toEqual(unfinished);
      expect(log).toEqual(['database', 'photos', 'keys'].filter((name) => name !== part));
      expect(state.pending).toBe(true);

      failing.length = 0;
      expect(await startAfterDeletion(data, open)).toBe(opened);
      expect(state.pending).toBe(false);
    },
  );
});
