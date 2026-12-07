export type NavSection = 'dashboard' | 'teach' | 'study' | 'progress' | 'profile';

export interface StudentProfile {
  id: string;
  name: string;
  level: string;
  focus_subject: string;
  created_at: string;
}

export interface AIStudentAvatar {
  name: 'Maya' | 'Leo' | 'Priya' | 'Sam';
  role: string;
  personality: string;
  listeningNote: string;
  imagePath: string;
  accentBg: string;
}

export const CLASSROOM_HERO_IMAGE = '/src/assets/images/hero_virtual_classroom_1796662761675.jpg';

export const AI_STUDENTS: AIStudentAvatar[] = [
  {
    name: 'Maya',
    role: 'Detail-Oriented Listener',
    personality: 'Checks definitions, logical steps, and how concepts fit together.',
    listeningNote: 'Taking quiet notes on your key terms',
    imagePath: '/src/assets/images/avatar_maya_1796662760791.jpg',
    accentBg: 'bg-indigo-50',
  },
  {
    name: 'Leo',
    role: 'Visual Thinker',
    personality: 'Looks for concrete analogies, mental pictures, and real-world examples.',
    listeningNote: 'Sketching your mental model silently',
    imagePath: '/src/assets/images/avatar_leo_1796662761702.jpg',
    accentBg: 'bg-sky-50',
  },
  {
    name: 'Priya',
    role: 'Big-Picture Connector',
    personality: 'Connects details back to why the topic matters and where it applies.',
    listeningNote: 'Following the overall structure quietly',
    imagePath: '/src/assets/images/avatar_priya_1796662762289.jpg',
    accentBg: 'bg-violet-50',
  },
  {
    name: 'Sam',
    role: 'Edge-Case Clarifier',
    personality: 'Notices assumptions and asks thoughtful "what if" questions afterward.',
    listeningNote: 'Listening attentively without interrupting',
    imagePath: '/src/assets/images/avatar_sam_1796662762042.jpg',
    accentBg: 'bg-slate-100',
  },
];

export interface GeneratedQuestion {
  id: string;
  studentPersona: 'Maya' | 'Leo' | 'Priya' | 'Sam';
  question: string;
  focusPoint: string;
}

export interface AnswerEvaluation {
  questionId: string;
  isCorrect: boolean;
  note: string;
}

export interface FeedbackReport {
  conceptUnderstanding: string;
  accuracy: string;
  explanationClarity: string;
  communication: string;
  strengths: string[];
  areasForImprovement: string[];
  suggestions: string[];
  summary: string;
  assessmentBasis: string;
  evaluations: AnswerEvaluation[];
  correctCount: number;
  totalQuestions: number;
  demoMode: boolean;
}

export interface TeachingSessionRecord {
  id: string;
  topic: string;
  transcript: string;
  durationSeconds: number;
  correctCount: number;
  totalQuestions: number;
  demoMode: boolean;
  createdAt: string;
  questions: GeneratedQuestion[];
  qaPairs: Array<{
    id: string;
    studentPersona: string;
    question: string;
    answer: string;
  }>;
  feedback: FeedbackReport | null;
}

export interface RoomParticipant {
  student_id: string;
  student_name: string;
  subject: string;
  joined_at: string;
}

export interface StudyRoomSummary {
  code: string;
  name: string;
  focusMinutes: number;
  breakMinutes: number;
  timerMode: 'focus' | 'break';
  timerRunning: boolean;
  remainingSeconds: number;
  completedFocusCycles: number;
  participants: RoomParticipant[];
}

export interface RoomMessage {
  id: number;
  student_id: string;
  student_name: string;
  message: string;
  created_at: string;
}

export interface ProgressData {
  totalSessions: number;
  totalTeachingSeconds: number;
  topicsExplained: string[];
  questionsCorrect: number;
  totalQuestions: number;
  recentFeedback: Array<{
    id: string;
    topic: string;
    createdAt: string;
    correctCount: number;
    totalQuestions: number;
    summary: string;
  }>;
  studyRoomsCount: number;
  activeRooms: Array<{
    room_code: string;
    subject: string;
    name: string;
  }>;
  focusSessionsCompleted: number;
  focusMinutesTotal: number;
  focusLogs: Array<{
    id: number;
    room_code: string;
    subject: string;
    minutes: number;
    completed_at: string;
  }>;
}
