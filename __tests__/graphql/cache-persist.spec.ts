import { AsyncStorageWrapper, CachePersistor } from "apollo3-cache-persist"

import { ApolloClient, ApolloLink, gql } from "@apollo/client"
import AsyncStorage from "@react-native-async-storage/async-storage"

import { createCache } from "@app/graphql/cache"

/**
 * apollo3-cache-persist keeps the app's Apollo cache on the phone, so the app opens with
 * its data instead of refetching everything. Its releases declare Apollo Client 3 only,
 * and a failure would be silent: nothing crashes, the app just starts empty every time.
 * These pin what client.tsx relies on against Apollo Client 4, with the app's own cache
 * and the same storage wrapper.
 */

const STORAGE_KEY = "apollo-cache-persist"

const CURRENCIES = gql`
  query persistedCurrencies {
    currencyList {
      __typename
      id
      symbol
    }
  }
`

const data = {
  currencyList: [
    { __typename: "Currency", id: "USD", symbol: "$" },
    { __typename: "Currency", id: "EUR", symbol: "€" },
  ],
}

const persistorFor = (cache: ReturnType<typeof createCache>) =>
  new CachePersistor({ cache, storage: new AsyncStorageWrapper(AsyncStorage) })

describe("apollo3-cache-persist on Apollo Client 4", () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("restores into a fresh cache what an earlier cache persisted", async () => {
    const before = createCache()
    before.writeQuery({ query: CURRENCIES, data })
    await persistorFor(before).persist()

    // A restart: a new cache, filled only from storage.
    const after = createCache()
    await persistorFor(after).restore()

    expect(after.readQuery({ query: CURRENCIES })).toEqual(data)
  })

  /** The library saves by hooking the cache's writes; that hook is what a new Apollo
   *  major is most likely to break, and production never calls persist() itself. */
  it("saves on its own after a cache write", async () => {
    jest.useFakeTimers()
    const cache = createCache()
    persistorFor(cache)

    cache.writeQuery({ query: CURRENCIES, data })
    await jest.advanceTimersByTimeAsync(1_500)

    const stored = await AsyncStorage.getItem(STORAGE_KEY)
    expect(stored).toContain('"symbol":"€"')
  })

  it("restores nothing after a purge", async () => {
    const before = createCache()
    before.writeQuery({ query: CURRENCIES, data })
    const persistor = persistorFor(before)
    await persistor.persist()
    await persistor.purge()

    const after = createCache()
    await persistorFor(after).restore()

    expect(after.readQuery({ query: CURRENCIES })).toBeNull()
  })

  /** The bound form of the registration client.tsx makes on the client's onClearStore. */
  it("purges through the client's onClearStore", async () => {
    const cache = createCache()
    cache.writeQuery({ query: CURRENCIES, data })
    const persistor = persistorFor(cache)
    await persistor.persist()
    const client = new ApolloClient({ cache, link: ApolloLink.empty() })
    client.onClearStore(() => persistor.purge())

    await client.clearStore()

    expect(await AsyncStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  /** What client.tsx registers today: the method passed bare, which loses its `this`.
   *  Nothing in the app calls clearStore, so it never runs (a full logout purges through
   *  the schema version instead); if something did, it would throw. */
  it("cannot purge through an unbound purge", async () => {
    const cache = createCache()
    const persistor = persistorFor(cache)
    const client = new ApolloClient({ cache, link: ApolloLink.empty() })
    // eslint-disable-next-line @typescript-eslint/unbound-method
    client.onClearStore(persistor.purge)

    await expect(client.clearStore()).rejects.toThrow(TypeError)
  })
})
