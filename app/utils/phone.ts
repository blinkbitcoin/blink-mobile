import {
  type CountryCode,
  isValidPhoneNumber,
  type PhoneNumber,
  parsePhoneNumber,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/mobile';

export const parseValidPhoneNumber = (
  input: string,
  countryCode?: CountryCode,
): PhoneNumber | null => {
  try {
    /**
     * extract: false stops libphonenumber from pulling a phone number out of
     * surrounding text, e.g. lightning addresses like 0777491011@bitzed.xyz
     */
    const parsed = parsePhoneNumberFromString(input, {
      defaultCountry: countryCode,
      extract: false,
    });
    if (parsed?.isValid()) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
};

export const sanitizePhoneNumber = (input: string): string => {
  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, '');

  return trimmed.startsWith('+') ? `+${digits}` : digits;
};

export const isPhoneNumber = (phoneNumber: string): boolean => {
  try {
    if (isValidPhoneNumber(phoneNumber)) return true;
    const parsed = parsePhoneNumberFromString(phoneNumber, { extract: false });
    return parsed?.isValid() ?? false;
  } catch {
    return false;
  }
};

const EL_SALVADOR_CALLING_CODE = '503';

/** Reads the calling code rather than the country, which libphonenumber leaves unset for a
 *  number it cannot place; +503 belongs to El Salvador alone. */
export const isSalvadoranPhoneNumber = (phoneNumber: string | null | undefined): boolean => {
  if (!phoneNumber) return false;
  try {
    const parsed = parsePhoneNumber(phoneNumber, { extract: false });
    return parsed?.countryCallingCode === EL_SALVADOR_CALLING_CODE;
  } catch {
    return false;
  }
};
