import rateLimit from 'express-rate-limit';
import { AppError } from '@/utils/AppError';

// Global rate limiter: 100 requests per 15 minutes
export const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again later.',
  handler: (_req, _res, next) => {
    next(new AppError('Too many requests, please try again later.', 429));
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Strict rate limiter for auth endpoints: 10 per 15 minutes
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many authentication attempts, please try again later.',
  handler: (_req, _res, next) => {
    next(new AppError('Too many authentication attempts. Please wait 15 minutes.', 429));
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// OTP rate limiter: 5 per hour
export const otpRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  handler: (_req, _res, next) => {
    next(new AppError('Too many OTP requests. Please wait an hour.', 429));
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Upload rate limiter: 20 per hour
export const uploadRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  handler: (_req, _res, next) => {
    next(new AppError('Upload limit exceeded. Please try again later.', 429));
  },
  standardHeaders: true,
  legacyHeaders: false,
});
