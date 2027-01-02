import CustomModal from '@app/components/custom-modal/custom-modal';
import { fonts } from '@app/rne-theme/fonts';
import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

let mockThemeMode = 'light';

jest.mock('@rn-vui/themed', () => {
  const colors = {
    textPrimary: '#ccc',
    surfaceInteractive: '#f5f5f5',
    backgroundDefault: '#fff',
    textOnBackground: '#000',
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

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name }: { name: string }) =>
    React.createElement('View', { testID: `icon-${name}` }),
}));

jest.mock('@app/components/atomic/blink-primary-button', () => ({
  BlinkPrimaryButton: ({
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

jest.mock('@app/components/atomic/blink-secondary-button', () => ({
  BlinkSecondaryButton: ({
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
  beforeEach(() => {
    mockThemeMode = 'light';
  });

  it('rounds the popup card at 20', async () => {
    const { container } = await render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);
    const radii = container
      .queryAll((node) => typeof node.type === 'string')
      .map((node) => StyleSheet.flatten(node.props.style)?.borderRadius)
      .filter((value) => typeof value === 'number');

    expect(radii).toContain(20);
    expect(radii).not.toContain(16);
  });

  it('does not render when invisible', async () => {
    const { queryByTestId } = await render(
      <CustomModal {...baseProps} isVisible={false} toggleModal={jest.fn()} />,
    );
    expect(queryByTestId('modal')).toBeNull();
  });

  it('closes on backdrop press by default', async () => {
    const toggleModal = jest.fn();
    const { getByTestId } = await render(<CustomModal {...baseProps} toggleModal={toggleModal} />);

    await fireEvent.press(getByTestId('backdrop'));

    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('does not close on backdrop press when not dismissable', async () => {
    const toggleModal = jest.fn();
    const { getByTestId } = await render(
      <CustomModal {...baseProps} toggleModal={toggleModal} dismissable={false} />,
    );

    await fireEvent.press(getByTestId('backdrop'));

    expect(toggleModal).not.toHaveBeenCalled();
  });

  it('closes on the Android back button by default', async () => {
    const toggleModal = jest.fn();
    const { getByTestId } = await render(<CustomModal {...baseProps} toggleModal={toggleModal} />);

    await fireEvent.press(getByTestId('back-button'));

    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('ignores the Android back button when not dismissable', async () => {
    const toggleModal = jest.fn();
    const { getByTestId } = await render(
      <CustomModal {...baseProps} toggleModal={toggleModal} dismissable={false} />,
    );

    await fireEvent.press(getByTestId('back-button'));

    expect(toggleModal).not.toHaveBeenCalled();
  });

  it('shows the close icon by default', async () => {
    const { queryByTestId } = await render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(queryByTestId('icon-close')).toBeTruthy();
  });

  it('hides the close icon when showCloseIconButton is false', async () => {
    const { queryByTestId } = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} showCloseIconButton={false} />,
    );

    expect(queryByTestId('icon-close')).toBeNull();
  });

  it('presses the close icon to toggle the modal', async () => {
    const toggleModal = jest.fn();
    const { getByTestId } = await render(<CustomModal {...baseProps} toggleModal={toggleModal} />);

    const closeButton = getByTestId('icon-close').parent;
    expect(closeButton).not.toBeNull();
    await fireEvent.press(closeButton as NonNullable<typeof closeButton>);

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
  /** The gesture-handler ScrollView is mocked as a host View here; it is the one
   *  host element carrying the scroll-only persistentScrollbar prop. */
  const scrollViewOf = (view: Awaited<ReturnType<typeof render>>) => {
    const [scroll] = view.container.queryAll((n) => n.props.persistentScrollbar === true);
    return scroll;
  };

  const cardStyle = (getByTestId: (id: string) => { children: unknown[] }) =>
    styleOf(getByTestId('modal').children[2] as { props: { style?: unknown } });

  it('renders the body, title and image inside the scrolling area', async () => {
    const { getByText, getByTestId } = await render(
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

  it('omits the title and image when not given', async () => {
    const view = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} body={<Text>Body</Text>} />,
    );

    expect(view.queryByTestId('image')).toBeNull();
    // Only the body container remains in the scroll view.
    expect(scrollViewOf(view).props.children).toEqual([undefined, undefined, expect.anything()]);
  });

  it('shows the header title as a single h1 line by default', async () => {
    const { getByText } = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} headerTitle="Header" />,
    );

    const header = getByText('Header');
    expect(header.props.type).toBe('h1');
    expect(header.props.numberOfLines).toBe(1);
    expect(header.props.ellipsizeMode).toBe('tail');
  });

  it('uses the given header title size', async () => {
    const { getByText } = await render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        headerTitle="Header"
        headerTitleSize="h2"
      />,
    );

    expect(getByText('Header').props.type).toBe('h2');
  });

  it("shows the text above the primary button and drops the actions' top margin", async () => {
    const { getByText, getByTestId } = await render(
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

  it('keeps a top margin on the actions without text above the button', async () => {
    const { getByTestId } = await render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(ancestorStyleWith(getByTestId('primary-OK'), 'marginTop')).toEqual(
      expect.objectContaining({ rowGap: 12, marginTop: 20 }),
    );
  });

  it("passes the primary button's title, handler, loading and disabled state", async () => {
    const primaryButtonOnPress = jest.fn();
    const { getByTestId } = await render(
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
    await fireEvent.press(primary);
    expect(primaryButtonOnPress).toHaveBeenCalledTimes(1);
  });

  it('shows the secondary button when given both a title and a handler', async () => {
    const secondaryButtonOnPress = jest.fn();
    const { getByTestId } = await render(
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
    await fireEvent.press(secondary);
    expect(secondaryButtonOnPress).toHaveBeenCalledTimes(1);
  });

  it('hides the secondary button without a handler', async () => {
    const { queryByTestId } = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} secondaryButtonTitle="Cancel" />,
    );

    expect(queryByTestId('secondary-Cancel')).toBeNull();
  });

  it('hides the secondary button without a title', async () => {
    const view = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} secondaryButtonOnPress={jest.fn()} />,
    );

    expect(
      view.container.queryAll((n) => String(n.props.testID ?? '').startsWith('secondary-')),
    ).toHaveLength(0);
  });

  it('renders non-scrolling content outside the scroll view', async () => {
    const view = await render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        nonScrollingContent={<Text>Pinned</Text>}
      />,
    );

    const scroll = scrollViewOf(view);
    expect(within(scroll).queryAllByText('Pinned')).toHaveLength(0);
    expect(view.getByText('Pinned')).toBeTruthy();
  });

  it('uses a black scroll indicator in light mode', async () => {
    const view = await render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(scrollViewOf(view).props.indicatorStyle).toBe('black');
  });

  it('uses a white scroll indicator in dark mode', async () => {
    mockThemeMode = 'dark';
    const view = await render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(scrollViewOf(view).props.indicatorStyle).toBe('white');
  });

  it('styles the card with the default background and automatic minimum height', async () => {
    const { getByTestId } = await render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(cardStyle(getByTestId)).toEqual(
      expect.objectContaining({ backgroundColor: '#f5f5f5', minHeight: 'auto' }),
    );
  });

  it('styles the card with a custom background and minimum height', async () => {
    const { getByTestId } = await render(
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

  it('styles the title in the bold face with the default size, width and alignment on iOS', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    const { getByText } = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} title="Title" />,
    );

    expect(styleOf(getByText('Title'))).toEqual({
      fontSize: 24,
      fontFamily: fonts.bold,
      lineHeight: 32,
      maxWidth: '80%',
      textAlign: 'center',
      color: '#000',
    });
  });

  it('styles the title in the bold face with no weight, custom size, width and alignment on Android', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const { getByText } = await render(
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
        fontFamily: fonts.bold,
        maxWidth: '100%',
        textAlign: 'left',
      }),
    );
    expect(styleOf(getByText('Title')).fontWeight).toBeUndefined();
  });

  it('adds top padding to the image only when the close icon is hidden', async () => {
    const image = <Text testID="image">img</Text>;
    const withClose = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} image={image} />,
    );
    expect(ancestorStyleWith(withClose.getByTestId('image'), 'paddingTop')).toEqual(
      expect.objectContaining({ paddingTop: 0, paddingBottom: 20 }),
    );
    await withClose.unmount();

    const withoutClose = await render(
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

  it('says once it is off the screen', async () => {
    const onModalHide = jest.fn();
    const { rerender } = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} onModalHide={onModalHide} />,
    );
    expect(onModalHide).not.toHaveBeenCalled();

    await rerender(
      <CustomModal
        {...baseProps}
        isVisible={false}
        toggleModal={jest.fn()}
        onModalHide={onModalHide}
      />,
    );

    expect(onModalHide).toHaveBeenCalledTimes(1);
  });

  it('renders every optional decoration when given one', async () => {
    // One pass over the props real callers combine: header, image, title,
    // above-button note and a secondary action.
    const secondaryOnPress = jest.fn();
    const { getByTestId, getByText } = await render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        headerTitle="Header"
        headerTitleSize="h2"
        image={<React.Fragment />}
        title="Title"
        titleFontSize={18}
        titleMaxWidth="60%"
        titleTextAlignment="left"
        primaryButtonTextAbove="Read this first"
        secondaryButtonTitle="Cancel"
        secondaryButtonOnPress={secondaryOnPress}
        nonScrollingContent={<React.Fragment />}
      />,
    );

    expect(getByText('Header')).toBeTruthy();
    expect(getByText('Title')).toBeTruthy();
    expect(getByText('Read this first')).toBeTruthy();

    await fireEvent.press(getByTestId('secondary-Cancel'));
    expect(secondaryOnPress).toHaveBeenCalled();
  });

  it('does not render a secondary button without a handler for it', async () => {
    // A button that does nothing when pressed is worse than no button.
    const { queryByTestId } = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} secondaryButtonTitle="Cancel" />,
    );

    expect(queryByTestId('secondary-Cancel')).toBeNull();
  });

  it('renders in dark mode', async () => {
    mockThemeMode = 'dark';
    const { getByTestId } = await render(<CustomModal {...baseProps} toggleModal={jest.fn()} />);

    expect(getByTestId('modal')).toBeTruthy();
  });

  it('falls back to its default header and title styling', async () => {
    const { getByText } = await render(
      <CustomModal {...baseProps} toggleModal={jest.fn()} headerTitle="Header" title="Title" />,
    );

    expect(getByText('Header')).toBeTruthy();
    expect(getByText('Title')).toBeTruthy();
  });

  it('renders its title on Android too', async () => {
    // The title weight is the one platform-conditional style in here; a suite
    // that only ever runs as iOS would never touch the Android side.
    const original = Platform.OS;
    Object.defineProperty(Platform, 'OS', { get: () => 'android', configurable: true });
    try {
      const { getByText } = await render(
        <CustomModal {...baseProps} toggleModal={jest.fn()} title="Title" />,
      );
      expect(getByText('Title')).toBeTruthy();
    } finally {
      Object.defineProperty(Platform, 'OS', { get: () => original, configurable: true });
    }
  });

  it('labels the close icon for screen readers', async () => {
    const { getByLabelText } = await render(
      <CustomModal
        {...baseProps}
        toggleModal={jest.fn()}
        closeIconButtonAccessibilityLabel="Close"
      />,
    );

    expect(getByLabelText('Close').props.accessibilityRole).toBe('button');
  });

  it('closes from the close icon by default', async () => {
    const toggleModal = jest.fn();
    const { getByLabelText } = await render(
      <CustomModal
        {...baseProps}
        toggleModal={toggleModal}
        closeIconButtonAccessibilityLabel="Close"
      />,
    );

    await fireEvent.press(getByLabelText('Close'));

    expect(toggleModal).toHaveBeenCalledTimes(1);
  });

  it('disables the close icon when not dismissable', async () => {
    const toggleModal = jest.fn();
    const { getByLabelText } = await render(
      <CustomModal
        {...baseProps}
        toggleModal={toggleModal}
        dismissable={false}
        closeIconButtonAccessibilityLabel="Close"
      />,
    );

    const closeIcon = getByLabelText('Close');
    await fireEvent.press(closeIcon);

    expect(toggleModal).not.toHaveBeenCalled();
    expect(closeIcon.props.accessibilityState).toEqual({ disabled: true });
  });
});
