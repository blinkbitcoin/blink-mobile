import CustomModal from '@app/components/custom-modal/custom-modal';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

let mockThemeMode = 'light';

jest.mock('@rn-vui/themed', () => {
  const colors = {
    grey0: '#ccc',
    grey5: '#f5f5f5',
    white: '#fff',
    black: '#000',
  };
  const Text = ({ children, ...props }: { children: React.ReactNode }) =>
    React.createElement('Text', props, children);
  return {
    makeStyles: (fn: (...args: unknown[]) => Record<string, object>) => (props?: unknown) =>
      fn({ colors }, props ?? {}),
    Text,
    useTheme: () => ({ theme: { colors, mode: mockThemeMode } }),
  };
});

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

jest.mock('react-native-gesture-handler', () => {
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  return { ScrollView: RN.View };
});

jest.mock('@app/components/atomic/galoy-icon', () => ({
  GaloyIcon: ({ name }: { name: string }) =>
    React.createElement('View', { testID: `icon-${name}` }),
}));

jest.mock('@app/components/atomic/galoy-primary-button', () => ({
  GaloyPrimaryButton: ({
    onPress,
    title,
    loading,
    disabled,
  }: {
    onPress: () => void;
    title: string;
    loading?: boolean;
    disabled?: boolean;
  }) =>
    React.createElement('Pressable', {
      onPress,
      testID: `primary-${title}`,
      loading,
      disabled,
    }),
}));

jest.mock('@app/components/atomic/galoy-secondary-button', () => ({
  GaloySecondaryButton: ({
    onPress,
    title,
    loading,
  }: {
    onPress: () => void;
    title: string;
    loading?: boolean;
  }) => React.createElement('Pressable', { onPress, testID: `secondary-${title}`, loading }),
}));

const baseProps = {
  isVisible: true,
  body: null,
  primaryButtonTitle: 'OK',
  primaryButtonOnPress: jest.fn(),
};

describe('CustomModal', () => {
  it('does not render when invisible', () => {
    const { queryByTestId } = render(
      <CustomModal {...baseProps} isVisible={false} toggleModal={jest.fn()} />,
    );
    expect(queryByTestId('modal')).toBeNull();
  });

  it('closes on backdrop press by default', () => {
    const toggleModal = jest.fn();
    const { getByTestId } = render(<CustomModal {...baseProps} toggleModal={toggleModal} />);

    fireEvent.press(getByTestId('backdrop'));

    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('does not close on backdrop press when not dismissable', () => {
    const toggleModal = jest.fn();
    const { getByTestId } = render(
      <CustomModal {...baseProps} toggleModal={toggleModal} dismissable={false} />,
    );

    fireEvent.press(getByTestId('backdrop'));

    expect(toggleModal).not.toHaveBeenCalled();
  });

  it('closes on the Android back button by default', () => {
    const toggleModal = jest.fn();
    const { getByTestId } = render(<CustomModal {...baseProps} toggleModal={toggleModal} />);

    fireEvent.press(getByTestId('back-button'));

    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('ignores the Android back button when not dismissable', () => {
    const toggleModal = jest.fn();
    const { getByTestId } = render(
      <CustomModal {...baseProps} toggleModal={toggleModal} dismissable={false} />,
    );

    fireEvent.press(getByTestId('back-button'));

    expect(toggleModal).not.toHaveBeenCalled();
  });

  it('shows the close icon by default', () => {
    const { queryByTestId } = render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(queryByTestId('icon-close')).toBeTruthy();
  });

  it('hides the close icon when showCloseIconButton is false', () => {
    const { queryByTestId } = render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} showCloseIconButton={false} />,
    );

    expect(queryByTestId('icon-close')).toBeNull();
  });

  it('presses the close icon to toggle the modal', () => {
    const toggleModal = jest.fn();
    const { getByTestId } = render(<CustomModal {...baseProps} toggleModal={toggleModal} />);

    const closeButton = getByTestId('icon-close').parent;
    expect(closeButton).not.toBeNull();
    fireEvent.press(closeButton as NonNullable<typeof closeButton>);

    expect(toggleModal).toHaveBeenCalledTimes(1);
  });
});

describe('CustomModal content', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    mockThemeMode = 'light';
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  });

  const styleOf = (node: { props: { style?: unknown } } | null | undefined) =>
    StyleSheet.flatten(node?.props.style as never);

  type Node = { props: { style?: unknown }; parent: Node | null } | null | undefined;

  // Walks up from a node to the nearest ancestor whose style sets the given key.
  const ancestorStyleWith = (node: Node, key: string) => {
    let current = node?.parent;
    while (current && !(key in (styleOf(current) ?? {}))) current = current.parent;
    return styleOf(current);
  };

  // The card is the modal mock's third child, after the backdrop and back-button.
  const cardStyle = (getByTestId: (id: string) => { children: unknown[] }) =>
    styleOf(getByTestId('modal').children[2] as { props: { style?: unknown } });

  it('renders the body, title and image inside the scrolling area', () => {
    const { getByText, getByTestId } = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        title="Modal title"
        image={<Text testID="image">img</Text>}
        body={<Text>Body copy</Text>}
      />,
    );

    expect(getByText('Body copy')).toBeTruthy();
    expect(getByText('Modal title')).toBeTruthy();
    expect(getByTestId('image')).toBeTruthy();
  });

  it('omits the title and image when not given', () => {
    const view = render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} body={<Text>Body</Text>} />,
    );

    expect(view.queryByTestId('image')).toBeNull();
    // Only the body container remains in the scroll view.
    expect(view.UNSAFE_getByProps({ persistentScrollbar: true }).props.children).toEqual([
      undefined,
      undefined,
      expect.anything(),
    ]);
  });

  it('shows the header title as a single h1 line by default', () => {
    const { getByText } = render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} headerTitle="Header" />,
    );

    const header = getByText('Header');
    expect(header.props.type).toBe('h1');
    expect(header.props.numberOfLines).toBe(1);
    expect(header.props.ellipsizeMode).toBe('tail');
  });

  it('uses the given header title size', () => {
    const { getByText } = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        headerTitle="Header"
        headerTitleSize="h2"
      />,
    );

    expect(getByText('Header').props.type).toBe('h2');
  });

  it("shows the text above the primary button and drops the actions' top margin", () => {
    const { getByText, getByTestId } = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        primaryButtonTextAbove="Read this first"
      />,
    );

    const above = getByText('Read this first');
    expect(above.props.type).toBe('p3');
    expect(ancestorStyleWith(getByTestId('primary-OK'), 'marginTop')).toEqual(
      expect.objectContaining({ rowGap: 12, marginTop: 0 }),
    );
  });

  it('keeps a top margin on the actions without text above the button', () => {
    const { getByTestId } = render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(ancestorStyleWith(getByTestId('primary-OK'), 'marginTop')).toEqual(
      expect.objectContaining({ rowGap: 12, marginTop: 20 }),
    );
  });

  it("passes the primary button's title, handler, loading and disabled state", () => {
    const primaryButtonOnPress = jest.fn();
    const { getByTestId } = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        primaryButtonOnPress={primaryButtonOnPress}
        primaryButtonLoading={true}
        primaryButtonDisabled={true}
      />,
    );

    const primary = getByTestId('primary-OK');
    expect(primary.props.loading).toBe(true);
    expect(primary.props.disabled).toBe(true);
    fireEvent.press(primary);
    expect(primaryButtonOnPress).toHaveBeenCalledTimes(1);
  });

  it('shows the secondary button when given both a title and a handler', () => {
    const secondaryButtonOnPress = jest.fn();
    const { getByTestId } = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        secondaryButtonTitle="Cancel"
        secondaryButtonOnPress={secondaryButtonOnPress}
        secondaryButtonLoading={true}
      />,
    );

    const secondary = getByTestId('secondary-Cancel');
    expect(secondary.props.loading).toBe(true);
    fireEvent.press(secondary);
    expect(secondaryButtonOnPress).toHaveBeenCalledTimes(1);
  });

  it('hides the secondary button without a handler', () => {
    const { queryByTestId } = render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} secondaryButtonTitle="Cancel" />,
    );

    expect(queryByTestId('secondary-Cancel')).toBeNull();
  });

  it('hides the secondary button without a title', () => {
    const view = render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} secondaryButtonOnPress={jest.fn()} />,
    );

    expect(
      view.UNSAFE_root.findAll((n) => String(n.props.testID ?? '').startsWith('secondary-')),
    ).toHaveLength(0);
  });

  it('renders non-scrolling content outside the scroll view', () => {
    const view = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        nonScrollingContent={<Text>Pinned</Text>}
      />,
    );

    const scroll = view.UNSAFE_getByProps({ persistentScrollbar: true });
    expect(scroll.findAll((n) => n.props.children === 'Pinned')).toHaveLength(0);
    expect(view.getByText('Pinned')).toBeTruthy();
  });

  it('uses a black scroll indicator in light mode', () => {
    const view = render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(view.UNSAFE_getByProps({ persistentScrollbar: true }).props.indicatorStyle).toBe(
      'black',
    );
  });

  it('uses a white scroll indicator in dark mode', () => {
    mockThemeMode = 'dark';
    const view = render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(view.UNSAFE_getByProps({ persistentScrollbar: true }).props.indicatorStyle).toBe(
      'white',
    );
  });

  it('styles the card with the default background and automatic minimum height', () => {
    const { getByTestId } = render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(cardStyle(getByTestId)).toEqual(
      expect.objectContaining({ backgroundColor: '#f5f5f5', minHeight: 'auto' }),
    );
  });

  it('styles the card with a custom background and minimum height', () => {
    const { getByTestId } = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        backgroundModalColor="#123456"
        minHeight="50%"
      />,
    );

    expect(cardStyle(getByTestId)).toEqual(
      expect.objectContaining({ backgroundColor: '#123456', minHeight: '50%' }),
    );
  });

  it('styles the title with the default size, width and alignment on iOS', () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const { getByText } = render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} title="Title" />,
    );

    expect(styleOf(getByText('Title'))).toEqual({
      fontSize: 24,
      fontWeight: '600',
      lineHeight: 32,
      maxWidth: '80%',
      textAlign: 'center',
      color: '#000',
    });
  });

  it('styles the title with custom size, width and alignment and a bolder weight on Android', () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const { getByText } = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        title="Title"
        titleFontSize={18}
        titleMaxWidth="100%"
        titleTextAlignment="left"
      />,
    );

    expect(styleOf(getByText('Title'))).toEqual(
      expect.objectContaining({
        fontSize: 18,
        fontWeight: '700',
        maxWidth: '100%',
        textAlign: 'left',
      }),
    );
  });

  it('adds top padding to the image only when the close icon is hidden', () => {
    const image = <Text testID="image">img</Text>;
    const withClose = render(<CustomModal {...baseProps} toggleModal={jest.fn()} image={image} />);
    expect(ancestorStyleWith(withClose.getByTestId('image'), 'paddingTop')).toEqual(
      expect.objectContaining({ paddingTop: 0, paddingBottom: 20 }),
    );
    withClose.unmount();

    const withoutClose = render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        image={image}
        showCloseIconButton={false}
      />,
    );
    expect(ancestorStyleWith(withoutClose.getByTestId('image'), 'paddingTop')).toEqual(
      expect.objectContaining({ paddingTop: 20 }),
    );
  });
});
