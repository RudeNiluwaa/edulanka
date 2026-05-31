import { Router } from 'express';
import { authenticate, requireRole } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';

const router = Router();

// Teacher marks attendance
router.post('/', authenticate, requireRole('TEACHER'), async (req, res) => {
  const { bookingId, studentId, date, status, notes } = req.body;
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher not found', 404);

  const attendance = await prisma.attendance.create({
    data: { bookingId, teacherId: teacher.id, studentId, date: new Date(date), status, notes },
  });
  res.status(201).json({ success: true, data: { attendance } });
});

// Get attendance for a booking
router.get('/booking/:bookingId', authenticate, async (req, res) => {
  const attendance = await prisma.attendance.findMany({
    where: { bookingId: req.params.bookingId },
    include: { student: { select: { firstName: true, lastName: true } } },
    orderBy: { date: 'desc' },
  });
  res.json({ success: true, data: { attendance } });
});

// Student views their own attendance
router.get('/my', authenticate, requireRole('STUDENT'), async (req, res) => {
  const student = await prisma.student.findUnique({ where: { userId: req.user!.userId } });
  if (!student) throw new AppError('Student not found', 404);

  const attendance = await prisma.attendance.findMany({
    where: { studentId: student.id },
    include: { teacher: { select: { fullName: true } }, booking: true },
    orderBy: { date: 'desc' },
  });
  res.json({ success: true, data: { attendance } });
});

export default router;
