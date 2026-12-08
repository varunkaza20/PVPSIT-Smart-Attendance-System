import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/env';
import { AuthenticatedRequest, IJwtPayload, UserRole } from '../types';
import { User } from '../models/User';

/**
 * Who a token belongs to *now*. The account is looked up each time so that deactivating someone,
 * or changing their role, takes effect immediately instead of when the token expires.
 */
export const resolveToken = async (token: string): Promise<IJwtPayload | null> => {
  let decoded: IJwtPayload;
  try {
    decoded = jwt.verify(token, getJwtSecret()) as IJwtPayload;
  } catch {
    return null;
  }
  const user = await User.findById(decoded.userId).select('role isActive fullName employeeId').lean();
  if (!user || !user.isActive) return null;
  return { userId: decoded.userId, employeeId: user.employeeId, role: user.role as UserRole, fullName: user.fullName };
};

export const authenticateJWT = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Access Denied. No token provided.'
    });
  }

  try {
    const user = await resolveToken(authHeader.split(' ')[1]);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired token.'
      });
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

export const authorizeAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user || req.user.role !== UserRole.ADMIN) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden. Access restricted to Administrators only.'
    });
  }
  next();
};

export const authorizeFaculty = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user || (req.user.role !== UserRole.FACULTY && req.user.role !== UserRole.ADMIN)) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden. Access restricted to Faculty or Administrators.'
    });
  }
  next();
};
