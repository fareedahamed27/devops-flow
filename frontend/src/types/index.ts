import type { Gender, LivingArrangement, RelationshipLength, RelationshipStage } from '../lib/profileOptions';

export interface User {
  id: string;
  name: string;
  email: string;
  age: number;
  gender: Gender;
  relationshipStatus: RelationshipStage;
  relationshipLength?: RelationshipLength | null;
  livingArrangement?: LivingArrangement | null;
  profilePicture?: string;
  createdAt: string;
  questionnaireTaken: boolean;
  reportGenerated: boolean;
  /** 'v2' = current check-in; 'v1' = the old 40-question version */
  checkinVersion?: 'v1' | 'v2' | null;
  reportVersion?: 'v1' | 'v2' | null;
}

// ── Relationship check-in (v2) ─────────────────────────────────
export type CheckinQuestionType = 'likert' | 'frequency' | 'slider' | 'choice' | 'multi';

export interface CheckinOption { value: string; label: string; exclusive?: boolean }

export interface CheckinQuestion {
  id: number;
  key: string;
  section: string;
  type: CheckinQuestionType;
  text: string;
  hint?: string;
  module?: string;
  optional: boolean;
  sensitive: boolean;
  maxSelect?: number;
  options?: CheckinOption[];
  scale?: { min: number; max: number; minLabel: string; maxLabel: string; bands?: { upTo: number; label: string }[] };
}

export interface CheckinSection { key: string; title: string; subtitle: string }

export interface Checkin { version: string; sections: CheckinSection[]; questions: CheckinQuestion[] }

export type Band = 'strong' | 'mixed' | 'needs_attention';

export interface Exercise { title: string; minutes: number; steps: string[] }

export interface DimensionResult {
  key: string;
  label: string;
  score: number;
  band: Band;
  bandLabel: string;
  answered: number;
  research: string;
  insight?: { summary: string; tips: string[] };
}

export interface FocusArea {
  dimension: string;
  label: string;
  why: string;
  tips: string[];
  exercise: Exercise;
  personal_note?: string;
  this_week?: string;
}

export interface SafetyResources { message: string; contacts: { label: string; value: string }[]; note: string }

export interface CheckinReport {
  version: 'v2';
  overall: { score: number; band: Band; bandLabel: string } | null;
  dimensions: DimensionResult[];
  attachment: {
    anxiety: number; avoidance: number; style: string; label: string; summary: string; tips: string[]; research: string;
  } | null;
  strengths: string[];
  growth: string[];
  narrative: {
    summary: string;
    strengths_note: string | null;
    focus: FocusArea[];
    conversation_starters: string[];
    encouragement: string | null;
  };
  goal: string | null;
  context: string[];
  carePreferences: string[];
  safety: SafetyResources | null;
  ai: { provider: string; model: string } | null;
  generatedAt: string;
}

export interface CoupleComparison {
  key: string; label: string; you: number; partner: number; average: number; gap: number; band: Band;
}

export interface CoupleCheckinReport {
  version: 'v2';
  compatibility_score: number;
  compatibility_level: string;
  health: number;
  alignment: number | null;
  comparison: CoupleComparison[];
  shared_strengths: string[];
  talk_about: { dimension: string; label: string; why: string; try_this: string; exercise: Exercise; starter: string }[];
  perception: {
    you_about_partner: 'accurate' | 'happier_than_you_think' | 'less_happy_than_you_think' | null;
    partner_about_you: 'accurate' | 'happier_than_you_think' | 'less_happy_than_you_think' | null;
  };
  couple_summary: string;
  date_idea: string | null;
  ai: { provider: string; model: string } | null;
  generatedAt: string;
}

export interface QuestionnaireResponse {
  id: string;
  userId: string;
  questionId: string;
  answer: string;
  createdAt: string;
}

export interface Question {
  id: string;
  text: string;
  type: 'multiple-choice' | 'text' | 'scale';
  options?: string[];
  category: 'communication' | 'intimacy' | 'trust' | 'conflict' | 'future' | 'emotional' | 'family' | 'gender_roles' | 'financial';
}

export interface AIReport {
  id: string;
  userId: string;
  emotionalVulnerabilityIndex: number;
  painPoints: string[];
  communicationStyle: string;
  compatibilityScore?: number;
  recommendations: string[];
  generatedAt: string;
}

export interface PairRequest {
  id: string;
  requesterId: string;
  targetEmail: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}

export interface CoupleProfile {
  id: string;
  partner1Id: string;
  partner2Id: string;
  combinedReport?: CombinedReport;
  createdAt: string;
}

export interface CombinedReport {
  compatibilityScore: number;
  conflictAreas: string[];
  strengths: string[];
  actionItems: ActionItem[];
  reflections: PartnerReflection[];
}

export interface ActionItem {
  id: string;
  title: string;
  description: string;
  category: 'communication' | 'activity' | 'reflection';
  completed: boolean;
}

export interface PartnerReflection {
  id: string;
  forPartnerId: string;
  message: string;
  category: string;
}

export interface WeeklySync {
  id: string;
  coupleId: string;
  week: number;
  responses: SyncResponse[];
  syncScore: number;
  createdAt: string;
}

export interface SyncResponse {
  questionId: string;
  partnerId: string;
  answer: string;
}