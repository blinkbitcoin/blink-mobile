import { confirmDialog } from '@app/utils/confirm-dialog';
import { Alert, type AlertButton } from 'react-native';

const params = {
  title: 'Delete backup?',
  message: 'This cannot be undone.',
  labels: { cancel: 'Keep', confirm: 'Delete' },
};

const buttonsOfLastAlert = (spy: jest.SpyInstance): AlertButton[] =>
  spy.mock.calls[spy.mock.calls.length - 1][2] as AlertButton[];

describe('confirmDialog', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('shows an alert with a cancel button and a destructive confirm button', () => {
    confirmDialog(params);

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith('Delete backup?', 'This cannot be undone.', [
      { text: 'Keep', style: 'cancel', onPress: expect.any(Function) },
      { text: 'Delete', style: 'destructive', onPress: expect.any(Function) },
    ]);
  });

  it('resolves true when the user confirms', async () => {
    const result = confirmDialog(params);
    buttonsOfLastAlert(alertSpy)[1].onPress?.();

    await expect(result).resolves.toBe(true);
  });

  it('resolves false when the user cancels', async () => {
    const result = confirmDialog(params);
    buttonsOfLastAlert(alertSpy)[0].onPress?.();

    await expect(result).resolves.toBe(false);
  });
});
