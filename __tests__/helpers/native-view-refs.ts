import { screen } from '@testing-library/react-native';
import type { TestInstance } from 'test-renderer';

type MeasureCallback = (x: number, y: number, width: number, height: number) => void;

/** What a ref to a native view holds in jest: React Native's mocked view, whose native
 *  methods (measureInWindow and the like) are jest mocks, shared by every mocked view
 *  through its prototype until a test gives one its own. */
export type MockedNativeView = { measureInWindow: jest.Mock<void, [MeasureCallback]> };

/**
 * The value a ref to this host element receives. RNTL 14 renders host elements only, and
 * a ref attaches to the mocked component just above the host one (the fiber's parent),
 * not to the `TestInstance` the queries return.
 */
export const nativeViewRef = (node: TestInstance): MockedNativeView | undefined => {
  const ref = node.unstable_fiber?.return?.stateNode as Partial<MockedNativeView> | undefined;
  return ref && jest.isMockFunction(ref.measureInWindow) ? (ref as MockedNativeView) : undefined;
};

/** Every rendered native view a screen can measure, with the host element it draws. */
export const measurableNativeViews = () =>
  screen.container
    .queryAll((node) => nativeViewRef(node) !== undefined)
    .map((node) => ({ node, ref: nativeViewRef(node) as MockedNativeView }));
