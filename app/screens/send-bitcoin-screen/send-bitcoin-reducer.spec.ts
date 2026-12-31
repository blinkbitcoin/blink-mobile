import type {
  Destination,
  InvalidDestination,
} from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import {
  DestinationState,
  SendBitcoinActions,
  type SendBitcoinDestinationAction,
  type SendBitcoinDestinationState,
  sendBitcoinDestinationReducer,
} from '@app/screens/send-bitcoin-screen/send-bitcoin-reducer';

const VALID_DESTINATION = {
  valid: true,
  destinationDirection: 'Send',
} as never as Destination;
const OTHER_DESTINATION = { valid: true, id: 'other' } as never as Destination;
const INVALID_DESTINATION = {
  valid: false,
  invalidReason: 'UnknownDestination',
} as never as InvalidDestination;

const stateWith = (
  overrides: Partial<SendBitcoinDestinationState> = {},
): SendBitcoinDestinationState => ({
  unparsedDestination: 'alice',
  destinationState: DestinationState.Entering,
  ...overrides,
});

describe('sendBitcoinDestinationReducer', () => {
  describe('entering and pasting', () => {
    it('starts a fresh entering state, dropping any earlier result', () => {
      const state = stateWith({
        destinationState: DestinationState.Valid,
        destination: VALID_DESTINATION,
        invalidDestination: INVALID_DESTINATION,
      });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetUnparsedDestination,
        payload: { unparsedDestination: 'bob' },
      });

      expect(next).toEqual({
        unparsedDestination: 'bob',
        destinationState: DestinationState.Entering,
      });
    });

    it('starts a fresh pasting state, dropping any earlier result', () => {
      const state = stateWith({ destination: VALID_DESTINATION });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetUnparsedPastedDestination,
        payload: { unparsedDestination: 'lnbc1' },
      });

      expect(next).toEqual({
        unparsedDestination: 'lnbc1',
        destinationState: DestinationState.Pasting,
      });
    });
  });

  describe('validating', () => {
    it('keeps everything else and marks the state validating', () => {
      const state = stateWith({ destination: VALID_DESTINATION });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetValidating,
        payload: {},
      });

      expect(next).toEqual({
        unparsedDestination: 'alice',
        destinationState: DestinationState.Validating,
        destination: VALID_DESTINATION,
      });
    });
  });

  describe('valid', () => {
    it('accepts the destination when it belongs to the text being typed', () => {
      const state = stateWith({ destinationState: DestinationState.Validating });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetValid,
        payload: { validDestination: VALID_DESTINATION, unparsedDestination: 'alice' },
      });

      expect(next).toEqual({
        unparsedDestination: 'alice',
        destinationState: DestinationState.Valid,
        destination: VALID_DESTINATION,
      });
    });

    it('ignores a stale result for text the user has since changed', () => {
      const state = stateWith({ destinationState: DestinationState.Validating });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetValid,
        payload: { validDestination: VALID_DESTINATION, unparsedDestination: 'alic' },
      });

      expect(next).toBe(state);
    });

    // Unlike SetInvalid, SetValid applies from any state, not only from validating.
    it('is accepted even when the state is not validating', () => {
      const state = stateWith({ destinationState: DestinationState.Entering });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetValid,
        payload: { validDestination: VALID_DESTINATION, unparsedDestination: 'alice' },
      });

      expect(next.destinationState).toBe(DestinationState.Valid);
    });
  });

  describe('invalid', () => {
    it('records why the destination is invalid while validating', () => {
      const state = stateWith({ destinationState: DestinationState.Validating });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetInvalid,
        payload: {
          invalidDestination: INVALID_DESTINATION,
          unparsedDestination: 'alice',
        },
      });

      expect(next).toEqual({
        unparsedDestination: 'alice',
        destinationState: DestinationState.Invalid,
        invalidDestination: INVALID_DESTINATION,
      });
    });

    it('ignores a stale invalid result for different text', () => {
      const state = stateWith({ destinationState: DestinationState.Validating });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetInvalid,
        payload: { invalidDestination: INVALID_DESTINATION, unparsedDestination: 'bob' },
      });

      expect(next).toBe(state);
    });

    it.each([
      ['cleared', ''],
      ['typed again', 'alice'],
    ])('ignores an invalid result that arrives after the text was %s', (_, unparsedDestination) => {
      const state = stateWith({ unparsedDestination, destinationState: DestinationState.Entering });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetInvalid,
        payload: { invalidDestination: INVALID_DESTINATION, unparsedDestination: 'alice' },
      });

      expect(next).toBe(state);
    });
  });

  describe('requires username confirmation', () => {
    const confirmationUsernameType = { type: 'new-username', username: 'alice' } as const;

    it('holds the destination for confirmation while validating', () => {
      const state = stateWith({ destinationState: DestinationState.Validating });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetRequiresUsernameConfirmation,
        payload: {
          confirmationUsernameType,
          unparsedDestination: 'alice',
          validDestination: VALID_DESTINATION,
        },
      });

      expect(next).toEqual({
        unparsedDestination: 'alice',
        destinationState: DestinationState.RequiresUsernameConfirmation,
        destination: VALID_DESTINATION,
        confirmationUsernameType,
      });
    });

    it('ignores a stale confirmation request for different text', () => {
      const state = stateWith({ destinationState: DestinationState.Validating });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetRequiresUsernameConfirmation,
        payload: {
          confirmationUsernameType,
          unparsedDestination: 'bob',
          validDestination: VALID_DESTINATION,
        },
      });

      expect(next).toBe(state);
    });

    it.each([
      ['cleared', ''],
      ['typed again', 'alice'],
    ])(
      'ignores a confirmation request that arrives after the text was %s',
      (_, unparsedDestination) => {
        const state = stateWith({
          unparsedDestination,
          destinationState: DestinationState.Entering,
        });

        const next = sendBitcoinDestinationReducer(state, {
          type: SendBitcoinActions.SetRequiresUsernameConfirmation,
          payload: {
            confirmationUsernameType,
            unparsedDestination: 'alice',
            validDestination: VALID_DESTINATION,
          },
        });

        expect(next).toBe(state);
      },
    );
  });

  describe('confirmed', () => {
    const confirmationUsernameType = { type: 'new-username', username: 'alice' } as const;
    const awaitingConfirmation = stateWith({
      destinationState: DestinationState.RequiresUsernameConfirmation,
      destination: VALID_DESTINATION,
      confirmationUsernameType,
      invalidDestination: INVALID_DESTINATION,
    });

    it('turns the held destination valid and keeps the confirmation type', () => {
      const next = sendBitcoinDestinationReducer(awaitingConfirmation, {
        type: SendBitcoinActions.SetConfirmed,
        payload: { unparsedDestination: 'alice' },
      });

      expect(next).toEqual({
        unparsedDestination: 'alice',
        destinationState: DestinationState.Valid,
        destination: VALID_DESTINATION,
        confirmationUsernameType,
      });
    });

    it('ignores a confirmation for different text', () => {
      const next = sendBitcoinDestinationReducer(awaitingConfirmation, {
        type: SendBitcoinActions.SetConfirmed,
        payload: { unparsedDestination: 'bob' },
      });

      expect(next).toBe(awaitingConfirmation);
    });

    it('throws when nothing is awaiting confirmation', () => {
      const state = stateWith({
        destinationState: DestinationState.Validating,
        destination: OTHER_DESTINATION,
      });

      expect(() =>
        sendBitcoinDestinationReducer(state, {
          type: SendBitcoinActions.SetConfirmed,
          payload: { unparsedDestination: 'alice' },
        }),
      ).toThrow('Invalid state transition');
    });
  });

  describe('phone states', () => {
    it('marks the phone invalid and keeps the rest', () => {
      const state = stateWith({ destination: VALID_DESTINATION });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetPhoneInvalid,
        payload: {},
      });

      expect(next).toEqual({ ...state, destinationState: DestinationState.PhoneInvalid });
    });

    it('marks the phone not allowed and keeps the rest', () => {
      const state = stateWith({ destination: VALID_DESTINATION });

      const next = sendBitcoinDestinationReducer(state, {
        type: SendBitcoinActions.SetPhoneNotAllowed,
        payload: {},
      });

      expect(next).toEqual({
        ...state,
        destinationState: DestinationState.PhoneNotAllowed,
      });
    });
  });

  it('returns the same state for an action it does not know', () => {
    const state = stateWith();

    const next = sendBitcoinDestinationReducer(state, {
      type: 'something-else',
      payload: {},
    } as never as SendBitcoinDestinationAction);

    expect(next).toBe(state);
  });
});
