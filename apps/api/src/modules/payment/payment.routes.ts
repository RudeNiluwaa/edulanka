import { Router } from 'express';
import { authenticate } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';
import { env } from '@/config/env';
import crypto from 'crypto';

const router = Router();

// POST /api/payments/initiate — Initiate PayHere payment
router.post('/initiate', authenticate, async (req, res) => {
  const { bookingId, gateway = 'PAYHERE' } = req.body;

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { student: { include: { user: true } }, teacher: true },
  });
  if (!booking) throw new AppError('Booking not found', 404);
  if (booking.status !== 'APPROVED') throw new AppError('Booking must be approved before payment', 400);

  const orderId = `EL-${bookingId.slice(0, 8)}-${Date.now()}`;

  // Create payment record
  const payment = await prisma.payment.create({
    data: {
      bookingId,
      amount: booking.amount,
      currency: 'LKR',
      gateway: gateway as never,
      status: 'PENDING',
      orderId,
    },
  });

  if (gateway === 'PAYHERE') {
    // PayHere hash: merchant_id + order_id + amount + currency + merchant_secret_md5
    const merchantId = env.PAYHERE_MERCHANT_ID || 'SANDBOX_MERCHANT';
    const secretMd5 = crypto
      .createHash('md5')
      .update(env.PAYHERE_MERCHANT_SECRET || 'SANDBOX_SECRET')
      .digest('hex')
      .toUpperCase();

    const amountFormatted = Number(booking.amount).toFixed(2);
    const hash = crypto
      .createHash('md5')
      .update(`${merchantId}${orderId}${amountFormatted}LKR${secretMd5}`)
      .digest('hex')
      .toUpperCase();

    res.json({
      success: true,
      data: {
        payment,
        gateway: 'PAYHERE',
        formData: {
          merchant_id: merchantId,
          return_url: `${env.FRONTEND_URL}/payment/success`,
          cancel_url: `${env.FRONTEND_URL}/payment/cancel`,
          notify_url: `${env.API_URL}/api/payments/webhook/payhere`,
          order_id: orderId,
          items: `EduLanka Tuition - ${booking.teacher.fullName}`,
          currency: 'LKR',
          amount: amountFormatted,
          first_name: booking.student.firstName,
          last_name: booking.student.lastName,
          email: booking.student.user.email,
          phone: booking.student.phone || '',
          address: booking.student.city || 'Sri Lanka',
          city: booking.student.city || 'Colombo',
          country: 'Sri Lanka',
          hash,
          sandbox: env.PAYHERE_SANDBOX === 'true',
        },
      },
    });
  } else {
    res.json({ success: true, data: { payment, gateway } });
  }
});

// POST /api/payments/webhook/payhere — PayHere callback
router.post('/webhook/payhere', async (req, res) => {
  const { merchant_id, order_id, payment_id, payhere_amount, payhere_currency, status_code, md5sig } = req.body;

  // Verify signature
  const secretMd5 = crypto
    .createHash('md5')
    .update(env.PAYHERE_MERCHANT_SECRET || 'SANDBOX_SECRET')
    .digest('hex')
    .toUpperCase();

  const localSig = crypto
    .createHash('md5')
    .update(`${merchant_id}${order_id}${payhere_amount}${payhere_currency}${status_code}${secretMd5}`)
    .digest('hex')
    .toUpperCase();

  if (localSig !== md5sig) {
    res.status(400).json({ success: false, message: 'Invalid signature' });
    return;
  }

  if (status_code === '2') {
    // Payment successful
    const payment = await prisma.payment.update({
      where: { orderId: order_id },
      data: { status: 'COMPLETED', transactionId: payment_id, paidAt: new Date() },
      include: { booking: { include: { student: { include: { user: true } } } } },
    });

    await prisma.booking.update({ where: { id: payment.bookingId }, data: { status: 'APPROVED' } });

    await prisma.notification.create({
      data: {
        userId: payment.booking.student.userId,
        type: 'PAYMENT_SUCCESS',
        title: '💳 Payment Successful!',
        message: `Payment of LKR ${payhere_amount} was successful. Your booking is confirmed.`,
        metadata: { paymentId: payment.id, orderId: order_id },
      },
    });
  } else if (status_code === '0') {
    await prisma.payment.update({ where: { orderId: order_id }, data: { status: 'PENDING' } });
  } else {
    await prisma.payment.update({ where: { orderId: order_id }, data: { status: 'FAILED' } });
  }

  res.json({ success: true });
});

// GET /api/payments/:id/receipt
router.get('/:id/receipt', authenticate, async (req, res) => {
  const payment = await prisma.payment.findUnique({
    where: { id: req.params.id },
    include: {
      booking: {
        include: { student: { include: { user: true } }, teacher: true },
      },
    },
  });
  if (!payment) throw new AppError('Payment not found', 404);
  res.json({ success: true, data: { payment } });
});

// GET /api/payments — Payment history
router.get('/', authenticate, async (req, res) => {
  const payments = await prisma.payment.findMany({
    include: { booking: { include: { student: true, teacher: true } } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  res.json({ success: true, data: { payments } });
});

export default router;
