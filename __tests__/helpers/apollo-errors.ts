import {
  CombinedGraphQLErrors,
  ServerError,
  ServerParseError,
} from "@apollo/client/errors"

import { markNetworkFailure } from "@app/graphql/transport-error"

/**
 * Apollo Client 4 errors as the app receives them. Apollo Client 4 hands errors over
 * unwrapped (there is no ApolloError with a networkError or graphQLErrors any more), so a
 * spec builds the error the hook or caller would actually see.
 */

/** A non-2xx response, as HttpLink raises it: the status, and the raw body. */
export const serverError = (statusCode: number, body: unknown = {}): ServerError =>
  new ServerError(`Response not successful: Received status code ${statusCode}`, {
    response: new Response(JSON.stringify(body), { status: statusCode }),
    bodyText: JSON.stringify(body),
  })

/** A response whose body is not JSON, at the given status. */
export const serverParseError = (
  statusCode: number,
  bodyText = "<html>",
): ServerParseError =>
  new ServerParseError(new SyntaxError("Unexpected token < in JSON"), {
    response: new Response(bodyText, { status: statusCode }),
    bodyText,
  })

/** A request that never got a response, marked as the network-failure link marks it. */
export const networkFailure = (message = "Network request failed"): TypeError => {
  const error = new TypeError(message)
  markNetworkFailure(error)
  return error
}

/** The server answering with GraphQL errors. */
export const graphQLErrors = (
  ...errors: ReadonlyArray<string | { message: string; [key: string]: unknown }>
): CombinedGraphQLErrors =>
  new CombinedGraphQLErrors({
    errors: errors.map((error) =>
      typeof error === "string" ? { message: error } : error,
    ),
  })
