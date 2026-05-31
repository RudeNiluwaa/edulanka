import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import morgan from 'morgan';

import { env } from '@/config/env';
import { globalRateLimiter } from '@/middleware/rateLimiter';
import { errorHandler, notFound } from '@/middleware/errorHandler';

// Route imports
import authRoutes from '@/modules/auth/auth.routes';
import studentRoutes from '@/modules/student/student.routes';
import teacherRoutes from '@/modules/teacher/teacher.routes';
import adminRoutes from '@/modules/admin/admin.routes';
import bookingRoutes from '@/modules/booking/booking.routes';
import paymentRoutes from '@/modules/payment/payment.routes';
import messageRoutes from '@/modules/messaging/message.routes';
import homeworkRoutes from '@/modules/homework/homework.routes';
import attendanceRoutes from '@/modules/attendance/attendance.routes';
import reviewRoutes from '@/modules/review/review.routes';
import notificationRoutes from '@/modules/notification/notification.routes';
import uploadRoutes from '@/modules/upload/upload.routes';

const app = express();

// ── Security Middleware ──────────────────────────────────────
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https://res.cloudinary.com'],
        scriptSrc: ["'self'"],
      },
    },
  })
);

app.use(
  cors({
    origin: [env.FRONTEND_URL, 'http://localhost:3000'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ── General Middleware ───────────────────────────────────────
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
app.use(morgan(env.NODE_ENV === 'development' ? 'dev' : 'combined'));

// ── Rate Limiting ────────────────────────────────────────────
app.use('/api', globalRateLimiter);

// ── Health Check ─────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({
    status: 'healthy',
    service: 'EduLanka API',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
  });
});

// ── API Routes ────────────────────────────────────────────────
const API = '/api';
app.use(`${API}/auth`, authRoutes);
app.use(`${API}/students`, studentRoutes);
app.use(`${API}/teachers`, teacherRoutes);
app.use(`${API}/admin`, adminRoutes);
app.use(`${API}/bookings`, bookingRoutes);
app.use(`${API}/payments`, paymentRoutes);
app.use(`${API}/messages`, messageRoutes);
app.use(`${API}/homework`, homeworkRoutes);
app.use(`${API}/attendance`, attendanceRoutes);
app.use(`${API}/reviews`, reviewRoutes);
app.use(`${API}/notifications`, notificationRoutes);
app.use(`${API}/upload`, uploadRoutes);

// ── Error Handling ───────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

export default app;
