const none = async () => {
  throw Object.assign(new Error('No fingerprints enrolled.'), {
    name: 'FingerprintScannerNotEnrolled',
  });
};
export default { isSensorAvailable: none, authenticate: none, release: () => {} };
