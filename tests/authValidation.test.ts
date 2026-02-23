import { describe, expect, it } from "vitest";
import {
  getPasswordChecks,
  getPasswordStrengthScore,
  isPasswordStrong,
  loginPayloadSchema,
  registerPayloadSchema,
} from "@/lib/authValidation";

describe("auth validation", () => {
  it("accepts valid login payload", () => {
    const parsed = loginPayloadSchema.safeParse({
      email: "Athlete@Example.com ",
      password: "pass123",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.email).toBe("athlete@example.com");
    }
  });

  it("enforces strong register password policy", () => {
    expect(isPasswordStrong("Weak1234")).toBe(false);
    expect(isPasswordStrong("VeryStrong#Pass2026")).toBe(true);
    expect(getPasswordStrengthScore("VeryStrong#Pass2026")).toBe(5);
  });

  it("exposes unmet password checks for UX feedback", () => {
    const checks = getPasswordChecks("abc");
    const unmet = checks.filter((check) => !check.ok).map((check) => check.label);
    expect(unmet.length).toBeGreaterThan(0);
  });

  it("rejects invalid registration payloads", () => {
    const parsed = registerPayloadSchema.safeParse({
      email: "bad-email",
      password: "short",
      name: "",
    });
    expect(parsed.success).toBe(false);
  });
});
