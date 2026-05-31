import { Router } from 'express';
import { authenticate } from '@/middleware/auth';
import { uploadImage, uploadDocument } from '@/middleware/upload';
import { cloudinary } from '@/config/cloudinary';
import { AppError } from '@/utils/AppError';

const router = Router();

// POST /api/upload/image
router.post('/image', authenticate, uploadImage.single('file'), async (req, res) => {
  if (!req.file) throw new AppError('No file provided', 400);
  const { folder = 'edulanka/general' } = req.body;
  const b64 = Buffer.from(req.file.buffer).toString('base64');
  const result = await cloudinary.uploader.upload(`data:${req.file.mimetype};base64,${b64}`, { folder });
  res.json({ success: true, data: { url: result.secure_url, publicId: result.public_id } });
});

// POST /api/upload/document
router.post('/document', authenticate, uploadDocument.single('file'), async (req, res) => {
  if (!req.file) throw new AppError('No file provided', 400);
  const { folder = 'edulanka/documents' } = req.body;
  const b64 = Buffer.from(req.file.buffer).toString('base64');
  const result = await cloudinary.uploader.upload(`data:${req.file.mimetype};base64,${b64}`, { folder });
  res.json({ success: true, data: { url: result.secure_url, publicId: result.public_id } });
});

export default router;
