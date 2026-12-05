import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../config/db.ts';
import { AuthenticatedRequest, requireAuth, signAuthToken } from '../middleware/auth.ts';
import { toSafeUser, UserRecord } from '../models/schemas.ts';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please provide a valid email address').max(120),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password cannot exceed 72 characters'),
  department: z.string().trim().min(2).max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const demoLoginSchema = z.object({
  role: z.enum(['admin', 'manager', 'analyst']),
});

router.post('/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const existing = await db.findUserByEmail(parsed.email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.password, 10);
    // Self-registered accounts always start with least-privilege 'analyst' role;
    // roles can only be elevated by an Admin via server-side RBAC.
    const newUser: UserRecord = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: parsed.name,
      email: parsed.email.toLowerCase(),
      passwordHash,
      role: 'analyst',
      department: parsed.department || 'Payments Analytics',
      createdAt: new Date().toISOString(),
    };

    await db.createUser(newUser);
    const safeUser = toSafeUser(newUser);
    const token = signAuthToken(safeUser);

    res.status(201).json({ token, user: safeUser });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const user = await db.findUserByEmail(parsed.email);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const safeUser = toSafeUser(user);
    const token = signAuthToken(safeUser);
    res.json({ token, user: safeUser });
  } catch (err) {
    next(err);
  }
});

router.post('/demo-login', async (req, res, next) => {
  try {
    const parsed = demoLoginSchema.parse(req.body);
    const emailByRole = {
      admin: 'admin@flowpilot.local',
      manager: 'manager@flowpilot.local',
      analyst: 'analyst@flowpilot.local',
    };
    const user = await db.findUserByEmail(emailByRole[parsed.role]);
    if (!user) {
      res.status(404).json({
        error: 'Demo user is not seeded yet. Run "npm run seed" to initialize demo accounts.',
      });
      return;
    }

    const safeUser = toSafeUser(user);
    const token = signAuthToken(safeUser);
    res.json({ token, user: safeUser });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

export default router;
