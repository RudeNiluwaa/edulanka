import { Request, Response } from 'express';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';
import {
  hashPassword,
  comparePassword,
  generateOTP,
  getOTPExpiry,
  validatePassword,
  validateSLPhone,
} from '@/utils/crypto';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '@/utils/jwt';
import { sendEmail, otpEmailTemplate, welcomeEmailTemplate } from '@/config/mailer';
import { Role } from '@prisma/client';
import { env } from '@/config/env';

// ─────────────────────────────────────────────────────────────
// REGISTER STUDENT
// ─────────────────────────────────────────────────────────────

export const registerStudent = async (req: Request, res: Response): Promise<void> => {
  const { firstName, lastName, email, password, phone, district, city } = req.body;

  // Validate password strength
  const { valid, errors } = validatePassword(password);
  if (!valid) {
    throw new AppError('Password does not meet requirements', 400, errors);
  }

  // Check phone format if provided
  if (phone && !validateSLPhone(phone)) {
    throw new AppError('Invalid Sri Lankan phone number format', 400);
  }

  // Check for existing user
  const existingUser = await prisma.user.findFirst({
    where: {
      OR: [
        { email },
        ...(phone ? [{ student: { phone } }] : []),
      ],
    },
    include: { student: true },
  });

  if (existingUser) {
    if (existingUser.email === email) {
      throw new AppError('Email already registered', 409);
    }
    if (existingUser.student?.phone === phone) {
      throw new AppError('Phone number already registered', 409);
    }
  }

  const hashedPassword = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      role: Role.STUDENT,
      student: {
        create: {
          firstName,
          lastName,
          phone: phone || null,
          district: district || null,
          city: city || null,
        },
      },
    },
    include: { student: true },
  });

  // Generate and send email OTP
  const otp = generateOTP();
  await prisma.oTPVerification.create({
    data: {
      userId: user.id,
      type: 'EMAIL',
      code: otp,
      expiresAt: getOTPExpiry(10),
    },
  });

  await sendEmail({
    to: email,
    subject: 'Verify your EduLanka email',
    html: otpEmailTemplate(otp, firstName),
  });

  const accessToken = generateAccessToken({ userId: user.id, email: user.email, role: user.role });
  const refreshToken = generateRefreshToken({ userId: user.id, email: user.email, role: user.role });

  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken },
  });

  res.status(201).json({
    success: true,
    message: 'Registration successful! Please check your email for OTP verification.',
    data: {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        student: user.student,
      },
      accessToken,
      refreshToken,
    },
  });
};

// ─────────────────────────────────────────────────────────────
// REGISTER TEACHER
// ─────────────────────────────────────────────────────────────

export const registerTeacher = async (req: Request, res: Response): Promise<void> => {
  const { fullName, email, password, phone, nic, district, city, gender, dateOfBirth } = req.body;

  const { valid, errors } = validatePassword(password);
  if (!valid) throw new AppError('Password does not meet requirements', 400, errors);

  if (phone && !validateSLPhone(phone)) {
    throw new AppError('Invalid Sri Lankan phone number format', 400);
  }

  // Check duplicates
  const existingEmail = await prisma.user.findUnique({ where: { email } });
  if (existingEmail) throw new AppError('Email already registered', 409);

  if (nic) {
    const existingNIC = await prisma.teacher.findUnique({ where: { nic } });
    if (existingNIC) throw new AppError('NIC already registered', 409);
  }

  if (phone) {
    const existingPhone = await prisma.teacher.findUnique({ where: { phone } });
    if (existingPhone) throw new AppError('Phone number already registered', 409);
  }

  const hashedPassword = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      role: Role.TEACHER,
      teacher: {
        create: {
          fullName,
          nic: nic || null,
          phone: phone || null,
          district: district || null,
          city: city || null,
          gender: gender || null,
          dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
          verificationStatus: 'PENDING',
          verificationLevel: 0,
        },
      },
    },
    include: { teacher: true },
  });

  // Generate and send OTP
  const otp = generateOTP();
  await prisma.oTPVerification.create({
    data: {
      userId: user.id,
      type: 'EMAIL',
      code: otp,
      expiresAt: getOTPExpiry(10),
    },
  });

  await sendEmail({
    to: email,
    subject: 'Verify your EduLanka teacher account',
    html: otpEmailTemplate(otp, fullName),
  });

  const accessToken = generateAccessToken({ userId: user.id, email: user.email, role: user.role });
  const refreshToken = generateRefreshToken({ userId: user.id, email: user.email, role: user.role });

  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken },
  });

  res.status(201).json({
    success: true,
    message: 'Teacher registration successful! Please verify your email to continue.',
    data: {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        teacher: user.teacher,
      },
      accessToken,
      refreshToken,
    },
  });
};

// ─────────────────────────────────────────────────────────────
// LOGIN
// ─────────────────────────────────────────────────────────────

export const login = async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      student: true,
      teacher: true,
    },
  });

  if (!user || !user.password) {
    throw new AppError('Invalid email or password', 401);
  }

  const isPasswordValid = await comparePassword(password, user.password);
  if (!isPasswordValid) {
    throw new AppError('Invalid email or password', 401);
  }

  if (!user.isActive) {
    throw new AppError('Your account has been suspended. Please contact support.', 403);
  }

  const accessToken = generateAccessToken({ userId: user.id, email: user.email, role: user.role });
  const refreshToken = generateRefreshToken({ userId: user.id, email: user.email, role: user.role });

  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken },
  });

  // Determine dashboard redirect based on role
  const redirectTo =
    user.role === Role.ADMIN
      ? '/admin/dashboard'
      : user.role === Role.TEACHER
      ? '/teacher/dashboard'
      : '/student/dashboard';

  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });

  res.json({
    success: true,
    message: 'Login successful',
    data: {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        isPhoneVerified: user.isPhoneVerified,
        avatar: user.avatar,
        student: user.student,
        teacher: user.teacher,
      },
      accessToken,
      refreshToken,
      redirectTo,
    },
  });
};

// ─────────────────────────────────────────────────────────────
// REFRESH TOKEN
// ─────────────────────────────────────────────────────────────

export const refreshToken = async (req: Request, res: Response): Promise<void> => {
  const token = req.body.refreshToken || req.cookies.refreshToken;

  if (!token) throw new AppError('Refresh token required', 401);

  const payload = verifyRefreshToken(token);

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true, role: true, refreshToken: true, isActive: true },
  });

  if (!user || user.refreshToken !== token) {
    throw new AppError('Invalid refresh token', 401);
  }

  if (!user.isActive) throw new AppError('Account suspended', 403);

  const newAccessToken = generateAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  const newRefreshToken = generateRefreshToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken: newRefreshToken },
  });

  res.cookie('refreshToken', newRefreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({
    success: true,
    data: { accessToken: newAccessToken, refreshToken: newRefreshToken },
  });
};

// ─────────────────────────────────────────────────────────────
// LOGOUT
// ─────────────────────────────────────────────────────────────

export const logout = async (req: Request, res: Response): Promise<void> => {
  if (req.user) {
    await prisma.user.update({
      where: { id: req.user.userId },
      data: { refreshToken: null },
    });
  }
  res.clearCookie('refreshToken');
  res.json({ success: true, message: 'Logged out successfully' });
};

// ─────────────────────────────────────────────────────────────
// VERIFY EMAIL OTP
// ─────────────────────────────────────────────────────────────

export const verifyEmailOTP = async (req: Request, res: Response): Promise<void> => {
  const { otp } = req.body;
  const userId = req.user!.userId;

  const verification = await prisma.oTPVerification.findFirst({
    where: {
      userId,
      type: 'EMAIL',
      verified: false,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!verification) {
    throw new AppError('OTP expired or not found. Please request a new one.', 400);
  }

  if (verification.attempts >= 5) {
    throw new AppError('Too many failed attempts. Please request a new OTP.', 429);
  }

  if (verification.code !== otp) {
    await prisma.oTPVerification.update({
      where: { id: verification.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError('Invalid OTP', 400);
  }

  await prisma.oTPVerification.update({
    where: { id: verification.id },
    data: { verified: true },
  });

  const user = await prisma.user.update({
    where: { id: userId },
    data: { isEmailVerified: true },
    include: { student: true, teacher: true },
  });

  // Send welcome email
  const name = user.student?.firstName || user.teacher?.fullName || 'User';
  await sendEmail({
    to: user.email,
    subject: 'Welcome to EduLanka! 🎓',
    html: welcomeEmailTemplate(name, user.role),
  });

  // Update teacher verification level if applicable
  if (user.role === Role.TEACHER && user.teacher) {
    await prisma.teacher.update({
      where: { id: user.teacher.id },
      data: {
        verificationStatus: 'LEVEL1_COMPLETE',
        verificationLevel: 1,
      },
    });
  }

  res.json({
    success: true,
    message: 'Email verified successfully!',
    data: { isEmailVerified: true },
  });
};

// ─────────────────────────────────────────────────────────────
// RESEND EMAIL OTP
// ─────────────────────────────────────────────────────────────

export const resendEmailOTP = async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { student: true, teacher: true },
  });

  if (!user) throw new AppError('User not found', 404);
  if (user.isEmailVerified) throw new AppError('Email already verified', 400);

  const otp = generateOTP();
  await prisma.oTPVerification.create({
    data: {
      userId,
      type: 'EMAIL',
      code: otp,
      expiresAt: getOTPExpiry(10),
    },
  });

  const name = user.student?.firstName || user.teacher?.fullName || 'User';
  await sendEmail({
    to: user.email,
    subject: 'Your new EduLanka verification OTP',
    html: otpEmailTemplate(otp, name),
  });

  res.json({ success: true, message: 'OTP sent to your email' });
};

// ─────────────────────────────────────────────────────────────
// GET CURRENT USER
// ─────────────────────────────────────────────────────────────

export const getMe = async (req: Request, res: Response): Promise<void> => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    select: {
      id: true,
      email: true,
      role: true,
      isEmailVerified: true,
      isPhoneVerified: true,
      avatar: true,
      createdAt: true,
      student: true,
      teacher: {
        include: {
          educations: true,
          qualifications: true,
          subjects: true,
          mediums: true,
          methods: true,
          serviceAreas: true,
          availability: true,
          pricing: true,
          video: true,
        },
      },
    },
  });

  if (!user) throw new AppError('User not found', 404);

  res.json({ success: true, data: { user } });
};
