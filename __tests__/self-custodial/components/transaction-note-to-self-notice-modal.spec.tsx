import React from 'react';
import { render } from '@testing-library/react-native';

import { TransactionNoteToSelfNoticeModal } from '@app/self-custodial/components/transaction-note-to-self-notice-modal';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      TransactionDetailScreen: {
        noteToSelfNoticeTitle: () => 'Your note stays on this phone',
        noteToSelfNoticeBody: () => 'If you reinstall the app, they will all be lost.',
      },
      common: { okay: () => 'Okay', close: () => 'Close' },
    },
  }),
}));

jest.mock('@rn-vui/themed', () => {
  const colors = { accent: '#fc5805', textOnBackground: '#000' };
  return {
    makeStyles: (fn: (theme: { colors: Record<string, string> }) => Record<string, object>) => () =>
      fn({ colors }),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      React.createElement('Text', props, children),
    useTheme: () => ({ theme: { colors } }),
  };
});

const mockIcon = jest.fn();
jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: unknown) => {
    mockIcon(props);
    return null;
  },
}));

type ModalProps = {
  isVisible: boolean;
  title: string;
  body: React.ReactElement<{ children: string }>;
  image: React.ReactElement;
  primaryButtonTitle: string;
  primaryButtonOnPress: () => void;
  toggleModal: () => void;
};
let mockModalProps: ModalProps | undefined;
jest.mock('@app/components/custom-modal/custom-modal', () => ({
  __esModule: true,
  default: (props: ModalProps) => {
    mockModalProps = props;
    return props.image;
  },
}));

describe('TransactionNoteToSelfNoticeModal', () => {
  const onDismiss = jest.fn();
  beforeEach(async () => {
    onDismiss.mockClear();
    mockModalProps = undefined;
  });

  it("is the standard info popup with Figma's copy and a 52 info icon", async () => {
    await render(<TransactionNoteToSelfNoticeModal isVisible onDismiss={onDismiss} />);

    expect(mockModalProps?.isVisible).toBe(true);
    expect(mockModalProps?.title).toBe('Your note stays on this phone');
    expect(mockModalProps?.body.props.children).toBe(
      'If you reinstall the app, they will all be lost.',
    );
    expect(mockModalProps?.primaryButtonTitle).toBe('Okay');
    expect(mockIcon).toHaveBeenCalledWith(expect.objectContaining({ name: 'info', size: 52 }));
  });

  it('closes on Okay and on the corner X', async () => {
    await render(<TransactionNoteToSelfNoticeModal isVisible onDismiss={onDismiss} />);

    mockModalProps?.primaryButtonOnPress();
    mockModalProps?.toggleModal();

    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});
