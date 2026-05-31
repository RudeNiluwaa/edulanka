import { Router } from 'express';
import { authenticate } from '@/middleware/auth';
import { prisma } from '@/config/database';
import { AppError } from '@/utils/AppError';

const router = Router();

// GET /api/messages/conversations
router.get('/conversations', authenticate, async (req, res) => {
  const userId = req.user!.userId;
  const conversations = await prisma.conversation.findMany({
    where: { OR: [{ studentId: userId }, { teacherId: userId }] },
    include: {
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
    orderBy: { lastMessageAt: 'desc' },
  });
  res.json({ success: true, data: { conversations } });
});

// POST /api/messages/conversations — Create or get conversation
router.post('/conversations', authenticate, async (req, res) => {
  const { otherUserId } = req.body;
  const userId = req.user!.userId;

  const [studentId, teacherId] =
    req.user!.role === 'STUDENT' ? [userId, otherUserId] : [otherUserId, userId];

  const conversation = await prisma.conversation.upsert({
    where: { studentId_teacherId: { studentId, teacherId } },
    update: {},
    create: { studentId, teacherId },
  });

  res.json({ success: true, data: { conversation } });
});

// GET /api/messages/:conversationId
router.get('/:conversationId', authenticate, async (req, res) => {
  const { page = '1' } = req.query as { page: string };
  const messages = await prisma.message.findMany({
    where: { conversationId: req.params.conversationId },
    orderBy: { createdAt: 'desc' },
    skip: (Number(page) - 1) * 50,
    take: 50,
  });
  res.json({ success: true, data: { messages: messages.reverse() } });
});

// POST /api/messages/:conversationId
router.post('/:conversationId', authenticate, async (req, res) => {
  const { content, receiverId } = req.body;
  const senderId = req.user!.userId;

  const message = await prisma.message.create({
    data: {
      conversationId: req.params.conversationId,
      senderId,
      receiverId,
      content,
    },
  });

  await prisma.conversation.update({
    where: { id: req.params.conversationId },
    data: { lastMessage: content, lastMessageAt: new Date() },
  });

  await prisma.notification.create({
    data: {
      userId: receiverId,
      type: 'MESSAGE_RECEIVED',
      title: '💬 New Message',
      message: content?.slice(0, 100) || 'You have a new message',
    },
  });

  res.status(201).json({ success: true, data: { message } });
});

// PUT /api/messages/:conversationId/read
router.put('/:conversationId/read', authenticate, async (req, res) => {
  await prisma.message.updateMany({
    where: { conversationId: req.params.conversationId, receiverId: req.user!.userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  res.json({ success: true });
});

export default router;
