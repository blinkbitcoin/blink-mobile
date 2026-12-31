import { useDollarTransferGate } from '@app/hooks/use-dollar-transfer-gate';
import { renderHook } from '@testing-library/react-native';

type Gate = { isGated: boolean; isRegionPending: boolean };

const mockDollarBalanceGate = jest.fn<Gate, []>();
jest.mock('@app/hooks/use-dollar-balance-restricted', () => ({
  useDollarBalanceGate: () => mockDollarBalanceGate(),
}));

const mockTransferGate = jest.fn<Gate, []>();
jest.mock('@app/hooks/use-transfer-blocked', () => ({
  useTransferGate: () => mockTransferGate(),
}));

const open: Gate = { isGated: false, isRegionPending: false };
const closed: Gate = { isGated: true, isRegionPending: false };
const pending: Gate = { isGated: false, isRegionPending: true };

const gate = async () => (await renderHook(() => useDollarTransferGate())).result.current;

describe('useDollarTransferGate', () => {
  beforeEach(() => {
    mockDollarBalanceGate.mockReturnValue(open);
    mockTransferGate.mockReturnValue(open);
  });

  it('is open where neither the Dollar Balance nor transfers are restricted', async () => {
    expect(await gate()).toEqual(open);
  });

  it('closes where the Dollar Balance is restricted', async () => {
    mockDollarBalanceGate.mockReturnValue(closed);

    expect((await gate()).isGated).toBe(true);
  });

  it('closes where transfers are restricted', async () => {
    mockTransferGate.mockReturnValue(closed);

    expect((await gate()).isGated).toBe(true);
  });

  it("waits while the Dollar Balance's region resolves", async () => {
    mockDollarBalanceGate.mockReturnValue(pending);

    expect((await gate()).isRegionPending).toBe(true);
  });

  it('waits while the transfer region resolves', async () => {
    mockTransferGate.mockReturnValue(pending);

    expect((await gate()).isRegionPending).toBe(true);
  });
});
