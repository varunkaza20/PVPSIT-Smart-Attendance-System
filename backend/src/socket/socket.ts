import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { corsOrigin } from '../config/env';
import { resolveToken } from '../middlewares/authMiddleware';
import { AttendanceSession } from '../models/AttendanceSession';
import { CustomAttendanceSession } from '../models/CustomAttendanceSession';
import { phoneQr } from '../services/PhoneQrService';

let io: Server | null = null;

/** Live attendance carries names and roll numbers: only the session's faculty or an admin may listen. */
const maySee = async (sessionId: string, userId: string, role: string): Promise<boolean> => {
  if (!/^[a-f0-9]{24}$/i.test(sessionId)) return false;
  const session: any =
    (await AttendanceSession.findById(sessionId).select('facultyId').lean()) ||
    (await CustomAttendanceSession.findById(sessionId).select('facultyId').lean());
  return !!session && (role === 'ADMIN' || String(session.facultyId) === userId);
};

export const initSocket = (server: HttpServer): Server => {
  io = new Server(server, {
    cors: {
      origin: corsOrigin(),
      methods: ['GET', 'POST']
    }
  });

  // Students' phones listen here for the stamp and for the answer to their request. They do not sign in,
  // and nothing about attendance is ever sent on this connection.
  const students = io.of('/student');
  students.on('connection', (socket: Socket) => {
    socket.emit('stamp', phoneQr.current());
    socket.on('watch', (keyId: unknown) => {
      if (typeof keyId === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(keyId)) socket.join(`device:${keyId}`);
    });
  });
  phoneQr.onStamp((info) => students.emit('stamp', info));

  // Only signed-in staff may connect
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const user = typeof token === 'string' ? await resolveToken(token) : null;
      if (!user) return next(new Error('unauthorized'));
      socket.data.user = user;
      next();
    } catch (err) {
      next(err as Error);
    }
  });

  io.on('connection', (socket: Socket) => {
    const { userId, role } = socket.data.user;
    socket.join(`user:${userId}`);

    // Join session room
    socket.on('joinSession', async (sessionId: string, joined?: () => void) => {
      try {
        if (typeof sessionId === 'string' && (await maySee(sessionId, userId, role))) {
          socket.join(`session:${sessionId}`);
          // The screen reloads once it is listening, so nothing falls between the two
          if (typeof joined === 'function') joined();
        }
      } catch (err) {
        console.error('Could not join session room:', err);
      }
    });

    socket.on('leaveSession', (sessionId: string) => {
      if (sessionId) socket.leave(`session:${sessionId}`);
    });
  });

  return io;
};

export const ioEmitter = {
  emitSessionStarted: (sessionId: string, sessionData: any) => {
    if (io) {
      io.to(`session:${sessionId}`).emit('sessionStarted', sessionData);
    }
  },

  emitStudentScanned: (sessionId: string, scanData: any) => {
    if (io) {
      io.to(`session:${sessionId}`).emit('studentScanned', scanData);
    }
  },

  emitStatsUpdated: (sessionId: string, statsData: any) => {
    if (io) {
      io.to(`session:${sessionId}`).emit('statisticsUpdated', statsData);
    }
  },

  emitMovementUpdated: (sessionId: string, movementData: any) => {
    if (io) {
      io.to(`session:${sessionId}`).emit('movementUpdated', movementData);
    }
  },

  emitSessionEnding: (sessionId: string) => {
    if (io) {
      io.to(`session:${sessionId}`).emit('sessionEnding');
    }
  },

  emitSessionReopened: (sessionId: string) => {
    if (io) {
      io.to(`session:${sessionId}`).emit('sessionReopened');
    }
  },

  emitSessionCompleted: (sessionId: string, sessionData: any) => {
    if (io) {
      io.to(`session:${sessionId}`).emit('sessionCompleted', sessionData);
    }
  },

  emitSessionDeleted: (sessionId: string) => {
    if (io) {
      io.to(`session:${sessionId}`).emit('sessionDeleted', sessionId);
    }
  },

  /** Drops the live connections of an account that was deactivated or had its role changed. */
  disconnectUser: (userId: string) => {
    io?.in(`user:${userId}`).disconnectSockets(true);
  },

  /** Tells a waiting phone what happened to its request. */
  emitDeviceStatus: (keyId: string, status: 'NONE' | 'PENDING' | 'APPROVED') => {
    io?.of('/student').to(`device:${keyId}`).emit('deviceStatus', { status });
  },

  emitScanModeChanged: (sessionId: string, scanMode: string) => {
    io?.to(`session:${sessionId}`).emit('scanModeChanged', { scanMode });
  },

  emitTimetableUpdated: () => {
    if (io) {
      io.emit('timetableUpdated');
    }
  }
};
