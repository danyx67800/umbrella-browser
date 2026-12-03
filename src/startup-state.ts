export type StartupLoadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; error: unknown };

export function observeStartupState<T>(
  load: () => Promise<T>,
  onChange: (state: StartupLoadState<T>) => void,
  timeoutMs = 10_000
) {
  let active = true;
  let settled = false;
  let timeout: ReturnType<typeof setTimeout>;

  const finish = (state: StartupLoadState<T>) => {
    if (!active || settled) return;
    settled = true;
    clearTimeout(timeout);
    onChange(state);
  };

  onChange({ status: 'loading' });
  timeout = setTimeout(() => {
    finish({ status: 'error', error: new Error('Initial browser state timed out.') });
  }, timeoutMs);

  try {
    void load().then(
      (value) => finish({ status: 'ready', value }),
      (error: unknown) => finish({ status: 'error', error })
    );
  } catch (error) {
    finish({ status: 'error', error });
  }

  return () => {
    active = false;
    clearTimeout(timeout);
  };
}
