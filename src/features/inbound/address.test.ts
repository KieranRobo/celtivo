import { describe, expect, it } from "vitest";

import { inboundAddress, inboundToken, tokenFromAddress } from "./address";

describe("inboundAddress", () => {
  it("puts the trip's name before its token", () => {
    expect(inboundAddress("Ski Trip 2027", "7hd2kq9x")).toBe(
      "ski-trip-2027-7hd2kq9x@celtivo.space",
    );
  });

  it("adds the traveller's name, unless nothing of it can be written in an address", () => {
    expect(inboundAddress("Ski Trip 2027", "7hd2kq9x", "Zoë B")).toBe(
      "ski-trip-2027-zoe-b-7hd2kq9x@celtivo.space",
    );
    expect(inboundAddress("Ski Trip 2027", "7hd2kq9x", "Олег")).toBe(
      "ski-trip-2027-7hd2kq9x@celtivo.space",
    );
  });

  it("stays within the 64 characters mail servers allow before the @", () => {
    const address = inboundAddress("a b ".repeat(20), "7hd2kq9x", "Maximiliana ".repeat(3));
    expect(address.split("@")[0].length).toBeLessThanOrEqual(64);
    expect(address).not.toContain("--");
    expect(tokenFromAddress(address)).toBe("7hd2kq9x");
  });

  it("round-trips through tokenFromAddress", () => {
    const token = inboundToken();
    expect(tokenFromAddress(inboundAddress("Lisbon", token))).toBe(token);
  });
});

describe("tokenFromAddress", () => {
  it("reads the token after the last hyphen, ignoring the name", () => {
    expect(tokenFromAddress("ski-trip-2027-7hd2kq9x@celtivo.space")).toBe("7hd2kq9x");
    expect(tokenFromAddress("renamed-trip-7hd2kq9x@celtivo.space")).toBe("7hd2kq9x");
    expect(tokenFromAddress("7hd2kq9x@celtivo.space")).toBe("7hd2kq9x");
  });

  it("ignores case and surrounding space", () => {
    expect(tokenFromAddress("  Ski-Trip-7HD2KQ9X@Celtivo.Space ")).toBe("7hd2kq9x");
  });

  it("rejects other domains and malformed tokens", () => {
    expect(tokenFromAddress("ski-trip-7hd2kq9x@celtivo.com")).toBeNull();
    expect(tokenFromAddress("ski-trip-7hd2@celtivo.space")).toBeNull();
    expect(tokenFromAddress("ski-trip-7hd2kq9x!@celtivo.space")).toBeNull();
    expect(tokenFromAddress("not-an-address")).toBeNull();
    expect(tokenFromAddress("a@b@celtivo.space")).toBeNull();
  });
});
