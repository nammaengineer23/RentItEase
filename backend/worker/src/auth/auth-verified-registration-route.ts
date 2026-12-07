import type { Context } from 'hono';
import { ApiError } from '../http/api-error';
import { parseValidatedJson, type JsonValidator } from '../http/json-validation';
import type { PasswordLoginSession } from './auth-login-route';
import type { VerifiedRegistrationRepository } from './auth-verified-registration.d1-repository';
import { verifyFirebaseIdToken } from './firebase-id-token';

interface VerifiedRegisterInput {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  emailVerificationToken: string;
  phoneIdToken?: string;
}
export interface FirebasePhoneTokenVerifier {
  verifyPhoneIdToken(idToken: string): Promise<string | null>;
}
export const validateVerifiedRegistration: JsonValidator<VerifiedRegisterInput> = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { success: false, issues: [{ path: '', message: 'Expected an object' }] };
  const input = value as Record<string, unknown>;
  const issues: Array<{path:string;message:string}> = [];
  const allowed = new Set(['fullName','email','phone','password','emailVerificationToken','phoneIdToken']);
  for (const key of Object.keys(input)) if (!allowed.has(key)) issues.push({path:key,message:'Unknown field'});
  if (typeof input.fullName !== 'string' || !input.fullName.trim() || input.fullName.length > 120) issues.push({path:'fullName',message:'Must be a non-empty name of at most 120 characters'});
  if (typeof input.email !== 'string' || input.email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) issues.push({path:'email',message:'Must be a valid email address'});
  if (input.phone !== undefined && (typeof input.phone !== 'string' || input.phone.trim().length > 20 || !/^\+?[0-9 ()-]{8,20}$/.test(input.phone.trim()))) issues.push({path:'phone',message:'Must be a valid phone number'});
  if (typeof input.password !== 'string' || input.password.length < 6 || input.password.length > 128) issues.push({path:'password',message:'Must be between 6 and 128 characters'});
  if (typeof input.emailVerificationToken !== 'string' || !input.emailVerificationToken.trim() || input.emailVerificationToken.length > 4096) issues.push({path:'emailVerificationToken',message:'Email verification proof is required'});
  if (input.phoneIdToken !== undefined && (typeof input.phoneIdToken !== 'string' || !input.phoneIdToken.trim() || input.phoneIdToken.length > 8192)) issues.push({path:'phoneIdToken',message:'Firebase phone token is invalid'});
  return issues.length ? {success:false,issues} : {success:true,data:{
    fullName:(input.fullName as string).trim(),
    email:(input.email as string).trim().toLowerCase(),
    ...(typeof input.phone === 'string' && input.phone.trim() ? {phone:input.phone.trim()} : {}),
    password:input.password as string,
    emailVerificationToken:input.emailVerificationToken as string,
    ...(typeof input.phoneIdToken === 'string' ? {phoneIdToken:input.phoneIdToken} : {}),
  }};
};

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid base64url');
  const base64 = value.replace(/-/g,'+').replace(/_/g,'/');
  const padded = base64.padEnd(Math.ceil(base64.length/4)*4,'=');
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
async function verifyEmailProof(token: string, secret: string, email: string, now: Date): Promise<void> {
  if (!secret || secret.length < 32 || secret.length > 4096) throw new Error('JWT_ACCESS_SECRET is missing or invalid');
  const parts = token.split('.');
  if (parts.length !== 3) throw new ApiError('unauthorized','Invalid email verification proof.');
  try {
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]))) as Record<string,unknown>;
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1]))) as Record<string,unknown>;
    if (header.alg !== 'HS256' || header.typ !== 'JWT' || claims.type !== 'SIGNUP_EMAIL' ||
      claims.email !== email || typeof claims.exp !== 'number' || claims.exp <= Math.floor(now.getTime()/1000) ||
      typeof claims.iat !== 'number' || claims.iat > Math.floor(now.getTime()/1000) + 60 ||
      claims.exp - claims.iat !== 600) throw new Error('Invalid proof claims');
    const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
    const valid = await crypto.subtle.verify('HMAC',key,decodeBase64Url(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
    if (!valid) throw new Error('Invalid proof signature');
  } catch {
    throw new ApiError('unauthorized','Invalid email verification proof.');
  }
}
function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g,'');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return phone.startsWith('+') ? phone : `+${digits}`;
}

export function createFirebasePhoneTokenVerifier(projectId: string): FirebasePhoneTokenVerifier {
  return {
    async verifyPhoneIdToken(idToken: string): Promise<string | null> {
      const identity = await verifyFirebaseIdToken(idToken, { projectId });
      return identity.phoneNumber ?? null;
    },
  };
}

export function createVerifiedRegistrationHandler(
  repository: VerifiedRegistrationRepository,
  accessSecret: string,
  firebase: FirebasePhoneTokenVerifier,
  clock: () => Date = () => new Date(),
) {
  return async (context: Context) => {
    const input = await parseValidatedJson(context.req.raw,validateVerifiedRegistration);
    const now = clock();
    await verifyEmailProof(input.emailVerificationToken,accessSecret,input.email,now);
    // Match NestJS: retain the trimmed submitted value in User.phone; normalize only for proof comparison.\n    const phone = input.phone?.trim() || null;
    if (phone) {
      if (!input.phoneIdToken) throw new ApiError('unauthorized','Verify the mobile number before registering it.');
      const verifiedPhone = await firebase.verifyPhoneIdToken(input.phoneIdToken);
      if (!verifiedPhone || normalizePhone(verifiedPhone) !== normalizePhone(phone)) {
        throw new ApiError('unauthorized','Verified phone number does not match registration phone.');
      }
      if (await repository.phoneExists(phone)) throw new ApiError('conflict','This mobile number is already registered. Please sign in or use a different number.');
    }
    if (await repository.emailExists(input.email)) throw new ApiError('conflict','Email already exists.');
    let session: PasswordLoginSession;
    try {
      session = await repository.createAccount({fullName:input.fullName,email:input.email,phone,password:input.password});
    } catch (error) {
      // Unique indexes are the final concurrency guard; never expose SQL errors.
      if (await repository.emailExists(input.email) || (phone && await repository.phoneExists(phone))) {
        throw new ApiError('conflict',phone ? 'Email or mobile number already exists.' : 'Email already exists.');
      }
      throw error;
    }
    return context.json({
      success:true,
      message:'Registration successful.',
      user:{id:session.user.id,fullName:session.user.fullName,email:session.user.email,phone:session.user.phone,role:session.user.role},
      accessToken:session.accessToken,
      refreshToken:session.refreshToken,
    });
  };
}
