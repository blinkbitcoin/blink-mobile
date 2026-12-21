import { meawalletMppDependencies } from './scripts/meawallet-mpp.mts';

export default {
  assets: ['./app/assets/fonts/'],
  /** The MeaWallet SDK, linked only where scripts/install-meawallet-mpp.sh vendored it. */
  dependencies: meawalletMppDependencies(),
};
