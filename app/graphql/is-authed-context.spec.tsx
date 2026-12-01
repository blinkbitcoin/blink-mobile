import { IsAuthedContextProvider, useIsAuthed } from '@app/graphql/is-authed-context';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const Consumer: React.FC = () => <Text>{useIsAuthed() ? 'authed' : 'anonymous'}</Text>;

describe('useIsAuthed', () => {
  it('is false outside a provider', async () => {
    await render(<Consumer />);

    expect(screen.getByText('anonymous')).toBeTruthy();
  });

  it('returns the value given by the provider', async () => {
    await render(
      <IsAuthedContextProvider value={true}>
        <Consumer />
      </IsAuthedContextProvider>,
    );

    expect(screen.getByText('authed')).toBeTruthy();
  });
});
