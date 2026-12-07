import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Coffee,
  Copy,
  DoorOpen,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Users,
} from 'lucide-react';
import { RoomMessage, RoomParticipant, StudentProfile, StudyRoomSummary } from '../types';

interface StudyTogetherViewProps {
  student: StudentProfile;
  onProgressChanged: () => void;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function StudyTogetherView({ student, onProgressChanged }: StudyTogetherViewProps) {
  const [rooms, setRooms] = useState<StudyRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);

  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<Omit<StudyRoomSummary, 'participants'> | null>(null);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);

  // Shared user inputs for joining/creating
  const [displayName, setDisplayName] = useState(student.name);
  const [studySubject, setStudySubject] = useState(student.focus_subject || '');

  // Create room form
  const [newRoomName, setNewRoomName] = useState('');
  const [createFocusMins, setCreateFocusMins] = useState(25);
  const [createBreakMins, setCreateBreakMins] = useState(5);
  const [creatingRoom, setCreatingRoom] = useState(false);

  // Join by code form
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningRoom, setJoiningRoom] = useState(false);

  // Room controls
  const [customFocusMins, setCustomFocusMins] = useState(25);
  const [customBreakMins, setCustomBreakMins] = useState(5);
  const [chatInput, setChatInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(student.name);
    if (student.focus_subject) {
      setStudySubject(student.focus_subject);
    }
  }, [student.id, student.name, student.focus_subject]);

  async function loadRooms() {
    try {
      const res = await fetch('/api/rooms');
      const data = await res.json();
      if (res.ok) {
        setRooms(data.rooms || []);
      }
    } catch {
      // ignore transient poll error
    } finally {
      setLoadingRooms(false);
    }
  }

  async function loadActiveRoom(code: string) {
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (res.ok && data.room) {
        setActiveRoom((prev) => {
          if (!prev || prev.code !== data.room.code) {
            setCustomFocusMins(data.room.focusMinutes);
            setCustomBreakMins(data.room.breakMinutes);
          }
          if (prev && data.room.completedFocusCycles > prev.completedFocusCycles) {
            onProgressChanged();
          }
          return data.room;
        });
        setParticipants(data.participants || []);
        setMessages(data.messages || []);
      }
    } catch {
      // ignore transient poll error
    }
  }

  // Poll rooms lobby every 3s
  useEffect(() => {
    if (activeRoomCode) return;
    loadRooms();
    const id = window.setInterval(loadRooms, 3000);
    return () => window.clearInterval(id);
  }, [activeRoomCode]);

  // Poll active room every 2s for shared multi-user sync
  useEffect(() => {
    if (!activeRoomCode) return;
    loadActiveRoom(activeRoomCode);
    const poll = window.setInterval(() => loadActiveRoom(activeRoomCode), 2000);
    return () => window.clearInterval(poll);
  }, [activeRoomCode]);

  // Smooth local 1-second tick when timer is running
  useEffect(() => {
    if (!activeRoom || !activeRoom.timerRunning) return;
    const tick = window.setInterval(() => {
      setActiveRoom((prev) => {
        if (!prev || !prev.timerRunning) return prev;
        return {
          ...prev,
          remainingSeconds: Math.max(0, prev.remainingSeconds - 1),
        };
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [activeRoom?.timerRunning, activeRoom?.code]);

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!displayName.trim()) {
      setErrorMsg('Please enter your name first.');
      return;
    }
    if (!newRoomName.trim()) {
      setErrorMsg('Please enter a name for the study room.');
      return;
    }

    setCreatingRoom(true);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newRoomName.trim(),
          studentId: student.id,
          studentName: displayName.trim(),
          subject: studySubject.trim(),
          focusMinutes: createFocusMins,
          breakMinutes: createBreakMins,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not create study room.');
      }
      setNewRoomName('');
      setActiveRoomCode(data.code);
      onProgressChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create room.');
    } finally {
      setCreatingRoom(false);
    }
  }

  async function joinRoomByCode(code: string) {
    setErrorMsg(null);
    const cleanedCode = code.trim().toUpperCase();
    if (!cleanedCode) {
      setErrorMsg('Please enter a room code.');
      return;
    }
    if (!displayName.trim()) {
      setErrorMsg('Please enter your name before joining.');
      return;
    }

    setJoiningRoom(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleanedCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: student.id,
          studentName: displayName.trim(),
          subject: studySubject.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to join room.');
      }
      setJoinCodeInput('');
      setActiveRoomCode(cleanedCode);
      onProgressChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setJoiningRoom(false);
    }
  }

  async function handleLeaveRoom() {
    if (!activeRoomCode) return;
    try {
      await fetch(`/api/rooms/${encodeURIComponent(activeRoomCode)}/leave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: student.id,
          studentName: displayName.trim() || student.name,
        }),
      });
    } catch {
      // leave UI cleanly regardless
    }
    setActiveRoomCode(null);
    setActiveRoom(null);
    setParticipants([]);
    setMessages([]);
    loadRooms();
  }

  async function sendTimerAction(action: string, extra?: Record<string, unknown>) {
    if (!activeRoomCode) return;
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(activeRoomCode)}/timer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Timer action failed.');
      }
      await loadActiveRoom(activeRoomCode);
      if (action === 'complete_focus_now') {
        onProgressChanged();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Timer update failed.');
    }
  }

  async function sendChatMessage(text: string) {
    if (!activeRoomCode || !text.trim()) return;
    setSendingMsg(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(activeRoomCode)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: student.id,
          studentName: displayName.trim() || student.name,
          message: text.trim(),
        }),
      });
      if (res.ok) {
        setChatInput('');
        await loadActiveRoom(activeRoomCode);
      }
    } finally {
      setSendingMsg(false);
    }
  }

  async function copyRoomCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  }

  // ---------- ACTIVE STUDY ROOM VIEW ----------
  if (activeRoomCode && activeRoom) {
    const isFocus = activeRoom.timerMode === 'focus';
    return (
      <div className="space-y-8">
        {/* Room Header */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>Shared Study Room</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-semibold text-indigo-700">
                Code: {activeRoom.code}
              </span>
              <button
                type="button"
                onClick={() => copyRoomCode(activeRoom.code)}
                className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-medium cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy code
                  </>
                )}
              </button>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{activeRoom.name}</h1>
            <p className="text-sm text-slate-600">
              Studying alongside {participants.length} participant
              {participants.length === 1 ? '' : 's'} · Everyone can study their own subject.
            </p>
          </div>

          <button
            type="button"
            onClick={handleLeaveRoom}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <DoorOpen className="w-4 h-4" />
            Leave Room
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Shared Pomodoro Timer + Participants */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex items-center gap-2 text-sm font-semibold">
                  {isFocus ? (
                    <span className="inline-flex items-center gap-2 text-indigo-700">
                      <BookOpen className="w-4 h-4" />
                      Focus Session Active Mode
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-emerald-700">
                      <Coffee className="w-4 h-4" />
                      Short Break Mode
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {activeRoom.completedFocusCycles} focus cycle
                  {activeRoom.completedFocusCycles === 1 ? '' : 's'} completed in room
                </div>
              </div>

              <div className="py-4 text-center border-y border-slate-100">
                <div className="text-5xl sm:text-6xl font-mono font-bold tracking-tight text-slate-900 tabular-nums">
                  {formatTimer(activeRoom.remainingSeconds)}
                </div>
                <div className="mt-2 text-sm text-slate-500">
                  {activeRoom.timerRunning
                    ? isFocus
                      ? 'Timer running — stay focused together'
                      : 'Break timer running — stretch and hydrate'
                    : 'Timer paused'}
                </div>
              </div>

              {/* Timer Controls */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                {!activeRoom.timerRunning ? (
                  <button
                    type="button"
                    onClick={() => sendTimerAction('start')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4" />
                    Start Timer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => sendTimerAction('pause')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Pause className="w-4 h-4" />
                    Pause
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => sendTimerAction('reset')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset
                </button>

                <button
                  type="button"
                  onClick={() => sendTimerAction('switch_mode')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Switch to {isFocus ? 'Break' : 'Focus'}
                </button>

                {isFocus && (
                  <button
                    type="button"
                    onClick={() => sendTimerAction('complete_focus_now')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50 text-sm font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Check className="w-4 h-4" />
                    Complete Focus Session
                  </button>
                )}
              </div>

              {/* Custom Durations */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendTimerAction('configure', {
                    focusMinutes: customFocusMins,
                    breakMinutes: customBreakMins,
                  });
                }}
                className="pt-4 border-t border-slate-100 flex flex-wrap items-end justify-between gap-4"
              >
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <label
                      htmlFor="custom-focus"
                      className="block text-xs font-medium text-slate-500 mb-1"
                    >
                      Focus (min)
                    </label>
                    <input
                      id="custom-focus"
                      type="number"
                      min={1}
                      max={90}
                      value={customFocusMins}
                      onChange={(e) => setCustomFocusMins(Number(e.target.value) || 25)}
                      className="w-20 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-break"
                      className="block text-xs font-medium text-slate-500 mb-1"
                    >
                      Break (min)
                    </label>
                    <input
                      id="custom-break"
                      type="number"
                      min={1}
                      max={30}
                      value={customBreakMins}
                      onChange={(e) => setCustomBreakMins(Number(e.target.value) || 5)}
                      className="w-20 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Apply Durations
                </button>
              </form>
            </div>

            {/* Participants */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  Students in Room ({participants.length})
                </h2>
                <span className="text-xs text-slate-500">Different subjects welcome</span>
              </div>

              {participants.length === 0 ? (
                <p className="text-sm text-slate-500">No participants listed yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {participants.map((p) => (
                    <div
                      key={p.student_id}
                      className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                          {p.student_name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {p.student_name}
                            {p.student_id === student.id ? ' (You)' : ''}
                          </div>
                          <div className="text-xs text-slate-500">
                            {p.subject ? `Studying: ${p.subject}` : 'Open study session'}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Group Chat & Encouragement */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col h-[540px]">
            <div className="pb-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Study Check-In &amp; Encouragement</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Share your goal or send a quick boost to fellow students.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-3">
              {messages.map((m) => {
                const isSystem = m.student_id === 'system';
                const isMine = m.student_id === student.id;
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3.5 py-2.5 text-sm ${
                      isSystem
                        ? 'bg-slate-50 text-slate-600 text-xs'
                        : isMine
                        ? 'bg-indigo-50 text-slate-900 ml-6'
                        : 'bg-slate-100 text-slate-900 mr-6'
                    }`}
                  >
                    {!isSystem && (
                      <div className="text-xs font-semibold text-indigo-700 mb-0.5">
                        {m.student_name}
                      </div>
                    )}
                    <p className="leading-snug">{m.message}</p>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap gap-2">
                {['Keep going!', 'Starting a 25m focus sprint', 'Good break everyone'].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => sendChatMessage(preset)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendChatMessage(chatInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Write an encouragement message..."
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !chatInput.trim()}
                  className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shrink-0"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- STUDY TOGETHER LOBBY ----------
  return (
    <div className="space-y-10">
      <section className="bg-white border border-slate-200 rounded-2xl p-8 space-y-6">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-semibold text-blue-600">
            Collaborative Focus · Shared Pomodoro Rooms
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
            Study Together. Stay Focused. Grow Together.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Study alongside peers for accountability and company—even when you are studying
            completely different subjects like Java, Calculus, or Biology in the same room.
          </p>
        </div>

        {/* Student identity & current subject */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 max-w-2xl">
          <div>
            <label htmlFor="study-name" className="block text-xs font-medium text-slate-600 mb-1.5">
              Your Display Name
            </label>
            <input
              id="study-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Enter your name"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="study-subject"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              What are you studying? (optional)
            </label>
            <input
              id="study-subject"
              type="text"
              value={studySubject}
              onChange={(e) => setStudySubject(e.target.value)}
              placeholder="e.g., Java OOP, Linear Algebra, Exam Prep"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 max-w-2xl">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Create Room & Join by Code */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateRoom}
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5"
        >
          <div>
            <h2 className="text-lg font-bold text-slate-900">Create a Study Room</h2>
            <p className="text-sm text-slate-600 mt-1">
              Open a shared desk and get an instant 6-character code to invite classmates.
            </p>
          </div>

          <div>
            <label htmlFor="room-name" className="block text-xs font-medium text-slate-600 mb-1.5">
              Room Name
            </label>
            <input
              id="room-name"
              type="text"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="e.g., Evening Finals Accountability Room"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="create-focus"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Focus Duration (min)
              </label>
              <input
                id="create-focus"
                type="number"
                min={1}
                max={90}
                value={createFocusMins}
                onChange={(e) => setCreateFocusMins(Number(e.target.value) || 25)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-mono tabular-nums text-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="create-break"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Break Duration (min)
              </label>
              <input
                id="create-break"
                type="number"
                min={1}
                max={30}
                value={createBreakMins}
                onChange={(e) => setCreateBreakMins(Number(e.target.value) || 5)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-mono tabular-nums text-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={creatingRoom}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {creatingRoom ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Create Room
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            joinRoomByCode(joinCodeInput);
          }}
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-5"
        >
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Join with Room Code</h2>
              <p className="text-sm text-slate-600 mt-1">
                Have a code from a friend? Enter it below to sync with their Pomodoro timer and
                chat.
              </p>
            </div>

            <div>
              <label htmlFor="join-code" className="block text-xs font-medium text-slate-600 mb-1.5">
                6-Character Room Code
              </label>
              <input
                id="join-code"
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="e.g., E3DESK"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-mono uppercase tracking-wider text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={joiningRoom}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {joiningRoom ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              Join Room
            </button>
          </div>
        </form>
      </section>

      {/* Available Study Rooms */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">Available Study Rooms</h2>
          <span className="text-xs text-slate-500 tabular-nums">{rooms.length} rooms open</span>
        </div>

        {loadingRooms ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading study rooms...
          </div>
        ) : rooms.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-600">
            No study rooms open yet. Create one above to get started!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rooms.map((room) => (
              <div
                key={room.code}
                className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-indigo-700">{room.code}</span>
                    <span>
                      {room.timerMode === 'focus' ? 'Focus Mode' : 'Break Mode'} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatTimer(room.remainingSeconds)}
                      </span>
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{room.name}</h3>
                  <div className="text-xs text-slate-600">
                    {room.participants.length === 0 ? (
                      '0 students inside right now — be the first to join'
                    ) : (
                      <span>
                        {room.participants.length} studying:{' '}
                        {room.participants
                          .map((p) =>
                            p.subject ? `${p.student_name} (${p.subject})` : p.student_name
                          )
                          .join(', ')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => joinRoomByCode(room.code)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Join Room
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
