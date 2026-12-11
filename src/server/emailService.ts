import nodemailer from 'nodemailer';
import { Resend } from 'resend';

export class EmailProviderNotConfiguredError extends Error {
  constructor() {
    super(
      'Email delivery provider is not configured. Add RESEND_API_KEY (or SMTP_HOST, SMTP_USER, and SMTP_PASS) in Settings -> Secrets to send OTP verification emails.'
    );
    this.name = 'EmailProviderNotConfiguredError';
  }
}

export class ResendDeliveryError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 422) {
    super(message);
    this.name = 'ResendDeliveryError';
    this.statusCode = statusCode;
  }
}

function getResendApiKey(): string | null {
  const key = process.env.RESEND_API_KEY?.trim();
  return key ? key : null;
}

export function getEmailProviderStatus(): {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
} {
  if (getResendApiKey()) {
    return { configured: true, provider: 'resend' };
  }
  if (process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
    return { configured: true, provider: 'smtp' };
  }
  return { configured: false, provider: 'none' };
}

export async function sendOtpVerificationEmail(params: {
  toEmail: string;
  recipientName: string;
  otpCode: string;
  expiresInMinutes: number;
}): Promise<{ provider: 'resend' | 'smtp'; messageId?: string }> {
  const { toEmail, recipientName, otpCode, expiresInMinutes } = params;
  const safeName = recipientName.replace(/[<>&"']/g, '').trim() || 'there';

  const subject = `${otpCode} is your RentAnything verification code`;
  const textBody = [
    `Namaste ${safeName},`,
    '',
    `Your RentAnything email verification code is: ${otpCode}`,
    '',
    `This code expires in ${expiresInMinutes} minutes and can only be used once.`,
    'If you did not request this account registration, you can safely ignore this email.',
    '',
    'RentAnything Security Team',
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 16px;">
      <div style="font-size: 20px; font-weight: 700; color: #e11d48; margin-bottom: 12px;">RentAnything</div>
      <p style="font-size: 14px; line-height: 1.6; margin: 0 0 16px;">Namaste ${safeName},</p>
      <p style="font-size: 14px; line-height: 1.6; margin: 0 0 16px;">Use the 6-digit verification code below to verify your email address and activate your RentAnything account:</p>
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px; text-align: center; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 30px; font-weight: 700; letter-spacing: 8px; color: #020617; margin: 0 0 16px;">
        ${otpCode}
      </div>
      <p style="font-size: 13px; color: #475569; line-height: 1.5; margin: 0;">
        This code expires in <strong>${expiresInMinutes} minutes</strong> and works once. Never share this code with anyone.
      </p>
    </div>
  `;

  const resendApiKey = getResendApiKey();
  if (resendApiKey) {
    const resend = new Resend(resendApiKey);
    const fromEmail =
      process.env.RESEND_FROM?.trim() ||
      process.env.SMTP_FROM?.trim() ||
      'RentAnything <onboarding@resend.dev>';

    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to: [toEmail],
      subject,
      text: textBody,
      html: htmlBody,
    });

    if (error) {
      const msg = error.message || 'Resend email delivery failed.';
      const lower = msg.toLowerCase();
      if (lower.includes('testing emails') || lower.includes('verify a domain')) {
        throw new ResendDeliveryError(
          `Resend sandbox restriction: ${msg} Verify your sending domain at resend.com/domains and set RESEND_FROM in Secrets to send OTPs to any email address.`,
          422
        );
      }
      if (lower.includes('api key') || lower.includes('unauthorized')) {
        throw new ResendDeliveryError(
          'Resend rejected RESEND_API_KEY. Please check that a valid Resend API key is saved in Settings -> Secrets.',
          422
        );
      }
      throw new ResendDeliveryError(`Resend delivery error: ${msg}`, 422);
    }

    return { provider: 'resend', messageId: data?.id };
  }

  if (process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
    const port = Number(process.env.SMTP_PORT) || 587;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST.trim(),
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER.trim(),
        pass: process.env.SMTP_PASS.trim(),
      },
    });

    const fromAddress =
      process.env.SMTP_FROM?.trim() || `RentAnything <${process.env.SMTP_USER.trim()}>`;

    const info = await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject,
      text: textBody,
      html: htmlBody,
    });

    return { provider: 'smtp', messageId: info.messageId };
  }

  throw new EmailProviderNotConfiguredError();
}
