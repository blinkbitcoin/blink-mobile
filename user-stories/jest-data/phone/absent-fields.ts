// Fields the app asks for that the backend under test does not have. The local backend is the
// open-source one; the app is written against Blink's own, which has a few fields more. Its
// router refuses a whole request that names one with status 400, which the app takes for a
// failing connection: it tries again five times at random gaps and then draws an error over
// whatever is on screen, seconds later, so a story passes or fails by where that lands.
//
// The phone's network answers such a request itself, with the same refusal as a GraphQL error
// (status 200): the app logs it, keeps nothing of it and asks no more, which is what a query
// that cannot be answered should cost.
//
// The app sends a query it has sent before as its hash alone (Apollo's persisted queries),
// which says nothing of its fields. So a hash is answered once as a server that has not seen
// it answers, PersistedQueryNotFound, and the app sends the query in full: from then on the
// hash of a query with nothing absent goes through as it is, and the hash of one with an
// absent field is always asked for in full.

type Asked = {
  query?: string;
  extensions?: { persistedQuery?: { sha256Hash?: string } };
};

const NOT_SEEN = {
  errors: [
    { message: 'PersistedQueryNotFound', extensions: { code: 'PERSISTED_QUERY_NOT_FOUND' } },
  ],
};
/** Each hash the app has sent in full, and whether its query names an absent field. */
const hashes = new Map<string, boolean>();

/** What the phone's network answers a GraphQL request with itself: null to send it on. */
export const answerForAbsent = (body: unknown, absent: readonly string[]): unknown | null => {
  if (typeof body !== 'string' || absent.length === 0) return null;
  let asked: Asked | null;
  try {
    asked = JSON.parse(body) as Asked | null;
  } catch {
    return null;
  }
  const hash = asked?.extensions?.persistedQuery?.sha256Hash;
  const query = asked?.query;
  if (typeof query !== 'string')
    return typeof hash === 'string' && hashes.get(hash) !== false ? NOT_SEEN : null;
  const named = absent.filter((field) => new RegExp(`\\b${field}\\b`).test(query));
  if (typeof hash === 'string') hashes.set(hash, named.length > 0);
  if (named.length === 0) return null;
  return {
    data: null,
    errors: named.map((field) => ({
      message: `The backend under test has no field "${field}"`,
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    })),
  };
};
