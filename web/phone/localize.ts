export const getLocales = () => [
  { countryCode: 'US', languageTag: 'en-US', languageCode: 'en', isRTL: false },
];
export const findBestLanguageTag = () => ({ languageTag: 'en-US', isRTL: false });
export const findBestAvailableLanguage = findBestLanguageTag;
export const getNumberFormatSettings = () => ({ decimalSeparator: '.', groupingSeparator: ',' });
export const getCalendar = () => 'gregorian';
export const getCountry = () => 'US';
export const getCurrencies = () => ['USD'];
export const getTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const uses24HourClock = () => false;
export const usesMetricSystem = () => false;
