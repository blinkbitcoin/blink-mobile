import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { EmailLoginInitiateScreen } from '@app/screens/email-login-screen/email-login-initiate';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { expectFocusFill, renderedBox } from '../../../__tests__/helpers/field-fill';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

describe('EmailLoginInitiateScreen', () => {
  it('fills the email field, darker while it has focus, and starts focused', async () => {
    await render(
      <ContextForScreen>
        <EmailLoginInitiateScreen />
      </ContextForScreen>,
    );
    await flushEffects();
    const field = screen.getByPlaceholderText(LL.EmailRegistrationInitiateScreen.placeholder());

    await expectFocusFill({
      startsFocused: true,
      surfaces: () => [renderedBox(field)],
      focus: () => fireEvent(field, 'focus'),
      blur: () => fireEvent(field, 'blur'),
    });
  });
});
