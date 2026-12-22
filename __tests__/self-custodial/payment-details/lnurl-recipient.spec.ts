import { describe, expect, it } from "@jest/globals"
import { bech32 } from "bech32"

import { lnurlRecipientOf } from "@app/self-custodial/payment-details/lnurl-recipient"

const lnurlFor = (url: string): string =>
  bech32.encode("lnurl", bech32.toWords(Buffer.from(url, "utf8")), 20000)

const evilLnurl = lnurlFor("https://evil.example/.well-known/lnurlp/x")

describe("lnurlRecipientOf", () => {
  describe("a typed Lightning address", () => {
    it("is named as typed, whatever the server calls itself", () => {
      expect(lnurlRecipientOf("alice@getalby.com", "bob@blink.sv")).toEqual({
        display: "alice@getalby.com",
        address: "alice@getalby.com",
        servedBy: "getalby.com",
      })
    })

    it("lowercases the domain and keeps the username", () => {
      expect(lnurlRecipientOf("Alice@Blink.SV", "")).toEqual({
        display: "Alice@blink.sv",
        address: "Alice@blink.sv",
        servedBy: "blink.sv",
      })
    })

    it("names a phone number by the account its own host says it belongs to", () => {
      expect(lnurlRecipientOf("+16505554321@pay.blink.sv", "alice@pay.blink.sv")).toEqual(
        {
          display: "alice@pay.blink.sv",
          address: "alice@pay.blink.sv",
          servedBy: "pay.blink.sv",
        },
      )
    })

    it("names a typed address by its own host's identifier", () => {
      expect(lnurlRecipientOf("tips@example.com", "shop@example.com").display).toBe(
        "shop@example.com",
      )
    })

    it("names a typed Blink address as typed when the identifier is another domain's", () => {
      expect(lnurlRecipientOf("alice@blink.sv", "x@getalby.com").display).toBe(
        "alice@blink.sv",
      )
    })
  })

  describe("a scanned LNURL", () => {
    it("names the fetched host, not a Blink identifier claimed by another host", () => {
      expect(lnurlRecipientOf(evilLnurl, "knownperson@blink.sv")).toEqual({
        display: "evil.example",
        servedBy: "evil.example",
      })
    })

    it("reads the host of a LUD-17 link the same way", () => {
      expect(lnurlRecipientOf("lnurlp://evil.example/pay/x", "support@blink.sv")).toEqual(
        {
          display: "evil.example",
          servedBy: "evil.example",
        },
      )
    })

    it("names the identifier when its domain is the fetched host", () => {
      expect(
        lnurlRecipientOf(lnurlFor("https://getalby.com/lnurlp/x"), "x@getalby.com"),
      ).toEqual({
        display: "x@getalby.com",
        address: "x@getalby.com",
        servedBy: "getalby.com",
      })
    })

    it("compares host and identifier domain without case", () => {
      expect(
        lnurlRecipientOf(lnurlFor("https://GetAlby.com/lnurlp/x"), "x@GETALBY.com")
          .address,
      ).toBe("x@getalby.com")
    })

    it("names a Blink identifier served by another Blink host", () => {
      expect(
        lnurlRecipientOf(
          lnurlFor("https://lnurl.blink.sv/lnurlp/alice"),
          "alice@blink.sv",
        ),
      ).toEqual({
        display: "alice@blink.sv",
        address: "alice@blink.sv",
        servedBy: "lnurl.blink.sv",
      })
    })

    it("names a staging Blink identifier served by a staging pay host", () => {
      expect(
        lnurlRecipientOf(
          lnurlFor("https://pay.staging.blink.sv/lnurlp/shop"),
          "shop@staging.blink.sv",
        ).address,
      ).toBe("shop@staging.blink.sv")
    })

    it("names a foreign identifier on a Blink host by the host", () => {
      expect(
        lnurlRecipientOf(lnurlFor("https://pay.blink.sv/lnurlp/x"), "x@getalby.com"),
      ).toEqual({ display: "pay.blink.sv", servedBy: "pay.blink.sv" })
    })

    it.each([
      ["a lookalike suffix", "alice@evil.example.blink.sv"],
      ["a lookalike prefix", "alice@blink.sv.evil.example"],
      ["a parent domain of the host", "alice@example"],
      ["two @ signs", "a@b@blink.sv"],
      ["not an address", "not an address"],
      ["no identifier", ""],
    ])("names the host for %s", (_, identifier) => {
      expect(lnurlRecipientOf(evilLnurl, identifier)).toEqual({
        display: "evil.example",
        servedBy: "evil.example",
      })
    })

    it("names a subdomain of the identifier's domain by the host", () => {
      expect(
        lnurlRecipientOf(lnurlFor("https://pay.example.com/lnurlp/x"), "x@example.com"),
      ).toEqual({ display: "pay.example.com", servedBy: "pay.example.com" })
    })

    it("names a punycode host by its ASCII form, and matches it", () => {
      const lnurl = lnurlFor("https://bücher.example/lnurlp/x")
      expect(lnurlRecipientOf(lnurl, "")).toEqual({
        display: "xn--bcher-kva.example",
        servedBy: "xn--bcher-kva.example",
      })
      expect(lnurlRecipientOf(lnurl, "x@xn--bcher-kva.example").address).toBe(
        "x@xn--bcher-kva.example",
      )
    })

    it("falls back to the input when it names no host", () => {
      expect(lnurlRecipientOf("lnurl1notbech32", "knownperson@blink.sv")).toEqual({
        display: "lnurl1notbech32",
      })
    })
  })
})
