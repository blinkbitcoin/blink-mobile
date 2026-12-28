import { strict } from './phone.ts';
export const statusCodes = {
  SIGN_IN_CANCELLED: '12501',
  IN_PROGRESS: 'ASYNC_OP_IN_PROGRESS',
  PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  SIGN_IN_REQUIRED: '4',
};
export const GoogleSignin = strict('google-signin', {
  configure: () => {},
  hasPlayServices: async () => false,
  getCurrentUser: () => null,
  hasPreviousSignIn: () => false,
});
