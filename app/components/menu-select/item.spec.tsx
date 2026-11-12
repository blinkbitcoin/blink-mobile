import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { Item, type ItemProps } from './item';

const mockBlinkIcon = jest.fn<null, [Record<string, unknown>]>(() => null);

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: Record<string, unknown>) => {
    mockBlinkIcon(props);
    return null;
  },
}));

const spinners = () => screen.container.queryAll((node) => node.type === 'ActivityIndicator');

const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const renderItem = async (overrides: Partial<ItemProps> = {}) => {
  const props: ItemProps = {
    children: 'English',
    value: 'en',
    selected: false,
    onChange: jest.fn(() => Promise.resolve()),
    loading: false,
    setLoading: jest.fn(),
    ...overrides,
  };
  await render(
    <ThemeProvider theme={theme}>
      <Item {...props} />
    </ThemeProvider>,
  );
  return props;
};

describe('Item', () => {
  beforeEach(() => {
    mockBlinkIcon.mockClear();
  });

  it('renders its label without a check mark or spinner when not selected', async () => {
    await renderItem();

    expect(screen.getByText('English')).toBeTruthy();
    expect(mockBlinkIcon).not.toHaveBeenCalled();
    expect(spinners()).toHaveLength(0);
  });

  it('shows a green check-circle when selected', async () => {
    await renderItem({ selected: true });

    expect(mockBlinkIcon).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'check-circle',
        size: 18,
        color: theme.lightColors?.staticSuccess,
      }),
    );
  });

  it('applies test props to the title when a testPropId is given', async () => {
    await renderItem({ testPropId: 'language-en' });

    const title = screen.getByTestId('language-en');
    expect(title.props.accessibilityLabel).toBe('language-en');
    expect(title.props.accessible).toBe(true);
  });

  it('leaves the library default test id on the title without a testPropId', async () => {
    await renderItem();

    expect(screen.getByText('English').props.testID).toBe('listItemTitle');
  });

  it('does nothing when pressed while already selected', async () => {
    const props = await renderItem({ selected: true });

    await act(async () => {
      await fireEvent.press(screen.getByText('English'));
    });

    expect(props.onChange).not.toHaveBeenCalled();
    expect(props.setLoading).not.toHaveBeenCalled();
  });

  it('does nothing when pressed while another option is loading', async () => {
    const props = await renderItem({ loading: true });

    await act(async () => {
      await fireEvent.press(screen.getByText('English'));
    });

    expect(props.onChange).not.toHaveBeenCalled();
    expect(props.setLoading).not.toHaveBeenCalled();
  });

  it('shows a spinner and flags loading while onChange runs, then clears both', async () => {
    const pending = deferred();
    const onChange = jest.fn(() => pending.promise);
    const setLoading = jest.fn();
    await renderItem({ onChange, setLoading });

    /** Not awaited: the press settles only once onChange does, and the spinner is the state
     *  while it is still running. */
    const press = fireEvent.press(screen.getByText('English'));

    expect(onChange).toHaveBeenCalledWith('en');
    expect(setLoading).toHaveBeenLastCalledWith(true);
    await waitFor(() => expect(spinners()).toHaveLength(1));

    await act(async () => {
      pending.resolve();
      await press;
    });

    expect(setLoading).toHaveBeenLastCalledWith(false);
    expect(setLoading).toHaveBeenCalledTimes(2);
    expect(spinners()).toHaveLength(0);
  });

  it('clears loading and the spinner even when onChange rejects', async () => {
    const pending = deferred();
    const onChange = jest.fn(() => pending.promise);
    const setLoading = jest.fn();
    await renderItem({ onChange, setLoading });

    /** Not awaited: the press settles (here, rejects) only once onChange does. */
    const pressResult = fireEvent.press(screen.getByText('English'));
    await waitFor(() => expect(spinners()).toHaveLength(1));

    await act(async () => {
      pending.reject(new Error('network down'));
      await expect(pressResult).rejects.toThrow('network down');
    });

    expect(setLoading).toHaveBeenLastCalledWith(false);
    expect(spinners()).toHaveLength(0);
  });
});
