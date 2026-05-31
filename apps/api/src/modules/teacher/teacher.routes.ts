import { Router } from 'express';
import { authenticate, requireRole, optionalAuth } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';
import { uploadImage, uploadDocument, uploadVideo } from '@/middleware/upload';
import { cloudinary, uploadFolders } from '@/config/cloudinary';
import { Prisma } from '@prisma/client';

const router = Router();

// ─────────────────────────────────────────────────────────────
// PUBLIC: Search Teachers
// ─────────────────────────────────────────────────────────────
router.get('/search', optionalAuth, async (req, res) => {
  const {
    category, subject, medium, method,
    district, city, minRating, maxFee, minFee,
    isVerified, page = '1', limit = '12', sort = 'rating',
  } = req.query as Record<string, string>;

  const skip = (Number(page) - 1) * Number(limit);

  const where: Prisma.TeacherWhereInput = {
    user: { isActive: true },
    ...(isVerified === 'true' ? { isVerified: true } : {}),
    ...(district ? { serviceAreas: { some: { district } } } : {}),
    ...(city ? { serviceAreas: { some: { city } } } : {}),
    ...(medium ? { mediums: { some: { medium: medium as never } } } : {}),
    ...(method ? { methods: { some: { method: method as never } } } : {}),
    ...(category ? { subjects: { some: { category: category as never } } } : {}),
    ...(subject ? { subjects: { some: { subjects: { has: subject } } } } : {}),
    ...(minRating ? { averageRating: { gte: new Prisma.Decimal(minRating) } } : {}),
  };

  const orderBy: Prisma.TeacherOrderByWithRelationInput =
    sort === 'rating' ? { averageRating: 'desc' }
    : sort === 'experience' ? { totalBookings: 'desc' }
    : sort === 'newest' ? { createdAt: 'desc' }
    : { averageRating: 'desc' };

  const [teachers, total] = await Promise.all([
    prisma.teacher.findMany({
      where,
      include: {
        user: { select: { email: true, avatar: true } },
        subjects: true,
        mediums: true,
        methods: true,
        pricing: true,
        serviceAreas: true,
        video: { select: { url: true, thumbnailUrl: true, adminApproved: true } },
      },
      orderBy,
      skip,
      take: Number(limit),
    }),
    prisma.teacher.count({ where }),
  ]);

  res.json({
    success: true,
    data: {
      teachers,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / Number(limit)),
      },
    },
  });
});

// PUBLIC: Get teacher by ID
router.get('/:id', optionalAuth, async (req, res) => {
  const teacher = await prisma.teacher.findUnique({
    where: { id: req.params.id },
    include: {
      user: { select: { email: true, avatar: true, createdAt: true } },
      educations: true,
      qualifications: true,
      subjects: true,
      mediums: true,
      methods: true,
      serviceAreas: true,
      availability: true,
      pricing: true,
      video: true,
      reviews: {
        where: { adminApproved: true, isHidden: false },
        include: { student: { select: { firstName: true, lastName: true, user: { select: { avatar: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      },
    },
  });

  if (!teacher) throw new AppError('Teacher not found', 404);

  // Increment profile views
  await prisma.teacher.update({
    where: { id: req.params.id },
    data: { profileViews: { increment: 1 } },
  });

  res.json({ success: true, data: { teacher } });
});

// PUBLIC: Compare teachers (up to 3)
router.post('/compare', async (req, res) => {
  const { teacherIds } = req.body as { teacherIds: string[] };

  if (!Array.isArray(teacherIds) || teacherIds.length < 2 || teacherIds.length > 3) {
    throw new AppError('Please provide 2 to 3 teacher IDs for comparison', 400);
  }

  const teachers = await prisma.teacher.findMany({
    where: { id: { in: teacherIds } },
    include: {
      user: { select: { avatar: true } },
      educations: true,
      subjects: true,
      mediums: true,
      methods: true,
      pricing: true,
      serviceAreas: true,
    },
  });

  res.json({ success: true, data: { teachers } });
});

// PROTECTED: Teacher profile update
router.put('/profile', authenticate, requireRole('TEACHER'), async (req, res) => {
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher profile not found', 404);

  const { bio, district, city, gender, dateOfBirth } = req.body;

  const updated = await prisma.teacher.update({
    where: { id: teacher.id },
    data: {
      bio,
      district,
      city,
      gender,
      dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
    },
  });

  res.json({ success: true, data: { teacher: updated } });
});

// PROTECTED: Upload profile photo
router.post(
  '/profile/photo',
  authenticate,
  requireRole('TEACHER'),
  uploadImage.single('photo'),
  async (req, res) => {
    if (!req.file) throw new AppError('No file uploaded', 400);
    const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
    if (!teacher) throw new AppError('Teacher not found', 404);

    const b64 = Buffer.from(req.file.buffer).toString('base64');
    const dataURI = `data:${req.file.mimetype};base64,${b64}`;
    const result = await cloudinary.uploader.upload(dataURI, {
      folder: uploadFolders.PROFILE_PHOTOS,
      transformation: [{ width: 400, height: 400, crop: 'fill' }],
    });

    await prisma.teacher.update({ where: { id: teacher.id }, data: { profilePhoto: result.secure_url } });
    await prisma.user.update({ where: { id: req.user!.userId }, data: { avatar: result.secure_url } });

    res.json({ success: true, data: { photoUrl: result.secure_url } });
  }
);

// PROTECTED: Update subjects
router.put('/profile/subjects', authenticate, requireRole('TEACHER'), async (req, res) => {
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher not found', 404);

  const { subjects } = req.body as { subjects: Array<{ category: string; subjects: string[] }> };

  // Delete existing and recreate
  await prisma.teacherSubject.deleteMany({ where: { teacherId: teacher.id } });
  await prisma.teacherSubject.createMany({
    data: subjects.map((s) => ({ teacherId: teacher.id, category: s.category as never, subjects: s.subjects })),
  });

  res.json({ success: true, message: 'Subjects updated' });
});

// PROTECTED: Update availability
router.put('/profile/availability', authenticate, requireRole('TEACHER'), async (req, res) => {
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher not found', 404);

  const { availability } = req.body as {
    availability: Array<{ dayOfWeek: number; startTime: string; endTime: string; isAvailable: boolean }>;
  };

  await prisma.teacherAvailability.deleteMany({ where: { teacherId: teacher.id } });
  await prisma.teacherAvailability.createMany({
    data: availability.map((a) => ({ teacherId: teacher.id, ...a })),
  });

  res.json({ success: true, message: 'Availability updated' });
});

// PROTECTED: Update pricing
router.put('/profile/pricing', authenticate, requireRole('TEACHER'), async (req, res) => {
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher not found', 404);

  const { pricing } = req.body as { pricing: Array<{ method: string; monthlyFee: number }> };

  for (const p of pricing) {
    await prisma.teacherPricing.upsert({
      where: { teacherId_method: { teacherId: teacher.id, method: p.method as never } },
      update: { monthlyFee: p.monthlyFee },
      create: { teacherId: teacher.id, method: p.method as never, monthlyFee: p.monthlyFee },
    });
  }

  res.json({ success: true, message: 'Pricing updated' });
});

// PROTECTED: Upload verification document
router.post(
  '/verification/document',
  authenticate,
  requireRole('TEACHER'),
  uploadDocument.single('document'),
  async (req, res) => {
    if (!req.file) throw new AppError('No file uploaded', 400);
    const { type } = req.body;

    const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
    if (!teacher) throw new AppError('Teacher not found', 404);

    const b64 = Buffer.from(req.file.buffer).toString('base64');
    const dataURI = `data:${req.file.mimetype};base64,${b64}`;
    const result = await cloudinary.uploader.upload(dataURI, {
      folder: uploadFolders.NIC_DOCS,
    });

    const doc = await prisma.verificationDocument.create({
      data: {
        teacherId: teacher.id,
        type: type as never,
        fileUrl: result.secure_url,
        cloudinaryId: result.public_id,
      },
    });

    res.status(201).json({ success: true, data: { document: doc } });
  }
);

// PROTECTED: Upload teaching video
router.post(
  '/verification/video',
  authenticate,
  requireRole('TEACHER'),
  uploadVideo.single('video'),
  async (req, res) => {
    if (!req.file) throw new AppError('No video file uploaded', 400);

    const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
    if (!teacher) throw new AppError('Teacher not found', 404);

    // Check duration constraint (500MB max already enforced by multer)
    const b64 = Buffer.from(req.file.buffer).toString('base64');
    const dataURI = `data:${req.file.mimetype};base64,${b64}`;

    const result = await cloudinary.uploader.upload(dataURI, {
      folder: uploadFolders.TEACHING_VIDEOS,
      resource_type: 'video',
      eager: [{ width: 640, height: 360, crop: 'fill', format: 'mp4' }],
    });

    // Delete existing video if any
    if (teacher.video) {
      await cloudinary.uploader.destroy(teacher.video.cloudinaryId, { resource_type: 'video' });
    }

    const video = await prisma.teachingVideo.upsert({
      where: { teacherId: teacher.id },
      update: {
        cloudinaryId: result.public_id,
        url: result.secure_url,
        sizeMb: req.file.size / (1024 * 1024),
        adminApproved: false,
        approvedAt: null,
      },
      create: {
        teacherId: teacher.id,
        cloudinaryId: result.public_id,
        url: result.secure_url,
        sizeMb: req.file.size / (1024 * 1024),
      },
    });

    res.status(201).json({
      success: true,
      message: 'Video uploaded. Pending admin approval.',
      data: { video },
    });
  }
);

// PROTECTED: Teacher dashboard stats
router.get('/dashboard/stats', authenticate, requireRole('TEACHER'), async (req, res) => {
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher not found', 404);

  const [pendingBookings, activeBookings, recentBookings] = await Promise.all([
    prisma.booking.count({ where: { teacherId: teacher.id, status: 'PENDING' } }),
    prisma.booking.count({ where: { teacherId: teacher.id, status: 'APPROVED' } }),
    prisma.booking.findMany({
      where: { teacherId: teacher.id },
      include: { student: { select: { firstName: true, lastName: true, user: { select: { avatar: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ]);

  res.json({
    success: true,
    data: {
      stats: {
        totalStudents: teacher.totalStudents,
        totalBookings: teacher.totalBookings,
        monthlyEarnings: teacher.monthlyEarnings,
        averageRating: teacher.averageRating,
        totalReviews: teacher.totalReviews,
        profileViews: teacher.profileViews,
        videoViews: teacher.videoViews,
        pendingBookings,
        activeBookings,
        verificationLevel: teacher.verificationLevel,
        isVerified: teacher.isVerified,
      },
      recentBookings,
    },
  });
});

export default router;
