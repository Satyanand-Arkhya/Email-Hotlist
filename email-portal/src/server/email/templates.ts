import type { OutgoingEmail } from "./sender";

/**
 * System emails (sign-in code, reset link, login details). Plain text plus simple HTML.
 * Every value placed into HTML is escaped.
 */
const PRODUCT = "Arkhya Tech Email Portal";

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

function wrap(paragraphs: string[]): string {
  return (
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#15171c">` +
    paragraphs.map((p) => `<p>${p}</p>`).join("") +
    `<p style="color:#5a6170;font-size:13px">${PRODUCT}</p></div>`
  );
}

export function signInCodeEmail(to: string, name: string, code: string, minutes: number): OutgoingEmail {
  return {
    to,
    subject: `Your sign-in code: ${code}`,
    text:
      `Hi ${name},\n\nYour sign-in code for the ${PRODUCT} is: ${code}\n\n` +
      `It works once and expires in ${minutes} minutes. If you didn't try to sign in, you can ignore this email ` +
      `— nobody can sign in without the code.\n`,
    html: wrap([
      `Hi ${escapeHtml(name)},`,
      `Your sign-in code for the ${PRODUCT} is:`,
      `<strong style="font-size:26px;letter-spacing:4px">${escapeHtml(code)}</strong>`,
      `It works once and expires in ${minutes} minutes. If you didn't try to sign in, you can ignore this email — nobody can sign in without the code.`,
    ]),
  };
}

export function passwordResetEmail(to: string, name: string, link: string, minutes: number): OutgoingEmail {
  return {
    to,
    subject: `Reset your ${PRODUCT} password`,
    text:
      `Hi ${name},\n\nTo set a new password, open this link:\n${link}\n\n` +
      `The link works once and expires in ${minutes} minutes. If you didn't ask for this, ignore this email; your password stays the same.\n`,
    html: wrap([
      `Hi ${escapeHtml(name)},`,
      `To set a new password, <a href="${escapeHtml(link)}">open this link</a>.`,
      `The link works once and expires in ${minutes} minutes. If you didn't ask for this, ignore this email; your password stays the same.`,
    ]),
  };
}

export function loginDetailsEmail(to: string, name: string, password: string, appUrl: string): OutgoingEmail {
  return {
    to,
    subject: `Your ${PRODUCT} account`,
    text:
      `Hi ${name},\n\nAn account has been created for you on the ${PRODUCT}.\n\n` +
      `Sign in at: ${appUrl}\nEmail: ${to}\nPassword: ${password}\n\n` +
      `Each time you sign in we also email you a 6-digit code. You can change your password anytime with "Forgot password".\n`,
    html: wrap([
      `Hi ${escapeHtml(name)},`,
      `An account has been created for you on the ${PRODUCT}.`,
      `Sign in at: <a href="${escapeHtml(appUrl)}">${escapeHtml(appUrl)}</a><br>Email: ${escapeHtml(to)}<br>Password: <strong>${escapeHtml(password)}</strong>`,
      `Each time you sign in we also email you a 6-digit code. You can change your password anytime with "Forgot password".`,
    ]),
  };
}
