// react-native-share: the share sheet, which a story closes without choosing anything.
import { showShareSheet } from '../drawn/window.ts';
import { phone } from './phone.ts';

type Options = {
  title?: string;
  subject?: string;
  message?: string;
  filename?: string;
  url?: string;
  failOnCancel?: boolean;
};

export default {
  open: async (options: Options) => {
    phone.opened.push(`share:${JSON.stringify(options)}`);
    const { filename, title, subject, message } = options;
    await showShareSheet(message ?? filename ?? title ?? subject ?? 'File');
    if (options.failOnCancel !== false) throw new Error('User did not share');
    return { success: false, dismissedAction: true, message: 'CANCELED' };
  },
};
