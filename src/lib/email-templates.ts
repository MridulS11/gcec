export type EmailPortalType = "STUDENT" | "INSTITUTE" | "A2A";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getPortalLabel(portal?: EmailPortalType): string {
  switch (portal) {
    case "STUDENT":
      return "Student End";
    case "INSTITUTE":
      return "Institute End";
    case "A2A":
      return "Admin End";
    default:
      return "Official Portal";
  }
}

function formatUtcTimestamp(date: Date): string {
  const iso = date.toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  return `${iso.slice(0, 10)} at ${iso.slice(11, 16)} UTC`;
}

function resolveGreeting(recipientName: string | undefined, recipientEmail: string): string {
  const cleaned = recipientName?.trim();
  if (!cleaned) return "Hello,";
  const emailPrefix = recipientEmail.split("@")[0]?.trim().toLowerCase();
  if (cleaned.toLowerCase() === recipientEmail.trim().toLowerCase()) {
    return "Hello,";
  }
  if (emailPrefix && cleaned.toLowerCase() === emailPrefix) {
    return "Hello,";
  }
  return `Dear ${cleaned},`;
}

export interface BuiltEmailContent {
  subject: string;
  htmlContent: string;
  textContent: string;
}

export function buildOtpEmailContent(params: {
  otp: string;
  purpose: "LOGIN" | "SIGNUP" | "RESET_PASSWORD" | string;
  portal?: EmailPortalType;
  recipientName?: string;
  recipientEmail: string;
}): BuiltEmailContent {
  const portalLabel = getPortalLabel(params.portal);
  const greeting = resolveGreeting(params.recipientName, params.recipientEmail);
  const issuedAt = formatUtcTimestamp(new Date());

  let eyebrow = "SIGN-IN VERIFICATION";
  let heading = "Verify your portal sign-in";
  let requestType = "Sign-In Verification";
  let intro = `We received a request to sign in to your GCEC A2A Scholarship Portal account (${portalLabel}). Enter the one-time verification code below to continue.`;
  let subject = `[GCEC A2A Portal] Your Verification Code — ${params.otp}`;
  let securityTip =
    "If you did not attempt to sign in, you can safely ignore this email. Your account remains protected, though we recommend reviewing your password and enabling an authenticator app.";

  if (params.purpose === "SIGNUP") {
    eyebrow = "ACCOUNT REGISTRATION";
    heading = "Verify your email address";
    requestType = "New Account Registration";
    intro = `Thank you for registering with the GCEC A2A Scholarship Portal (${portalLabel}). Please confirm your email address using the one-time verification code below to complete your account setup.`;
    subject = `[GCEC A2A Portal] Verify Your Email — ${params.otp}`;
    securityTip =
      "If you did not initiate this registration, no account has been activated. You may safely disregard this message.";
  } else if (params.purpose === "RESET_PASSWORD") {
    eyebrow = "PASSWORD RECOVERY";
    heading = "Reset your account password";
    requestType = "Password Reset Request";
    intro = `We received a request to reset the password for your GCEC A2A Scholarship Portal account (${portalLabel}). Enter the one-time verification code below to verify your identity and set a new password.`;
    subject = `[GCEC A2A Portal] Password Reset Code — ${params.otp}`;
    securityTip =
      "If you did not request a password reset, please ignore this email—your current password will remain unchanged. For added protection, keep your authenticator app enabled.";
  }

  const safeOtp = escapeHtml(params.otp);
  const safeGreeting = escapeHtml(greeting);
  const safePortalLabel = escapeHtml(portalLabel);
  const safeEmail = escapeHtml(params.recipientEmail);
  const safeEyebrow = escapeHtml(eyebrow);
  const safeHeading = escapeHtml(heading);
  const safeIntro = escapeHtml(intro);
  const safeRequestType = escapeHtml(requestType);
  const safeIssuedAt = escapeHtml(issuedAt);
  const safeSecurityTip = escapeHtml(securityTip);
  const preheader = `Your one-time GCEC A2A Portal verification code is ${safeOtp}. Valid for 5 minutes.`;

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#1e293b;-webkit-font-smoothing:antialiased;">
  <span style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;color:transparent;visibility:hidden;mso-hide:all;">
    ${preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </span>

  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f1f5f9;padding:32px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(11,31,58,0.06);">
          <!-- Gold Accent Bar -->
          <tr>
            <td style="height:4px;background-color:#f59e0b;font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Corporate Navy Header -->
          <tr>
            <td style="background-color:#0b1f3a;padding:24px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td valign="middle" style="padding-right:12px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="border:1.5px solid #f59e0b;border-radius:6px;padding:6px 10px;background-color:#122b4d;">
                          <span style="font-size:13px;font-weight:800;letter-spacing:1.8px;color:#fbbf24;line-height:1;display:block;">GCEC</span>
                        </td>
                        <td style="padding-left:12px;vertical-align:middle;">
                          <div style="font-size:15px;font-weight:700;color:#ffffff;line-height:1.25;">A2A Scholarship Portal</div>
                          <div style="font-size:11px;color:#cbd5e1;line-height:1.35;margin-top:2px;">Global Cultural &amp; Educational Council</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle" style="white-space:nowrap;">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#163156;border:1px solid #2b4c7e;font-size:10px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:#fde68a;">
                      ${safePortalLabel}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 8px 0;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#b45309;">
                ${safeEyebrow}
              </p>
              <h1 style="margin:0 0 18px 0;font-size:22px;font-weight:700;color:#0b1f3a;line-height:1.3;">
                ${safeHeading}
              </h1>

              <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
                ${safeGreeting}
              </p>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.65;color:#475569;">
                ${safeIntro}
              </p>

              <!-- OTP Panel -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;margin:0 0 24px 0;">
                <tr>
                  <td align="center" style="padding:24px 20px;">
                    <div style="font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#64748b;margin-bottom:10px;">
                      One-Time Verification Code
                    </div>
                    <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,Courier,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#0b1f3a;line-height:1.15;padding-left:10px;user-select:all;-webkit-user-select:all;">
                      ${safeOtp}
                    </div>
                    <div style="font-size:12px;color:#64748b;margin-top:12px;">
                      Valid for <strong style="color:#0b1f3a;">5 minutes</strong> &middot; Single-use security code
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Details Table -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin:0 0 24px 0;">
                <tr>
                  <td style="padding:14px 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:12px;line-height:1.6;">
                      <tr>
                        <td style="color:#64748b;padding:3px 0;width:36%;">Portal</td>
                        <td align="right" style="color:#0f172a;font-weight:600;padding:3px 0;">${safePortalLabel}</td>
                      </tr>
                      <tr>
                        <td style="color:#64748b;padding:3px 0;border-top:1px solid #e2e8f0;">Account Email</td>
                        <td align="right" style="color:#0f172a;font-weight:600;padding:3px 0;border-top:1px solid #e2e8f0;">${safeEmail}</td>
                      </tr>
                      <tr>
                        <td style="color:#64748b;padding:3px 0;border-top:1px solid #e2e8f0;">Request Type</td>
                        <td align="right" style="color:#0f172a;font-weight:600;padding:3px 0;border-top:1px solid #e2e8f0;">${safeRequestType}</td>
                      </tr>
                      <tr>
                        <td style="color:#64748b;padding:3px 0;border-top:1px solid #e2e8f0;">Issued At</td>
                        <td align="right" style="color:#0f172a;font-weight:600;padding:3px 0;border-top:1px solid #e2e8f0;">${safeIssuedAt}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Security Notice -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#fffbeb;border-left:3px solid #d97706;border-radius:0 6px 6px 0;">
                <tr>
                  <td style="padding:12px 16px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#92400e;margin-bottom:4px;">
                      Security Notice
                    </div>
                    <p style="margin:0;font-size:12px;line-height:1.55;color:#78350f;">
                      Never share this code with anyone. GCEC officials will never ask for your verification code by phone or email. ${safeSecurityTip}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Corporate Footer -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px;text-align:center;">
              <p style="margin:0 0 6px 0;font-size:12px;font-weight:600;color:#334155;">
                Global Cultural &amp; Educational Council (GCEC) &middot; A2A Scholarship Program
              </p>
              <p style="margin:0 0 6px 0;font-size:11px;color:#64748b;line-height:1.5;">
                This is an automated security notification. Please do not reply directly to this email.
              </p>
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                &copy; 2026 Global Cultural &amp; Educational Council. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textContent = [
    "GCEC — A2A Scholarship Portal",
    `Global Cultural & Educational Council (${portalLabel})`,
    "--------------------------------------------------",
    "",
    `${eyebrow}: ${heading}`,
    "",
    greeting,
    "",
    intro,
    "",
    `ONE-TIME VERIFICATION CODE: ${params.otp}`,
    "Valid for 5 minutes. Single-use security code.",
    "",
    "Verification Details:",
    `- Portal: ${portalLabel}`,
    `- Account Email: ${params.recipientEmail}`,
    `- Request Type: ${requestType}`,
    `- Issued At: ${issuedAt}`,
    "",
    `Security Notice: Never share this code with anyone. GCEC officials will never ask for your verification code by phone or email. ${securityTip}`,
    "",
    "--------------------------------------------------",
    "This is an automated security notification. Please do not reply to this email.",
    "© 2026 Global Cultural & Educational Council. All rights reserved.",
  ].join("\n");

  return { subject, htmlContent, textContent };
}

export function buildMfaChangeEmailContent(params: {
  action: "ENROLLED" | "REPLACED" | "DISCONNECTED";
  portal?: EmailPortalType;
  recipientName?: string;
  recipientEmail: string;
  sessionsRevoked?: boolean;
}): BuiltEmailContent {
  const portalLabel = getPortalLabel(params.portal);
  const greeting = resolveGreeting(params.recipientName, params.recipientEmail);
  const occurredAt = formatUtcTimestamp(new Date());

  const eyebrow = "SECURITY ALERT";
  let heading = "Authenticator app updated";
  let subject = "[GCEC A2A Portal] Security Alert: Authenticator App Updated";
  let summary =
    "The two-factor authentication (TOTP) settings on your account were changed.";

  if (params.action === "ENROLLED") {
    heading = "Authenticator app connected";
    subject = "[GCEC A2A Portal] Authenticator App Connected";
    summary = `An authenticator app has been connected to your GCEC A2A Scholarship Portal account (${portalLabel}).`;
  } else if (params.action === "REPLACED") {
    heading = "Authenticator app replaced";
    subject = "[GCEC A2A Portal] Security Alert: Authenticator App Replaced";
    summary = `The authenticator app linked to your GCEC A2A Scholarship Portal account (${portalLabel}) has been replaced with a new device.`;
  } else {
    heading = "Authenticator app disconnected";
    subject = "[GCEC A2A Portal] Security Alert: Authenticator App Disconnected";
    summary = `The authenticator app linked to your GCEC A2A Scholarship Portal account (${portalLabel}) has been disconnected.`;
  }

  const sessionNote = params.sessionsRevoked
    ? "For your protection, all other active sessions for this account have been signed out."
    : "";

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 12px rgba(11,31,58,0.06);">
          <tr>
            <td style="background-color:#0B1F3A;padding:24px 32px;border-bottom:3px solid #d97706;">
              <p style="margin:0;font-size:18px;font-weight:700;letter-spacing:0.06em;color:#ffffff;">GCEC</p>
              <p style="margin:4px 0 0;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#fcd34d;">${escapeHtml(eyebrow)} · ${escapeHtml(portalLabel)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0B1F3A;">${escapeHtml(heading)}</h1>
              <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(greeting)}</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(summary)}</p>
              ${sessionNote ? `<p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:#0f172a;background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;">${escapeHtml(sessionNote)}</p>` : ""}
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin-bottom:20px;">
                <tr>
                  <td style="font-size:12px;color:#64748b;padding:3px 0;">Portal</td>
                  <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:3px 0;">${escapeHtml(portalLabel)}</td>
                </tr>
                <tr>
                  <td style="font-size:12px;color:#64748b;padding:3px 0;">Account Email</td>
                  <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:3px 0;">${escapeHtml(params.recipientEmail)}</td>
                </tr>
                <tr>
                  <td style="font-size:12px;color:#64748b;padding:3px 0;">Time</td>
                  <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:3px 0;">${escapeHtml(occurredAt)}</td>
                </tr>
              </table>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#b91c1c;background-color:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 14px;">
                If you did not make this change, reset your password immediately and contact your GCEC portal administrator.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 32px;text-align:center;">
              <p style="margin:0 0 4px;font-size:11px;color:#64748b;">This is an automated security notification. Please do not reply directly to this email.</p>
              <p style="margin:0;font-size:11px;color:#94a3b8;">&copy; 2026 Global Cultural &amp; Educational Council. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textContent = [
    "GCEC — A2A Scholarship Portal",
    `Security Alert (${portalLabel})`,
    "--------------------------------------------------",
    "",
    heading,
    "",
    greeting,
    "",
    summary,
    ...(sessionNote ? ["", sessionNote] : []),
    "",
    `- Portal: ${portalLabel}`,
    `- Account Email: ${params.recipientEmail}`,
    `- Time: ${occurredAt}`,
    "",
    "If you did not make this change, reset your password immediately and contact your GCEC portal administrator.",
  ].join("\n");

  return { subject, htmlContent, textContent };
}

export function buildLoginAlertEmailContent(params: {
  portal?: EmailPortalType;
  recipientName?: string;
  recipientEmail: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): BuiltEmailContent {
  const portalLabel = getPortalLabel(params.portal);
  const greeting = resolveGreeting(params.recipientName, params.recipientEmail);
  const occurredAt = formatUtcTimestamp(new Date());
  const ip = params.ipAddress?.trim() || "Unknown IP";
  const ua = params.userAgent?.trim() || "Unknown device";
  const subject = `[GCEC A2A Portal] New Sign-In Detected (${portalLabel})`;

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background-color:#0B1F3A;padding:24px 32px;border-bottom:3px solid #d97706;">
              <p style="margin:0;font-size:18px;font-weight:700;letter-spacing:0.06em;color:#ffffff;">GCEC</p>
              <p style="margin:4px 0 0;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#fcd34d;">SECURITY ALERT · ${escapeHtml(portalLabel)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0B1F3A;">New sign-in from an unrecognized device</h1>
              <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(greeting)}</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">We noticed a sign-in to your GCEC A2A Scholarship Portal account (${escapeHtml(portalLabel)}) from a new IP address or device.</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;margin-bottom:20px;">
                <tr>
                  <td style="font-size:12px;color:#64748b;padding:3px 0;">Account Email</td>
                  <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:3px 0;">${escapeHtml(params.recipientEmail)}</td>
                </tr>
                <tr>
                  <td style="font-size:12px;color:#64748b;padding:3px 0;">IP Address</td>
                  <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:3px 0;">${escapeHtml(ip)}</td>
                </tr>
                <tr>
                  <td style="font-size:12px;color:#64748b;padding:3px 0;">Device / Browser</td>
                  <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:3px 0;">${escapeHtml(ua.slice(0, 120))}</td>
                </tr>
                <tr>
                  <td style="font-size:12px;color:#64748b;padding:3px 0;">Time</td>
                  <td style="font-size:12px;font-weight:600;color:#0f172a;text-align:right;padding:3px 0;">${escapeHtml(occurredAt)}</td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">If this was you, no action is needed. If not, open <strong>Profile → Active Sessions</strong> to sign out unrecognized devices and reset your password immediately.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textContent = [
    "New sign-in from an unrecognized device",
    "",
    greeting,
    "",
    `We noticed a sign-in to your GCEC A2A Scholarship Portal account (${portalLabel}) from a new IP address or device.`,
    "",
    `- Account Email: ${params.recipientEmail}`,
    `- IP Address: ${ip}`,
    `- Device / Browser: ${ua.slice(0, 120)}`,
    `- Time: ${occurredAt}`,
    "",
    "If this was not you, revoke unrecognized sessions from Profile -> Active Sessions and reset your password immediately.",
  ].join("\n");

  return { subject, htmlContent, textContent };
}

export function buildCompleteRegistrationReminderEmailContent(params: {
  recipientName: string;
  recipientEmail: string;
  portalUrl: string;
}): BuiltEmailContent {
  const safeBaseUrl = params.portalUrl.replace(/\/+$/, "");
  const loginUrl = `${safeBaseUrl}/login`;
  const greeting = params.recipientName.trim()
    ? `Hello ${params.recipientName.trim()},`
    : "Hello,";

  const subject = "Action Required: Complete Your GCEC A2A Scholarship Registration";

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f6f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background-color:#0B1F3A;padding:24px 32px;border-bottom:3px solid #d97706;">
              <p style="margin:0;font-size:18px;font-weight:700;letter-spacing:0.06em;color:#ffffff;">GCEC</p>
              <p style="margin:4px 0 0;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#fcd34d;">A2A SCHOLARSHIP PORTAL · REGISTRATION REMINDER</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0B1F3A;">Complete your scholarship registration</h1>
              <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(greeting)}</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">Thank you for creating an account on the <strong>GCEC · A2A Scholarship Portal</strong>. We noticed that you have not yet completed and submitted your student application form.</p>
              <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#334155;">Please sign in using <strong>${escapeHtml(params.recipientEmail)}</strong> to finish filling in your personal details, academic records, and transcripts so our team can review your application.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;">
                <tr>
                  <td style="border-radius:8px;background-color:#0B1F3A;">
                    <a href="${escapeHtml(loginUrl)}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">Sign In &amp; Complete Registration</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">If the button above does not work, open this link in your browser:<br /><a href="${escapeHtml(loginUrl)}" style="color:#0B1F3A;">${escapeHtml(loginUrl)}</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textContent = [
    subject,
    "",
    greeting,
    "",
    "Thank you for creating an account on the GCEC · A2A Scholarship Portal.",
    "We noticed that you have not yet completed and submitted your student application form.",
    "",
    `Please sign in with ${params.recipientEmail} to complete and submit your registration:`,
    loginUrl,
  ].join("\n");

  return { subject, htmlContent, textContent };
}
