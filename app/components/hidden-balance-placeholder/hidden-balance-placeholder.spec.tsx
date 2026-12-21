import { HiddenBalancePlaceholder } from '@app/components/hidden-balance-placeholder/hidden-balance-placeholder';
import { render } from '@testing-library/react-native';

jest.mock('@rn-vui/themed', () => ({
  makeStyles:
    (
      factory: (
        theme: { colors: Record<string, string> },
        props: { diameter: number; gap: number; color?: string },
      ) => object,
    ) =>
    (props: { diameter: number; gap: number; color?: string }) =>
      factory({ colors: { neutral: '#CCCCCC' } }, props),
}));

const getCircles = (result: Awaited<ReturnType<typeof render>>) =>
  result.container.queryAll(
    (v) => v.type === 'View' && v.props.style && v.props.style.width !== undefined,
  );

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { Accessibility: { balanceHidden: () => 'Balance hidden' } } }),
}));

describe('HiddenBalancePlaceholder', () => {
  it('reads as one element saying the balance is hidden, not as four dots', async () => {
    const { getByLabelText } = await render(<HiddenBalancePlaceholder size="small" />);

    expect(getByLabelText('Balance hidden').props.accessible).toBe(true);
  });

  describe('size="small"', () => {
    it('renders 4 circles', async () => {
      expect(getCircles(await render(<HiddenBalancePlaceholder size="small" />))).toHaveLength(4);
    });

    it('uses diameter 12 for small circles', async () => {
      getCircles(await render(<HiddenBalancePlaceholder size="small" />)).forEach((circle) => {
        expect(circle.props.style.width).toBe(12);
        expect(circle.props.style.height).toBe(12);
      });
    });
  });

  describe('size="large"', () => {
    it('renders 4 circles', async () => {
      expect(getCircles(await render(<HiddenBalancePlaceholder size="large" />))).toHaveLength(4);
    });

    it('uses diameter 17 for large circles', async () => {
      getCircles(await render(<HiddenBalancePlaceholder size="large" />)).forEach((circle) => {
        expect(circle.props.style.width).toBe(17);
        expect(circle.props.style.height).toBe(17);
      });
    });
  });

  describe('color', () => {
    it('defaults to grey4', async () => {
      getCircles(await render(<HiddenBalancePlaceholder size="large" />)).forEach((circle) => {
        expect(circle.props.style.backgroundColor).toBe('#CCCCCC');
      });
    });

    it('uses the color it is given', async () => {
      getCircles(await render(<HiddenBalancePlaceholder size="large" color="#FFFFFF" />)).forEach(
        (circle) => {
          expect(circle.props.style.backgroundColor).toBe('#FFFFFF');
        },
      );
    });
  });
});
