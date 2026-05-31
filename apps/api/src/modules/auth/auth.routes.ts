import { Router } from 'express';
import {
  registerStudent,
  registerTeacher,
  login,
  refreshToken,
  logout,
  verifyEmailOTP,
  resendEmailOTP,
  getMe,
} from './auth.controller';
import { authenticate } from '@/middleware/auth';
import { authRateLimiter, otpRateLimiter } from '@/middleware/rateLimiter';
import { validateRequest } from '@/middleware/validate';
import {
  registerStudentSchema,
  registerTeacherSchema,
  loginSchema,
  otpSchema,
} from './auth.validation';

const router = Router();

// Public routes
router.post('/register/student', authRateLimiter, validateRequest(registerStudentSchema), registerStudent);
router.post('/register/teacher', authRateLimiter, validateRequest(registerTeacherSchema), registerTeacher);
router.post('/login', authRateLimiter, validateRequest(loginSchema), login);
router.post('/refresh', refreshToken);

// Protected routes
router.post('/logout', authenticate, logout);
router.post('/verify-email', authenticate, otpRateLimiter, validateRequest(otpSchema), verifyEmailOTP);
router.post('/resend-email-otp', authenticate, otpRateLimiter, resendEmailOTP);
router.get('/me', authenticate, getMe);

export default router;
