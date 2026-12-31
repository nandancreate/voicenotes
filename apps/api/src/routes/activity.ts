import { Router, type Response } from 'express';
import { DayStringSchema, RecordActivitySchema } from '@voicenotes/shared';
import { ActivityModel } from '../models/Activity.js';
import { computeStreak } from '../lib/streak.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';

export const activityRouter = Router();

function requireUserId(req: AuthenticatedRequest, res: Response): string | null {
  if (!req.userId) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }
  return req.userId;
}

activityRouter.get('/activity', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const activities = await ActivityModel.find({ userId })
    .select('day')
    .sort({ day: -1 })
    .lean();
  res.json({ days: activities.map((activity) => activity.day) });
});

activityRouter.post('/activity', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const parsed = RecordActivitySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid activity data',
    });
    return;
  }

  await ActivityModel.updateOne(
    { userId, day: parsed.data.day },
    { $setOnInsert: { userId, day: parsed.data.day } },
    { upsert: true },
  );
  res.status(201).json({ day: parsed.data.day, recorded: true });
});

activityRouter.get('/streak', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const todayParam = req.query.today;
  let today: string;
  if (todayParam === undefined) {
    today = new Date().toISOString().slice(0, 10);
  } else if (typeof todayParam === 'string') {
    const parsed = DayStringSchema.safeParse(todayParam);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid today date' });
      return;
    }
    today = parsed.data;
  } else {
    res.status(400).json({ error: 'Invalid today date' });
    return;
  }

  const activities = await ActivityModel.find({ userId }).select('day').lean();
  res.json({
    streak: computeStreak(
      activities.map((activity) => activity.day),
      today,
    ),
  });
});
