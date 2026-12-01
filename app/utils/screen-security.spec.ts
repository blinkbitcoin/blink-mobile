import { disableScreenSecurity, enableScreenSecurity } from '@app/utils/screen-security';
import ScreenGuard from 'react-native-screenguard';

const mockedScreenGuard = ScreenGuard as unknown as {
  initSettings: jest.Mock;
  register: jest.Mock;
  unregister: jest.Mock;
};

describe('screen-security', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('enableScreenSecurity', () => {
    it('initialises ScreenGuard and then registers the given background colour', async () => {
      const order: string[] = [];
      mockedScreenGuard.initSettings.mockImplementationOnce(async () => {
        order.push('initSettings');
      });
      mockedScreenGuard.register.mockImplementationOnce(async () => {
        order.push('register');
      });

      await enableScreenSecurity('#123456');

      expect(order).toEqual(['initSettings', 'register']);
      expect(mockedScreenGuard.register).toHaveBeenCalledWith({
        backgroundColor: '#123456',
      });
      expect(mockedScreenGuard.unregister).not.toHaveBeenCalled();
    });

    it('does not register when initialising fails, and rejects with that error', async () => {
      mockedScreenGuard.initSettings.mockRejectedValueOnce(new Error('init failed'));

      await expect(enableScreenSecurity('#000000')).rejects.toThrow('init failed');
      expect(mockedScreenGuard.register).not.toHaveBeenCalled();
    });
  });

  describe('disableScreenSecurity', () => {
    it('unregisters ScreenGuard', async () => {
      await expect(disableScreenSecurity()).resolves.toBeUndefined();

      expect(mockedScreenGuard.unregister).toHaveBeenCalledTimes(1);
      expect(mockedScreenGuard.register).not.toHaveBeenCalled();
    });

    it('rejects when unregistering fails', async () => {
      mockedScreenGuard.unregister.mockRejectedValueOnce(new Error('unregister failed'));

      await expect(disableScreenSecurity()).rejects.toThrow('unregister failed');
    });
  });
});
