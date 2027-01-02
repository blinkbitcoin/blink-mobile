import { StepLayout } from '@app/components/step-layout';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { ScrollView, StyleSheet, Text, type ViewStyle } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

/** A pure layout: the theme is all it reads. */
const renderLayout = async (props: Partial<React.ComponentProps<typeof StepLayout>> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <StepLayout footer={<Text>footer action</Text>} {...props}>
        <Text>step content</Text>
      </StepLayout>
    </ThemeProvider>,
  );

/** The one host scroll view (the removed type query threw on more than one). */
const getScrollView = () => {
  const scrollViews = screen.container.queryAll((node) => node.type === 'RCTScrollView');
  expect(scrollViews).toHaveLength(1);
  return scrollViews[0];
};

/** The nearest ancestor of `node` that paints a background colour. */
const getPaintedAncestor = (node: ReactTestInstance): ReactTestInstance | undefined => {
  for (let current = node.parent; current; current = current.parent) {
    const style = StyleSheet.flatten(current.props.style) as ViewStyle | undefined;
    if (style?.backgroundColor) return current;
  }
  return undefined;
};

/** Whether `node` is rendered anywhere beneath `ancestor`. */
const isInside = (node: ReactTestInstance, ancestor: ReactTestInstance): boolean => {
  for (let current = node.parent; current; current = current.parent) {
    if (current === ancestor) return true;
  }
  return false;
};

describe('StepLayout', () => {
  it('renders the step content inside a scroll view', async () => {
    await renderLayout();

    // The bug this guards: content laid out in a plain View overflows into the
    // footer once enlarged system text makes it taller than the viewport.
    expect(isInside(screen.getByText('step content'), getScrollView())).toBe(true);
  });

  it('renders the footer outside the scroll view', async () => {
    await renderLayout();

    // The footer must stay a sibling below the scroll area, never an overlay,
    // so the scroll viewport is always the height the buttons leave behind.
    expect(isInside(screen.getByText('footer action'), getScrollView())).toBe(false);
  });

  it('paints the footer band itself, not just the screen behind it', async () => {
    await renderLayout();

    // A disabled primary button is a translucent fill, so the band beneath it
    // has to own its pixels. Painting is only the band's if the nearest painted
    // ancestor stops short of the scroll area — the screen paints too, and
    // leaning on that would leave the button compositing whatever it overlaps.
    const band = getPaintedAncestor(screen.getByText('footer action'));

    expect(band).toBeDefined();
    expect(band && isInside(getScrollView(), band)).toBe(false);
  });

  it('lets the content container grow so tall content can scroll', async () => {
    await renderLayout();

    expect(StyleSheet.flatten(getScrollView().props.contentContainerStyle)).toMatchObject({
      flexGrow: 1,
    });
  });

  it('applies contentStyle to the scroll content container', async () => {
    // migration-required-screen passes { gap: 20 }, which is spacing between
    // children and so has to land on the content container, not the scroll view.
    await renderLayout({ contentStyle: { gap: 20 } });

    expect(StyleSheet.flatten(getScrollView().props.contentContainerStyle)).toMatchObject({
      gap: 20,
    });
  });

  it('draws the overlay outside both the scroll view and the footer band', async () => {
    await renderLayout({ overlay: <Text>overlay effect</Text> });

    const overlay = screen.getByText('overlay effect');
    const band = getPaintedAncestor(screen.getByText('footer action'));

    expect(isInside(overlay, getScrollView())).toBe(false);
    expect(band && isInside(overlay, band)).toBe(false);
  });

  it('renders the header above the content', async () => {
    await renderLayout({ header: <Text>header row</Text> });

    expect(screen.getByText('header row')).toBeTruthy();
  });

  it('keeps contentStyle off the scroll view itself', async () => {
    // Spacing passed as contentStyle belongs between the children; landing on
    // the scroll view it would pad the viewport instead and do nothing useful.
    await renderLayout({ contentStyle: { gap: 20 } });

    expect(StyleSheet.flatten(getScrollView().props.style)).not.toMatchObject({ gap: 20 });
  });

  it('shows the scroll indicator', async () => {
    await renderLayout();

    // The scaffold has no visible clipping edge — content simply ends above the
    // footer — so the indicator is the only cue that more exists below. It only
    // appears when the content actually overflows, so it costs nothing at
    // normal text sizes.
    expect(getScrollView().props.showsVerticalScrollIndicator).not.toBe(false);
  });

  describe('when the content grows', () => {
    const scrollToEnd = ScrollView.prototype.scrollToEnd as jest.Mock;

    /** Report a scroll position, in the shape RN's onScroll event delivers it. */
    const scrollTo = async (offsetY: number, viewport: number, contentHeight: number) =>
      await fireEvent.scroll(getScrollView(), {
        nativeEvent: {
          contentOffset: { x: 0, y: offsetY },
          layoutMeasurement: { width: 400, height: viewport },
          contentSize: { width: 400, height: contentHeight },
        },
      });

    const measure = async (height: number) =>
      await fireEvent(getScrollView(), 'contentSizeChange', 400, height);

    beforeEach(() => {
      scrollToEnd.mockClear();
    });

    it('follows content that appears while the user is at the bottom', async () => {
      // The explainer reveals its acknowledgement boxes one at a time. At large
      // text sizes the newly revealed box renders below the fold, and the user
      // is left with a disabled CTA and nothing visibly left to do.
      await renderLayout();
      await measure(600);

      await measure(900);

      expect(scrollToEnd).toHaveBeenCalledWith({ animated: true });
    });

    it('stays put on the first measurement', async () => {
      // Initial layout is not growth; following it would drop the user at the
      // bottom of a screen they have not read a word of yet.
      await renderLayout();

      await measure(2000);

      expect(scrollToEnd).not.toHaveBeenCalled();
    });

    it('stays put when the user has scrolled up', async () => {
      await renderLayout();
      await measure(600);
      await scrollTo(0, 300, 600);

      await measure(900);

      expect(scrollToEnd).not.toHaveBeenCalled();
    });

    it('follows again once the user scrolls back to the bottom', async () => {
      await renderLayout();
      await measure(600);
      await scrollTo(0, 300, 600);
      await scrollTo(300, 300, 600);

      await measure(900);

      expect(scrollToEnd).toHaveBeenCalledWith({ animated: true });
    });

    it('stays put when the content shrinks', async () => {
      await renderLayout();
      await measure(900);

      await measure(600);

      expect(scrollToEnd).not.toHaveBeenCalled();
    });
  });
});
