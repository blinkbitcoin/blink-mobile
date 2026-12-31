import { getDevScenario } from '@app/config/dev-scenario';
import useDeviceLocation from '@app/hooks/use-device-location';
import type { ShippingAddress } from '@app/screens/card-screen/types';
import { getShippableRegions } from '@app/screens/card-screen/utils/address-schema';
import { type Dispatch, type SetStateAction, useCallback, useState } from 'react';

const FALLBACK_COUNTRY = 'US';

const firstRegionOf = (countryCode: string) => getShippableRegions(countryCode)[0]?.value ?? '';

const shouldPrefillDevAddress = () =>
  __DEV__ && (getDevScenario() === 'card:active' || getDevScenario() === 'card:physical');

const emptyAddressIn = (countryCode: string, cardholder: ShippingAddress | null) => ({
  firstName: cardholder?.firstName ?? '',
  lastName: cardholder?.lastName ?? '',
  line1: shouldPrefillDevAddress() ? (cardholder?.line1 ?? '') : '',
  line2: '',
  city: shouldPrefillDevAddress() ? (cardholder?.city ?? '') : '',
  region: shouldPrefillDevAddress()
    ? (cardholder?.region ?? firstRegionOf(countryCode))
    : firstRegionOf(countryCode),
  postalCode: shouldPrefillDevAddress() ? (cardholder?.postalCode ?? '') : '',
  countryCode: shouldPrefillDevAddress() ? (cardholder?.countryCode ?? countryCode) : countryCode,
});

/** A new shipping address. The member is invited to send the card somewhere other than
 *  home (D42), so it never starts as the address on file: it takes the cardholder's name,
 *  empty lines and the country the device is in. What the member types wins over what
 *  arrives later. */
export const useShippingAddressDraft = (
  cardholder: ShippingAddress | null,
): [ShippingAddress, Dispatch<SetStateAction<ShippingAddress>>] => {
  const { countryCode, loading: isDetecting, detectionFailed } = useDeviceLocation();
  const [draft, setDraft] = useState<ShippingAddress>(() =>
    emptyAddressIn(FALLBACK_COUNTRY, cardholder),
  );
  const [hasName, setHasName] = useState(cardholder !== null);
  const [isCountrySettled, setIsCountrySettled] = useState(false);

  /** The cardholder can arrive after the first render, with the card data. It fills only
   *  the name fields the member left empty. Adopted while rendering, so no frame draws
   *  the form without it. */
  if (!hasName && cardholder) {
    setHasName(true);
    setDraft((prev) => ({
      ...prev,
      firstName: prev.firstName || cardholder.firstName,
      lastName: prev.lastName || cardholder.lastName,
      ...(shouldPrefillDevAddress()
        ? {
            line1: prev.line1 || cardholder.line1,
            city: prev.city || cardholder.city,
            region: cardholder.region || prev.region,
            postalCode: prev.postalCode || cardholder.postalCode,
            countryCode: cardholder.countryCode || prev.countryCode,
          }
        : {}),
    }));
  }

  /** Only a detection that finished and succeeded names a country. A failed one still
   *  answers the location hook's default, which says nothing of where the device is, so
   *  the draft keeps its own fallback. */
  const isDetected = !isDetecting && !detectionFailed;
  const isDetectedElsewhere = isDetected && countryCode !== FALLBACK_COUNTRY;
  const detectedCountry = isDetectedElsewhere ? countryCode : undefined;

  /** The device location can resolve after the member starts the address. Once they edit
   *  it, the country stays theirs: a late result would pair the city or postal code they
   *  typed with another country's region. */
  if (
    !isCountrySettled &&
    detectedCountry &&
    !(__DEV__ && getDevScenario() === 'card:no-address') &&
    !shouldPrefillDevAddress()
  ) {
    setIsCountrySettled(true);
    setDraft((prev) => ({
      ...prev,
      countryCode: detectedCountry,
      region: firstRegionOf(detectedCountry),
    }));
  }

  const editDraft = useCallback<Dispatch<SetStateAction<ShippingAddress>>>((value) => {
    setIsCountrySettled(true);
    setDraft(value);
  }, []);

  return [draft, editDraft];
};
