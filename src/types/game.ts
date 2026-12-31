import type { Alignment, RoleType } from './character';

export type GamePhase = 'lobby' | 'setup' | 'night' | 'day' | 'voting' | 'end';

export interface PublicPlayer {
  uid: string;
  name: string;
  isDead: boolean;
  hasGhostVote: boolean;
  seatIndex: number;
}

export interface Nomination {
  targetUid: string;
  nominatorUid: string;
  yesVotes: number;
  noVotes: number;
  voters: Record<string, boolean>;
}

export interface NominationRecord {
  targetUid: string;
  targetName: string;
  nominatorName: string;
  yesCount: number;
  voterNames: string[];
  voterUids: string[];
}

export interface GameEvent {
  type: 'slayer_shot' | 'nomination' | 'execution';
  actorUid?: string;
  actorName: string;
  targetUid?: string;
  targetName: string;
  timestamp: number;
  status?: 'pending' | 'dead' | 'miss';
}

// 공용 보드 및 모든 플레이어에게 안전하게 공개되는 진행 로그 항목
export interface PublicLogEntry {
  id: string;
  dayNumber: number;
  phase: GamePhase;
  type: 'phase' | 'death' | 'nomination' | 'vote' | 'execution' | 'slayer' | 'victory';
  message: string;
  timestamp: number;
}

export interface PublicRoomState {
  stUid?: string;
  status: GamePhase;
  createdAt?: number; // 방 생성 시각(ms) — 7일 TTL 자동 청소 기준
  winner?: 'good' | 'evil';
  winReason?: string;
  winningPlayers?: { name: string, character: RoleType | null, originalCharacter?: RoleType | null, fakeCharacter?: RoleType | null, isRedHerring?: boolean }[];
  players: Record<string, PublicPlayer>;
  dayNumber: number;
  nominations: Record<string, Nomination> | null;
  lastExecutedUid?: string | null; 
  highestVotes?: number; 
  executionTargetUid?: string | null; 
  events?: Record<string, GameEvent>;
  usedNominators?: string[]; 
  usedTargets?: string[];
  nominationHistory?: NominationRecord[]; // 오늘 진행된 투표 기록
  publicLogs?: PublicLogEntry[]; // 실시간 공개 진행 로그 (비공개 정보 절대 미포함)
  hasSlayerShotFired?: boolean;
}

export interface SecretPlayer {
  character: RoleType | null; 
  originalCharacter?: RoleType | null;
  fakeCharacter?: RoleType | null; 
  alignment: Alignment | null;
  isDrunk: boolean;
  isPoisoned: boolean;
  bluffs: RoleType[]; 
  messageHistory?: string[];
  evilTeamInfo?: {
    demonName: string;
    minionNames: string[];
    bluffs: RoleType[];
  } | null;
  isUsed?: boolean; 
  isRedHerring?: boolean; 
  butlerMasterUid?: string | null;
}

export interface NightAction {
  targetUid: string | null;
  target2Uid: string | null;
  status: 'pending' | 'completed';
}

export interface NightResult {
  message: string;
}

export interface SecretRoomState {
  stUid: string;
  players: Record<string, SecretPlayer>;
  nightActions: Record<string, NightAction>;
  nightResults: Record<string, NightResult>;
  dayLogs?: Record<number, {
    nominations: NominationRecord[];
    executedUid: string | null;
    abilityLogs?: string[];
    aliveGood?: number;
    aliveEvil?: number;
    nightDeaths?: string[];
  }>;
  evilInfo?: {
    demonUid: string;
    minionUids: string[];
    bluffs: RoleType[];
  } | null;
}

export interface GameHistory {
  id: string;
  timestamp: number;
  winner: 'good' | 'evil';
  winReason?: string;
  evilInfo?: {
    demonUid: string;
    minionUids: string[];
    bluffs: RoleType[];
  } | null;
  players: {
    uid: string;
    name: string;
    character: RoleType | null;
    originalCharacter?: RoleType | null;
    fakeCharacter?: RoleType | null;
    isRedHerring?: boolean;
    messageHistory: string[];
  }[];
  dayLogs: Record<number, {
    nominations: NominationRecord[];
    executedUid: string | null;
    abilityLogs?: string[];
    aliveGood?: number;
    aliveEvil?: number;
    nightDeaths?: string[];
  }>;
}
