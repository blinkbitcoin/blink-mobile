import {
  getAllCountries,
  getCountryLabel,
  getCountryMetadata,
  getPostalCodeRegex,
  getPostalNameType,
  getRegionsByCountry,
  getStateNameType,
} from '@app/utils/address-metadata';

describe('getCountryMetadata', () => {
  it('returns the metadata for a known country', () => {
    const meta = getCountryMetadata('US');

    expect(meta.key).toBe('US');
    expect(meta.name).toBe('UNITED STATES');
  });

  it('returns the fallback metadata for an unknown country', () => {
    const meta = getCountryMetadata('XX');

    expect(meta.key).toBe('ZZ');
    expect(meta.name).toBe('DEFAULT');
  });
});

describe('getAllCountries', () => {
  it('lists every country with title-cased labels sorted alphabetically', () => {
    const countries = getAllCountries();

    expect(countries).toHaveLength(252);
    expect(countries.slice(0, 3)).toEqual([
      { value: 'AF', label: 'Afghanistan' },
      { value: 'AL', label: 'Albania' },
      { value: 'DZ', label: 'Algeria' },
    ]);
    expect(countries).toContainEqual({ value: 'US', label: 'United States' });
    const labels = countries.map((c) => c.label);
    expect([...labels].sort((a, b) => a.localeCompare(b))).toEqual(labels);
  });

  it('capitalises after hyphens', () => {
    expect(getAllCountries()).toContainEqual({ value: 'GW', label: 'Guinea-Bissau' });
  });

  it('returns the same cached list on later calls', () => {
    expect(getAllCountries()).toBe(getAllCountries());
  });
});

describe('getRegionsByCountry', () => {
  it('pairs each sub key with its display name', () => {
    const regions = getRegionsByCountry('CA');

    expect(regions.slice(0, 3)).toEqual([
      { value: 'AB', label: 'Alberta' },
      { value: 'BC', label: 'British Columbia' },
      { value: 'MB', label: 'Manitoba' },
    ]);
  });

  it('returns an empty list for a country without regions', () => {
    expect(getRegionsByCountry('AC')).toEqual([]);
  });

  it('returns an empty list for an unknown country', () => {
    expect(getRegionsByCountry('XX')).toEqual([]);
  });

  it('uses the sub key as the label when no display name exists', () => {
    // No country in data.json has subKeys without subNames, so the data is swapped out.
    jest.isolateModules(() => {
      jest.doMock('@app/utils/address-metadata/data.json', () => ({
        generated: 'test',
        fallback: { key: 'ZZ', name: 'DEFAULT' },
        countries: {
          QQ: { key: 'QQ', name: 'TEST', subKeys: ['A', 'B'], subNames: ['Alpha'] },
          QR: { key: 'QR', name: 'TEST', subKeys: ['C'] },
          QS: { key: 'QS', name: 'TEST', subKeys: [] },
        },
      }));
      const isolated = jest.requireActual<
        typeof import('@app/utils/address-metadata/address-metadata')
      >('@app/utils/address-metadata/address-metadata');

      expect(isolated.getRegionsByCountry('QQ')).toEqual([
        { value: 'A', label: 'Alpha' },
        { value: 'B', label: 'B' },
      ]);
      expect(isolated.getRegionsByCountry('QR')).toEqual([{ value: 'C', label: 'C' }]);
      expect(isolated.getRegionsByCountry('QS')).toEqual([]);
    });
    jest.dontMock('@app/utils/address-metadata/data.json');
  });
});

describe('getCountryLabel', () => {
  it('title-cases the country name', () => {
    expect(getCountryLabel('US')).toBe('United States');
    expect(getCountryLabel('TL')).toBe('Timor-Leste');
  });

  it('returns the code itself for an unknown country', () => {
    expect(getCountryLabel('XX')).toBe('XX');
  });
});

describe('getPostalCodeRegex', () => {
  it("builds an anchored regex from the country's zip pattern", () => {
    const regex = getPostalCodeRegex('US');

    expect(regex).toBeInstanceOf(RegExp);
    expect(regex?.test('95014')).toBe(true);
    expect(regex?.test('22162-1010')).toBe(true);
    expect(regex?.test('1234')).toBe(false);
    expect(regex?.test('950145')).toBe(false);
  });

  it('returns the cached regex on a later call', () => {
    expect(getPostalCodeRegex('CA')).toBe(getPostalCodeRegex('CA'));
  });

  it('returns null for a country without postal codes, also from the cache', () => {
    expect(getPostalCodeRegex('AE')).toBeNull();
    expect(getPostalCodeRegex('AE')).toBeNull();
  });

  it('returns null for an unknown country since the fallback has no zip', () => {
    expect(getPostalCodeRegex('XX')).toBeNull();
  });
});

describe('getStateNameType', () => {
  it("returns the country's state name type", () => {
    expect(getStateNameType('AE')).toBe('emirate');
  });

  it('defaults to state when the country has none', () => {
    expect(getStateNameType('AC')).toBe('state');
  });

  it("uses the fallback's state name type for an unknown country", () => {
    expect(getStateNameType('XX')).toBe('province');
  });
});

describe('getPostalNameType', () => {
  it("returns the country's postal name type", () => {
    expect(getPostalNameType('IE')).toBe('eircode');
  });

  it('defaults to postal when the country has none', () => {
    expect(getPostalNameType('AC')).toBe('postal');
  });

  it("uses the fallback's postal name type for an unknown country", () => {
    expect(getPostalNameType('XX')).toBe('postal');
  });
});
