const mockModule = {
  initSettings: jest.fn().mockResolvedValue(undefined),
  register: jest.fn().mockResolvedValue(undefined),
  unregister: jest.fn().mockResolvedValue(undefined),
};

export const { initSettings, register, unregister } = mockModule;
export default mockModule;
