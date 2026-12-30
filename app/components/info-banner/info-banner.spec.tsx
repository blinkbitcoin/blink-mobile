import { InfoBanner } from '@app/components/info-banner';
import { render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

describe('InfoBanner', () => {
  it('renders children text', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <InfoBanner>
          <Text>Banner content</Text>
        </InfoBanner>
      </ContextForScreen>,
    );
    expect(getByText('Banner content')).toBeTruthy();
  });

  it('renders title when provided', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <InfoBanner title="Warning title">
          <Text>Content</Text>
        </InfoBanner>
      </ContextForScreen>,
    );
    expect(getByText('Warning title')).toBeTruthy();
  });

  it('renders icon when provided', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <InfoBanner icon="warning" title="With icon">
          <Text>Content</Text>
        </InfoBanner>
      </ContextForScreen>,
    );
    expect(getByText('With icon')).toBeTruthy();
  });

  it('renders without title and icon', async () => {
    const { getByText, queryByText } = await render(
      <ContextForScreen>
        <InfoBanner>
          <Text>Only content</Text>
        </InfoBanner>
      </ContextForScreen>,
    );
    expect(getByText('Only content')).toBeTruthy();
    expect(queryByText('Warning title')).toBeNull();
  });

  it('accepts custom iconColor and titleColor', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <InfoBanner title="Custom colors" icon="warning" iconColor="error" titleColor="error">
          <Text>Content</Text>
        </InfoBanner>
      </ContextForScreen>,
    );
    expect(getByText('Custom colors')).toBeTruthy();
  });
});
