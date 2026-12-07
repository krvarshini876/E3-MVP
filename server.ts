import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { db, reconcileRoomTimer } from './server/db.ts';
import {
  generatePostSessionQuestions,
  generateSessionFeedback,
  transcribeExplanationAudio,
} from './server/gemini.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '25mb' }));

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// ---------- Health / Mode ----------
app.get('/api/status', (_req, res) => {
  const key = process.env.GEMINI_API_KEY?.trim();
  const hasGeminiKey = Boolean(key && key !== 'MY_GEMINI_API_KEY');
  res.json({ hasGeminiKey });
});

// ---------- Student Profiles (isolated by student_id) ----------
app.get('/api/students', (_req, res) => {
  const rows = db.prepare('SELECT * FROM students ORDER BY created_at ASC').all();
  res.json({ students: rows });
});

app.post('/api/students', (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const level = String(req.body?.level ?? 'Undergraduate').trim() || 'Undergraduate';
  const focusSubject = String(req.body?.focusSubject ?? '').trim();

  if (!name || name.length < 2) {
    res.status(400).json({ error: 'Please enter a student name (at least 2 characters).' });
    return;
  }

  const id = makeId('stu');
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO students (id, name, level, focus_subject, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, name.slice(0, 60), level.slice(0, 40), focusSubject.slice(0, 80), now);

  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  res.status(201).json({ student });
});

app.patch('/api/students/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Student profile not found.' });
    return;
  }
  const name = String(req.body?.name ?? '').trim();
  const level = String(req.body?.level ?? '').trim();
  const focusSubject = String(req.body?.focusSubject ?? '').trim();

  if (!name || name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }

  db.prepare('UPDATE students SET name = ?, level = ?, focus_subject = ? WHERE id = ?').run(
    name.slice(0, 60),
    (level || 'Undergraduate').slice(0, 40),
    focusSubject.slice(0, 80),
    id
  );
  const updated = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  res.json({ student: updated });
});

// ---------- Teach AI Endpoints ----------
app.post('/api/teach/transcribe', async (req, res) => {
  try {
    const audioBase64 = String(req.body?.audioBase64 ?? '');
    const mimeType = String(req.body?.mimeType ?? 'audio/webm');
    if (!audioBase64) {
      res.status(400).json({ error: 'No audio payload received.' });
      return;
    }
    const result = await transcribeExplanationAudio(audioBase64, mimeType);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to transcribe audio.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/teach/questions', async (req, res) => {
  try {
    const topic = String(req.body?.topic ?? '').trim();
    const transcript = String(req.body?.transcript ?? '').trim();
    if (!transcript) {
      res.status(400).json({ error: 'Please record or type your explanation before finishing the session.' });
      return;
    }
    const result = await generatePostSessionQuestions(topic, transcript);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate follow-up questions.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/teach/feedback', async (req, res) => {
  try {
    const studentId = String(req.body?.studentId ?? '').trim();
    const topic = String(req.body?.topic ?? '').trim() || 'General Topic';
    const transcript = String(req.body?.transcript ?? '').trim();
    const durationSeconds = Math.max(1, Number(req.body?.durationSeconds ?? 60));
    const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];

    if (!studentId) {
      res.status(400).json({ error: 'Active student profile is required.' });
      return;
    }
    const studentExists = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
    if (!studentExists) {
      res.status(404).json({ error: 'Student profile not found.' });
      return;
    }
    if (!transcript || questions.length === 0) {
      res.status(400).json({ error: 'Explanation and questions are required to generate feedback.' });
      return;
    }

    const qaPairs = questions.map((q: { id: string; studentPersona: string; question: string }, idx: number) => ({
      id: String(q.id || `q${idx + 1}`),
      studentPersona: String(q.studentPersona || 'Maya'),
      question: String(q.question || ''),
      answer: String(answers[idx] ?? '').trim(),
    }));

    const feedback = await generateSessionFeedback(topic, transcript, qaPairs);
    const sessionId = makeId('teach');
    const createdAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO teaching_sessions (
        id, student_id, topic, transcript, duration_seconds, status,
        questions_json, answers_json, feedback_json,
        correct_count, total_questions, demo_mode, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sessionId,
      studentId,
      topic.slice(0, 120),
      transcript,
      durationSeconds,
      'completed',
      JSON.stringify(questions),
      JSON.stringify(qaPairs),
      JSON.stringify(feedback),
      feedback.correctCount,
      feedback.totalQuestions,
      feedback.demoMode ? 1 : 0,
      createdAt
    );

    res.status(201).json({ sessionId, createdAt, feedback });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate feedback report.';
    res.status(502).json({ error: message });
  }
});

app.get('/api/teach/history', (req, res) => {
  const studentId = String(req.query.studentId ?? '').trim();
  if (!studentId) {
    res.status(400).json({ error: 'studentId is required.' });
    return;
  }

  const rows = db
    .prepare('SELECT * FROM teaching_sessions WHERE student_id = ? ORDER BY created_at DESC')
    .all(studentId) as Array<{
    id: string;
    student_id: string;
    topic: string;
    transcript: string;
    duration_seconds: number;
    status: string;
    questions_json: string;
    answers_json: string;
    feedback_json: string;
    correct_count: number;
    total_questions: number;
    demo_mode: number;
    created_at: string;
  }>;

  const sessions = rows.map((r) => ({
    id: r.id,
    topic: r.topic,
    transcript: r.transcript,
    durationSeconds: r.duration_seconds,
    correctCount: r.correct_count,
    totalQuestions: r.total_questions,
    demoMode: r.demo_mode === 1,
    createdAt: r.created_at,
    questions: JSON.parse(r.questions_json || '[]'),
    qaPairs: JSON.parse(r.answers_json || '[]'),
    feedback: r.feedback_json ? JSON.parse(r.feedback_json) : null,
  }));

  res.json({ sessions });
});

// ---------- Study Together Endpoints ----------
app.get('/api/rooms', (_req, res) => {
  const rooms = db.prepare('SELECT * FROM study_rooms ORDER BY created_at DESC').all() as Array<{
    code: string;
    name: string;
    focus_minutes: number;
    break_minutes: number;
    timer_mode: string;
    timer_running: number;
    remaining_seconds: number;
    completed_focus_cycles: number;
    created_at: string;
  }>;

  const enriched = rooms.map((r) => {
    const synced = reconcileRoomTimer(r.code) ?? r;
    const participants = db
      .prepare('SELECT student_id, student_name, subject, joined_at FROM room_participants WHERE room_code = ? ORDER BY joined_at ASC')
      .all(r.code);
    return {
      code: synced.code,
      name: synced.name,
      focusMinutes: synced.focus_minutes,
      breakMinutes: synced.break_minutes,
      timerMode: synced.timer_mode,
      timerRunning: synced.timer_running === 1,
      remainingSeconds: synced.remaining_seconds,
      completedFocusCycles: synced.completed_focus_cycles,
      participants,
    };
  });

  res.json({ rooms: enriched });
});

app.post('/api/rooms', (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const studentId = String(req.body?.studentId ?? '').trim();
  const studentName = String(req.body?.studentName ?? '').trim();
  const subject = String(req.body?.subject ?? '').trim();
  const focusMinutes = Math.min(90, Math.max(1, Number(req.body?.focusMinutes ?? 25)));
  const breakMinutes = Math.min(30, Math.max(1, Number(req.body?.breakMinutes ?? 5)));

  if (!name || name.length < 2) {
    res.status(400).json({ error: 'Please provide a study room name.' });
    return;
  }
  if (!studentId || !studentName) {
    res.status(400).json({ error: 'Please provide your name before creating a room.' });
    return;
  }

  let code = makeRoomCode();
  while (db.prepare('SELECT code FROM study_rooms WHERE code = ?').get(code)) {
    code = makeRoomCode();
  }

  const now = Date.now();
  const iso = new Date(now).toISOString();

  db.prepare(`
    INSERT INTO study_rooms (
      code, name, host_student_id, focus_minutes, break_minutes,
      timer_mode, timer_running, remaining_seconds, last_tick_at,
      completed_focus_cycles, created_at
    ) VALUES (?, ?, ?, ?, ?, 'focus', 0, ?, ?, 0, ?)
  `).run(code, name.slice(0, 80), studentId, focusMinutes, breakMinutes, focusMinutes * 60, now, iso);

  db.prepare(`
    INSERT OR REPLACE INTO room_participants (room_code, student_id, student_name, subject, joined_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(code, studentId, studentName.slice(0, 60), subject.slice(0, 80), iso, now);

  db.prepare(`
    INSERT INTO room_messages (room_code, student_id, student_name, message, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(code, 'system', 'E³ Room Guide', `${studentName} opened "${name}". Share code ${code} with peers to study together.`, iso);

  res.status(201).json({ code });
});

app.post('/api/rooms/:code/join', (req, res) => {
  const code = String(req.params.code ?? '').trim().toUpperCase();
  const studentId = String(req.body?.studentId ?? '').trim();
  const studentName = String(req.body?.studentName ?? '').trim();
  const subject = String(req.body?.subject ?? '').trim();

  const room = reconcileRoomTimer(code);
  if (!room) {
    res.status(404).json({ error: `No study room found with code "${code}".` });
    return;
  }
  if (!studentId || !studentName) {
    res.status(400).json({ error: 'Your name is required to join a room.' });
    return;
  }

  const now = Date.now();
  const iso = new Date(now).toISOString();
  const existing = db
    .prepare('SELECT student_id FROM room_participants WHERE room_code = ? AND student_id = ?')
    .get(code, studentId);

  db.prepare(`
    INSERT OR REPLACE INTO room_participants (room_code, student_id, student_name, subject, joined_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(code, studentId, studentName.slice(0, 60), subject.slice(0, 80), iso, now);

  if (!existing) {
    const subjNote = subject ? ` to study ${subject}` : '';
    db.prepare(`
      INSERT INTO room_messages (room_code, student_id, student_name, message, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(code, 'system', 'E³ Room Guide', `${studentName} joined the room${subjNote}.`, iso);
  }

  res.json({ joined: true, code });
});

app.post('/api/rooms/:code/leave', (req, res) => {
  const code = String(req.params.code ?? '').trim().toUpperCase();
  const studentId = String(req.body?.studentId ?? '').trim();
  const studentName = String(req.body?.studentName ?? '').trim();

  if (studentId) {
    db.prepare('DELETE FROM room_participants WHERE room_code = ? AND student_id = ?').run(code, studentId);
    if (studentName) {
      db.prepare(`
        INSERT INTO room_messages (room_code, student_id, student_name, message, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(code, 'system', 'E³ Room Guide', `${studentName} left the room.`, new Date().toISOString());
    }
  }
  res.json({ left: true });
});

app.get('/api/rooms/:code', (req, res) => {
  const code = String(req.params.code ?? '').trim().toUpperCase();
  const room = reconcileRoomTimer(code);
  if (!room) {
    res.status(404).json({ error: 'Study room not found.' });
    return;
  }

  const participants = db
    .prepare('SELECT student_id, student_name, subject, joined_at FROM room_participants WHERE room_code = ? ORDER BY joined_at ASC')
    .all(code);
  const messages = db
    .prepare('SELECT id, student_id, student_name, message, created_at FROM room_messages WHERE room_code = ? ORDER BY id DESC LIMIT 60')
    .all(code)
    .reverse();

  res.json({
    room: {
      code: room.code,
      name: room.name,
      focusMinutes: room.focus_minutes,
      breakMinutes: room.break_minutes,
      timerMode: room.timer_mode,
      timerRunning: room.timer_running === 1,
      remainingSeconds: room.remaining_seconds,
      completedFocusCycles: room.completed_focus_cycles,
    },
    participants,
    messages,
  });
});

app.post('/api/rooms/:code/timer', (req, res) => {
  const code = String(req.params.code ?? '').trim().toUpperCase();
  const action = String(req.body?.action ?? '');
  const room = reconcileRoomTimer(code);
  if (!room) {
    res.status(404).json({ error: 'Study room not found.' });
    return;
  }

  const now = Date.now();

  if (action === 'start') {
    db.prepare('UPDATE study_rooms SET timer_running = 1, last_tick_at = ? WHERE code = ?').run(now, code);
  } else if (action === 'pause') {
    db.prepare('UPDATE study_rooms SET timer_running = 0, last_tick_at = ? WHERE code = ?').run(now, code);
  } else if (action === 'reset') {
    const resetSecs = (room.timer_mode === 'focus' ? room.focus_minutes : room.break_minutes) * 60;
    db.prepare('UPDATE study_rooms SET timer_running = 0, remaining_seconds = ?, last_tick_at = ? WHERE code = ?').run(
      resetSecs,
      now,
      code
    );
  } else if (action === 'switch_mode') {
    const nextMode = room.timer_mode === 'focus' ? 'break' : 'focus';
    const nextSecs = (nextMode === 'focus' ? room.focus_minutes : room.break_minutes) * 60;
    db.prepare(
      'UPDATE study_rooms SET timer_mode = ?, timer_running = 0, remaining_seconds = ?, last_tick_at = ? WHERE code = ?'
    ).run(nextMode, nextSecs, now, code);
  } else if (action === 'configure') {
    const focusMinutes = Math.min(90, Math.max(1, Number(req.body?.focusMinutes ?? room.focus_minutes)));
    const breakMinutes = Math.min(30, Math.max(1, Number(req.body?.breakMinutes ?? room.break_minutes)));
    const nextSecs = (room.timer_mode === 'focus' ? focusMinutes : breakMinutes) * 60;
    db.prepare(
      'UPDATE study_rooms SET focus_minutes = ?, break_minutes = ?, timer_running = 0, remaining_seconds = ?, last_tick_at = ? WHERE code = ?'
    ).run(focusMinutes, breakMinutes, nextSecs, now, code);
  } else if (action === 'complete_focus_now') {
    // Completes current focus block immediately so students can log a completed focus sprint or switch to break
    const participants = db
      .prepare('SELECT student_id, subject FROM room_participants WHERE room_code = ?')
      .all(code) as Array<{ student_id: string; subject: string }>;
    const completedIso = new Date(now).toISOString();
    const insertLog = db.prepare(`
      INSERT INTO focus_logs (student_id, room_code, subject, minutes, completed_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const p of participants) {
      insertLog.run(p.student_id, code, p.subject || 'General Study', room.focus_minutes, completedIso);
    }
    db.prepare(`
      UPDATE study_rooms
      SET timer_mode = 'break', timer_running = 0, remaining_seconds = ?, last_tick_at = ?, completed_focus_cycles = completed_focus_cycles + 1
      WHERE code = ?
    `).run(room.break_minutes * 60, now, code);
  } else {
    res.status(400).json({ error: 'Unknown timer action.' });
    return;
  }

  const updated = reconcileRoomTimer(code);
  res.json({ room: updated });
});

app.post('/api/rooms/:code/messages', (req, res) => {
  const code = String(req.params.code ?? '').trim().toUpperCase();
  const studentId = String(req.body?.studentId ?? '').trim();
  const studentName = String(req.body?.studentName ?? '').trim();
  const message = String(req.body?.message ?? '').trim();

  if (!message) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const room = db.prepare('SELECT code FROM study_rooms WHERE code = ?').get(code);
  if (!room) {
    res.status(404).json({ error: 'Study room not found.' });
    return;
  }

  const iso = new Date().toISOString();
  db.prepare(`
    INSERT INTO room_messages (room_code, student_id, student_name, message, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(code, studentId || 'guest', (studentName || 'Student').slice(0, 60), message.slice(0, 400), iso);

  res.status(201).json({ sent: true });
});

// ---------- My Progress Endpoint (Strictly scoped by studentId) ----------
app.get('/api/progress', (req, res) => {
  const studentId = String(req.query.studentId ?? '').trim();
  if (!studentId) {
    res.status(400).json({ error: 'studentId is required.' });
    return;
  }

  const sessions = db
    .prepare('SELECT * FROM teaching_sessions WHERE student_id = ? ORDER BY created_at DESC')
    .all(studentId) as Array<{
    id: string;
    topic: string;
    duration_seconds: number;
    correct_count: number;
    total_questions: number;
    feedback_json: string;
    created_at: string;
  }>;

  const focusLogs = db
    .prepare('SELECT * FROM focus_logs WHERE student_id = ? ORDER BY completed_at DESC')
    .all(studentId) as Array<{
    id: number;
    room_code: string;
    subject: string;
    minutes: number;
    completed_at: string;
  }>;

  const activeRooms = db
    .prepare(
      `SELECT rp.room_code, rp.subject, sr.name
       FROM room_participants rp
       JOIN study_rooms sr ON sr.code = rp.room_code
       WHERE rp.student_id = ?`
    )
    .all(studentId) as Array<{ room_code: string; subject: string; name: string }>;

  const totalSessions = sessions.length;
  const totalTeachingSeconds = sessions.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
  const questionsCorrect = sessions.reduce((acc, s) => acc + (s.correct_count || 0), 0);
  const totalQuestions = sessions.reduce((acc, s) => acc + (s.total_questions || 0), 0);
  const topicsExplained = Array.from(new Set(sessions.map((s) => s.topic).filter(Boolean)));
  const focusSessionsCompleted = focusLogs.length;
  const focusMinutesTotal = focusLogs.reduce((acc, f) => acc + (f.minutes || 0), 0);

  const uniqueRoomsParticipated = Array.from(
    new Set([...focusLogs.map((f) => f.room_code), ...activeRooms.map((r) => r.room_code)])
  );

  const recentFeedback = sessions.slice(0, 5).map((s) => {
    const fb = s.feedback_json ? JSON.parse(s.feedback_json) : null;
    return {
      id: s.id,
      topic: s.topic,
      createdAt: s.created_at,
      correctCount: s.correct_count,
      totalQuestions: s.total_questions,
      summary: fb?.summary || '',
    };
  });

  res.json({
    totalSessions,
    totalTeachingSeconds,
    topicsExplained,
    questionsCorrect,
    totalQuestions,
    recentFeedback,
    studyRoomsCount: uniqueRoomsParticipated.length,
    activeRooms,
    focusSessionsCompleted,
    focusMinutesTotal,
    focusLogs: focusLogs.slice(0, 10),
  });
});

// ---------- Colab Notebook Download Endpoint ----------
app.get('/api/colab-notebook', (_req, res) => {
  const nbPath = path.resolve(process.cwd(), 'E3_Colab_MVP.ipynb');
  if (!fs.existsSync(nbPath)) {
    res.status(404).json({ error: 'Notebook file not generated yet.' });
    return;
  }
  res.download(nbPath, 'E3_Colab_MVP.ipynb');
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`E³ server listening on http://localhost:${PORT}`);
  });
}

startServer();
