import assert from 'node:assert/strict';
import test from 'node:test';
import { observeStartupState, type StartupLoadState } from './startup-state.ts';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

test('keeps the initial state neutral until the authoritative state resolves', async () => {
  const pending = deferred<{ settings: { onboardingCompleted: boolean } }>();
  const states: StartupLoadState<{ settings: { onboardingCompleted: boolean } }>[] = [];
  const stop = observeStartupState(() => pending.promise, (state) => states.push(state));

  assert.deepEqual(states, [{ status: 'loading' }]);

  pending.resolve({ settings: { onboardingCompleted: false } });
  await pending.promise;

  assert.deepEqual(states, [
    { status: 'loading' },
    { status: 'ready', value: { settings: { onboardingCompleted: false } } }
  ]);
  stop();
});

test('replaces a stalled startup shell with a retryable error and ignores late state', async () => {
  const pending = deferred<string>();
  const states: StartupLoadState<string>[] = [];
  const stop = observeStartupState(() => pending.promise, (state) => states.push(state), 5);

  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(states[1]?.status, 'error');

  pending.resolve('late state');
  await pending.promise;
  assert.equal(states.length, 2);
  stop();
});
