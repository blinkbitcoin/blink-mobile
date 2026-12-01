import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ActivityIndicator } from 'react-native';

import { Item, type ItemProps } from './item';

const mockGaloyIcon = jest.fn<null, [Record<string, unknown>]>(() => null);

jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: (props: Record<string, unknown>) => {
    mockGaloyIcon(props);
    return null;
  },
}));

const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const renderItem = (overrides: Partial<ItemProps> = {}) => {
  const props: ItemProps = {
    children: 'English',
    value: 'en',
    selected: false,
    onChange: jest.fn(() => Promise.resolve()),
    loading: false,
    setLoading: jest.fn(),
    ...overrides,
  };
  render(
    <ThemeProvider theme={theme}>
      <Item {...props} />
    </ThemeProvider>,
  );
  return props;
};

describe('Item', () => {
  beforeEach(() => {
    mockGaloyIcon.mockClear();
  });

  it('renders its label without a check mark or spinner when not selected', () => {
    renderItem();

    expect(screen.getByText('English')).toBeTruthy();
    expect(mockGaloyIcon).not.toHaveBeenCalled();
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull();
  });

  it('shows a green check-circle when selected', () => {
    renderItem({ selected: true });

    expect(mockGaloyIcon).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'check-circle',
        size: 18,
        color: theme.lightColors?._green,
      }),
    );
  });

  it('applies test props to the title when a testPropId is given', () => {
    renderItem({ testPropId: 'language-en' });

    const title = screen.getByTestId('language-en');
    expect(title.props.accessibilityLabel).toBe('language-en');
    expect(title.props.accessible).toBe(true);
  });

  it('leaves the library default test id on the title without a testPropId', () => {
    renderItem();

    expect(screen.getByText('English').props.testID).toBe('listItemTitle');
  });

  it('does nothing when pressed while already selected', async () => {
    const props = renderItem({ selected: true });

    await act(async () => {
      await fireEvent.press(screen.getByText('English'));
    });

    expect(props.onChange).not.toHaveBeenCalled();
    expect(props.setLoading).not.toHaveBeenCalled();
  });

  it('does nothing when pressed while another option is loading', async () => {
    const props = renderItem({ loading: true });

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
    renderItem({ onChange, setLoading });

    act(() => {
      fireEvent.press(screen.getByText('English'));
    });

    expect(onChange).toHaveBeenCalledWith('en');
    expect(setLoading).toHaveBeenLastCalledWith(true);
    expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy();

    await act(async () => {
      pending.resolve();
      await pending.promise;
    });

    expect(setLoading).toHaveBeenLastCalledWith(false);
    expect(setLoading).toHaveBeenCalledTimes(2);
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull();
  });

  it('clears loading and the spinner even when onChange rejects', async () => {
    const pending = deferred();
    const onChange = jest.fn(() => pending.promise);
    const setLoading = jest.fn();
    renderItem({ onChange, setLoading });

    let pressResult: Promise<void> | undefined;
    act(() => {
      pressResult = fireEvent.press(screen.getByText('English'));
    });
    expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy();

    await act(async () => {
      pending.reject(new Error('network down'));
      await expect(pressResult).rejects.toThrow('network down');
    });

    expect(setLoading).toHaveBeenLastCalledWith(false);
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull();
  });
});
