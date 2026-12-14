import nodemailer from 'nodemailer';

export interface AuthEmail {
  to: string;
  subject: string;
  text: string;
}

export type AuthEmailSender = (email: AuthEmail) => Promise<void>;

export async function sendAuthEmail(email: AuthEmail) {
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;

  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_HOST, SMTP_PORT, and EMAIL_FROM must be configured for email delivery.');
  }
  if (Boolean(user) !== Boolean(password)) {
    throw new Error('SMTP_USER and SMTP_PASSWORD must either both be set or both be empty.');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true' || (!process.env.SMTP_SECURE && port === 465),
    auth: user && password ? { user, pass: password } : undefined
  });
  await transporter.sendMail({ from, to: email.to, subject: email.subject, text: email.text });
}
