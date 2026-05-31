import { createServer } from 'http';
import { Server } from 'socket.io';
import app from './app';
import { env } from '@/config/env';
import { connectDatabase, disconnectDatabase } from '@/config/database';
import { logger } from '@/utils/logger';

const httpServer = createServer(app);

// ── Socket.io Setup ──────────────────────────────────────────
export const io = new Server(httpServer, {
  cors: {
    origin: [env.FRONTEND_URL, 'http://localhost:3000'],
    methods: ['GET', 'POST'],
    credentials: true,
  },
  transports: ['websocket', 'polling'],
});

// Track connected users
const connectedUsers = new Map<string, string>(); // userId -> socketId

io.on('connection', (socket) => {
  logger.info(`Socket connected: ${socket.id}`);

  // Authenticate socket
  socket.on('authenticate', (userId: string) => {
    connectedUsers.set(userId, socket.id);
    socket.join(`user:${userId}`);
    logger.info(`User ${userId} authenticated on socket ${socket.id}`);
  });

  socket.on('join-conversation', (conversationId: string) => {
    socket.join(`conversation:${conversationId}`);
  });

  socket.on('send-message', (data: {
    conversationId: string;
    senderId: string;
    receiverId: string;
    content: string;
  }) => {
    io.to(`conversation:${data.conversationId}`).emit('new-message', data);
    io.to(`user:${data.receiverId}`).emit('notification', {
      type: 'MESSAGE_RECEIVED',
      message: 'You have a new message',
    });
  });

  socket.on('typing', (data: { conversationId: string; userId: string }) => {
    socket.to(`conversation:${data.conversationId}`).emit('user-typing', data.userId);
  });

  socket.on('stop-typing', (data: { conversationId: string; userId: string }) => {
    socket.to(`conversation:${data.conversationId}`).emit('user-stop-typing', data.userId);
  });

  socket.on('disconnect', () => {
    for (const [userId, socketId] of connectedUsers.entries()) {
      if (socketId === socket.id) {
        connectedUsers.delete(userId);
        break;
      }
    }
    logger.info(`Socket disconnected: ${socket.id}`);
  });
});

// Helper to send notification to specific user via socket
export function sendSocketNotification(userId: string, event: string, data: unknown): void {
  io.to(`user:${userId}`).emit(event, data);
}

// ── Server Startup ───────────────────────────────────────────

async function startServer(): Promise<void> {
  try {
    await connectDatabase();

    const PORT = Number(env.PORT) || 5000;
    httpServer.listen(PORT, () => {
      logger.info(`
╔═══════════════════════════════════════════════╗
║         🎓 EduLanka API Server                ║
╠═══════════════════════════════════════════════╣
║  Status:    Running                           ║
║  Port:      ${PORT}                              ║
║  Mode:      ${env.NODE_ENV.padEnd(30)} ║
║  URL:       http://localhost:${PORT}             ║
╚═══════════════════════════════════════════════╝
      `);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received. Shutting down gracefully...');
  await disconnectDatabase();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received. Shutting down gracefully...');
  await disconnectDatabase();
  process.exit(0);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Rejection:', reason);
  process.exit(1);
});

startServer();
