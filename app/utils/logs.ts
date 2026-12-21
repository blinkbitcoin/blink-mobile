import { LogBox } from 'react-native';
// oxlint-disable-next-line import/no-named-as-default -- the jest mocks of react-native-config (shared __mocks__ and spec factories) expose only the default export, so the named Config would be undefined in tests; at runtime both are the same object
import Config from 'react-native-config';

// Interferes in tests

if (Config.IGNORE_LOGS) LogBox.ignoreLogs(['[GraphQL error]:']);
