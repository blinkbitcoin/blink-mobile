import { it } from '@jest/globals';

import {
  decodeFields,
  lastField,
  ProtoWriter,
  utf8Decode,
  WireType,
} from '@app/self-custodial/recovery-bundle/protocol/wire';

describe('protobuf wire codec', () => {
  it('roundtrips varint fields including multi-byte values', () => {
    const encoded = new ProtoWriter()
      .varint(1, 1)
      .varint(2, 300)
      .varint(3, 0x7fffffffffffffffn)
      .finish();

    const fields = decodeFields(encoded);
    expect(lastField(fields, 1)?.varint).toBe(1n);
    expect(lastField(fields, 2)?.varint).toBe(300n);
    expect(lastField(fields, 3)?.varint).toBe(0x7fffffffffffffffn);
  });

  it('omits zero varints and empty bytes, matching proto3 default elision', () => {
    const encoded = new ProtoWriter()
      .varint(1, 0)
      .bytes(2, new Uint8Array(0))
      .bool(3, false)
      .finish();
    expect(encoded).toHaveLength(0);
  });

  it("encodes negative int64 as 10-byte two's-complement varint", () => {
    const encoded = new ProtoWriter().varint(1, -1n).finish();
    // tag byte + 10 varint bytes
    expect(encoded).toHaveLength(11);
    const fields = decodeFields(encoded);
    expect(BigInt.asIntN(64, lastField(fields, 1)?.varint ?? 0n)).toBe(-1n);
  });

  it('roundtrips strings and nested messages', () => {
    const inner = new ProtoWriter().string(1, 'node-id').varint(2, 42).finish();
    const outer = new ProtoWriter().bytes(1, inner).string(2, 'outer ✓').finish();

    const fields = decodeFields(outer);
    const innerFields = decodeFields(lastField(fields, 1)?.bytes ?? new Uint8Array(0));
    expect(utf8Decode(lastField(innerFields, 1)?.bytes ?? new Uint8Array(0))).toBe('node-id');
    expect(lastField(innerFields, 2)?.varint).toBe(42n);
    expect(utf8Decode(lastField(fields, 2)?.bytes ?? new Uint8Array(0))).toBe('outer ✓');
  });

  it('preserves raw bytes for length-delimited fields', () => {
    const payload = Uint8Array.from([0xde, 0xad, 0xbe, 0xef]);
    const encoded = new ProtoWriter().bytes(5, payload).finish();
    const field = lastField(decodeFields(encoded), 5);
    expect(field?.wireType).toBe(WireType.LengthDelimited);
    expect(Buffer.from(field?.bytes ?? []).toString('hex')).toBe('deadbeef');
  });

  it('skips fixed32/fixed64 fields without corrupting subsequent fields', () => {
    // Craft: field 1 fixed64 (tag 0x09), field 2 fixed32 (tag 0x15), field 3 varint (tag 0x18)
    const raw = Uint8Array.from([0x09, 1, 2, 3, 4, 5, 6, 7, 8, 0x15, 1, 2, 3, 4, 0x18, 7]);
    const fields = decodeFields(raw);
    expect(lastField(fields, 1)).toMatchObject({ wireType: WireType.Fixed64 });
    expect(lastField(fields, 1)?.bytes).toHaveLength(8);
    expect(lastField(fields, 2)).toMatchObject({ wireType: WireType.Fixed32 });
    expect(lastField(fields, 2)?.bytes).toHaveLength(4);
    expect(lastField(fields, 3)?.varint).toBe(7n);
  });

  it('throws on truncated input', () => {
    const encoded = new ProtoWriter().bytes(1, Uint8Array.from([1, 2, 3])).finish();
    expect(() => decodeFields(encoded.subarray(0, encoded.length - 1))).toThrow(/truncated/);
  });

  it.each([
    { kind: 'varint', bytes: [0x08, 0x80], error: /truncated varint/ },
    { kind: 'fixed64', bytes: [0x09, 1, 2, 3], error: /truncated fixed64/ },
    { kind: 'fixed32', bytes: [0x0d, 1, 2], error: /truncated fixed32/ },
  ])('throws on a truncated $kind value', ({ bytes, error }) => {
    expect(() => decodeFields(Uint8Array.from(bytes))).toThrow(error);
  });

  it('throws on field number zero', () => {
    expect(() => decodeFields(Uint8Array.from([0x00, 0x01]))).toThrow(/invalid field number 0/);
  });

  it.each([3, 4, 6, 7])('throws on unsupported wire type %i', (wireType) => {
    const fieldOneTag = 0x08 + wireType;
    expect(() => decodeFields(Uint8Array.from([fieldOneTag, 0x00]))).toThrow(
      `unsupported wire type ${wireType}`,
    );
  });

  it('throws on a varint longer than 10 bytes', () => {
    // Tag for field 1 varint, then 11 continuation bytes.
    const raw = Uint8Array.from([0x08, ...Array(10).fill(0xff), 0x01]);
    expect(() => decodeFields(raw)).toThrow(/varint too long/);
  });

  it('masks a 10-byte varint with overflow bits to 64 bits', () => {
    // Nine 0xff continuation bytes set bits 0-62; a final 0x7f at shift 63
    // carries bits 63-69. Canonical parsers keep only the low 64 bits, so the
    // decoded value must be 2^64 - 1, not a 70-bit number.
    const raw = Uint8Array.from([0x08, ...Array(9).fill(0xff), 0x7f]);
    const value = lastField(decodeFields(raw), 1)?.varint;
    expect(value).toBe(0xffffffffffffffffn);
    expect(BigInt.asIntN(64, value ?? 0n)).toBe(-1n);
  });

  it('takes the last occurrence of a repeated scalar field (proto3 last-wins)', () => {
    const encoded = new ProtoWriter().varint(1, 7).varint(1, 9).finish();
    expect(lastField(decodeFields(encoded), 1)?.varint).toBe(9n);
  });
});
