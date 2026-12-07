import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'e3_platform.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'Undergraduate',
    focus_subject TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS teaching_sessions (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    transcript TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'completed',
    questions_json TEXT NOT NULL DEFAULT '[]',
    answers_json TEXT NOT NULL DEFAULT '[]',
    feedback_json TEXT,
    correct_count INTEGER NOT NULL DEFAULT 0,
    total_questions INTEGER NOT NULL DEFAULT 0,
    demo_mode INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS study_rooms (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    host_student_id TEXT NOT NULL,
    focus_minutes INTEGER NOT NULL DEFAULT 25,
    break_minutes INTEGER NOT NULL DEFAULT 5,
    timer_mode TEXT NOT NULL DEFAULT 'focus',
    timer_running INTEGER NOT NULL DEFAULT 0,
    remaining_seconds INTEGER NOT NULL DEFAULT 1500,
    last_tick_at INTEGER NOT NULL,
    completed_focus_cycles INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS room_participants (
    room_code TEXT NOT NULL,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    joined_at TEXT NOT NULL,
    last_seen_at INTEGER NOT NULL,
    PRIMARY KEY (room_code, student_id),
    FOREIGN KEY (room_code) REFERENCES study_rooms(code) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS room_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_code TEXT NOT NULL,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (room_code) REFERENCES study_rooms(code) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS focus_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id TEXT NOT NULL,
    room_code TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    minutes INTEGER NOT NULL,
    completed_at TEXT NOT NULL
  );
`);

// Seed an open study room shell if no rooms exist (contains zero fake progress or fake participants)
const roomCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM study_rooms').get() as { cnt: number };
if (roomCountRow.cnt === 0) {
  const now = Date.now();
  const iso = new Date(now).toISOString();
  db.prepare(`
    INSERT INTO study_rooms (
      code, name, host_student_id, focus_minutes, break_minutes,
      timer_mode, timer_running, remaining_seconds, last_tick_at,
      completed_focus_cycles, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('E3DESK', 'Quiet Library — Open Study Desk', 'system', 25, 5, 'focus', 0, 25 * 60, now, 0, iso);

  db.prepare(`
    INSERT INTO room_messages (room_code, student_id, student_name, message, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    'E3DESK',
    'system',
    'E³ Room Guide',
    'Welcome! Study any subject you like here. Start the shared Pomodoro timer whenever your group is ready.',
    iso
  );
}

export interface StudyRoomRow {
  code: string;
  name: string;
  host_student_id: string;
  focus_minutes: number;
  break_minutes: number;
  timer_mode: 'focus' | 'break';
  timer_running: number;
  remaining_seconds: number;
  last_tick_at: number;
  completed_focus_cycles: number;
  created_at: string;
}

export function reconcileRoomTimer(roomCode: string): StudyRoomRow | null {
  const room = db.prepare('SELECT * FROM study_rooms WHERE code = ?').get(roomCode) as unknown as StudyRoomRow | undefined;
  if (!room) return null;

  const now = Date.now();
  if (room.timer_running === 1) {
    const elapsedSec = Math.floor((now - room.last_tick_at) / 1000);
    if (elapsedSec > 0) {
      let remaining = room.remaining_seconds - elapsedSec;
      let mode = room.timer_mode;
      let cycles = room.completed_focus_cycles;
      let completedNow = 0;

      while (remaining <= 0) {
        if (mode === 'focus') {
          cycles += 1;
          completedNow += 1;
          mode = 'break';
          remaining += room.break_minutes * 60;
        } else {
          mode = 'focus';
          remaining += room.focus_minutes * 60;
        }
      }

      db.prepare(`
        UPDATE study_rooms
        SET timer_mode = ?, remaining_seconds = ?, last_tick_at = ?, completed_focus_cycles = ?
        WHERE code = ?
      `).run(mode, remaining, now, cycles, roomCode);

      if (completedNow > 0) {
        const participants = db
          .prepare('SELECT student_id, subject FROM room_participants WHERE room_code = ?')
          .all(roomCode) as Array<{ student_id: string; subject: string }>;
        const insertLog = db.prepare(`
          INSERT INTO focus_logs (student_id, room_code, subject, minutes, completed_at)
          VALUES (?, ?, ?, ?, ?)
        `);
        const completedIso = new Date(now).toISOString();
        for (let i = 0; i < completedNow; i++) {
          for (const p of participants) {
            insertLog.run(p.student_id, roomCode, p.subject || 'General Study', room.focus_minutes, completedIso);
          }
        }
      }

      return db.prepare('SELECT * FROM study_rooms WHERE code = ?').get(roomCode) as unknown as StudyRoomRow;
    }
  }

  return room;
}
