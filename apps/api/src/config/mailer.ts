import nodemailer from 'nodemailer';
import { env } from './env';

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: Number(env.SMTP_PORT),
  secure: Number(env.SMTP_PORT) === 465,
  auth: {
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
  },
});

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
}

export async function sendEmail({ to, subject, html }: EmailOptions): Promise<void> {
  if (!env.SMTP_USER) {
    console.log(`📧 [DEV] Email to ${to}: ${subject}`);
    return;
  }
  await transporter.sendMail({
    from: env.SMTP_FROM,
    to,
    subject,
    html,
  });
}

// ── Email Templates ──────────────────────────────────────────

export function otpEmailTemplate(otp: string, name: string): string {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style>
        body { font-family: 'Segoe UI', sans-serif; background: #f8fafc; margin: 0; padding: 0; }
        .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
        .header { background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 40px; text-align: center; }
        .header h1 { color: white; margin: 0; font-size: 28px; }
        .header p { color: rgba(255,255,255,0.85); margin: 8px 0 0; }
        .body { padding: 40px; }
        .otp-box { background: #f0f0ff; border: 2px dashed #6366f1; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0; }
        .otp { font-size: 48px; font-weight: 800; color: #6366f1; letter-spacing: 12px; }
        .footer { background: #f8fafc; padding: 24px 40px; text-align: center; color: #94a3b8; font-size: 14px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>🎓 EduLanka</h1>
          <p>Sri Lanka's #1 Education Marketplace</p>
        </div>
        <div class="body">
          <h2>Hello, ${name}! 👋</h2>
          <p>Your one-time password (OTP) for email verification is:</p>
          <div class="otp-box">
            <div class="otp">${otp}</div>
          </div>
          <p>This OTP is valid for <strong>10 minutes</strong>. Do not share it with anyone.</p>
          <p>If you did not request this, please ignore this email.</p>
        </div>
        <div class="footer">
          <p>© 2024 EduLanka. All rights reserved. | <a href="https://edulanka.lk">edulanka.lk</a></p>
        </div>
      </div>
    </body>
    </html>
  `;
}

export function welcomeEmailTemplate(name: string, role: string): string {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style>
        body { font-family: 'Segoe UI', sans-serif; background: #f8fafc; margin: 0; padding: 0; }
        .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
        .header { background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 40px; text-align: center; }
        .header h1 { color: white; margin: 0; font-size: 28px; }
        .body { padding: 40px; }
        .btn { display: inline-block; background: linear-gradient(135deg, #6366f1, #8b5cf6); color: white; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; margin: 16px 0; }
        .footer { background: #f8fafc; padding: 24px 40px; text-align: center; color: #94a3b8; font-size: 14px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>🎓 Welcome to EduLanka!</h1>
        </div>
        <div class="body">
          <h2>Ayubowan, ${name}! 🙏</h2>
          <p>Welcome to EduLanka — Sri Lanka's premier education marketplace. Your ${role.toLowerCase()} account has been created successfully.</p>
          ${role === 'TEACHER' ? '<p>Your profile is now under verification. Our team will review your documents and notify you within 24-48 hours.</p>' : ''}
          <a href="${env.FRONTEND_URL}/dashboard" class="btn">Go to Dashboard →</a>
        </div>
        <div class="footer">
          <p>© 2024 EduLanka. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;
}

export function bookingEmailTemplate(
  studentName: string,
  teacherName: string,
  status: string,
  details: string
): string {
  const statusColors: Record<string, string> = {
    APPROVED: '#10b981',
    REJECTED: '#ef4444',
    PENDING: '#f59e0b',
  };
  const color = statusColors[status] || '#6366f1';

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: 'Segoe UI', sans-serif; background: #f8fafc; }
        .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 16px; overflow: hidden; }
        .header { background: ${color}; padding: 40px; text-align: center; color: white; }
        .body { padding: 40px; }
        .status-badge { display: inline-block; background: ${color}20; color: ${color}; padding: 6px 16px; border-radius: 20px; font-weight: 600; }
        .footer { padding: 24px; text-align: center; color: #94a3b8; font-size: 14px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header"><h2>Booking ${status}</h2></div>
        <div class="body">
          <p>Dear ${studentName},</p>
          <p>Your booking with <strong>${teacherName}</strong> has been <span class="status-badge">${status}</span>.</p>
          <p>${details}</p>
        </div>
        <div class="footer"><p>© 2024 EduLanka</p></div>
      </div>
    </body>
    </html>
  `;
}
