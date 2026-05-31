import { Router } from 'express';
import { authenticate, requireRole } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';

const router = Router();

// GET /api/students/profile
router.get('/profile', authenticate, requireRole('STUDENT'), async (req, res) => {
  const student = await prisma.student.findUnique({
    where: { userId: req.user!.userId },
    include: { user: { select: { email: true, avatar: true, isEmailVerified: true, isPhoneVerified: true } } },
  });
  if (!student) throw new AppError('Student profile not found', 404);
  res.json({ success: true, data: { student } });
});

// PUT /api/students/profile
router.put('/profile', authenticate, requireRole('STUDENT'), async (req, res) => {
  const { firstName, lastName, phone, district, city } = req.body;
  const student = await prisma.student.update({
    where: { userId: req.user!.userId },
    data: { firstName, lastName, phone, district, city },
  });
  res.json({ success: true, data: { student } });
});

// GET /api/students/saved-teachers
router.get('/saved-teachers', authenticate, requireRole('STUDENT'), async (req, res) => {
  const student = await prisma.student.findUnique({ where: { userId: req.user!.userId } });
  if (!student) throw new AppError('Student not found', 404);

  const saved = await prisma.savedTeacher.findMany({
    where: { studentId: student.id },
    include: {
      teacher: {
        include: {
          user: { select: { email: true, avatar: true } },
          subjects: true,
          mediums: true,
          methods: true,
          pricing: true,
        },
      },
    },
  });
  res.json({ success: true, data: { savedTeachers: saved.map((s) => s.teacher) } });
});

// POST /api/students/save/:teacherId
router.post('/save/:teacherId', authenticate, requireRole('STUDENT'), async (req, res) => {
  const student = await prisma.student.findUnique({ where: { userId: req.user!.userId } });
  if (!student) throw new AppError('Student not found', 404);

  const existing = await prisma.savedTeacher.findUnique({
    where: { studentId_teacherId: { studentId: student.id, teacherId: req.params.teacherId } },
  });

  if (existing) {
    await prisma.savedTeacher.delete({ where: { id: existing.id } });
    res.json({ success: true, message: 'Teacher removed from saved list', data: { saved: false } });
  } else {
    await prisma.savedTeacher.create({ data: { studentId: student.id, teacherId: req.params.teacherId } });
    res.json({ success: true, message: 'Teacher saved successfully', data: { saved: true } });
  }
});

// GET /api/students/bookings
router.get('/bookings', authenticate, requireRole('STUDENT'), async (req, res) => {
  const student = await prisma.student.findUnique({ where: { userId: req.user!.userId } });
  if (!student) throw new AppError('Student not found', 404);

  const bookings = await prisma.booking.findMany({
    where: { studentId: student.id },
    include: { teacher: { include: { user: { select: { email: true, avatar: true } } } }, payment: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ success: true, data: { bookings } });
});

// POST /api/students/ai-match
router.post('/ai-match', authenticate, requireRole('STUDENT'), async (req, res) => {
  const { grade, subject, medium, budget, method } = req.body;

  // Rule-based AI matching algorithm
  const teachers = await prisma.teacher.findMany({
    where: {
      isVerified: true,
      user: { isActive: true },
      ...(medium ? { mediums: { some: { medium: medium } } } : {}),
      ...(method ? { methods: { some: { method: method } } } : {}),
      ...(grade
        ? {
            subjects: {
              some: {
                category: grade,
                subjects: { has: subject },
              },
            },
          }
        : {}),
    },
    include: {
      user: { select: { avatar: true } },
      subjects: true,
      mediums: true,
      methods: true,
      pricing: true,
      serviceAreas: true,
    },
    take: 20,
  });

  // Scoring algorithm
  const scored = teachers
    .map((teacher) => {
      let score = 0;

      // Rating weight (max 40 points)
      score += Number(teacher.averageRating) * 8;

      // Budget match (max 20 points)
      if (budget) {
        const relevantPricing = teacher.pricing.find((p) => !method || p.method === method);
        if (relevantPricing) {
          const fee = Number(relevantPricing.monthlyFee);
          if (fee <= budget) score += 20;
          else if (fee <= budget * 1.2) score += 10;
        }
      }

      // Review count weight (max 20 points)
      score += Math.min(teacher.totalReviews * 2, 20);

      // Experience (bookings) weight (max 20 points)
      score += Math.min(teacher.totalBookings / 10, 20);

      return { ...teacher, matchScore: Math.round(score) };
    })
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 5);

  res.json({ success: true, data: { teachers: scored } });
});

export default router;
