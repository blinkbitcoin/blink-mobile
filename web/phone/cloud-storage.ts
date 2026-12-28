// react-native-cloud-storage: a phone without a cloud account.
import { strict } from './phone.ts';

export const CloudStorageProvider = { ICloud: 'icloud', GoogleDrive: 'googledrive' };
export const CloudStorageScope = { AppData: 'app_data', Documents: 'documents' };

/** Made with `new`, which gives back what a function returns when that is an object. */
export function CloudStorage() {
  return strict('react-native-cloud-storage', {
    isCloudAvailable: async () => false,
    setProviderOptions: () => {},
  });
}
export default CloudStorage;
