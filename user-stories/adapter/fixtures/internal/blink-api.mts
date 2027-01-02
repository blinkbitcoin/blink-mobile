import type { Backend } from './backend.mts';

/*
 * What the account and people fixtures ask Blink's public API alike: a phone login (any
 * number logs in on the local backend, with the code 000000), a username, and each mutation's
 * own errors.
 */

export const COUNTRY_CODE = '+503';

const LOGIN = `mutation login($input: UserLoginInput!) {
  userLogin(input: $input) { authToken errors { message } }
}`;
const SET_USERNAME = `mutation username($input: UserUpdateUsernameInput!) {
  userUpdateUsername(input: $input) { errors { message } }
}`;

/** The mutation's payload, failing on the errors it reports. */
export const payload = <T,>(data: unknown, key: string): T => {
  const value = (data as Record<string, { errors?: { message: string }[] } & T>)[key];
  const errors = value?.errors ?? [];
  if (value === undefined || errors.length > 0)
    throw new Error(`${key}: ${errors.map((error) => error.message).join('; ') || 'no answer'}`);
  return value;
};

/** The session token of a phone login, the account made on first login. */
export const login = async (backend: Backend, phone: string): Promise<string> =>
  payload<{ authToken: string }>(
    await backend.graphql(null, LOGIN, { input: { phone, code: '000000' } }),
    'userLogin',
  ).authToken;

export const setUsername = async (
  backend: Backend,
  token: string,
  username: string,
): Promise<void> => {
  payload(
    await backend.graphql(token, SET_USERNAME, { input: { username } }),
    'userUpdateUsername',
  );
};
