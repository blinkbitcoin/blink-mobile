const trigger = jest.fn();

/** The library exports trigger both on its default export and by name. */
export { trigger };
export default { trigger };
