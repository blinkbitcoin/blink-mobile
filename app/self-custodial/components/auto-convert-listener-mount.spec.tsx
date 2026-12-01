import { render } from '@testing-library/react-native';
import React from 'react';

// React 19 react-test-renderer calls window.dispatchEvent for error
// reporting which doesn't exist in React Native jest environment.
if (typeof window !== 'undefined' && !window.dispatchEvent) {
  window.dispatchEvent = jest.fn();
}

import { AutoConvertListenerMount } from '@app/self-custodial/components/auto-convert-listener-mount';

const mockListener = jest.fn();

/** The last error the boundary caught; reset before each test. */
const captured: { error: Error | null } = { error: null };

class Boundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    captured.error = error;
    return { error };
  }
  render() {
    return this.state.error ? null : this.props.children;
  }
}

jest.mock('@app/self-custodial/hooks/use-auto-convert-listener', () => ({
  useAutoConvertListener: () => mockListener(),
}));

const mockAnonStableBalanceDeactivation = jest.fn();
jest.mock('@app/self-custodial/hooks/use-anon-stable-balance-deactivation', () => ({
  useAnonStableBalanceDeactivation: () => mockAnonStableBalanceDeactivation(),
}));

describe('AutoConvertListenerMount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    captured.error = null;
  });

  it('mounts the listener hook exactly once per render', async () => {
    await render(<AutoConvertListenerMount />);
    expect(mockListener).toHaveBeenCalledTimes(1);
  });

  it('mounts the Anon stable-balance deactivation hook exactly once per render', async () => {
    await render(<AutoConvertListenerMount />);
    expect(mockAnonStableBalanceDeactivation).toHaveBeenCalledTimes(1);
  });

  it('renders null so it contributes no UI to the tree', async () => {
    const { toJSON } = await render(<AutoConvertListenerMount />);
    expect(toJSON()).toBeNull();
  });

  it('does not swallow errors thrown by the listener hook', async () => {
    // The wrapper has no try/catch around the hook; a crash must surface via
    // an ErrorBoundary instead of being silently absorbed by the wrapper.
    mockListener.mockImplementationOnce(() => {
      throw new Error('listener crashed');
    });

    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await render(
      <Boundary>
        <AutoConvertListenerMount />
      </Boundary>,
    );
    consoleErrorSpy.mockRestore();
    expect(captured.error?.message).toBe('listener crashed');
  });
});
