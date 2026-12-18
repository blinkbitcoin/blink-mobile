/**
 * The message the other side sent with the payment, and only that: a payment without
 * one is empty, never the list's "Invoice" or "From <username>" stand-in.
 */
export const messageOf = (memo?: string | null): string => memo?.trim() ?? ""
