const no = (code: string, m: string) => async () => {
  throw Object.assign(new Error(m), { code });
};
export const signUpWithPassword = no('NO_CREATE_OPTION', 'No create options available.');
export const signIn = no('ERROR', 'No credentials available');
