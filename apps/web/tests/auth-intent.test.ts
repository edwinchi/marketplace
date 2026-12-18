import { describe, expect, it } from "vitest";
import { parseAuthIntent, signInHref } from "@/lib/auth-intent";

describe("auth intent", () => {
  it("builds a sign-in link with the reason and the way back", () => {
    expect(signInHref("save", "/listings/chair-123?x=1")).toBe("/login?why=save&next=%2Flistings%2Fchair-123%3Fx%3D1");
    expect(signInHref("message")).toBe("/login?why=message");
  });
  it("accepts only known reasons", () => {
    expect(parseAuthIntent("offer")).toBe("offer");
    expect(parseAuthIntent("hack")).toBeNull();
    expect(parseAuthIntent(undefined)).toBeNull();
  });
});
