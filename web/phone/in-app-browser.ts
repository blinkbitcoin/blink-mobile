// The browser over the app (a Chrome custom tab): its address and its way out. What the page
// itself shows is out of reach. The app is in the background while it is up, as behind any
// other activity.
import { showWindow } from '../drawn/window.ts';
import { phone, storyPhone } from './phone.ts';

type Answer = { type: 'cancel' | 'dismiss'; message?: string };
let up: { close: () => void; answer: (answer: Answer) => void } | null = null;

const closed = (answer: Answer): void => {
  const was = up;
  up = null;
  was?.close();
  storyPhone.foreground?.(null);
  was?.answer(answer);
};

const browser = {
  isAvailable: async () => true,
  open: (url: string) =>
    new Promise<Answer>((answer) => {
      phone.opened.push(url);
      const byPerson = () => closed({ type: 'cancel', message: 'chrome tabs activity closed' });
      const close = showWindow({
        title: 'Browser',
        message: url,
        buttons: [{ text: 'Close tab', onPress: byPerson }],
        onDismiss: byPerson,
      });
      up = { close, answer };
      storyPhone.background?.(null);
    }),
  close: () => closed({ type: 'dismiss' }),
};
export default browser;
export const InAppBrowser = browser;
