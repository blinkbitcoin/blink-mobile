import { buildAddressSchema, romanize } from '@app/screens/card-screen/utils/address-schema';
import { getCountryMetadata } from '@app/utils/address-metadata';
import { describe } from '@jest/globals';

jest.mock('@app/utils/address-metadata', () => {
  const { mockAddressMetadata } = jest.requireActual<
    typeof import('../../../../__tests__/screens/card-screen/helpers/mock-address-metadata')
  >('../../../../__tests__/screens/card-screen/helpers/mock-address-metadata');
  return {
    ...mockAddressMetadata,
    getCountryMetadata: jest.fn(mockAddressMetadata.getCountryMetadata),
  };
});

describe('buildAddressSchema', () => {
  describe('US (ACSZ)', () => {
    it('requires address, city, state, and postal code', () => {
      const schema = buildAddressSchema('US');

      expect(schema.fields.line1.required).toBe(true);
      expect(schema.fields.city.required).toBe(true);
      expect(schema.fields.region.required).toBe(true);
      expect(schema.fields.postalCode.required).toBe(true);
    });

    it('sets postal code pattern from metadata', () => {
      const schema = buildAddressSchema('US');

      expect(schema.fields.postalCode.pattern).toBeInstanceOf(RegExp);
      expect(schema.fields.postalCode.pattern?.test('10001')).toBe(true);
      expect(schema.fields.postalCode.pattern?.test('ABCDE')).toBe(false);
    });

    it('returns state/zip name types', () => {
      const schema = buildAddressSchema('US');

      expect(schema.stateNameType).toBe('state');
      expect(schema.postalNameType).toBe('zip');
    });

    it('has regions', () => {
      expect(buildAddressSchema('US').hasRegions).toBe(true);
    });
  });

  /** Rain ships a card only with a street, a city, a region and a postal code, and
   *  blink-card refuses an address without one, whatever the country's format leaves
   *  out. */
  describe.each([
    ['SV', 'no postal code'],
    ['JP', 'no city'],
    ['GB', 'no region'],
    ['XYZ', "the fallback's format"],
  ])('%s (%s)', (countryCode) => {
    it('requires the street, city, region and postal code', () => {
      const { fields } = buildAddressSchema(countryCode);

      expect(fields.line1.required).toBe(true);
      expect(fields.city.required).toBe(true);
      expect(fields.region.required).toBe(true);
      expect(fields.postalCode.required).toBe(true);
    });
  });

  describe('SV', () => {
    /** The pattern is the shipped form; the digits alone get "CP " before they're
     *  checked and sent. */
    it('takes the postal code pattern of its shipments', () => {
      const { pattern } = buildAddressSchema('SV').fields.postalCode;

      expect(pattern?.test('CP 1101')).toBe(true);
      expect(pattern?.test('1101')).toBe(false);
    });
  });

  describe('JP', () => {
    it('returns prefecture as state name type', () => {
      expect(buildAddressSchema('JP').stateNameType).toBe('prefecture');
    });
  });

  describe('GB', () => {
    it('has no regions', () => {
      expect(buildAddressSchema('GB').hasRegions).toBe(false);
    });
  });

  describe('common rules', () => {
    it('always requires firstName and lastName with minLength 2', () => {
      const schema = buildAddressSchema('US');

      expect(schema.fields.firstName).toEqual(
        expect.objectContaining({ required: true, minLength: 2 }),
      );
      expect(schema.fields.lastName).toEqual(
        expect.objectContaining({ required: true, minLength: 2 }),
      );
    });

    /** Rain ships to names of letters, spaces and hyphens, at most 50 characters each. */
    it("holds the names to Rain's characters and length", () => {
      const schema = buildAddressSchema('US');

      expect(schema.fields.firstName).toEqual(
        expect.objectContaining({ characters: 'name', maxLength: 50 }),
      );
      expect(schema.fields.lastName).toEqual(
        expect.objectContaining({ characters: 'name', maxLength: 50 }),
      );
    });

    it("holds every address line to Rain's characters", () => {
      const { fields } = buildAddressSchema('US');

      expect(fields.line1.characters).toBe('address');
      expect(fields.line2.characters).toBe('address');
      expect(fields.city.characters).toBe('address');
      expect(fields.region.characters).toBe('address');
      expect(fields.postalCode.characters).toBe('address');
      expect(fields.countryCode.characters).toBeUndefined();
    });

    it("caps the postal code at Rain's 9 characters", () => {
      expect(buildAddressSchema('US').fields.postalCode.maxLength).toBe(9);
      expect(buildAddressSchema('XYZ').fields.postalCode.maxLength).toBe(9);
    });

    it('always requires countryCode', () => {
      expect(buildAddressSchema('US').fields.countryCode.required).toBe(true);
    });

    it('sets noPOBox on line1 and line2', () => {
      const schema = buildAddressSchema('US');

      expect(schema.fields.line1.noPOBox).toBe(true);
      expect(schema.fields.line2.noPOBox).toBe(true);
    });

    it('never requires line2', () => {
      expect(buildAddressSchema('US').fields.line2.required).toBe(false);
    });

    it('sets minLength 1 on line1 and city', () => {
      const schema = buildAddressSchema('US');

      expect(schema.fields.line1.minLength).toBe(1);
      expect(schema.fields.city.minLength).toBe(1);
    });

    it('sets enum on region for countries with subdivisions', () => {
      const schema = buildAddressSchema('US');

      expect(schema.fields.region.enum).toEqual(['NY', 'CA']);
    });

    it('does not set enum on region for countries without subdivisions', () => {
      const schema = buildAddressSchema('GB');

      expect(schema.fields.region.enum).toBeUndefined();
    });
  });

  describe('metadata without a require string', () => {
    it('makes no address field required except names and country', () => {
      jest.mocked(getCountryMetadata).mockReturnValueOnce({ key: 'AQ', name: 'Antarctica' });

      const schema = buildAddressSchema('AQ');

      expect(getCountryMetadata).toHaveBeenLastCalledWith('AQ');
      expect(schema.fields.line1.required).toBe(false);
      expect(schema.fields.city.required).toBe(false);
      expect(schema.fields.region.required).toBe(false);
      expect(schema.fields.postalCode.required).toBe(false);
      expect(schema.fields.firstName.required).toBe(true);
      expect(schema.fields.countryCode.required).toBe(true);
    });
  });
});

describe('romanize', () => {
  it('drops the accents', () => {
    expect(romanize('José Núñez, São Paulo, Mönchengladbach')).toBe(
      'Jose Nunez, Sao Paulo, Monchengladbach',
    );
  });

  it('spells out the letters that carry no accent', () => {
    expect(romanize('Straße Łódź Ağrı Ærø Œuvre Đà Þór')).toBe(
      'Strasse Lodz Agri AEro OEuvre Da Thor',
    );
  });

  it('turns the typographic marks phones type into plain ones', () => {
    expect(romanize('O’Neil ‘B’ Bà Rịa–Vũng Tàu — 2ʼ')).toBe("O'Neil 'B' Ba Ria-Vung Tau - 2'");
  });

  it('leaves other scripts for the validation to point out', () => {
    expect(romanize('Москва 東京')).toBe('Москва 東京');
  });
});
