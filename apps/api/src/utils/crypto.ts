import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateOTP(length = 6): string {
  const digits = '0123456789';
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += digits[Math.floor(Math.random() * digits.length)];
  }
  return otp;
}

export function getOTPExpiry(minutes = 10): Date {
  return new Date(Date.now() + minutes * 60 * 1000);
}

// Sri Lankan NIC validation
export function validateNIC(nic: string): boolean {
  // Old format: 9 digits + V/X
  const oldFormat = /^\d{9}[VvXx]$/;
  // New format: 12 digits
  const newFormat = /^\d{12}$/;
  return oldFormat.test(nic) || newFormat.test(nic);
}

// Sri Lankan phone number validation
export function validateSLPhone(phone: string): boolean {
  const slPhone = /^(\+94|0094|0)?[1-9]\d{8}$/;
  return slPhone.test(phone.replace(/\s/g, ''));
}

// Format phone to international format
export function formatPhone(phone: string): string {
  const cleaned = phone.replace(/\s/g, '');
  if (cleaned.startsWith('0')) {
    return '+94' + cleaned.slice(1);
  }
  if (cleaned.startsWith('94')) {
    return '+' + cleaned;
  }
  return cleaned;
}

// Strong password validation
export function validatePassword(password: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (password.length < 8) errors.push('At least 8 characters');
  if (!/[A-Z]/.test(password)) errors.push('At least one uppercase letter');
  if (!/[a-z]/.test(password)) errors.push('At least one lowercase letter');
  if (!/\d/.test(password)) errors.push('At least one number');
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password))
    errors.push('At least one special character');
  return { valid: errors.length === 0, errors };
}
