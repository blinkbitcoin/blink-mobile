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

export const logParseDestinationResult = (parsedDestination: ParseDestinationResult) => {
  if (parsedDestination.valid) {
    logEvent(getAnalytics(), 'payment_destination_accepted', {
      paymentType: parsedDestination.validDestination.paymentType,
      direction: parsedDestination.destinationDirection,
    });
  } else {
    logEvent(getAnalytics(), 'payment_destination_rejected', {
      reason: parsedDestination.invalidReason,
      paymentType: parsedDestination.invalidPaymentDestination.paymentType,
    });
  }
};

type LogPaymentAttemptParams = {
  paymentType: ParsedPaymentType;
  sendingWallet: WalletCurrency;
};

export const logPaymentAttempt = (params: LogPaymentAttemptParams) => {
  logEvent(getAnalytics(), 'payment_attempt', {
    payment_type: params.paymentType,
    sending_wallet: params.sendingWallet,
  });
};

type LogPaymentResultParams = {
  paymentType: ParsedPaymentType;
  sendingWallet: WalletCurrency;
  paymentStatus: PaymentSendResult | null | undefined;
};

export const logPaymentResult = (params: LogPaymentResultParams) => {
  logEvent(getAnalytics(), 'payment_result', {
    payment_type: params.paymentType,
    sending_wallet: params.sendingWallet,
    payment_status: params.paymentStatus,
  });
};

type LogConversionAttemptParams = {
  sendingWallet: WalletCurrency;
  receivingWallet: WalletCurrency;
};

export const logConversionAttempt = (params: LogConversionAttemptParams) => {
  logEvent(getAnalytics(), 'conversion_attempt', {
    sending_wallet: params.sendingWallet,
    receiving_wallet: params.receivingWallet,
  });
};

type LogConversionResultParams = {
  sendingWallet: WalletCurrency;
  receivingWallet: WalletCurrency;
  paymentStatus: PaymentSendResult;
};
export const logConversionResult = (params: LogConversionResultParams) => {
  logEvent(getAnalytics(), 'conversion_result', {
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
