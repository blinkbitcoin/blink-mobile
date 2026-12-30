import { PrivacyTipCard } from '@app/components/card-screen/privacy-tip-card';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { render } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

// The real card still renders; the wrapper records the props the tip hands it.
const mockInfoCardProps = jest.fn();
jest.mock('@app/components/card-screen/info-card', () => {
  const actual = jest.requireActual('@app/components/card-screen/info-card');
  const ActualInfoCard = actual.InfoCard;
  return {
    ...actual,
    InfoCard: (props: Record<string, unknown>) => {
      mockInfoCardProps(props);
      return <ActualInfoCard {...props} />;
    },
  };
});

/** The order and the replacement invite an address that is not the member's home
 *  (D42, D123), with a friendly note rather than a warning. */
describe('PrivacyTipCard', () => {
  beforeEach(() => {
    loadLocale('en');
  });

  it('says where the card goes and suggests an address other than home', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <PrivacyTipCard />
      </ContextForScreen>,
    );

    expect(getByText('Privacy tip')).toBeTruthy();
    expect(
      getByText(
        'Card will be sent to this address in a discreet envelope. For increased privacy, you may want to send it to a different address than your home.',
      ),
    ).toBeTruthy();
  });

  it('draws the tip in the success color with the hidden-eye icon', async () => {
    await render(
      <ContextForScreen>
        <PrivacyTipCard />
      </ContextForScreen>,
    );

    expect(mockInfoCardProps.mock.lastCall?.[0]).toMatchObject({
      icon: 'eye-slash',
      titleColor: theme.lightColors?.success,
      iconColor: theme.lightColors?.success,
      size: 'lg',
    });
  });
});
