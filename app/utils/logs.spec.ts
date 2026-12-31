const mockIgnoreLogs = jest.fn();
const mockConfig: { IGNORE_LOGS?: string } = {};

jest.mock('react-native', () => ({
  LogBox: { ignoreLogs: (...args: unknown[]) => mockIgnoreLogs(...args) },
}));

jest.mock('react-native-config', () => ({
  __esModule: true,
  default: mockConfig,
}));

const loadLogsModule = () => {
  jest.isolateModules(() => {
    // oxlint-disable-next-line typescript/no-require-imports -- the module's load-time side effect needs a fresh module instance inside isolateModules
    require('@app/utils/logs');
  });
};

describe('logs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete mockConfig.IGNORE_LOGS;
  });

  it('silences GraphQL error logs when IGNORE_LOGS is set', () => {
    mockConfig.IGNORE_LOGS = 'true';

    loadLogsModule();

    expect(mockIgnoreLogs).toHaveBeenCalledTimes(1);
    expect(mockIgnoreLogs).toHaveBeenCalledWith(['[GraphQL error]:']);
  });

  it('leaves LogBox untouched when IGNORE_LOGS is empty', () => {
    mockConfig.IGNORE_LOGS = '';

    loadLogsModule();

    expect(mockIgnoreLogs).not.toHaveBeenCalled();
  });

  it('leaves LogBox untouched when IGNORE_LOGS is not defined', () => {
    loadLogsModule();

    expect(mockIgnoreLogs).not.toHaveBeenCalled();
  });
});
