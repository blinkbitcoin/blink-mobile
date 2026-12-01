import { ApolloClient, ApolloLink, InMemoryCache, gql } from "@apollo/client"
import {
  CombinedGraphQLErrors,
  ServerError,
  ServerParseError,
} from "@apollo/client/errors"
import { lastValueFrom, of, throwError } from "rxjs"

import {
  createNetworkFailureLink,
  isNetworkFailure,
  isUnauthorizedError,
  markNetworkFailure,
  statusCodeOf,
} from "@app/graphql/transport-error"

/** A real ServerError, as Apollo's HttpLink raises for a non-2xx response. */
const serverError = (statusCode: number) =>
  new ServerError(`Response not successful: Received status code ${statusCode}`, {
    response: new Response("{}", { status: statusCode }),
    bodyText: "{}",
  })

/** The server answering with a GraphQL error: a result, not a transport failure. */
const graphQLError = () =>
  new CombinedGraphQLErrors({ errors: [{ message: "Not Authorized" }] })

describe("isNetworkFailure", () => {
  it("matches an error the link chain marked", () => {
    const error = new TypeError("Network request failed")
    markNetworkFailure(error)
    expect(isNetworkFailure(error)).toBe(true)
  })

  it("matches a ServerError and a ServerParseError even unmarked", () => {
    expect(isNetworkFailure(serverError(500))).toBe(true)
    expect(
      isNetworkFailure(
        new ServerParseError(new SyntaxError("Unexpected token"), {
          response: new Response("<html>", { status: 200 }),
          bodyText: "<html>",
        }),
      ),
    ).toBe(true)
  })

  /** A GraphQL error is the server having answered, which is the line between offering a
   *  retry and handing over. */
  it("is false for an error the server answered with, even if marked", () => {
    const error = graphQLError()
    markNetworkFailure(error)
    expect(isNetworkFailure(error)).toBe(false)
  })

  /** Apollo Client 4 hands transport errors over unwrapped, so without the mark an error
   *  the app threw would look like one. */
  it("is false for an error the app threw itself", () => {
    expect(isNetworkFailure(new Error("Not Authorized"))).toBe(false)
    expect(isNetworkFailure(new TypeError("cannot read properties of undefined"))).toBe(
      false,
    )
  })

  it("is false for non-objects", () => {
    expect(isNetworkFailure(undefined)).toBe(false)
    expect(isNetworkFailure("Network request failed")).toBe(false)
  })

  it("ignores what cannot carry a mark", () => {
    expect(() => markNetworkFailure(undefined)).not.toThrow()
    expect(() => markNetworkFailure("Network request failed")).not.toThrow()
  })

  /** An error can pass the link twice (a retry, a re-thrown error); the mark is set once. */
  it("leaves an already marked error marked", () => {
    const error = new TypeError("Network request failed")
    markNetworkFailure(error)
    expect(() => markNetworkFailure(error)).not.toThrow()
    expect(isNetworkFailure(error)).toBe(true)
  })

  /** Apollo Client 3 counted any error out of the link chain as a networkError, frozen
   *  or not. */
  it("marks a frozen error too", () => {
    const frozen = Object.freeze(new Error("frozen"))
    expect(() => markNetworkFailure(frozen)).not.toThrow()
    expect(isNetworkFailure(frozen)).toBe(true)
  })
})

describe("createNetworkFailureLink", () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.empty(),
  })
  const query = gql`
    query probe {
      __typename
    }
  `

  it("marks what the rest of the chain fails with, and passes it on unchanged", async () => {
    const failure = new TypeError("Network request failed")
    const link = ApolloLink.from([
      createNetworkFailureLink(),
      new ApolloLink(() => throwError(() => failure)),
    ])

    await expect(
      lastValueFrom(ApolloLink.execute(link, { query }, { client })),
    ).rejects.toBe(failure)
    expect(isNetworkFailure(failure)).toBe(true)
  })

  /** A field the cache cannot answer, so the client goes to the link. */
  const remoteQuery = gql`
    query remoteProbe {
      globals {
        network
      }
    }
  `

  /** What a caller sees: Apollo Client 4 must hand over the error the link marked, not a
   *  copy or a wrapper. */
  it("reaches a caller of the client still marked", async () => {
    const failure = new TypeError("Network request failed")
    const marked = new ApolloClient({
      cache: new InMemoryCache(),
      link: ApolloLink.from([
        createNetworkFailureLink(),
        new ApolloLink(() => throwError(() => failure)),
      ]),
    })

    const error = await marked
      .query({ query: remoteQuery })
      .catch((caught: unknown) => caught)
    expect(error).toBe(failure)
    expect(isNetworkFailure(error)).toBe(true)
  })

  /** Apollo Client 4 wraps a thrown non-Error before handing it over; Apollo Client 3 still
   *  called it a networkError. */
  it("marks a link failing with something that is not an Error", async () => {
    const marked = new ApolloClient({
      cache: new InMemoryCache(),
      link: ApolloLink.from([
        createNetworkFailureLink(),
        new ApolloLink(() => throwError(() => "socket closed")),
      ]),
    })

    const error = await marked
      .query({ query: remoteQuery })
      .catch((caught: unknown) => caught)
    expect(error).toEqual(expect.objectContaining({ message: "socket closed" }))
    expect(isNetworkFailure(error)).toBe(true)
  })

  it("leaves a GraphQL error answered by the server unmarked", async () => {
    const answered = new ApolloClient({
      cache: new InMemoryCache(),
      link: ApolloLink.from([
        createNetworkFailureLink(),
        new ApolloLink(() => of({ errors: [{ message: "Not Authorized" }] })),
      ]),
    })

    const error = await answered
      .query({ query: remoteQuery })
      .catch((caught: unknown) => caught)
    expect(CombinedGraphQLErrors.is(error)).toBe(true)
    expect(isNetworkFailure(error)).toBe(false)
  })
})

describe("statusCodeOf", () => {
  it("reads the status off a ServerError", () => {
    expect(statusCodeOf(serverError(409))).toBe(409)
  })

  it("has nothing to report for an error that carries no status", () => {
    expect(statusCodeOf(new Error("Network request failed"))).toBeUndefined()
    expect(statusCodeOf(graphQLError())).toBeUndefined()
    expect(statusCodeOf(null)).toBeUndefined()
  })

  /** A transport that surfaces the status as a string is the same rejection; returning it
   *  unparsed would fail every comparison in silence. */
  it("coerces a status the transport surfaced as a string", () => {
    expect(
      statusCodeOf(Object.assign(new Error("Unauthorized"), { statusCode: "401" })),
    ).toBe(401)
  })

  it("has nothing to report for a status that is not a number at all", () => {
    expect(
      statusCodeOf(Object.assign(new Error("Odd"), { statusCode: "not-a-status" })),
    ).toBeUndefined()
    expect(
      statusCodeOf(Object.assign(new Error("Odd"), { statusCode: { code: 401 } })),
    ).toBeUndefined()
  })
})

describe("isUnauthorizedError", () => {
  it("matches a ServerError with status 401", () => {
    expect(isUnauthorizedError(serverError(401))).toBe(true)
  })

  /** A second @apollo/client copy in the bundle fails an instance check, so nothing here
   *  may depend on one: a ServerError-shaped object with a 401 still counts. */
  it("matches a 401 on an error that is not this copy's ServerError", () => {
    expect(
      isUnauthorizedError(
        Object.assign(new Error("Response not successful"), { statusCode: 401 }),
      ),
    ).toBe(true)
  })

  it("is false for another status", () => {
    expect(isUnauthorizedError(serverError(500))).toBe(false)
  })
})
