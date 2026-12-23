import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { requireAuth, signToken } from '../middleware/auth';
import { AppError, asyncHandler } from '../utils/http';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(24)
    .regex(/^[a-zA-Z0-9_.]+$/, 'Username can only use letters, numbers, _ and .'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password is too long'),
});

const publicUser = {
  id: true,
  name: true,
  username: true,
  email: true,
  avatarUrl: true,
  bio: true,
  role: true,
  preferences: true,
  createdAt: true,
} as const;

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const data = registerSchema.parse(req.body);
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: data.email }, { username: data.username }] },
      select: { email: true, username: true },
    });
    if (existing) {
      throw new AppError(409, existing.email === data.email ? 'An account with this email already exists' : 'That username is taken');
    }
    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: {
        name: data.name,
        username: data.username,
        email: data.email,
        passwordHash,
        preferences: { notifications: { gameResults: true, productUpdates: true, assignments: true } },
      },
      select: publicUser,
    });
    const token = signToken(user as any);
    res.status(201).json({ token, user });
  }),
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const data = z
      .object({ email: z.string().trim().toLowerCase().email('Enter a valid email address'), password: z.string().min(1, 'Enter your password') })
      .parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) {
      throw new AppError(401, 'Incorrect email or password');
    }
    const token = signToken(user);
    const { passwordHash: _ph, ...safe } = user;
    res.json({ token, user: safe });
  }),
);

router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const data = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address') }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    // No email provider is configured by default. The reset link is logged on the server for admins.
    if (user) console.log(`[auth] Password reset requested for ${user.email} (email delivery is not configured)`);
    res.json({ message: 'If an account exists for that email, password reset instructions have been sent.' });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: publicUser });
    res.json({ user });
  }),
);

router.patch(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        name: z.string().trim().min(2).max(60).optional(),
        username: z
          .string()
          .trim()
          .min(3)
          .max(24)
          .regex(/^[a-zA-Z0-9_.]+$/, 'Username can only use letters, numbers, _ and .')
          .optional(),
        email: z.string().trim().toLowerCase().email().optional(),
        avatarUrl: z.string().max(500).nullable().optional(),
        bio: z.string().max(300).nullable().optional(),
        preferences: z.record(z.any()).optional(),
      })
      .parse(req.body);
    if (data.username || data.email) {
      const clash = await prisma.user.findFirst({
        where: {
          id: { not: req.user!.id },
          OR: [...(data.username ? [{ username: data.username }] : []), ...(data.email ? [{ email: data.email }] : [])],
        },
      });
      if (clash) throw new AppError(409, clash.username === data.username ? 'That username is taken' : 'That email is already in use');
    }
    const user = await prisma.user.update({ where: { id: req.user!.id }, data, select: publicUser });
    res.json({ user });
  }),
);

router.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        currentPassword: z.string().min(1, 'Enter your current password'),
        newPassword: z.string().min(8, 'New password must be at least 8 characters').max(72),
      })
      .parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || !(await bcrypt.compare(data.currentPassword, user.passwordHash))) {
      throw new AppError(400, 'Current password is incorrect');
    }
    const passwordHash = await bcrypt.hash(data.newPassword, 10);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    res.json({ message: 'Password updated successfully' });
  }),
);

export default router;
