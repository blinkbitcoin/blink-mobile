import type { ShippingAddress } from '@app/screens/card-screen/types';
import {
  getPostalCodeRegex,
  getPostalNameType,
  getRegionsByCountry,
  getStateNameType,
} from '@app/utils/address-metadata';

/** The characters Rain ships with: plain Latin letters, numbers and its punctuation in
 *  the address, and only letters, spaces and hyphens in the recipient's name. */
export const CharacterSet = {
  Address: 'address',
  Name: 'name',
} as const;

export type CharacterSetType = (typeof CharacterSet)[keyof typeof CharacterSet];

export const ALLOWED_CHARACTERS: Record<CharacterSetType, RegExp> = {
  [CharacterSet.Address]: /^[A-Za-z0-9 .,#'/&()°-]*$/,
  [CharacterSet.Name]: /^[A-Za-z -]*$/,
};

const COMBINING_MARKS = /[̀-ͯ]/g;

/** Letters that carry no accent to strip, and the typographic marks phones type for
 *  the plain ones Rain takes. */
const PLAIN_EQUIVALENTS: Record<string, string> = {
  ß: 'ss',
  ẞ: 'SS',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ø: 'o',
  Ø: 'O',
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  Đ: 'D',
  ð: 'd',
  Ð: 'D',
  þ: 'th',
  Þ: 'Th',
  ı: 'i',
  '‘': "'",
  '’': "'",
  ʼ: "'",
  '–': '-',
  '—': '-',
};

const PLAIN_EQUIVALENT_PATTERN = new RegExp(`[${Object.keys(PLAIN_EQUIVALENTS).join('')}]`, 'g');

/** Rain ships only to addresses in plain Latin letters, so accented letters become
 *  plain ones ("José" becomes "Jose"). Other scripts stay as they are, for the
 *  validation to point out. */
export const romanize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .replace(PLAIN_EQUIVALENT_PATTERN, (char) => PLAIN_EQUIVALENTS[char]);

type RegionOption = ReturnType<typeof getRegionsByCountry>[number];

const isShippableRegion = ({ value }: RegionOption): boolean =>
  ALLOWED_CHARACTERS[CharacterSet.Address].test(romanize(value));

/** The regions the member picks from. A country whose address data names them in
 *  another script, as Japan's and Russia's does, has none: the member types the region
 *  in Latin letters, the only ones Rain ships with. */
export const getShippableRegions = (countryCode: string): RegionOption[] => {
  const regions = getRegionsByCountry(countryCode);
  return regions.every(isShippableRegion) ? regions : [];
};

/** Rain's limits on what it ships to. */
const NAME_MAX_LENGTH = 50;
const POSTAL_CODE_MAX_LENGTH = 9;

export type FieldRule = {
  required: boolean;
  minLength?: number;
  maxLength?: number;
  characters?: CharacterSetType;
  pattern?: RegExp;
  noPOBox?: boolean;
  enum?: string[];
};

export type AddressSchema = {
  fields: Record<keyof ShippingAddress, FieldRule>;
  stateNameType: string;
  postalNameType: string;
  hasRegions: boolean;
};

/**
 * Rain ships a card only to an address with a street, a city, a region and a postal
 * code, and blink-card refuses one without them, whatever the country's own format
 * leaves out. The country's metadata gives only the formats: the region list, the
 * postal pattern and the labels.
 */
export const buildAddressSchema = (countryCode: string): AddressSchema => {
  const regions = getShippableRegions(countryCode);
  const postalRegex = getPostalCodeRegex(countryCode);

  return {
    fields: {
      firstName: {
        required: true,
        minLength: 2,
        maxLength: NAME_MAX_LENGTH,
        characters: CharacterSet.Name,
      },
      lastName: {
        required: true,
        minLength: 2,
        maxLength: NAME_MAX_LENGTH,
        characters: CharacterSet.Name,
      },
      line1: {
        required: true,
        minLength: 1,
        noPOBox: true,
        characters: CharacterSet.Address,
      },
      line2: { required: false, noPOBox: true, characters: CharacterSet.Address },
      city: {
        required: true,
        minLength: 1,
        characters: CharacterSet.Address,
      },
      region: {
        required: true,
        characters: CharacterSet.Address,
        ...(regions.length > 0 ? { enum: regions.map((r) => r.value) } : {}),
      },
      postalCode: {
        required: true,
        maxLength: POSTAL_CODE_MAX_LENGTH,
        characters: CharacterSet.Address,
        ...(postalRegex ? { pattern: postalRegex } : {}),
      },
      countryCode: { required: true },
    },
    stateNameType: getStateNameType(countryCode),
    postalNameType: getPostalNameType(countryCode),
    hasRegions: regions.length > 0,
  };
};
