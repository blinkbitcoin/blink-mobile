import Icon from '@app/assets/icons-redesign/bitcoin.svg';
import { render, screen } from '@testing-library/react-native';

it('draws an .svg file as a view that keeps the props it is given', async () => {
  await render(<Icon testID="icon" width={24} />);
  expect(screen.getByTestId('icon').props.width).toBe(24);
});

it('hands Jest the module such a file becomes', () => {
  const { code } = jest.requireActual('./svg-transform.cjs').process();
  const module: { exports: { default?: unknown } } = { exports: {} };
  new Function('module', 'require', code)(module, (name: string) => jest.requireActual(name));
  expect(module.exports).toEqual({ __esModule: true, default: expect.any(Function) });
});
