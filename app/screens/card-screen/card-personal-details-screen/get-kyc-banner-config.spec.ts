import { OnboardingStatus } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';

import { getKycBannerConfig } from '@app/screens/card-screen/card-personal-details-screen/get-kyc-banner-config';

loadLocale('en');
const translations = i18nObject('en').CardFlow.PersonalDetails;

const colors = {
  success: '#success',
  warning: '#warning',
  error: '#error',
  info: '#info',
};

const bannerFor = (status: OnboardingStatus | null) =>
  getKycBannerConfig({ status, translations, colors });

describe('getKycBannerConfig', () => {
  it('shows the verified banner in success colour once approved', () => {
    expect(bannerFor(OnboardingStatus.Approved)).toEqual({
      icon: 'shield',
      title: 'KYC verified information',
      description:
        "Your name, date of birth and address are verified through our KYC process. You can change the information by redoing the KYC process. We don't guarantee an approval.",
      color: '#success',
    });
  });

  it('shows the pending banner in warning colour while processing', () => {
    expect(bannerFor(OnboardingStatus.Processing)).toEqual({
      icon: 'loading',
      title: 'KYC verification pending',
      description: 'Your KYC verification is being processed. This may take some time.',
      color: '#warning',
    });
  });

  it('shows the under-review banner in warning colour during manual review', () => {
    expect(bannerFor(OnboardingStatus.Review)).toEqual({
      icon: 'loading',
      title: 'KYC under review',
      description: 'Your KYC verification is under manual review. This may take some time.',
      color: '#warning',
    });
  });

  it('shows the declined banner in error colour', () => {
    expect(bannerFor(OnboardingStatus.Declined)).toEqual({
      icon: 'error',
      title: 'KYC verification declined',
      description:
        'Your KYC verification was declined. Please contact support for more information.',
      color: '#error',
    });
  });

  it('invites the user to start verification when it has not started', () => {
    expect(bannerFor(OnboardingStatus.NotStarted)).toEqual({
      icon: 'info',
      title: 'Complete KYC verification',
      description: 'Complete the KYC verification process to unlock all card features.',
      color: '#info',
    });
  });

  it('treats an unknown (null) status the same as not started', () => {
    expect(bannerFor(null)).toEqual(bannerFor(OnboardingStatus.NotStarted));
  });

  it('asks the user to continue when more input is awaited', () => {
    expect(bannerFor(OnboardingStatus.AwaitingInput)).toEqual({
      icon: 'warning-circle',
      title: 'Continue KYC verification',
      description: 'Additional information is required to complete your KYC verification.',
      color: '#warning',
    });
  });

  it.each([OnboardingStatus.Error, OnboardingStatus.Abandoned])(
    'shows the error banner in error colour for %s',
    (status) => {
      expect(bannerFor(status)).toEqual({
        icon: 'warning-circle',
        title: 'Verification error',
        description: 'An error occurred during verification. Please try again or contact support.',
        color: '#error',
      });
    },
  );

  it('falls back to the error banner for a status this build does not know', () => {
    expect(bannerFor('SOMETHING_NEW' as OnboardingStatus)).toEqual(
      bannerFor(OnboardingStatus.Error),
    );
  });
});
