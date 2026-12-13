// The fixtures the e2e contract's steps may ask for: what propose tells the model.
export default {
  account: {
    description: 'A fresh account, logged in.',
    params: { kind: 'custodial | non-custodial | logged-out' },
  },
};
