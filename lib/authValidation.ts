import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().email().max(254);

const passwordSchema = z.string().min(12).max(128);

export const loginPayloadSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const registerPayloadSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1).max(80).optional(),
});

export type LoginPayload = z.infer<typeof loginPayloadSchema>;
export type RegisterPayload = z.infer<typeof registerPayloadSchema>;

const SPECIAL_CHARS = /[!@#$%^&*()_\-+=[\]{};:'",.<>/?\\|`~]/;
const UPPERCASE = /[A-Z]/;
const LOWERCASE = /[a-z]/;
const NUMBER = /[0-9]/;

export type PasswordCheck = {
  label: string;
  ok: boolean;
};

export function getPasswordChecks(password: string): PasswordCheck[] {
  return [
    {
      label: "At least 12 characters",
      ok: password.length >= 12,
    },
    {
      label: "Contains uppercase letter",
      ok: UPPERCASE.test(password),
    },
    {
      label: "Contains lowercase letter",
      ok: LOWERCASE.test(password),
    },
    {
      label: "Contains a number",
      ok: NUMBER.test(password),
    },
    {
      label: "Contains a special character",
      ok: SPECIAL_CHARS.test(password),
    },
  ];
}

export function isPasswordStrong(password: string) {
  const checks = getPasswordChecks(password);
  return checks.every((check) => check.ok);
}

export function getPasswordStrengthScore(password: string) {
  return getPasswordChecks(password).filter((check) => check.ok).length;
}
