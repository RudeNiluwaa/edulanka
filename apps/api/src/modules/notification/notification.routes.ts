import { Router } from 'express';
import { authenticate } from '@/middleware/auth';
import { prisma } from '@/config/database';

const router = Router();

router.get('/', authenticate, async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user!.userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const unreadCount = await prisma.notification.count({
    where: { userId: req.user!.userId, isRead: false },
  });
  res.json({ success: true, data: { notifications, unreadCount } });
});

router.put('/:id/read', authenticate, async (req, res) => {
  await prisma.notification.update({
    where: { id: req.params.id },
    data: { isRead: true, readAt: new Date() },
  });
  res.json({ success: true });
});

router.put('/read-all', authenticate, async (req, res) => {
  await prisma.notification.updateMany({
    where: { userId: req.user!.userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  res.json({ success: true, message: 'All notifications marked as read' });
});

export default router;
