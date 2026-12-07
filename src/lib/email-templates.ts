export type StoreEmailSupport = {
  brandName: string;
  supportEmail: string;
  supportPhone: string;
  siteUrl: string;
};

export type EmailSendResult = {
  ok: boolean;
  providerId?: string;
  error?: string;
};

export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderBrandedLayout(opts: {
  preheader: string;
  eyebrow: string;
  heading: string;
  bodyHtml: string;
  support: StoreEmailSupport;
}): string {
  const supportParts = [
    opts.support.supportEmail ? `Email: ${esc(opts.support.supportEmail)}` : "",
    opts.support.supportPhone ? `Phone / WhatsApp: ${esc(opts.support.supportPhone)}` : "",
  ]
    .filter(Boolean)
    .join(" &nbsp;·&nbsp; ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FFF7EE;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#2E1818;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FFF7EE;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#FFFDF9;border:1px solid #EAD5C0;border-radius:16px;overflow:hidden;box-shadow:0 8px 28px rgba(107,23,36,0.08);">
          <!-- Top Brand Banner -->
          <tr>
            <td align="center" style="background:linear-gradient(135deg,#800020 0%,#5A0A1E 100%);padding:28px 24px 24px;border-bottom:3px solid #C49A52;">
              <div style="font-size:11px;letter-spacing:2.4px;text-transform:uppercase;color:#F5D79B;font-weight:700;margin-bottom:6px;">
                மகரந்தம் சில்க்ஸ் · HANDLOOM HERITAGE
              </div>
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:700;color:#FFFFFF;letter-spacing:0.4px;">
                ${esc(opts.support.brandName)}
              </div>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:32px 28px 24px;">
              <div style="font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:#9A6B2F;font-weight:700;margin-bottom:8px;">
                ${esc(opts.eyebrow)}
              </div>
              <h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:23px;line-height:1.3;color:#800020;">
                ${esc(opts.heading)}
              </h1>
              ${opts.bodyHtml}
            </td>
          </tr>

          <!-- Support Footer -->
          <tr>
            <td style="background-color:#FAF3EA;padding:20px 28px;border-top:1px solid #EAD5C0;">
              <div style="font-size:12px;font-weight:700;color:#800020;margin-bottom:4px;">
                Need Help? Customer Support
              </div>
              <div style="font-size:12px;line-height:1.6;color:#5C4642;">
                ${supportParts || "Visit our website for assistance."}
              </div>
              <div style="font-size:11px;color:#8A726D;margin-top:10px;">
                © ${new Date().getFullYear()} ${esc(opts.support.brandName)}. All rights reserved.
                &nbsp;·&nbsp;
                <a href="${esc(opts.support.siteUrl)}" style="color:#800020;text-decoration:underline;">Visit Store</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildCustomerWelcomeEmail(opts: {
  to: string;
  customerName: string;
  customerId: string;
  passwordSetupUrl?: string;
  support: StoreEmailSupport;
}): { subject: string; html: string; text: string } {
  const loginUrl = `${opts.support.siteUrl}/login`;
  const displayName = opts.customerName.trim() || "Valued Customer";
  const subject = "Welcome to Magarantham – Your Customer Account is Ready!";

  const setupSection = opts.passwordSetupUrl
    ? `
      <div style="margin:20px 0 18px;padding:16px 18px;background-color:#FFF7EB;border:1px solid #E5C896;border-radius:10px;">
        <div style="font-size:13px;font-weight:700;color:#7A4B10;margin-bottom:6px;">
          Step 1: Set Your Account Password
        </div>
        <div style="font-size:13px;line-height:1.55;color:#5C4642;margin-bottom:14px;">
          For your security, we never generate or send passwords in email. Use the secure one-time link below to choose your own password:
        </div>
        <a href="${esc(opts.passwordSetupUrl)}" style="display:inline-block;background-color:#800020;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:8px;">
          Set Password &amp; Activate →
        </a>
        <div style="font-size:11px;color:#8A726D;margin-top:10px;">
          This secure link expires automatically and can only be used once.
        </div>
      </div>
    `
    : "";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#2E1818;">
      Vanakkam <strong>${esc(displayName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:#473532;">
      Your customer account with <strong>${esc(opts.support.brandName)}</strong> has been created and is now ready. You can browse pure silk collections, save favourites, and track your orders online.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FFF9F2;border:1px solid #EAD5C0;border-radius:10px;margin:0 0 18px;">
      <tr>
        <td style="padding:16px 18px;">
          <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#9A6B2F;font-weight:700;margin-bottom:10px;">
            Your Account Details
          </div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13.5px;line-height:1.7;">
            <tr>
              <td style="color:#7A625E;width:140px;padding:3px 0;">Customer Name</td>
              <td style="color:#2E1818;font-weight:600;padding:3px 0;">${esc(displayName)}</td>
            </tr>
            <tr>
              <td style="color:#7A625E;padding:3px 0;">Customer ID</td>
              <td style="color:#800020;font-weight:700;font-family:Consolas,Monaco,monospace;padding:3px 0;">${esc(opts.customerId)}</td>
            </tr>
            <tr>
              <td style="color:#7A625E;padding:3px 0;">Registered Email</td>
              <td style="color:#2E1818;font-weight:600;padding:3px 0;">${esc(opts.to)}</td>
            </tr>
            <tr>
              <td style="color:#7A625E;padding:3px 0;">Account Status</td>
              <td style="color:#166534;font-weight:700;padding:3px 0;">Confirmed &amp; Ready</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    ${setupSection}

    <div style="margin:20px 0 8px;">
      <a href="${esc(loginUrl)}" style="display:inline-block;background-color:${opts.passwordSetupUrl ? "#FFFFFF" : "#800020"};color:${opts.passwordSetupUrl ? "#800020" : "#FFFFFF"};border:1.5px solid #800020;text-decoration:none;font-size:14px;font-weight:700;padding:12px 24px;border-radius:8px;">
        Login Now →
      </a>
    </div>
    <p style="margin:12px 0 0;font-size:12px;color:#7A625E;word-break:break-all;">
      Customer Login URL: <a href="${esc(loginUrl)}" style="color:#800020;">${esc(loginUrl)}</a>
    </p>
  `;

  const text = [
    `Vanakkam ${displayName},`,
    "",
    `Welcome to ${opts.support.brandName}! Your customer account is ready.`,
    "",
    `Customer Name: ${displayName}`,
    `Customer ID: ${opts.customerId}`,
    `Registered Email: ${opts.to}`,
    "Status: Confirmed & Ready",
    "",
    ...(opts.passwordSetupUrl
      ? [
          "Set your password securely using this one-time link:",
          opts.passwordSetupUrl,
          "",
        ]
      : []),
    `Login Now: ${loginUrl}`,
    "",
    `Customer Support: ${opts.support.supportEmail}${opts.support.supportPhone ? ` | ${opts.support.supportPhone}` : ""}`,
  ].join("\n");

  const html = renderBrandedLayout({
    preheader: `Welcome ${displayName}! Your Customer ID is ${opts.customerId}.`,
    eyebrow: "ACCOUNT CREATED",
    heading: "Welcome to Magarantham Silks",
    bodyHtml,
    support: opts.support,
  });

  return { subject, html, text };
}

export function buildPasswordResetEmail(opts: {
  to: string;
  customerName?: string;
  resetUrl: string;
  support: StoreEmailSupport;
}): { subject: string; html: string; text: string } {
  const displayName = opts.customerName?.trim() || "Customer";
  const subject = "Reset Your Magarantham Account Password";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#2E1818;">
      Vanakkam <strong>${esc(displayName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:#473532;">
      We received a request to reset the password for your <strong>${esc(opts.support.brandName)}</strong> account registered with <strong>${esc(opts.to)}</strong>.
    </p>

    <div style="margin:22px 0;">
      <a href="${esc(opts.resetUrl)}" style="display:inline-block;background-color:#800020;color:#FFFFFF;text-decoration:none;font-size:14.5px;font-weight:700;padding:13px 26px;border-radius:8px;">
        Reset Password →
      </a>
    </div>

    <div style="margin:0 0 16px;padding:14px 16px;background-color:#FFF7EB;border:1px solid #E5C896;border-radius:10px;font-size:13px;line-height:1.6;color:#5C4642;">
      <strong>Important:</strong> This password reset link is <strong>single-use</strong> and will <strong>expire in 1 hour</strong>. Once used or expired, you will need to request a new reset link.
    </div>

    <div style="padding:14px 16px;background-color:#FEF2F2;border:1px solid #FECACA;border-radius:10px;font-size:13px;line-height:1.6;color:#7F1D1D;">
      <strong>Didn&apos;t request this?</strong> If you did not ask to reset your password, please ignore this email. Your account remains secure and no changes have been made.
    </div>

    <p style="margin:16px 0 0;font-size:12px;color:#7A625E;word-break:break-all;">
      If the button above does not work, copy and paste this link into your browser:<br />
      <a href="${esc(opts.resetUrl)}" style="color:#800020;">${esc(opts.resetUrl)}</a>
    </p>
  `;

  const text = [
    `Vanakkam ${displayName},`,
    "",
    `We received a request to reset the password for your ${opts.support.brandName} account (${opts.to}).`,
    "",
    `Reset Password: ${opts.resetUrl}`,
    "",
    "This link is single-use and expires in 1 hour.",
    "If you did not request a password reset, you can safely ignore this email.",
    "",
    `Customer Support: ${opts.support.supportEmail}${opts.support.supportPhone ? ` | ${opts.support.supportPhone}` : ""}`,
  ].join("\n");

  const html = renderBrandedLayout({
    preheader: "Use this secure link to reset your Magarantham Silks account password.",
    eyebrow: "PASSWORD RECOVERY",
    heading: "Reset Your Account Password",
    bodyHtml,
    support: opts.support,
  });

  return { subject, html, text };
}

export function buildPasswordChangedEmail(opts: {
  to: string;
  customerName?: string;
  changedAt?: string;
  support: StoreEmailSupport;
}): { subject: string; html: string; text: string } {
  const displayName = opts.customerName?.trim() || "Customer";
  const loginUrl = `${opts.support.siteUrl}/login`;
  const changedAt =
    opts.changedAt ||
    new Date().toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });
  const subject = "Your Magarantham Account Password Was Updated";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#2E1818;">
      Vanakkam <strong>${esc(displayName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:#473532;">
      This is a confirmation that the password for your <strong>${esc(opts.support.brandName)}</strong> account (<strong>${esc(opts.to)}</strong>) was successfully changed on <strong>${esc(changedAt)} IST</strong>.
    </p>

    <div style="margin:18px 0 20px;">
      <a href="${esc(loginUrl)}" style="display:inline-block;background-color:#800020;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:12px 24px;border-radius:8px;">
        Login to Your Account →
      </a>
    </div>

    <div style="padding:14px 16px;background-color:#FEF2F2;border:1px solid #FECACA;border-radius:10px;font-size:13px;line-height:1.6;color:#7F1D1D;">
      <strong>Security Notice:</strong> If you did not make this change, please contact our support team immediately or reset your password right away.
    </div>
  `;

  const text = [
    `Vanakkam ${displayName},`,
    "",
    `Your ${opts.support.brandName} password for ${opts.to} was updated on ${changedAt} IST.`,
    "",
    `Login here: ${loginUrl}`,
    "",
    "If you did not make this change, please contact support immediately.",
    `Customer Support: ${opts.support.supportEmail}${opts.support.supportPhone ? ` | ${opts.support.supportPhone}` : ""}`,
  ].join("\n");

  const html = renderBrandedLayout({
    preheader: "Your Magarantham Silks account password has been updated.",
    eyebrow: "SECURITY CONFIRMATION",
    heading: "Password Updated Successfully",
    bodyHtml,
    support: opts.support,
  });

  return { subject, html, text };
}
