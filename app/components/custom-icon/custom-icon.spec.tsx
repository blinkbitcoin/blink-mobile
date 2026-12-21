import { CustomIcon } from '@app/components/custom-icon';
import { render } from '@testing-library/react-native';

// The SVG transform stubs every icon to an empty string, so each icon is
// replaced by a View tagged with its file name.
jest.mock('@app/assets/icons/chevron-down.svg', () => mockSvg('chevron-down'));
jest.mock('@app/assets/icons/copy.svg', () => mockSvg('copy'));
jest.mock('@app/assets/icons/error.svg', () => mockSvg('error'));
jest.mock('@app/assets/icons/info.svg', () => mockSvg('info'));
jest.mock('@app/assets/icons/merchant.svg', () => mockSvg('merchant'));
jest.mock('@app/assets/icons/nfc.svg', () => mockSvg('nfc'));
jest.mock('@app/assets/icons/receive-bitcoin.svg', () => mockSvg('receive-bitcoin'));
jest.mock('@app/assets/icons/share.svg', () => mockSvg('share'));
jest.mock('@app/assets/icons/web-link.svg', () => mockSvg('web-link'));

function MockSvg({ file, ...props }: { file: string }) {
  const { View: MockView } = jest.requireActual('react-native');
  return <MockView {...props} testID={`svg-${file}`} />;
}
function mockSvg(file: string) {
  const icon = (props: object) => <MockSvg {...props} file={file} />;
  return { __esModule: true, default: icon };
}

describe('CustomIcon', () => {
  it.each([
    ['custom-receive-bitcoin', 'receive-bitcoin'],
    ['custom-info-icon', 'info'],
    ['custom-copy-icon', 'copy'],
    ['custom-share-icon', 'share'],
    ['custom-error-icon', 'error'],
    ['custom-merchant-icon', 'merchant'],
    ['custom-chevron-down-icon', 'chevron-down'],
    ['custom-web-link-icon', 'web-link'],
  ])('renders %s as the %s svg in the given color, without a size', async (name, file) => {
    const { getByTestId } = await render(<CustomIcon name={name} color="#abcdef" size={40} />);

    const icon = getByTestId(`svg-${file}`);
    expect(icon.props.color).toBe('#abcdef');
    expect(icon.props.width).toBeUndefined();
    expect(icon.props.height).toBeUndefined();
  });

  it('renders the nfc svg sized to the given size', async () => {
    const { getByTestId } = await render(<CustomIcon name="nfc" color="blue" size={24} />);

    const icon = getByTestId('svg-nfc');
    expect(icon.props.color).toBe('blue');
    expect(icon.props.width).toBe(24);
    expect(icon.props.height).toBe(24);
  });

  it('renders an empty view for an unknown name', async () => {
    const { toJSON, queryByTestId } = await render(<CustomIcon name="unknown" color="blue" />);

    expect(queryByTestId(/^svg-/)).toBeNull();
    expect(toJSON()).toEqual(expect.objectContaining({ type: 'View', children: [] }));
  });
});
