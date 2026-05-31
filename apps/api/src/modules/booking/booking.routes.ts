import { Router } from 'express';
import { authenticate, requireRole } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';

const router = Router();

// POST /api/bookings — Student creates booking
router.post('/', authenticate, requireRole('STUDENT'), async (req, res) => {
  const { teacherId, method, startDate, timeSlot, amount, notes } = req.body;

  const student = await prisma.student.findUnique({ where: { userId: req.user!.userId } });
  if (!student) throw new AppError('Student not found', 404);

  // Duplicate booking check
  const duplicate = await prisma.booking.findFirst({
    where: {
      studentId: student.id,
      teacherId,
      status: { in: ['PENDING', 'APPROVED'] },
      startDate: new Date(startDate),
      timeSlot,
    },
  });
  if (duplicate) throw new AppError('You already have a booking for this time slot', 409);

  // Overlapping booking check (teacher side)
  const overlap = await prisma.booking.findFirst({
    where: {
      teacherId,
      status: { in: ['PENDING', 'APPROVED'] },
      startDate: new Date(startDate),
      timeSlot,
    },
  });
  if (overlap) throw new AppError('This time slot is already booked', 409);

  const booking = await prisma.booking.create({
    data: {
      studentId: student.id,
      teacherId,
      method,
      startDate: new Date(startDate),
      timeSlot,
      amount,
      notes,
    },
    include: { teacher: { include: { user: true } } },
  });

  // Notify teacher
  await prisma.notification.create({
    data: {
      userId: booking.teacher.userId,
      type: 'BOOKING_REQUEST',
      title: '📚 New Booking Request',
      message: `${student.firstName} ${student.lastName} has sent you a booking request.`,
      metadata: { bookingId: booking.id },
    },
  });

  res.status(201).json({ success: true, message: 'Booking request sent', data: { booking } });
});

// GET /api/bookings — Get bookings (student or teacher)
router.get('/', authenticate, async (req, res) => {
  const { status } = req.query as { status?: string };

  let bookings;
  if (req.user!.role === 'STUDENT') {
    const student = await prisma.student.findUnique({ where: { userId: req.user!.userId } });
    if (!student) throw new AppError('Student not found', 404);
    bookings = await prisma.booking.findMany({
      where: { studentId: student.id, ...(status ? { status: status as never } : {}) },
      include: {
        teacher: { include: { user: { select: { email: true, avatar: true } } } },
        payment: true,
        review: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  } else if (req.user!.role === 'TEACHER') {
    const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
    if (!teacher) throw new AppError('Teacher not found', 404);
    bookings = await prisma.booking.findMany({
      where: { teacherId: teacher.id, ...(status ? { status: status as never } : {}) },
      include: {
        student: { include: { user: { select: { email: true, avatar: true } } } },
        payment: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  } else {
    // Admin sees all
    bookings = await prisma.booking.findMany({
      include: {
        student: true,
        teacher: true,
        payment: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  res.json({ success: true, data: { bookings } });
});

// PUT /api/bookings/:id/approve — Teacher approves
router.put('/:id/approve', authenticate, requireRole('TEACHER'), async (req, res) => {
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher not found', 404);

  const booking = await prisma.booking.findFirst({
    where: { id: req.params.id, teacherId: teacher.id, status: 'PENDING' },
    include: { student: { include: { user: true } } },
  });
  if (!booking) throw new AppError('Booking not found', 404);

  const updated = await prisma.booking.update({
    where: { id: req.params.id },
    data: { status: 'APPROVED' },
  });

  // Increment teacher's total students (if unique student)
  await prisma.teacher.update({
    where: { id: teacher.id },
    data: { totalBookings: { increment: 1 } },
  });

  await prisma.notification.create({
    data: {
      userId: booking.student.userId,
      type: 'BOOKING_APPROVED',
      title: '✅ Booking Approved!',
      message: `Your booking with ${teacher.fullName} has been approved.`,
      metadata: { bookingId: booking.id },
    },
  });

  res.json({ success: true, message: 'Booking approved', data: { booking: updated } });
});

// PUT /api/bookings/:id/reject — Teacher rejects
router.put('/:id/reject', authenticate, requireRole('TEACHER'), async (req, res) => {
  const { reason } = req.body;
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher not found', 404);

  const booking = await prisma.booking.findFirst({
    where: { id: req.params.id, teacherId: teacher.id, status: 'PENDING' },
    include: { student: { include: { user: true } } },
  });
  if (!booking) throw new AppError('Booking not found', 404);

  const updated = await prisma.booking.update({
    where: { id: req.params.id },
    data: { status: 'REJECTED', rejectionReason: reason },
  });

  await prisma.notification.create({
    data: {
      userId: booking.student.userId,
      type: 'BOOKING_REJECTED',
      title: 'Booking Rejected',
      message: `Your booking with ${teacher.fullName} was not accepted. ${reason ? `Reason: ${reason}` : ''}`,
      metadata: { bookingId: booking.id },
    },
  });

  res.json({ success: true, message: 'Booking rejected', data: { booking: updated } });
});

// PUT /api/bookings/:id/cancel — Student or teacher cancels
router.put('/:id/cancel', authenticate, async (req, res) => {
  const booking = await prisma.booking.findUnique({ where: { id: req.params.id } });
  if (!booking) throw new AppError('Booking not found', 404);
  if (['COMPLETED', 'CANCELLED'].includes(booking.status)) {
    throw new AppError('Cannot cancel this booking', 400);
  }

  await prisma.booking.update({
    where: { id: req.params.id },
    data: { status: 'CANCELLED' },
  });

  res.json({ success: true, message: 'Booking cancelled' });
});

export default router;
