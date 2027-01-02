import type { Destination, InvalidDestination } from './payment-destination/index.types';

export const DestinationState = {
  Entering: 'entering',
  Pasting: 'pasting',
  Validating: 'validating',
  Valid: 'valid',
  RequiresUsernameConfirmation: 'requires-destination-confirmation',
  Invalid: 'invalid',
  PhoneInvalid: 'phone-invalid',
  PhoneNotAllowed: 'phone-not-allowed',
} as const;

export type DestinationState = (typeof DestinationState)[keyof typeof DestinationState];

type ConfirmationDestinationType = {
  type: 'new-username';
  username: string;
};

export type SendBitcoinDestinationState = {
  unparsedDestination: string;
  destinationState: DestinationState;
  confirmationUsernameType?: ConfirmationDestinationType;
  validDestination?: Destination;
  invalidDestination?: InvalidDestination;
  destination?: Destination;
};

export const SendBitcoinActions = {
  SetUnparsedDestination: 'set-unparsed-destination',
  SetUnparsedPastedDestination: 'set-unparsed-pasted-destination',
  SetValidating: 'set-validating',
  SetValid: 'set-valid',
  SetInvalid: 'set-invalid',
  SetRequiresUsernameConfirmation: 'set-requires-destination-confirmation',
  SetConfirmed: 'set-confirmed',
  SetPhoneInvalid: 'set-phone-invalid',
  SetPhoneNotAllowed: 'set-phone-not-allowed',
} as const;

export type SendBitcoinActions = (typeof SendBitcoinActions)[keyof typeof SendBitcoinActions];

export type SendBitcoinDestinationAction =
  | {
      type: typeof SendBitcoinActions.SetUnparsedDestination;
      payload: { unparsedDestination: string };
    }
  | {
      type: typeof SendBitcoinActions.SetUnparsedPastedDestination;
      payload: { unparsedDestination: string };
    }
  | {
      type: typeof SendBitcoinActions.SetValidating;
      payload: Record<string, never>;
    }
  | {
      type: typeof SendBitcoinActions.SetValid;
      payload: {
        validDestination: Destination;
        unparsedDestination: string;
      };
    }
  | {
      type: typeof SendBitcoinActions.SetInvalid;
      payload: {
        invalidDestination: InvalidDestination;
        unparsedDestination: string;
      };
    }
  | {
      type: typeof SendBitcoinActions.SetRequiresUsernameConfirmation;
      payload: {
        confirmationUsernameType: ConfirmationDestinationType;
        unparsedDestination: string;
        validDestination: Destination;
      };
    }
  | {
      type: typeof SendBitcoinActions.SetConfirmed;
      payload: { unparsedDestination: string };
    }
  | {
      type: typeof SendBitcoinActions.SetPhoneInvalid;
      payload: Record<string, never>;
    }
  | {
      type: typeof SendBitcoinActions.SetPhoneNotAllowed;
      payload: Record<string, never>;
    };

/** A lookup can answer after the user cleared or changed the text, and that answer no longer
 *  applies. */
const isAwaitingResultFor = (
  state: SendBitcoinDestinationState,
  unparsedDestination: string,
): boolean =>
  state.destinationState === DestinationState.Validating &&
  state.unparsedDestination === unparsedDestination;

export const sendBitcoinDestinationReducer = (
  state: SendBitcoinDestinationState,
  action: SendBitcoinDestinationAction,
): SendBitcoinDestinationState => {
  switch (action.type) {
    case SendBitcoinActions.SetUnparsedPastedDestination:
      return {
        unparsedDestination: action.payload.unparsedDestination,
        destinationState: DestinationState.Pasting,
      };
    case SendBitcoinActions.SetUnparsedDestination:
      return {
        unparsedDestination: action.payload.unparsedDestination,
        destinationState: DestinationState.Entering,
      };
    case SendBitcoinActions.SetValidating:
      return {
        ...state,
        destinationState: DestinationState.Validating,
      };
    case SendBitcoinActions.SetValid:
      return state.unparsedDestination === action.payload?.unparsedDestination
        ? {
            unparsedDestination: state.unparsedDestination,
            destinationState: DestinationState.Valid,
            destination: action.payload.validDestination,
          }
        : state;
    case SendBitcoinActions.SetInvalid:
      return isAwaitingResultFor(state, action.payload.unparsedDestination)
        ? {
            unparsedDestination: state.unparsedDestination,
            destinationState: DestinationState.Invalid,
            invalidDestination: action.payload.invalidDestination,
          }
        : state;
    case SendBitcoinActions.SetRequiresUsernameConfirmation:
      return isAwaitingResultFor(state, action.payload.unparsedDestination)
        ? {
            unparsedDestination: state.unparsedDestination,
            destinationState: DestinationState.RequiresUsernameConfirmation,
            destination: action.payload.validDestination,
            confirmationUsernameType: action.payload.confirmationUsernameType,
          }
        : state;
    case SendBitcoinActions.SetConfirmed:
      if (state.destinationState === DestinationState.RequiresUsernameConfirmation) {
        return state.unparsedDestination === action.payload?.unparsedDestination
          ? {
              unparsedDestination: state.unparsedDestination,
              destinationState: DestinationState.Valid,
              destination: state.destination,
              confirmationUsernameType: state.confirmationUsernameType,
            }
          : state;
      }
      throw new Error('Invalid state transition');
    case SendBitcoinActions.SetPhoneInvalid:
      return {
        ...state,
        destinationState: DestinationState.PhoneInvalid,
      };
    case SendBitcoinActions.SetPhoneNotAllowed:
      return {
        ...state,
        destinationState: DestinationState.PhoneNotAllowed,
      };
    default:
      return state;
  }
};
