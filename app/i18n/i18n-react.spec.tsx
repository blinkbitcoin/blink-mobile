import React from 'react';
import TypesafeI18n, { I18nContext, useI18nContext } from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

const Consumer = () => {
  const { LL, locale } = useI18nContext();
  return (
    <Text>
      {locale}: {LL.EarnScreen.earnSats({ formattedNumber: 1 })} /{' '}
      {LL.EarnScreen.earnSats({ formattedNumber: 21 })}
    </Text>
  );
};

const ContextReader = () => (
  <I18nContext.Consumer>
    {({ locale }) => <Text>context locale {locale}</Text>}
  </I18nContext.Consumer>
);

describe('i18n-react', () => {
  beforeAll(() => {
    loadLocale('en');
  });

  it('provides the active locale and its translations through useI18nContext', async () => {
    await render(
      <TypesafeI18n locale="en">
        <Consumer />
      </TypesafeI18n>,
    );

    // The translations run through the app's own sats formatter.
    expect(screen.getByText('en: Earn 1 sat / Earn 21 sats')).toBeTruthy();
  });

  it('exposes the same context object that useI18nContext reads', async () => {
    await render(
      <TypesafeI18n locale="en">
        <ContextReader />
      </TypesafeI18n>,
    );

    expect(screen.getByText('context locale en')).toBeTruthy();
  });
});
