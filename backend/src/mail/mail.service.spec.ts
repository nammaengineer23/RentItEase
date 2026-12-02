import { MailService } from './mail.service';

describe('MailService permitted account emails', () => {
  const sendMail = jest.fn();

  const config = {
    get: jest.fn((key: string) => {
      const values: Record<string, string | number> = {
        MAIL_HOST: 'smtp.example.com',
        MAIL_PORT: 587,
        MAIL_USER: 'mailer',
        MAIL_PASSWORD: 'secret',
        MAIL_FROM: 'RentItEase <contact@rentitease.com>',
      };
      return values[key];
    }),
  };

  let service: MailService;

  beforeEach(() => {
    jest.clearAllMocks();
    sendMail.mockResolvedValue({ messageId: 'test-message' });
    service = new MailService(config as any);
    (service as any).transporter = { sendMail };
  });

  it('sends signup email verification OTP', async () => {
    await service.sendAuthenticationOtp('tenant@example.com', '123456');

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'tenant@example.com',
        from: 'RentItEase <contact@rentitease.com>',
        subject: 'Your RentItEase verification code',
        html: expect.stringContaining('123456'),
      }),
    );
    expect(sendMail.mock.calls[0][0].html).toContain(
      'This code expires in 10 minutes.',
    );
  });

  it('sends a welcome email when requested by account creation', async () => {
    await service.sendWelcomeEmail('tenant@example.com', 'Tenant');

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'tenant@example.com',
        subject: 'Welcome to RentItEase 🎉',
        html: expect.stringContaining('Welcome Tenant'),
      }),
    );
  });

  it('sends a password reset email with the actual one-hour token expiry', async () => {
    await service.sendPasswordResetEmail(
      'tenant@example.com',
      'Tenant',
      'https://rentitease.com/reset-password?token=test-token',
    );

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'tenant@example.com',
        subject: 'Reset your RentItEase password',
        html: expect.stringContaining(
          'https://rentitease.com/reset-password?token=test-token',
        ),
      }),
    );
    expect(sendMail.mock.calls[0][0].html).toContain(
      'This link expires in 1 hour.',
    );
  });

  it('HTML-escapes account names in welcome emails', async () => {
    await service.sendWelcomeEmail('tenant@example.com', '<b>Tenant</b>');

    const html = sendMail.mock.calls[0][0].html as string;
    expect(html).toContain('&lt;b&gt;Tenant&lt;/b&gt;');
    expect(html).not.toContain('<b>Tenant</b>');
  });

  it('HTML-escapes account names in password reset emails', async () => {
    await service.sendPasswordResetEmail(
      'tenant@example.com',
      '<i>Tenant</i>',
      'https://rentitease.com/reset-password?token=test-token',
    );

    const html = sendMail.mock.calls[0][0].html as string;
    expect(html).toContain('&lt;i&gt;Tenant&lt;/i&gt;');
    expect(html).not.toContain('<i>Tenant</i>');
  });

  it('uses a deterministic RentItEase message ID', async () => {
    await service.sendAuthenticationOtp('tenant@example.com', '123456');

    const firstMessageId = sendMail.mock.calls[0][0].messageId;
    expect(firstMessageId).toMatch(
      /^<[a-f0-9]{32}@rentitease\.com>$/,
    );
  });
});
