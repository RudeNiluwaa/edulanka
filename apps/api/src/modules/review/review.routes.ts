import { Router } from 'express';
import { authenticate, requireRole } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';

const router = Router();

// POST /api/reviews — Student submits review
router.post('/', authenticate, requireRole('STUDENT'), async (req, res) => {
  const { teacherId, bookingId, rating, comment } = req.body;
  const student = await prisma.student.findUnique({ where: { userId: req.user!.userId } });
  if (!student) throw new AppError('Student not found', 404);

  if (rating < 1 || rating > 5) throw new AppError('Rating must be between 1 and 5', 400);

  const existing = await prisma.review.findUnique({ where: { bookingId } });
  if (existing) throw new AppError('You have already reviewed this booking', 409);

  const review = await prisma.review.create({
    data: { studentId: student.id, teacherId, bookingId, rating, comment },
  });

  // Recalculate teacher average rating
  const stats = await prisma.review.aggregate({
    where: { teacherId, adminApproved: true, isHidden: false },
    _avg: { rating: true },
    _count: true,
  });

  await prisma.teacher.update({
    where: { id: teacherId },
    data: { averageRating: stats._avg.rating || 0, totalReviews: stats._count },
  });

  await prisma.notification.create({
    data: {
      userId: (await prisma.teacher.findUnique({ where: { id: teacherId } }))!.userId,
      type: 'REVIEW_RECEIVED',
      title: '⭐ New Review!',
      message: `You received a ${rating}-star review.`,
    },
  });

  res.status(201).json({ success: true, data: { review } });
});

// GET /api/reviews/teacher/:teacherId
router.get('/teacher/:teacherId', async (req, res) => {
  const reviews = await prisma.review.findMany({
    where: { teacherId: req.params.teacherId, adminApproved: true, isHidden: false },
    include: {
      student: {
        select: {
          firstName: true, lastName: true,
          user: { select: { avatar: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ success: true, data: { reviews } });
});

// PUT /api/reviews/:id/hide — Admin moderates review
router.put('/:id/hide', authenticate, requireRole('ADMIN'), async (req, res) => {
  await prisma.review.update({ where: { id: req.params.id }, data: { isHidden: true } });
  res.json({ success: true, message: 'Review hidden' });
});

export default router;
