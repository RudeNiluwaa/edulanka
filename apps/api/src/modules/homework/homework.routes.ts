import { Router } from 'express';
import { authenticate, requireRole } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';
import { uploadDocument } from '@/middleware/upload';
import { cloudinary, uploadFolders } from '@/config/cloudinary';

const router = Router();

router.post('/', authenticate, requireRole('TEACHER'), uploadDocument.single('file'), async (req, res) => {
  const { title, description, dueDate } = req.body;
  const teacher = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
  if (!teacher) throw new AppError('Teacher not found', 404);

  let fileUrl, fileName, fileType;
  if (req.file) {
    const b64 = Buffer.from(req.file.buffer).toString('base64');
    const result = await cloudinary.uploader.upload(`data:${req.file.mimetype};base64,${b64}`, {
      folder: uploadFolders.HOMEWORK,
    });
    fileUrl = result.secure_url;
    fileName = req.file.originalname;
    fileType = req.file.mimetype;
  }

  const homework = await prisma.homework.create({
    data: { teacherId: teacher.id, title, description, dueDate: dueDate ? new Date(dueDate) : null, fileUrl, fileName, fileType },
  });
  res.status(201).json({ success: true, data: { homework } });
});

router.get('/', authenticate, async (req, res) => {
  let teacherId: string | undefined;
  if (req.user!.role === 'TEACHER') {
    const t = await prisma.teacher.findUnique({ where: { userId: req.user!.userId } });
    teacherId = t?.id;
  }
  const homeworks = await prisma.homework.findMany({
    where: teacherId ? { teacherId } : {},
    include: { submissions: { select: { studentId: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ success: true, data: { homeworks } });
});

router.post('/:id/submit', authenticate, requireRole('STUDENT'), uploadDocument.single('file'), async (req, res) => {
  const student = await prisma.student.findUnique({ where: { userId: req.user!.userId } });
  if (!student) throw new AppError('Student not found', 404);

  let fileUrl, fileName;
  if (req.file) {
    const b64 = Buffer.from(req.file.buffer).toString('base64');
    const result = await cloudinary.uploader.upload(`data:${req.file.mimetype};base64,${b64}`, {
      folder: uploadFolders.HOMEWORK,
    });
    fileUrl = result.secure_url;
    fileName = req.file.originalname;
  }

  const submission = await prisma.homeworkSubmission.upsert({
    where: { homeworkId_studentId: { homeworkId: req.params.id, studentId: student.id } },
    update: { fileUrl, fileName },
    create: { homeworkId: req.params.id, studentId: student.id, fileUrl, fileName },
  });
  res.status(201).json({ success: true, data: { submission } });
});

export default router;
