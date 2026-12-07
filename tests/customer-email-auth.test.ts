import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fallbackCustomerCode,
  generateOpaqueInitialPassword,
  sanitizeEmailError,
} from "../src/lib/customer-code-utils";
import {
  buildCustomerWelcomeEmail,
  buildPasswordChangedEmail,
  buildPasswordResetEmail,
  esc,
} from "../src/lib/email-templates";

const sampleSupport = {
  brandName: "Magarantham Silks",
  supportEmail: "support@magarantham.com",
  supportPhone: "+91 98765 43210",
  siteUrl: "https://magarantham.com",
};

test("fallbackCustomerCode generates deterministic CUS-XXXXXX IDs per user", () => {
  const c1 = fallbackCustomerCode("11111111-1111-4111-8111-111111111111");
  const c1Again = fallbackCustomerCode("11111111-1111-4111-8111-111111111111");
  const c2 = fallbackCustomerCode("22222222-2222-4222-8222-222222222222");

  assert.match(c1, /^CUS-[0-9A-F]{6}$/);
  assert.equal(c1, c1Again);
  assert.notEqual(c1, c2);
});

test("generateOpaqueInitialPassword produces unique high-entropy passwords", () => {
  const p1 = generateOpaqueInitialPassword();
  const p2 = generateOpaqueInitialPassword();

  assert.ok(p1.length >= 32);
  assert.notEqual(p1, p2);
});

test("sanitizeEmailError redacts API keys, service keys, and token hashes", () => {
  const raw =
    "Auth failed with key re_abc123XYZ and sb_secret_superSecret99 at /auth/callback?token_hash=secretToken123&type=recovery";
  const cleaned = sanitizeEmailError(raw);

  assert.ok(!cleaned.includes("re_abc123XYZ"));
  assert.ok(!cleaned.includes("sb_secret_superSecret99"));
  assert.ok(!cleaned.includes("secretToken123"));
  assert.ok(cleaned.includes("[redacted]"));
  assert.ok(cleaned.includes("token_hash=[redacted]"));
  assert.equal(sanitizeEmailError("   "), "");
});

test("welcome email includes required details, escapes HTML, and never embeds passwords", () => {
  const msg = buildCustomerWelcomeEmail({
    to: "priya@example.com",
    customerName: 'Priya <script>alert("xss")</script>',
    customerId: "CUS-000105",
    passwordSetupUrl:
      "https://magarantham.com/auth/callback?token_hash=tok123&type=recovery&next=%2Freset-password",
    support: sampleSupport,
  });

  assert.equal(msg.subject, "Welcome to Magarantham – Your Customer Account is Ready!");
  assert.ok(msg.html.includes("Magarantham Silks"));
  assert.ok(msg.html.includes("CUS-000105"));
  assert.ok(msg.html.includes("priya@example.com"));
  assert.ok(msg.html.includes("https://magarantham.com/login"));
  assert.ok(msg.html.includes("Set Password &amp; Activate"));
  assert.ok(msg.html.includes("support@magarantham.com"));
  assert.ok(!msg.html.includes("<script>"));
  assert.ok(msg.html.includes(esc('<script>alert("xss")</script>')));
  assert.ok(msg.text.includes("CUS-000105"));
  assert.ok(msg.text.includes("https://magarantham.com/login"));
});

test("password reset email includes CTA, expiry warning, and security notice", () => {
  const msg = buildPasswordResetEmail({
    to: "kavitha@example.com",
    customerName: "Kavitha",
    resetUrl: "https://magarantham.com/auth/callback?token_hash=abc&type=recovery&next=%2Freset-password",
    support: sampleSupport,
  });

  assert.equal(msg.subject, "Reset Your Magarantham Account Password");
  assert.ok(msg.html.includes("Reset Password →"));
  assert.ok(msg.html.includes("single-use"));
  assert.ok(msg.html.includes("expire in 1 hour"));
  assert.ok(msg.html.includes("If you did not ask to reset your password"));
  assert.ok(msg.text.includes("expires in 1 hour"));
});

test("password changed confirmation email includes timestamp, login CTA, and security warning", () => {
  const msg = buildPasswordChangedEmail({
    to: "kavitha@example.com",
    customerName: "Kavitha",
    changedAt: "07 Dec 2026, 11:30 am",
    support: sampleSupport,
  });

  assert.equal(msg.subject, "Your Magarantham Account Password Was Updated");
  assert.ok(msg.html.includes("07 Dec 2026, 11:30 am IST"));
  assert.ok(msg.html.includes("https://magarantham.com/login"));
  assert.ok(msg.html.includes("If you did not make this change"));
  assert.ok(msg.text.includes("07 Dec 2026, 11:30 am IST"));
});
