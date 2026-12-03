import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';
import { ChangePasswordDto } from './dto/change-password.dto';
import { FirebaseService } from '../../firebase/firebase.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../../mail/mail.service';
import { OtpService } from '../../common/otp/otp.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { RequestEmailOtpDto } from './dto/request-email-otp.dto';
import { VerifyEmailOtpDto } from './dto/verify-email-otp.dto';
import { VerifiedRegisterDto } from './dto/verified-register.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly firebaseService: FirebaseService,
    private readonly mailService: MailService,
    private readonly otpService: OtpService,
    private readonly configService: ConfigService,
  ) {}

  private readonly signupEmailPurpose = 'SIGNUP_EMAIL';

  async requestSignupEmailOtp(dto: RequestEmailOtpDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });

    if (existing) throw new ConflictException('Email already exists.');
    await this.createEmailOtpChallenge(email, this.signupEmailPurpose);

    return { success: true, message: 'Verification code sent to your email.' };
  }

  async verifySignupEmailOtp(dto: VerifyEmailOtpDto) {
    const email = dto.email.trim().toLowerCase();
    await this.consumeEmailOtpChallenge(
      email,
      this.signupEmailPurpose,
      dto.otp,
    );

    const verificationToken = await this.jwtService.signAsync(
      { type: this.signupEmailPurpose, email },
      { secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '10m' },
    );

    return { success: true, message: 'Email verified.', verificationToken };
  }

  async registerVerified(dto: VerifiedRegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const proof = await this.jwtService.verifyAsync<{
      type: string;
      email: string;
    }>(dto.emailVerificationToken, { secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET') });

    if (proof.type !== this.signupEmailPurpose || proof.email !== email) {
      throw new UnauthorizedException('Invalid email verification proof.');
    }

    const phone = dto.phone?.trim() || null;
    if (phone != null) {
      if (!dto.phoneIdToken) {
        throw new UnauthorizedException(
          'Verify the mobile number before registering it.',
        );
      }
      const decodedPhone = await this.firebaseService.verifyToken(
        dto.phoneIdToken,
      );
      const verifiedPhone = decodedPhone.phone_number;
      if (
        !verifiedPhone ||
        this.normalizePhone(verifiedPhone) !== this.normalizePhone(phone)
      ) {
        throw new UnauthorizedException(
          'Verified phone number does not match registration phone.',
        );
      }
      const phoneOwner = await this.prisma.user.findUnique({
        where: { phone },
      });
      if (phoneOwner) {
        throw new ConflictException(
          'This mobile number is already registered. Please sign in or use a different number.',
        );
      }
    }

    return this.register({
      fullName: dto.fullName,
      email,
      phone: phone ?? undefined,
      password: dto.password,
    });
  }

  async loginWithPhoneOtp(idToken: string) {
    const decoded = await this.firebaseService.verifyToken(idToken);
    const phone = decoded.phone_number;

    if (!phone) {
      throw new UnauthorizedException(
        'Verified phone number not found in Firebase token.',
      );
    }

    const normalized = this.normalizePhone(phone);
    const digits = normalized.replace(/\D/g, '');
    const user = await this.prisma.user.findFirst({
      where: {
        isActive: true,
        phone: {
          in: [normalized, digits, digits.substring(digits.length - 10)],
        },
      },
    });

    if (!user)
      throw new UnauthorizedException('No account exists for this phone.');
    return this.createSession(user);
  }

  private async createEmailOtpChallenge(target: string, purpose: string) {
    const otp = this.otpService.generateOtp();
    const otpHash = await this.otpService.hashOtp(otp);

    await this.prisma.authOtpChallenge.deleteMany({
      where: { target, purpose },
    });
    await this.prisma.authOtpChallenge.create({
      data: {
        target,
        purpose,
        otpHash,
        expiresAt: this.otpService.getExpiryDate(),
      },
    });

    await this.mailService.sendAuthenticationOtp(target, otp);
  }

  private async consumeEmailOtpChallenge(
    target: string,
    purpose: string,
    otp: string,
  ) {
    const challenge = await this.prisma.authOtpChallenge.findFirst({
      where: { target, purpose },
      orderBy: { createdAt: 'desc' },
    });

    if (
      !challenge ||
      challenge.expiresAt < new Date() ||
      challenge.attempts >= 5
    ) {
      throw new UnauthorizedException('Invalid or expired verification code.');
    }

    const matches = await this.otpService.verifyOtp(otp, challenge.otpHash);
    if (!matches) {
      await this.prisma.authOtpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Invalid or expired verification code.');
    }

    await this.prisma.authOtpChallenge.delete({ where: { id: challenge.id } });
  }

  private normalizePhone(phone: string) {
    const digits = phone.replace(/\D/g, '');
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    return phone.startsWith('+') ? phone : `+${digits}`;
  }

  private async resolveProfilePhotoUrl(
    userId: string,
    photoUrl: string | null,
  ): Promise<string | null> {
    if (!photoUrl) return null;

    if (photoUrl.startsWith('profile-images/')) {
      if (!photoUrl.startsWith(`profile-images/${userId}/`)) {
        return null;
      }
      return this.firebaseService.getProfileImageDownloadUrl(userId, photoUrl);
    }

    // Preserve existing external Google profile image URLs.
    return photoUrl;
  }

  private async createSession(user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    role: string;
    photoUrl: string | null;
  }) {
    const tokens = await this.generateTokens(user.id, user.email);
    await this.saveRefreshToken(user.id, tokens.refreshToken);

    return {
      success: true,
      message: 'Login successful.',
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        photoUrl: await this.resolveProfilePhotoUrl(user.id, user.photoUrl),
      },
      ...tokens,
    };
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existing) throw new ConflictException('Email already exists.');

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        fullName: dto.fullName,
        email,
        phone: dto.phone,
        passwordHash: hashedPassword,
      },
    });

    const tokens = await this.generateTokens(user.id, user.email);
    await this.saveRefreshToken(user.id, tokens.refreshToken);

    void this.mailService
      .sendWelcomeEmail(user.email, user.fullName)
      .catch((error: unknown) => {
        this.logger.error(
          'Failed to send welcome email',
          error instanceof Error ? error.stack : undefined,
        );
      });

    return {
      success: true,
      message: 'Registration successful.',
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      ...tokens,
    };
  }

  async login(dto: LoginDto) {
    const identifier = dto.login.trim();
    const login = identifier.includes('@')
      ? identifier.toLowerCase()
      : identifier;

    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: login }, { phone: login }] },
    });

    if (!user) throw new UnauthorizedException('Invalid email or password.');
    if (!user.isActive)
      throw new UnauthorizedException('Your account has been deactivated.');

    const matched = await bcrypt.compare(dto.password, user.passwordHash);
    if (!matched) throw new UnauthorizedException('Invalid email or password.');

    const tokens = await this.generateTokens(user.id, user.email);
    await this.saveRefreshToken(user.id, tokens.refreshToken);

    return {
      success: true,
      message: 'Login successful.',
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      ...tokens,
    };
  }

  async firebaseLogin(idToken: string, createAccount = false) {
    const decoded = await this.firebaseService.verifyToken(idToken);
    const uid = decoded.sub;
    const email = decoded.email?.trim().toLowerCase();
    const firebaseClaims = decoded.firebase as
      { sign_in_provider?: string } | undefined;

    // This endpoint is the Google sign-in exchange. Do not allow phone or
    // another Firebase provider to claim a RentItEase account through it.
    if (firebaseClaims?.sign_in_provider !== 'google.com') {
      throw new UnauthorizedException('Sign in with Google to continue.');
    }

    if (!uid || !email || decoded.email_verified !== true) {
      throw new UnauthorizedException(
        'A verified Google identity is required.',
      );
    }

    // The immutable Firebase UID is the primary identity key. Email is used
    // only for a one-time, verified account link when no UID mapping exists.
    let createdAccount = false;
    let user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
    });

    if (!user) {
      const emailMatches = await this.prisma.user.findMany({
        where: { email: { equals: email, mode: 'insensitive' } },
        take: 2,
      });

      if (emailMatches.length > 1) {
        throw new ConflictException(
          'Multiple RentItEase accounts use this email. Contact support before linking Google sign-in.',
        );
      }

      if (emailMatches.length === 1) {
        const existing = emailMatches[0];

        if (!existing.isActive || existing.deletedAt) {
          throw new UnauthorizedException('Your account has been deactivated.');
        }

        if (existing.firebaseUid && existing.firebaseUid !== uid) {
          throw new ConflictException(
            'This RentItEase account is already linked to another Google identity.',
          );
        }

        // Conditional update prevents two different Firebase UIDs from
        // concurrently claiming the same legacy account.
        const linked = await this.prisma.user.updateMany({
          where: { id: existing.id, firebaseUid: null },
          data: { firebaseUid: uid },
        });

        if (linked.count === 1) {
          user = await this.prisma.user.findUnique({
            where: { id: existing.id },
          });
        } else {
          // A concurrent request may have linked this same UID first.
          const uidOwner = await this.prisma.user.findUnique({
            where: { firebaseUid: uid },
          });
          if (!uidOwner || uidOwner.id !== existing.id) {
            throw new ConflictException(
              'This RentItEase account could not be safely linked to the Google identity.',
            );
          }
          user = uidOwner;
        }
      } else {
        if (!createAccount) {
          throw new UnauthorizedException(
            'No RentItEase account exists for this Google account. Create an account to continue.',
          );
        }

        try {
          user = await this.prisma.user.create({
            data: {
              fullName: decoded.name ?? 'RentItEase User',
              email,
              phone: null,
              passwordHash: '',
              photoUrl: decoded.picture,
              firebaseUid: uid,
            },
          });
          createdAccount = true;
        } catch (error: unknown) {
          // Handle concurrent first sign-ins without creating duplicate users.
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
          ) {
            user = await this.prisma.user.findUnique({
              where: { firebaseUid: uid },
            });
            if (!user) {
              throw new ConflictException(
                'A RentItEase account with this email already exists. Sign in to that account before linking Google.',
              );
            }
          } else {
            throw error;
          }
        }
      }
    }

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('Your account has been deactivated.');
    }

    const tokens = await this.generateTokens(user.id, user.email);
    await this.saveRefreshToken(user.id, tokens.refreshToken);

    if (createdAccount) {
      void this.mailService
        .sendWelcomeEmail(user.email, user.fullName)
        .catch((error: unknown) => {
          this.logger.error(
            'Failed to send Google signup welcome email',
            error instanceof Error ? error.stack : undefined,
          );
        });
    }

    return {
      success: true,
      message: 'Login successful.',
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        photoUrl: await this.resolveProfilePhotoUrl(user.id, user.photoUrl),
      },
      ...tokens,
    };
  }

  async refreshToken(refreshToken: string) {
    const payload = await this.jwtService.verifyAsync<{
      sub?: string;
    }>(refreshToken, {
      secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      algorithms: ['HS256'],
    });

    if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    const userId = payload.sub.trim();

    return this.prisma.$transaction(async (tx) => {
      // Serialize refresh rotation against password changes and other refreshes.
      const lockedUsers = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${userId}
        FOR UPDATE
      `;

      if (lockedUsers.length !== 1) {
        throw new UnauthorizedException('Invalid refresh token.');
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          isActive: true,
          deletedAt: true,
        },
      });

      if (!user || !user.isActive || user.deletedAt) {
        throw new UnauthorizedException('Invalid refresh token.');
      }

      const storedTokens = await tx.refreshToken.findMany({
        where: { userId },
      });

      let matchedToken: (typeof storedTokens)[number] | null = null;

      for (const token of storedTokens) {
        if (await bcrypt.compare(refreshToken, token.hashedToken)) {
          matchedToken = token;
          break;
        }
      }

      if (!matchedToken || matchedToken.expiresAt <= new Date()) {
        throw new UnauthorizedException('Invalid refresh token.');
      }

      // Conditional consumption ensures that only one rotation can succeed.
      const consumed = await tx.refreshToken.deleteMany({
        where: {
          id: matchedToken.id,
          userId,
          expiresAt: { gt: new Date() },
        },
      });

      if (consumed.count !== 1) {
        throw new UnauthorizedException('Invalid refresh token.');
      }

      // Always issue tokens using the current database email.
      const tokens = await this.generateTokens(user.id, user.email);
      const hashedToken = await bcrypt.hash(tokens.refreshToken, 10);

      await tx.refreshToken.create({
        data: {
          userId,
          hashedToken,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
        select: { id: true },
      });

      return {
        success: true,
        message: 'Token refreshed successfully.',
        ...tokens,
      };
    });
  }

  async logout(userId: string) {
    await this.prisma.refreshToken.deleteMany({ where: { userId } });
    return { success: true, message: 'Logged out successfully.' };
  }

  private async saveRefreshToken(userId: string, token: string) {
    const hashedToken = await bcrypt.hash(token, 10);

    await this.prisma.refreshToken.create({
      data: {
        hashedToken,
        userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
      select: { id: true },
    });
  }

  async validateUser(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, fullName: true, email: true, phone: true },
    });
  }

  private async generateTokens(userId: string, email: string) {
    const payload = { sub: userId, email };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      algorithm: 'HS256',
      expiresIn: (this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m') as JwtSignOptions['expiresIn'],
    });

    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      algorithm: 'HS256',
      expiresIn: '7d',
    });

    return { accessToken, refreshToken };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.passwordHash) {
      return {
        success: true,
        message: 'If the email exists, a password reset link has been sent.',
      };
    }

    await this.prisma.passwordResetToken.deleteMany({
      where: { userId: user.id },
    });

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    await this.prisma.passwordResetToken.create({
      data: {
        token: tokenHash,
        userId: user.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    const resetBaseUrl =
      process.env.PASSWORD_RESET_URL ?? 'https://rentitease.com/reset-password';
    const separator = resetBaseUrl.includes('?') ? '&' : '?';
    const resetLink = `${resetBaseUrl}${separator}token=${encodeURIComponent(token)}`;

    await this.mailService.sendPasswordResetEmail(
      user.email,
      user.fullName,
      resetLink,
    );

    return {
      success: true,
      message: 'If the email exists, a password reset link has been sent.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = crypto
      .createHash('sha256')
      .update(dto.token)
      .digest('hex');

    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { token: tokenHash },
      select: { id: true, userId: true, expiresAt: true },
    });

    if (!resetToken || resetToken.expiresAt <= new Date()) {
      throw new UnauthorizedException('Invalid or expired reset token.');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.deleteMany({
        where: {
          id: resetToken.id,
          token: tokenHash,
          expiresAt: { gt: new Date() },
        },
      });

      if (consumed.count !== 1) {
        throw new UnauthorizedException('Invalid or expired reset token.');
      }

      await tx.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash: hashedPassword },
      });

      await tx.refreshToken.deleteMany({
        where: { userId: resetToken.userId },
      });
    });

    return { success: true, message: 'Password reset successfully.' };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        photoUrl: true,
        role: true,
      },
    });

    if (!user) return null;

    return {
      ...user,
      photoUrl: await this.resolveProfilePhotoUrl(userId, user.photoUrl),
    };
  }

  async updateProfilePhoto(userId: string, objectKey: string) {
    const existingUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!existingUser) throw new NotFoundException('User not found.');

    return this.prisma.user.update({
      where: { id: userId },
      data: { photoUrl: objectKey },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        photoUrl: true,
        role: true,
      },
    });
  }

  async isProfilePhotoStored(userId: string, objectKey: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { photoUrl: true },
    });

    return user?.photoUrl === objectKey;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!existingUser) throw new NotFoundException('User not found.');

    if (dto.phone != null) {
      const phoneOwner = await this.prisma.user.findUnique({
        where: { phone: dto.phone },
        select: { id: true },
      });
      if (phoneOwner != null && phoneOwner.id != userId) {
        throw new ConflictException(
          'This mobile number is already registered. Please sign in or use a different number.',
        );
      }
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.fullName != null && { fullName: dto.fullName.trim() }),
        ...(dto.phone != null && { phone: dto.phone }),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        photoUrl: true,
        role: true,
      },
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found.');

    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'Password authentication is not available for this account.',
      );
    }

    const matched = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!matched) throw new UnauthorizedException('Old password is incorrect.');

    const hashed = await bcrypt.hash(dto.newPassword, 10);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: hashed },
      });

      await tx.refreshToken.deleteMany({
        where: { userId },
      });
    });

    return { success: true, message: 'Password changed successfully.' };
  }
}
