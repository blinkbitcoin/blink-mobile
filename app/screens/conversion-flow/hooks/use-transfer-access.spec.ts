import { useTransferAccess } from '@app/screens/conversion-flow/hooks/use-transfer-access';
import { CARD } from '@app/types/amounts';
import { renderHook } from '@testing-library/react-native';

type Gate = { isGated: boolean; isRegionPending: boolean };

const mockUseTransferCard = jest.fn();
jest.mock('@app/screens/conversion-flow/hooks/use-transfer-card', () => ({
  useTransferCard: () => mockUseTransferCard(),
}));

const mockDollarGuard = jest.fn<Gate, [{ enabled: boolean }]>();
jest.mock('@app/hooks/use-dollar-balance-restriction-guard', () => ({
  useDollarBalanceRestrictionGuard: (options: { enabled: boolean }) => mockDollarGuard(options),
}));

const mockTransferGuard = jest.fn<Gate, [{ enabled: boolean }]>();
jest.mock('@app/hooks/use-transfer-blocked-guard', () => ({
  useTransferBlockedGuard: (options: { enabled: boolean }) => mockTransferGuard(options),
}));

const mockDollarGate = jest.fn<Gate, []>();
jest.mock('@app/hooks/use-dollar-transfer-gate', () => ({
  useDollarTransferGate: () => mockDollarGate(),
}));

const open: Gate = { isGated: false, isRegionPending: false };
const closed: Gate = { isGated: true, isRegionPending: false };
const pending: Gate = { isGated: false, isRegionPending: true };
const card = { id: 'card-1', availableSats: 125000 };

/** The guards answer like the real ones: nothing while turned off. */
const guardAnswering =
  (gate: Gate) =>
  ({ enabled }: { enabled: boolean }) =>
    enabled ? gate : open;

const accessFor = async ({
  requestedDestination,
  isDrainArmed = false,
}: {
  requestedDestination?: typeof CARD;
  isDrainArmed?: boolean;
} = {}) =>
  (await renderHook(() => useTransferAccess({ requestedDestination, isDrainArmed }))).result
    .current;

describe('useTransferAccess', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseTransferCard.mockReturnValue({ card: undefined, isPending: false });
    mockDollarGuard.mockImplementation(guardAnswering(open));
    mockTransferGuard.mockImplementation(guardAnswering(open));
    mockDollarGate.mockReturnValue(open);
  });

  describe('without a card', () => {
    it('keeps both region guards on', async () => {
      await accessFor();

      expect(mockDollarGuard).toHaveBeenCalledWith({ enabled: true });
      expect(mockTransferGuard).toHaveBeenCalledWith({ enabled: true });
    });

    it('is refused where the region hides the Transfer', async () => {
      mockTransferGuard.mockImplementation(guardAnswering(closed));

      expect((await accessFor()).isRefused).toBe(true);
    });

    it('is refused where the region hides the Dollar Balance', async () => {
      mockDollarGuard.mockImplementation(guardAnswering(closed));

      expect((await accessFor()).isRefused).toBe(true);
    });

    it('waits while the region resolves', async () => {
      mockTransferGuard.mockImplementation(guardAnswering(pending));

      expect((await accessFor()).isPending).toBe(true);
    });

    it('opens the usual Transfer when a link asks for the card', async () => {
      const access = await accessFor({ requestedDestination: CARD });

      expect(access.destination).toBeUndefined();
      expect(access.card).toBeUndefined();
    });
  });

  describe('for a card holder', () => {
    beforeEach(() => {
      mockUseTransferCard.mockReturnValue({ card, isPending: false });
    });

    it('turns the region guards off, keeping the Transfer wherever they are', async () => {
      mockTransferGuard.mockImplementation(guardAnswering(closed));
      mockDollarGuard.mockImplementation(guardAnswering(closed));

      const access = await accessFor();

      expect(mockDollarGuard).toHaveBeenCalledWith({ enabled: false });
      expect(mockTransferGuard).toHaveBeenCalledWith({ enabled: false });
      expect(access.isRefused).toBe(false);
      expect(access.card).toEqual(card);
    });

    it('leaves the Dollar Balance out where it or transfers are restricted', async () => {
      mockDollarGate.mockReturnValue(closed);

      expect((await accessFor()).isDollarBalanceOffered).toBe(false);
    });

    it('offers the Dollar Balance where neither it nor transfers are restricted', async () => {
      expect((await accessFor()).isDollarBalanceOffered).toBe(true);
    });

    it('waits while the region for the Dollar Balance resolves', async () => {
      mockDollarGate.mockReturnValue(pending);

      expect((await accessFor()).isPending).toBe(true);
    });

    it('fixes the Card Balance as the destination when the route asks for it', async () => {
      expect((await accessFor({ requestedDestination: CARD })).destination).toBe(CARD);
    });

    it('opens the usual Transfer when the route asks for nothing', async () => {
      expect((await accessFor()).destination).toBeUndefined();
    });
  });

  it('waits for the card lookup with the guards off, so a holder is never sent away', async () => {
    mockUseTransferCard.mockReturnValue({ card: undefined, isPending: true });
    mockTransferGuard.mockImplementation(guardAnswering(closed));

    const access = await accessFor();

    expect(mockTransferGuard).toHaveBeenCalledWith({ enabled: false });
    expect(access.isRefused).toBe(false);
    expect(access.isPending).toBe(true);
  });

  describe('when the card lookup failed', () => {
    const retryLookup = jest.fn();

    beforeEach(() => {
      mockUseTransferCard.mockReturnValue({
        card: undefined,
        isPending: false,
        hasLookupFailed: true,
        retryLookup,
      });
    });

    it('tells Add funds the card is unknown, with the guards off, rather than opening the usual Transfer', async () => {
      mockTransferGuard.mockImplementation(guardAnswering(closed));

      const access = await accessFor({ requestedDestination: CARD });

      expect(access.isCardUnknown).toBe(true);
      expect(mockTransferGuard).toHaveBeenCalledWith({ enabled: false });
      expect(access.isRefused).toBe(false);
      expect(access.retryCardLookup).toBe(retryLookup);
    });

    it("opens the usual Transfer when the card wasn't asked for", async () => {
      const access = await accessFor();

      expect(access.isCardUnknown).toBe(false);
      expect(mockTransferGuard).toHaveBeenCalledWith({ enabled: true });
    });
  });

  it('lets a drain conversion through with the Dollar Balance, whatever the region', async () => {
    mockDollarGate.mockReturnValue(closed);

    const access = await accessFor({ isDrainArmed: true });

    expect(mockDollarGuard).toHaveBeenCalledWith({ enabled: false });
    expect(access.isDrainConversion).toBe(true);
    expect(access.isDollarBalanceOffered).toBe(true);
  });

  describe('a drain a link asks the card for', () => {
    it('is left behind once the card is the destination', async () => {
      mockUseTransferCard.mockReturnValue({ card, isPending: false });

      const access = await accessFor({ requestedDestination: CARD, isDrainArmed: true });

      expect(access.destination).toBe(CARD);
      expect(access.isDrainConversion).toBe(false);
    });

    it('is kept, with the guards off, when there is no card to switch to', async () => {
      mockDollarGate.mockReturnValue(closed);

      const access = await accessFor({ requestedDestination: CARD, isDrainArmed: true });

      expect(access.destination).toBeUndefined();
      expect(access.isDrainConversion).toBe(true);
      expect(mockDollarGuard).toHaveBeenCalledWith({ enabled: false });
      expect(access.isDollarBalanceOffered).toBe(true);
    });
  });

  it('is no drain conversion when none was armed', async () => {
    expect((await accessFor()).isDrainConversion).toBe(false);
  });
});
