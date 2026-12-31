import type { ShippingAddress } from '@app/screens/card-screen/types';
import {
  toShippingAddressInput,
  type ValidationMessages,
  validateAddress,
} from '@app/screens/card-screen/utils/address';
import {
  ALLOWED_CHARACTERS,
  buildAddressSchema,
  CharacterSet,
  getShippableRegions,
  romanize,
} from '@app/screens/card-screen/utils/address-schema';
import { getAllCountries, getRegionsByCountry } from '@app/utils/address-metadata';
import { it } from '@jest/globals';

const messages: ValidationMessages = {
  required: 'Required',
  minChars: ({ min }) => `Min ${min} chars`,
  maxChars: ({ max }) => `Max ${max} chars`,
  noPOBoxes: 'No PO Boxes',
  addressCharacters: 'Address characters only',
  nameCharacters: 'Name characters only',
  invalidPostalCode: 'Invalid postal code',
  invalidRegion: 'Invalid region',
};

/** The countries whose address data names every region in another script. */
const TYPED_REGION_COUNTRIES = [
  'AE',
  'AM',
  'CN',
  'EG',
  'IR',
  'JP',
  'KP',
  'KR',
  'RU',
  'TH',
  'TW',
  'UA',
];

const isShippable = (value: string) =>
  ALLOWED_CHARACTERS[CharacterSet.Address].test(romanize(value));

describe('the regions the address data names', () => {
  it('has a Japanese prefecture typed in Latin letters, and ships it as typed', () => {
    const tokyo: ShippingAddress = {
      firstName: 'Satoshi',
      lastName: 'Nakamoto',
      line1: '1-1 Chiyoda',
      line2: '',
      city: 'Chiyoda-ku',
      region: 'Tokyo',
      postalCode: '100-0001',
      countryCode: 'JP',
    };

    expect(getRegionsByCountry('JP').length).toBeGreaterThan(0);
    expect(buildAddressSchema('JP').hasRegions).toBe(false);
    expect(validateAddress(tokyo, messages).isValid).toBe(true);
    expect(toShippingAddressInput(tokyo, '').region).toBe('Tokyo');
  });

  it.each(TYPED_REGION_COUNTRIES)('has the region typed for %s', (countryCode) => {
    expect(getRegionsByCountry(countryCode).length).toBeGreaterThan(0);
    expect(getShippableRegions(countryCode)).toEqual([]);
  });

  it.each(['US', 'MX', 'TR', 'VN'])(
    'keeps the picker for %s, whose names ship once their accents go',
    (countryCode) => {
      const regions = getRegionsByCountry(countryCode);

      expect(regions.length).toBeGreaterThan(0);
      expect(getShippableRegions(countryCode)).toEqual(regions);
    },
  );

  it('offers a picker only of names Rain ships with, in every country', () => {
    const pickedValues = getAllCountries().flatMap(({ value }) =>
      getShippableRegions(value).map((region) => region.value),
    );

    expect(pickedValues.length).toBeGreaterThan(0);
    expect(pickedValues.filter((value) => !isShippable(value))).toEqual([]);
  });
});
