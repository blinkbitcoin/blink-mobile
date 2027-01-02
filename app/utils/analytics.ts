/* eslint-disable camelcase */
import type { BlinkInstanceName } from '@app/config/blink-instances';
import type {
  PaymentSendResult,
  PhoneCodeChannelType,
  WalletCurrency,
} from '@app/graphql/generated';
import type { ValidatePhoneCodeErrorsType } from '@app/screens/phone-auth-screen';
import type { InvoiceType } from '@app/screens/receive-bitcoin-screen/payment/index.types';
import type { ParseDestinationResult } from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import {
  isCustodialAnalyticsDomain,
  reportCustodialEvent,
} from '@app/self-custodial/analytics-identity';
import { measure, ScEvent } from '@app/self-custodial/measurement';
import type {
  AuthenticatorApp,
  LoginMethod,
  SetupKeyBackupOption,
  TwoFactorMethod,
  TwoFactorPrompt,
  TwoFactorReminderReason,
  TwoFactorTier,
} from '@app/types/two-factor-enforcement';
import type { PaymentType as ParsedPaymentType } from '@blinkbitcoin/blink-client';
import { getAnalytics, logEvent } from '@react-native-firebase/analytics';

export const logRequestAuthCode = ({
  instance,
  channel,
}: {
  instance: BlinkInstanceName;
  channel: PhoneCodeChannelType;
}) => {
  logEvent(getAnalytics(), 'request_auth_code', { instance, channel });
};

export const logCreatedDeviceAccount = () => {
  logEvent(getAnalytics(), 'created_device_account');
};

export const logAttemptCreateDeviceAccount = () => {
  logEvent(getAnalytics(), 'attempt_create_device_account');
};

export const logCreateDeviceAccountFailure = () => {
  logEvent(getAnalytics(), 'create_device_account_failure');
};

export const logGetStartedAction = ({
  action,
  createDeviceAccountEnabled,
}: {
  action: 'log_in' | 'create_device_account' | 'explore_wallet' | 'login_with_email';
  createDeviceAccountEnabled: boolean;
}) => {
  logEvent(getAnalytics(), 'get_started_action', {
    action,
    create_device_account_enabled: createDeviceAccountEnabled,
  });
};

export const logValidateAuthCodeFailure = ({ error }: { error: ValidatePhoneCodeErrorsType }) => {
  logEvent(getAnalytics(), 'validate_auth_code_failure', {
    error,
  });
};

export const logStartCaptcha = () => {
  logEvent(getAnalytics(), 'start_captcha');
};

export const logUpgradeLoginAttempt = () => {
  logEvent(getAnalytics(), 'upgrade_login_attempt');
};

export const logAddPhoneAttempt = () => {
  logEvent(getAnalytics(), 'add_phone_attempt');
};

export const logUpgradeLoginSuccess = () => {
  logEvent(getAnalytics(), 'upgrade_login_success');
};

/** A custodial-era event, sent only once GA4 is under the custodial identity (held through
 *  a transition to it) and never for a self-custodial account. */
const logCustodialEvent = (name: string, params: Record<string, unknown>) =>
  reportCustodialEvent(() => logEvent(getAnalytics(), name, params));

/** A self-custodial parse reports as sc_payment_destination_parsed, which its own gate
 *  sends only for an Enhanced account; the payment_destination_* events stay custodial. */
const measureParsedDestination = (parsedDestination: ParseDestinationResult) => {
  if (parsedDestination.valid) {
    measure(ScEvent.PaymentDestinationParsed, {
      valid: true,
      payment_type: parsedDestination.validDestination.paymentType,
      direction: parsedDestination.destinationDirection,
    });
    return;
  }
  measure(ScEvent.PaymentDestinationParsed, {
    valid: false,
    payment_type: parsedDestination.invalidPaymentDestination.paymentType,
    reason: parsedDestination.invalidReason,
  });
};

export const logParseDestinationResult = (parsedDestination: ParseDestinationResult) => {
  if (!isCustodialAnalyticsDomain()) {
    measureParsedDestination(parsedDestination);
    return;
  }
  if (parsedDestination.valid) {
    logCustodialEvent('payment_destination_accepted', {
      paymentType: parsedDestination.validDestination.paymentType,
      direction: parsedDestination.destinationDirection,
    });
  } else {
    logCustodialEvent('payment_destination_rejected', {
      reason: parsedDestination.invalidReason,
      paymentType: parsedDestination.invalidPaymentDestination.paymentType,
    });
  }
};

type LogPaymentAttemptParams = {
  paymentType: ParsedPaymentType;
  sendingWallet: WalletCurrency;
};

/** Custodial only: a self-custodial send reports through its sc_payment_send_* events. */
export const logPaymentAttempt = (params: LogPaymentAttemptParams) => {
  logCustodialEvent('payment_attempt', {
    payment_type: params.paymentType,
    sending_wallet: params.sendingWallet,
  });
};

type LogPaymentResultParams = {
  paymentType: ParsedPaymentType;
  sendingWallet: WalletCurrency;
  paymentStatus: PaymentSendResult | null | undefined;
};

/** Custodial only, like `logPaymentAttempt`. */
export const logPaymentResult = (params: LogPaymentResultParams) => {
  logCustodialEvent('payment_result', {
    payment_type: params.paymentType,
    sending_wallet: params.sendingWallet,
    payment_status: params.paymentStatus,
  });
};

type LogConversionAttemptParams = {
  sendingWallet: WalletCurrency;
  receivingWallet: WalletCurrency;
};

/** Custodial only: a self-custodial swap reports through its sc_swap_* events. */
export const logConversionAttempt = (params: LogConversionAttemptParams) => {
  logCustodialEvent('conversion_attempt', {
    sending_wallet: params.sendingWallet,
    receiving_wallet: params.receivingWallet,
  });
};

type LogConversionResultParams = {
  sendingWallet: WalletCurrency;
  receivingWallet: WalletCurrency;
  paymentStatus: PaymentSendResult;
};
/** Custodial only, like `logConversionAttempt`. */
export const logConversionResult = (params: LogConversionResultParams) => {
  logCustodialEvent('conversion_result', {
    sending_wallet: params.sendingWallet,
    receiving_wallet: params.receivingWallet,
    payment_status: params.paymentStatus,
  });
};

type LogGeneratePaymentRequestParams = {
  paymentType: InvoiceType;
  hasAmount: boolean;
  receivingWallet: WalletCurrency;
};

export const logGeneratePaymentRequest = (params: LogGeneratePaymentRequestParams) => {
  logEvent(getAnalytics(), 'generate_payment_request', {
    payment_type: params.paymentType.toLowerCase(),
    has_amount: params.hasAmount,
    receiving_wallet: params.receivingWallet,
  });
};

export const logEnterForeground = () => {
  logEvent(getAnalytics(), 'enter_foreground');
};

export const logEnterBackground = () => {
  logEvent(getAnalytics(), 'enter_background');
};

export const logLogout = () => {
  logEvent(getAnalytics(), 'logout');
};

type LogToastShownParams = {
  message: string;
  type: 'error' | 'success' | 'warning';
  isTranslated: boolean;
};

export const logToastShown = (params: LogToastShownParams) => {
  logEvent(getAnalytics(), 'toast_shown', {
    message: params.message,
    type: params.type,
    is_translated: params.isTranslated,
  });
};

type LogTwoFactorPromptParams = {
  tier: TwoFactorTier;
  prompt: TwoFactorPrompt;
  /** Why the reminder bulletin was shown; the other prompts have no reason to report. */
  reason?: TwoFactorReminderReason;
};

/** The prompt's event parameters, with the reason only where there is one. */
const twoFactorPromptEventParams = ({ tier, prompt, reason }: LogTwoFactorPromptParams) =>
  reason === undefined ? { tier, prompt } : { tier, prompt, reason };

export const logTwoFactorPromptShown = (params: LogTwoFactorPromptParams) => {
  logEvent(getAnalytics(), 'two_factor_prompt_shown', twoFactorPromptEventParams(params));
};

export const logTwoFactorPromptDismissed = (params: LogTwoFactorPromptParams) => {
  logEvent(getAnalytics(), 'two_factor_prompt_dismissed', twoFactorPromptEventParams(params));
};

type LogTwoFactorSetupStartedParams = {
  tier: TwoFactorTier;
  method: TwoFactorMethod;
};

export const logTwoFactorSetupStarted = (params: LogTwoFactorSetupStartedParams) => {
  logEvent(getAnalytics(), 'two_factor_setup_started', {
    tier: params.tier,
    method: params.method,
  });
};

type LogTwoFactorNonCustodialChosenParams = {
  tier: TwoFactorTier;
};

export const logTwoFactorNonCustodialChosen = (params: LogTwoFactorNonCustodialChosenParams) => {
  logEvent(getAnalytics(), 'two_factor_non_custodial_chosen', {
    tier: params.tier,
  });
};

type LogTwoFactorSetupCompletedParams = {
  tier: TwoFactorTier;
  /** Whether the prompts applied to the account: off, its tier says nothing about a
   *  balance, since nothing was asked of it. */
  isEnforced: boolean;
  /** The prompt that led to the setup, none when it was started from the settings. */
  prompt?: TwoFactorPrompt;
};

/** An authenticator added to the account, from a prompt or from the settings alike: the
 *  adoption the prompts are measured by, joinable to the prompt that led to it. */
export const logTwoFactorSetupCompleted = (params: LogTwoFactorSetupCompletedParams) => {
  const promptParams = params.prompt === undefined ? {} : { prompt: params.prompt };
  logEvent(getAnalytics(), 'two_factor_setup_completed', {
    tier: params.tier,
    is_enforced: params.isEnforced,
    ...promptParams,
  });
};

type LogAuthenticatorAppSelectedParams = {
  app: AuthenticatorApp;
};

/** A recommended authenticator app opened in its store. */
export const logAuthenticatorAppSelected = (params: LogAuthenticatorAppSelectedParams) => {
  logEvent(getAnalytics(), 'two_factor_education_app_selected', { app: params.app });
};

/** The onboarding left for the setup itself, with an app at hand, once per
 *  registration. */
export const logAuthenticatorEducationCompleted = () => {
  logEvent(getAnalytics(), 'two_factor_education_completed');
};

type LogSetupKeyBackupOptionSelectedParams = {
  option: SetupKeyBackupOption;
};

/** A backup option used for a new authenticator's setup key. Never the key itself. */
export const logSetupKeyBackupOptionSelected = (params: LogSetupKeyBackupOptionSelectedParams) => {
  logEvent(getAnalytics(), 'two_factor_key_backup_option_selected', {
    option: params.option,
  });
};

type LogTwoFactorTurnOffParams = {
  tier: TwoFactorTier;
};

/** Turning the authenticator off was asked for from the settings, at the tier the
 *  account reached. */
export const logTwoFactorDisableAttempted = (params: LogTwoFactorTurnOffParams) => {
  logEvent(getAnalytics(), 'two_factor_disable_attempted', { tier: params.tier });
};

/** Turning the authenticator off was refused: the account reached the enforced
 *  tier, or the server found a balance that high. */
export const logTwoFactorDisableBlocked = (params: LogTwoFactorTurnOffParams) => {
  logEvent(getAnalytics(), 'two_factor_disable_blocked', { tier: params.tier });
};

type LogLoginMethodCodeFailedParams = {
  loginMethod: LoginMethod;
};

/** The authenticator's code for adding the email or the phone number, refused as
 *  wrong. */
export const logLoginMethodCodeFailed = (params: LogLoginMethodCodeFailedParams) => {
  logEvent(getAnalytics(), 'login_method_code_failed', { login_method: params.loginMethod });
};

/** The splash reports one thing only: that someone turned it off, and from where. A
 *  self-custodial account reports it through its own gate, so only Enhanced sends it. */
export const logIncomingTransactionSplashOptedOut = (params: { source: 'splash' | 'settings' }) => {
  if (!isCustodialAnalyticsDomain()) {
    measure(ScEvent.IncomingTxSplashOptedOut, { source: params.source });
    return;
  }
  logCustodialEvent('incoming_tx_splash_opted_out', { source: params.source });
};
