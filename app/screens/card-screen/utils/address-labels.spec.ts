import { getPostalLabelKey, getStateLabelKey } from '@app/screens/card-screen/utils/address-labels';

import { getPostalNameType, getStateNameType } from '@app/utils/address-metadata';

jest.mock('@app/utils/address-metadata', () => {
  const { mockAddressMetadata } = jest.requireActual<
    typeof import('../../../../__tests__/screens/card-screen/helpers/mock-address-metadata')
  >('../../../../__tests__/screens/card-screen/helpers/mock-address-metadata');
  return {
    ...mockAddressMetadata,
    getStateNameType: jest.fn(mockAddressMetadata.getStateNameType),
    getPostalNameType: jest.fn(mockAddressMetadata.getPostalNameType),
  };
});

describe('getStateLabelKey', () => {
  it("returns 'state' for US", () => {
    expect(getStateLabelKey('US')).toBe('state');
  });

  it("returns 'province' for CA", () => {
    expect(getStateLabelKey('CA')).toBe('province');
  });

  it("returns 'prefecture' for JP", () => {
    expect(getStateLabelKey('JP')).toBe('prefecture');
  });

  it("returns 'department' for SV", () => {
    expect(getStateLabelKey('SV')).toBe('department');
  });

  it("falls back to 'state' for unknown country", () => {
    expect(getStateLabelKey('XYZ')).toBe('state');
  });

  it("maps the snake_case 'do_si' name type to 'doSi'", () => {
    jest.mocked(getStateNameType).mockReturnValueOnce('do_si');

    expect(getStateLabelKey('KR')).toBe('doSi');
    expect(getStateNameType).toHaveBeenLastCalledWith('KR');
  });

  it("falls back to 'state' when the name type has no label", () => {
    jest.mocked(getStateNameType).mockReturnValueOnce('area');

    expect(getStateLabelKey('HK')).toBe('state');
  });
});

describe('getPostalLabelKey', () => {
  it("returns 'zip' for US", () => {
    expect(getPostalLabelKey('US')).toBe('zip');
  });

  it("returns 'postalCode' for CA", () => {
    expect(getPostalLabelKey('CA')).toBe('postalCode');
  });

  it("returns 'postalCode' for JP", () => {
    expect(getPostalLabelKey('JP')).toBe('postalCode');
  });

  it("falls back to 'postalCode' for unknown country", () => {
    expect(getPostalLabelKey('XYZ')).toBe('postalCode');
  });

  it("returns 'eircode' for the eircode name type", () => {
    jest.mocked(getPostalNameType).mockReturnValueOnce('eircode');

    expect(getPostalLabelKey('IE')).toBe('eircode');
    expect(getPostalNameType).toHaveBeenLastCalledWith('IE');
  });

  it("falls back to 'postalCode' when the name type has no label", () => {
    jest.mocked(getPostalNameType).mockReturnValueOnce('unknown');

    expect(getPostalLabelKey('XX')).toBe('postalCode');
  });
});
