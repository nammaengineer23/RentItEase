import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { createHash } from 'crypto';

@Injectable()
export class MailService {
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.configService.get<string>('MAIL_HOST'),
      port: Number(this.configService.get<number>('MAIL_PORT')),
      secure: false,
      auth: {
        user: this.configService.get<string>('MAIL_USER'),
        pass: this.configService.get<string>('MAIL_PASSWORD'),
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };
      return entities[character];
    });
  }

  // Signup email verification OTP.
  async sendAuthenticationOtp(email: string, otp: string) {
    await this.sendWithRetry(email, {
      from: this.configService.get<string>('MAIL_FROM'),
      subject: 'Your RentItEase verification code',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto">
          <h2>Verify your RentItEase account</h2>
          <p>Enter this one-time code in the RentItEase app:</p>
          <p style="font-size:32px;font-weight:700;letter-spacing:8px">
            ${otp}
          </p>
          <p>This code expires in 10 minutes.</p>
          <p>If you did not request it, you can ignore this email.</p>
        </div>
      `,
    });
  }

  // Account creation welcome email.
  async sendWelcomeEmail(email: string, fullName: string) {
    const safeName = this.escapeHtml(fullName);
    await this.sendWithRetry(email, {
      from: this.configService.get<string>('MAIL_FROM'),
      subject: 'Welcome to RentItEase 🎉',
      html: `
        <h2>Welcome ${safeName},</h2>
        <p>Thank you for joining <b>RentItEase</b>.</p>
        <p>Your account has been created successfully.</p>
        <br>
        <p>Happy House Hunting!</p>
        <b>RentItEase Team</b>
      `,
    });
  }

  // Email/password account password reset.
  async sendPasswordResetEmail(
    email: string,
    fullName: string,
    resetLink: string,
  ) {
    const safeName = this.escapeHtml(fullName);
    const safeResetLink = this.escapeHtml(resetLink);
    await this.sendWithRetry(email, {
      from: this.configService.get<string>('MAIL_FROM'),
      subject: 'Reset your RentItEase password',
      html: `
        <h2>Hello ${safeName},</h2>
        <p>We received a request to reset your password.</p>
        <p>
          <a href="${safeResetLink}">
            Click here to reset your password
          </a>
        </p>
        <p>This link expires in 1 hour.</p>
        <p>If you didn't request this, you can ignore this email.</p>
        <br>
        <b>RentItEase Team</b>
      `,
    });
  }

  private async sendWithRetry(
    email: string,
    options: nodemailer.SendMailOptions,
  ) {
    const messageId = `<${createHash('sha256')
      .update(
        `${email}|${options.subject ?? ''}|${String(options.html ?? options.text ?? '')}`,
      )
      .digest('hex')
      .slice(0, 32)}@rentitease.com>`;

    let lastError: unknown;

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        return await this.transporter.sendMail({
          ...options,
          to: email,
          messageId,
        });
      } catch (error) {
        lastError = error;
        if (attempt === 2) {
          console.error(
            `Email delivery failed after retries: type=${error instanceof Error ? error.name : 'unknown'}`,
          );
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, attempt * 500));
      }
    }

    throw lastError;
  }
}
