import { TransactionNoteToSelfNoticeModal } from '@app/self-custodial/components/transaction-note-to-self-notice-modal';
import { NoteToSelfNotice } from '@app/types/transaction-note-to-self';
import { render } from '@testing-library/react-native';
import React from 'react';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      TransactionDetailScreen: {
        noteToSelfNoticeTitle: () => 'Your note stays on this phone',
        noteToSelfNoticeBody: () => 'If you reinstall the app, they will all be lost.',
        noteToSelfNoticeTurnOnBackup: () => 'Turn on backup',
        noteToSelfNoticeBackedUpTitle: () => 'Your notes are backed up',
        noteToSelfNoticeBackedUpBody: ({ provider }: { provider: string }) =>
          `They're saved on this phone and in your ${provider} backup, so they come back when you restore your wallet.`,
      },
      common: { okay: () => 'Okay', close: () => 'Close' },
      BackupScreen: {
        BackupMethod: {
          appleICloud: () => 'Apple iCloud',
          googleDrive: () => 'Google Drive',
        },
      },
    },
  }),
}));

jest.mock('@rn-vui/themed', () => {
  const colors = { accent: '#fc5805', success: '#00a700', textOnBackground: '#000' };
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
  secondaryButtonTitle?: string;
  secondaryButtonOnPress?: () => void;
  toggleModal: () => void;
  onModalHide: () => void;
};
let mockModalProps: ModalProps | undefined;
jest.mock('@app/components/custom-modal/custom-modal', () => ({
  __esModule: true,
  default: (props: ModalProps) => {
    mockModalProps = props;
    return props.image;
  },
}));

const modal = () => {
  if (!mockModalProps) throw new Error('not rendered');
  return mockModalProps;
};

describe('TransactionNoteToSelfNoticeModal', () => {
  const onDismiss = jest.fn();
  const onTurnOnBackup = jest.fn();
  const renderNotice = (notice: NoteToSelfNotice | null) =>
    render(
      <TransactionNoteToSelfNoticeModal
        notice={notice}
        onDismiss={onDismiss}
        onTurnOnBackup={onTurnOnBackup}
      />,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    mockModalProps = undefined;
  });

  describe('without a cloud backup', () => {
    it("is Figma's popup: title, body, Turn on backup and Close, a 52 accent info icon", async () => {
      await renderNotice(NoteToSelfNotice.OnThisPhone);

      expect(modal().isVisible).toBe(true);
      expect(modal().title).toBe('Your note stays on this phone');
      expect(modal().body.props.children).toBe('If you reinstall the app, they will all be lost.');
      expect(modal().primaryButtonTitle).toBe('Turn on backup');
      expect(modal().secondaryButtonTitle).toBe('Close');
      expect(mockIcon).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'info', size: 52, color: '#fc5805' }),
      );
    });

    it('closes on Close and on the corner X, opening nothing', async () => {
      await renderNotice(NoteToSelfNotice.OnThisPhone);

      modal().secondaryButtonOnPress?.();
      modal().toggleModal();
      modal().onModalHide();

      expect(onDismiss).toHaveBeenCalledTimes(2);
      expect(onTurnOnBackup).not.toHaveBeenCalled();
    });

    it('closes on Turn on backup, then hands over once the popup has gone', async () => {
      await renderNotice(NoteToSelfNotice.OnThisPhone);

      modal().primaryButtonOnPress();
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(onTurnOnBackup).not.toHaveBeenCalled();

      modal().onModalHide();
      modal().onModalHide();
      expect(onTurnOnBackup).toHaveBeenCalledTimes(1);
    });
  });

  describe('with a cloud backup', () => {
    it("is Figma's popup: title, body with the iOS provider, Okay only, a 52 green cloud", async () => {
      await renderNotice(NoteToSelfNotice.BackedUp);

      expect(modal().title).toBe('Your notes are backed up');
      expect(modal().body.props.children).toBe(
        "They're saved on this phone and in your Apple iCloud backup, so they come back when you restore your wallet.",
      );
      expect(modal().primaryButtonTitle).toBe('Okay');
      expect(modal().secondaryButtonTitle).toBeUndefined();
      expect(mockIcon).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'cloud', size: 52, color: '#00a700' }),
      );
    });

    it('closes on Okay', async () => {
      await renderNotice(NoteToSelfNotice.BackedUp);

      modal().primaryButtonOnPress();
      modal().onModalHide();

      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(onTurnOnBackup).not.toHaveBeenCalled();
    });
  });

  it("is hidden with no popup, keeping the last one's content while it animates out", async () => {
    const { rerender } = await renderNotice(NoteToSelfNotice.BackedUp);

    await rerender(
      <TransactionNoteToSelfNoticeModal
        notice={null}
        onDismiss={onDismiss}
        onTurnOnBackup={onTurnOnBackup}
      />,
    );

    expect(modal().isVisible).toBe(false);
    expect(modal().title).toBe('Your notes are backed up');
  });
});
