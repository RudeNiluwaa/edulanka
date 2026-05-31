import { Router } from 'express';
import { authenticate, requireRole } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';

const router = Router();

// All admin routes require ADMIN role
router.use(authenticate, requireRole('ADMIN'));

// GET /api/admin/dashboard
router.get('/dashboard', async (_req, res) => {
  const [
    totalTeachers,
    totalStudents,
    verifiedTeachers,
    pendingVerifications,
    activeBookings,
    completedBookings,
  ] = await Promise.all([
    prisma.teacher.count(),
    prisma.student.count(),
    prisma.teacher.count({ where: { isVerified: true } }),
    prisma.teacher.count({ where: { verificationStatus: { not: 'VERIFIED' } } }),
    prisma.booking.count({ where: { status: 'APPROVED' } }),
    prisma.booking.count({ where: { status: 'COMPLETED' } }),
  ]);

  const monthlyRevenue = await prisma.payment.aggregate({
    where: {
      status: 'COMPLETED',
      createdAt: { gte: new Date(new Date().setDate(1)) },
    },
    _sum: { amount: true },
  });

  const recentTeachers = await prisma.teacher.findMany({
    include: { user: { select: { email: true, avatar: true, createdAt: true } } },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });

  const pendingVideoApprovals = await prisma.teachingVideo.count({ where: { adminApproved: false } });
  const pendingDocApprovals = await prisma.verificationDocument.count({ where: { adminReviewed: false } });

  res.json({
    success: true,
    data: {
      stats: {
        totalTeachers,
        totalStudents,
        verifiedTeachers,
        pendingVerifications,
        activeBookings,
        completedBookings,
        monthlyRevenue: monthlyRevenue._sum.amount || 0,
        pendingVideoApprovals,
        pendingDocApprovals,
      },
      recentTeachers,
    },
  });
});

// GET /api/admin/teachers
router.get('/teachers', async (req, res) => {
  const { page = '1', limit = '20', status, search } = req.query as Record<string, string>;
  const skip = (Number(page) - 1) * Number(limit);

  const where = {
    ...(status ? { verificationStatus: status as never } : {}),
    ...(search
      ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' as const } },
            { user: { email: { contains: search, mode: 'insensitive' as const } } },
            { nic: { contains: search } },
          ],
        }
      : {}),
  };

  const [teachers, total] = await Promise.all([
    prisma.teacher.findMany({
      where,
      include: {
        user: { select: { email: true, avatar: true, isActive: true, createdAt: true } },
        video: true,
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: Number(limit),
    }),
    prisma.teacher.count({ where }),
  ]);

  res.json({
    success: true,
    data: { teachers, pagination: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) } },
  });
});

// GET /api/admin/students
router.get('/students', async (req, res) => {
  const { page = '1', limit = '20', search } = req.query as Record<string, string>;
  const skip = (Number(page) - 1) * Number(limit);

  const where = search
    ? {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' as const } },
          { lastName: { contains: search, mode: 'insensitive' as const } },
          { user: { email: { contains: search, mode: 'insensitive' as const } } },
        ],
      }
    : {};

  const [students, total] = await Promise.all([
    prisma.student.findMany({
      where,
      include: { user: { select: { email: true, isActive: true, createdAt: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: Number(limit),
    }),
    prisma.student.count({ where }),
  ]);

  res.json({
    success: true,
    data: { students, pagination: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) } },
  });
});

// POST /api/admin/teachers/:id/approve
router.post('/teachers/:id/approve', async (req, res) => {
  const teacher = await prisma.teacher.update({
    where: { id: req.params.id },
    data: { verificationStatus: 'VERIFIED', verificationLevel: 4, isVerified: true },
    include: { user: true },
  });

  await prisma.notification.create({
    data: {
      userId: teacher.userId,
      type: 'ACCOUNT_APPROVED',
      title: '🎉 Your account has been approved!',
      message: 'Congratulations! Your teacher profile has been verified. Students can now find and book you.',
    },
  });

  await prisma.adminAction.create({
    data: { adminId: req.user!.userId, targetUserId: teacher.userId, action: 'APPROVE_TEACHER', reason: req.body.reason },
  });

  res.json({ success: true, message: 'Teacher approved successfully' });
});

// POST /api/admin/teachers/:id/reject
router.post('/teachers/:id/reject', async (req, res) => {
  const { reason } = req.body;
  const teacher = await prisma.teacher.update({
    where: { id: req.params.id },
    data: { verificationStatus: 'REJECTED' },
  });

  await prisma.notification.create({
    data: {
      userId: teacher.userId,
      type: 'VERIFICATION_UPDATE',
      title: 'Verification Update',
      message: `Your verification has been rejected. Reason: ${reason || 'Please contact support.'}`,
    },
  });

  await prisma.adminAction.create({
    data: { adminId: req.user!.userId, targetUserId: teacher.userId, action: 'REJECT_TEACHER', reason },
  });

  res.json({ success: true, message: 'Teacher rejected' });
});

// POST /api/admin/users/:id/suspend
router.post('/users/:id/suspend', async (req, res) => {
  const { reason } = req.body;
  const user = await prisma.user.update({
    where: { id: req.params.id },
    data: { isActive: false },
  });

  await prisma.adminAction.create({
    data: { adminId: req.user!.userId, targetUserId: user.id, action: 'SUSPEND_USER', reason },
  });

  res.json({ success: true, message: 'User suspended' });
});

// POST /api/admin/users/:id/activate
router.post('/users/:id/activate', async (req, res) => {
  const user = await prisma.user.update({
    where: { id: req.params.id },
    data: { isActive: true },
  });

  await prisma.adminAction.create({
    data: { adminId: req.user!.userId, targetUserId: user.id, action: 'ACTIVATE_USER' },
  });

  res.json({ success: true, message: 'User activated' });
});

// GET /api/admin/verifications/videos
router.get('/verifications/videos', async (_req, res) => {
  const videos = await prisma.teachingVideo.findMany({
    where: { adminApproved: false },
    include: { teacher: { select: { fullName: true, id: true, user: { select: { email: true } } } } },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ success: true, data: { videos } });
});

// POST /api/admin/verifications/videos/:id/approve
router.post('/verifications/videos/:id/approve', async (req, res) => {
  const video = await prisma.teachingVideo.update({
    where: { id: req.params.id },
    data: { adminApproved: true, approvedBy: req.user!.userId, approvedAt: new Date() },
    include: { teacher: true },
  });

  await prisma.notification.create({
    data: {
      userId: video.teacher.userId,
      type: 'VERIFICATION_UPDATE',
      title: '✅ Teaching video approved!',
      message: 'Your teaching video has been approved and is now visible to students.',
    },
  });

  res.json({ success: true, message: 'Video approved' });
});

// GET /api/admin/verifications/documents
router.get('/verifications/documents', async (_req, res) => {
  const docs = await prisma.verificationDocument.findMany({
    where: { adminReviewed: false },
    include: { teacher: { select: { fullName: true, id: true } } },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ success: true, data: { documents: docs } });
});

// POST /api/admin/verifications/documents/:id/review
router.post('/verifications/documents/:id/review', async (req, res) => {
  const { approved, notes } = req.body;
  await prisma.verificationDocument.update({
    where: { id: req.params.id },
    data: { adminReviewed: true, approved, notes, reviewedBy: req.user!.userId, reviewedAt: new Date() },
  });
  res.json({ success: true, message: `Document ${approved ? 'approved' : 'rejected'}` });
});

// DELETE /api/admin/users/:id
router.delete('/users/:id', async (req, res) => {
  await prisma.user.delete({ where: { id: req.params.id } });
  res.json({ success: true, message: 'User deleted permanently' });
});

export default router;
