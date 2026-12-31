import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getActivityDays,
  getExams,
  getNotes,
  getStreak,
  recordActivity,
  updateExam,
} from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('web api client', () => {
  it('validates getExams response with Zod instead of unsafe cast', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ exams: 'not-an-array' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    await expect(getExams()).rejects.toThrow();
  });

  it('requests summary notes when summary=true is passed', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ notes: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(getNotes({ summary: true })).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/notes?summary=true',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('calls streak, activity, and updateExam endpoints with expected payloads', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            streak: { current: 4, best: 7, activeToday: true },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ days: ['2026-12-25'] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ day: '2026-12-25', recorded: true }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            exam: {
              id: '507f1f77bcf86cd799439011',
              subject: 'DBMS',
              subjectId: '507f1f77bcf86cd799439012',
              date: '2026-12-28',
              reminders: {
                '7d': true,
                '3d': true,
                '1d': true,
                morning: true,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    await expect(getStreak('2026-12-25')).resolves.toEqual({
      current: 4,
      best: 7,
      activeToday: true,
    });
    await expect(getActivityDays()).resolves.toEqual(['2026-12-25']);
    await expect(recordActivity('2026-12-25')).resolves.toBeUndefined();
    const updated = await updateExam('507f1f77bcf86cd799439011', {
      reminders: { morning: true },
    });
    expect(updated.reminders?.morning).toBe(true);
  });
});
