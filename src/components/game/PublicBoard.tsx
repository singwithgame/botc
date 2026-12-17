import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Check,
  Crown,
  Flame,
  Gavel,
  Ghost,
  Maximize2,
  Minimize2,
  Moon,
  Radio,
  ScrollText,
  ShieldAlert,
  Skull,
  Sun,
  Users,
  Vote,
} from 'lucide-react';
import { usePublicBoardSync } from '../../hooks/usePublicBoardSync';
import { useTimedEventVisibility } from '../../hooks/useTimedEventVisibility';
import type { GameEvent, GamePhase, NominationRecord, PublicLogEntry, PublicPlayer } from '../../types/game';
import { cn } from '../../lib/utils/cn';

interface PublicBoardProps {
  roomId: string;
  authReady: boolean;
  authError: Error | null;
}

const PHASE_META: Record<
  GamePhase,
  { label: string; badgeClass: string; accentClass: string }
> = {
  lobby: {
    label: '대기실',
    badgeClass: 'bg-warning-tint text-warning border-warning/30',
    accentClass: 'text-warning',
  },
  setup: {
    label: '역할 배정 중',
    badgeClass: 'bg-warning-tint text-warning border-warning/30',
    accentClass: 'text-warning',
  },
  night: {
    label: '밤 단계',
    badgeClass: 'bg-secondary text-info border-info/30',
    accentClass: 'text-info',
  },
  day: {
    label: '낮 토론',
    badgeClass: 'bg-info-tint text-info border-info/30',
    accentClass: 'text-info',
  },
  voting: {
    label: '투표 진행 중',
    badgeClass: 'bg-brand-tint text-primary border-primary/40',
    accentClass: 'text-primary',
  },
  end: {
    label: '게임 종료',
    badgeClass: 'bg-destructive-tint text-destructive border-destructive/40',
    accentClass: 'text-destructive',
  },
};

const LOG_TYPE_DOT: Record<PublicLogEntry['type'], string> = {
  phase: 'bg-info',
  death: 'bg-destructive',
  nomination: 'bg-warning',
  vote: 'bg-primary',
  execution: 'bg-destructive',
  slayer: 'bg-warning',
  victory: 'bg-success',
};

function formatTime(timestamp: number): string {
  const d = new Date(timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * 16:9 랜드스케이프 전용 공용 보드 화면 (보기 전용 / 비밀 정보 완전 차단)
 * - 태블릿·노트북·모니터·TV 등에 띄워놓고 모두가 함께 보며 토론하는 용도입니다.
 * - 오직 `public/rooms/${roomId}`의 공개 데이터만 렌더링합니다.
 */
export function PublicBoard({ roomId, authReady, authError }: PublicBoardProps) {
  const { roomState, loading, exists, connected, error } = usePublicBoardSync(roomId, authReady);
  const [rightTab, setRightTab] = useState<'logs' | 'votes'>('logs');
  const [isFullscreen, setIsFullscreen] = useState(false);

  // 원형 광장 컨테이너의 실제 픽셀 크기를 측정하여 스크롤 없이 자동 맞춤
  const squareHostRef = useRef<HTMLDivElement | null>(null);
  const [squareSize, setSquareSize] = useState<{ width: number; height: number }>({
    width: 480,
    height: 480,
  });

  useEffect(() => {
    const el = squareHostRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSquareSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [exists, loading]);

  // 전체화면 상태 동기화
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // 일부 모바일 브라우저는 Fullscreen API 미지원 — 무시
    }
  };

  // 공개 플레이어 목록 정렬 (자리 배정 전에는 입장 순서 유지)
  const roomPlayers = roomState?.players;
  const players = useMemo<PublicPlayer[]>(() => {
    if (!roomPlayers) return [];
    const list = Object.values(roomPlayers);
    const hasAssignedSeats = list.some((p) => typeof p.seatIndex === 'number' && p.seatIndex >= 0);
    if (!hasAssignedSeats) return list;
    return [...list].sort((a, b) => a.seatIndex - b.seatIndex);
  }, [roomPlayers]);

  const alivePlayers = useMemo(() => players.filter((p) => !p.isDead), [players]);
  const ghostVoteCount = useMemo(
    () => players.filter((p) => p.isDead && p.hasGhostVote).length,
    [players]
  );
  const majorityNeeded = Math.max(1, Math.ceil(alivePlayers.length / 2));

  // 현재 진행 중인 공개 투표 정보
  const isVoting = roomState?.status === 'voting';
  const activeNominationKey = roomState?.nominations ? Object.keys(roomState.nominations)[0] : null;
  const activeNomination =
    activeNominationKey && roomState?.nominations
      ? roomState.nominations[activeNominationKey]
      : null;

  const activeYesVoterUids = useMemo(() => {
    const votersMap = activeNomination?.voters;
    if (!votersMap) return [];
    return Object.keys(votersMap).filter((uid) => votersMap[uid] === true);
  }, [activeNomination]);
  const activeYesCount = activeYesVoterUids.length;

  const nominationHistory = useMemo<NominationRecord[]>(() => {
    const history = roomState?.nominationHistory;
    if (!history) return [];
    return Array.isArray(history) ? history : Object.values(history);
  }, [roomState]);

  const lastHistory = nominationHistory[nominationHistory.length - 1];

  // 원형 광장에 강조할 대상/찬성자 (투표 중에는 실시간 투표, 낮에는 직전 투표)
  const highlightedTargetUid =
    isVoting && activeNomination ? activeNomination.targetUid : lastHistory?.targetUid || null;
  const highlightedNominatorUid =
    isVoting && activeNomination ? activeNomination.nominatorUid : null;
  const highlightedYesUids = isVoting
    ? activeYesVoterUids
    : lastHistory?.voterUids || [];

  const usedNominators = roomState?.usedNominators || [];
  const usedTargets = roomState?.usedTargets || [];

  // 실시간 공개 진행 로그 (최신 항목이 맨 위로 오도록 역순 정렬)
  const publicLogs = useMemo<PublicLogEntry[]>(() => {
    const raw = roomState?.publicLogs;
    if (!raw) return [];
    const arr: PublicLogEntry[] = Array.isArray(raw) ? raw : Object.values(raw);
    return [...arr].sort((a, b) => b.timestamp - a.timestamp);
  }, [roomState]);

  // 활성 슬레이어 선언 공개 이벤트 (60초 만료 타이머로 자동 해제, isFake 절대 미노출)
  const latestSlayerEventInfo = useMemo<{ key: string; event: GameEvent } | null>(() => {
    const events = roomState?.events;
    if (!events) return null;
    const keys = Object.keys(events).sort();
    const lastKey = keys[keys.length - 1];
    if (!lastKey) return null;
    const evt = events[lastKey];
    return evt?.type === 'slayer_shot' ? { key: lastKey, event: evt } : null;
  }, [roomState]);

  const showSlayerOverlay = useTimedEventVisibility(
    latestSlayerEventInfo?.key || null,
    latestSlayerEventInfo?.event.timestamp || null,
    60000
  );
  const activeSlayerEvent = showSlayerOverlay ? latestSlayerEventInfo?.event || null : null;

  // 원형 배치 기하학 계산 (인원 수와 컨테이너 크기에 맞춰 자동 스케일)
  const boardGeometry = useMemo(() => {
    const minSide = Math.min(squareSize.width, squareSize.height);
    const count = Math.max(players.length, 5);
    // 인원이 많을수록 토큰 크기를 자연스럽게 줄여 겹침 방지
    const ratio = count > 11 ? 0.115 : count > 8 ? 0.13 : 0.145;
    const tokenSize = Math.max(36, Math.min(68, Math.floor(minSide * ratio)));
    const margin = tokenSize * 0.92 + 20;
    const radius = Math.max(64, minSide / 2 - margin);
    return {
      cx: squareSize.width / 2,
      cy: squareSize.height / 2,
      radius,
      tokenSize,
      ringDiameter: radius * 2,
    };
  }, [squareSize, players.length]);

  const handleGoHome = () => {
    window.location.hash = '';
  };

  // 로딩 / 오류 / 방 없음 상태
  if (!authReady || loading) {
    return (
      <div className="public-board-viewport">
        <div className="public-board-stage bg-card rounded-2xl border border-border shadow-card flex flex-col items-center justify-center gap-4 p-6">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <div className="text-center space-y-1">
            <p className="text-sm font-bold text-foreground">공용 보드 연결 중...</p>
            <p className="text-xs font-mono text-muted-foreground">방 코드: {roomId}</p>
          </div>
        </div>
      </div>
    );
  }

  if (authError || error) {
    return (
      <div className="public-board-viewport">
        <div className="public-board-stage bg-card rounded-2xl border border-destructive/40 shadow-card flex flex-col items-center justify-center gap-4 p-6 text-center">
          <ShieldAlert className="w-10 h-10 text-destructive" />
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-foreground">실시간 동기화 오류</h1>
            <p className="text-sm text-muted-foreground">
              {authError?.message || error?.message || '데이터베이스에 연결할 수 없습니다.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleGoHome}
            className="px-4 py-2 rounded-xl bg-secondary border border-border text-xs font-bold text-foreground hover:bg-accent transition-colors"
          >
            메인 화면으로 이동
          </button>
        </div>
      </div>
    );
  }

  if (!exists || !roomState) {
    return (
      <div className="public-board-viewport">
        <div className="public-board-stage bg-card rounded-2xl border border-border shadow-card flex flex-col items-center justify-center gap-4 p-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-secondary border border-border flex items-center justify-center">
            <Radio className="w-6 h-6 text-muted-foreground" />
          </div>
          <div className="space-y-1.5 max-w-md">
            <h1 className="text-lg font-bold text-foreground">방을 찾을 수 없습니다</h1>
            <p className="text-sm text-muted-foreground">
              방 코드 <span className="font-mono text-primary font-bold">{roomId}</span>가 존재하지 않거나, 스토리텔러에 의해 초기화되었습니다.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGoHome}
            className="px-4 py-2 rounded-xl bg-secondary border border-border text-xs font-bold text-foreground hover:bg-accent transition-colors"
          >
            메인 화면으로 이동
          </button>
        </div>
      </div>
    );
  }

  const phase = roomState.status;
  const phaseMeta = PHASE_META[phase] || PHASE_META.lobby;
  const executionCandidate = roomState.executionTargetUid
    ? roomState.players?.[roomState.executionTargetUid]
    : null;
  const lastExecutedPlayer = roomState.lastExecutedUid
    ? roomState.players?.[roomState.lastExecutedUid]
    : null;

  const phaseTitle =
    phase === 'night'
      ? `${roomState.dayNumber}일차 밤`
      : phase === 'day'
        ? `${roomState.dayNumber}일차 낮`
        : phase === 'voting'
          ? `${roomState.dayNumber}일차 투표`
          : phaseMeta.label;

  return (
    <div className="public-board-viewport select-none">
      {/* 세로 화면에서 접속했을 때만 노출되는 비차단 안내 뱃지 */}
      <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 portrait:flex hidden items-center gap-1.5 px-3 py-1 rounded-full bg-card/90 border border-border text-[11px] font-bold text-muted-foreground backdrop-blur">
        <span>가로 모드(16:9)에서 가장 잘 보입니다</span>
      </div>

      {/* 16:9 고정 비율 공용 보드 무대 */}
      <main
        className="public-board-stage bg-card rounded-2xl border border-border shadow-card grid grid-rows-[auto_minmax(0,1fr)] relative"
        aria-label="시계탑에 흐른 피 공용 보드"
      >
        {/* 1. 상단 통합 상태 헤더 */}
        <header className="px-[clamp(0.75rem,1.6cqi,1.5rem)] py-[clamp(0.45rem,1cqi,0.8rem)] border-b border-border bg-surface-subtle flex items-center justify-between gap-3 min-w-0">
          {/* 왼쪽: 타이틀 + 현재 라운드/단계 */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-primary shadow-[0_0_12px_var(--color-primary)] shrink-0" />
              <span className="text-[clamp(0.8rem,1.35cqi,1.15rem)] font-black tracking-tight text-foreground truncate">
                시계탑에 흐른 피
              </span>
            </div>

            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[clamp(0.68rem,1.05cqi,0.85rem)] font-bold shrink-0',
                phaseMeta.badgeClass
              )}
            >
              {phase === 'night' && <Moon className="w-3.5 h-3.5" />}
              {phase === 'day' && <Sun className="w-3.5 h-3.5" />}
              {phase === 'voting' && <Vote className="w-3.5 h-3.5" />}
              {phase === 'end' && <Crown className="w-3.5 h-3.5" />}
              {(phase === 'lobby' || phase === 'setup') && <Users className="w-3.5 h-3.5" />}
              <span>{phaseTitle}</span>
            </span>
          </div>

          {/* 중앙: 핵심 공개 수치 요약 */}
          {players.length > 0 && (
            <div className="hidden md:flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border text-[clamp(0.68rem,0.95cqi,0.82rem)]">
                <Users className="w-3.5 h-3.5 text-info" />
                <span className="text-muted-foreground font-semibold">생존</span>
                <span className="font-black text-foreground tabular-nums">
                  {alivePlayers.length}/{players.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border text-[clamp(0.68rem,0.95cqi,0.82rem)]">
                <Gavel className="w-3.5 h-3.5 text-primary" />
                <span className="text-muted-foreground font-semibold">과반</span>
                <span className="font-black text-foreground tabular-nums">{majorityNeeded}표</span>
              </div>

              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border text-[clamp(0.68rem,0.95cqi,0.82rem)]">
                <Ghost className="w-3.5 h-3.5 text-warning" />
                <span className="text-muted-foreground font-semibold">유령표</span>
                <span className="font-black text-warning tabular-nums">{ghostVoteCount}</span>
              </div>
            </div>
          )}

          {/* 오른쪽: 방 코드 + 실시간 연결 표시 + 전체화면 버튼 */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                ROOM
              </span>
              <span className="text-[clamp(0.72rem,1.05cqi,0.9rem)] font-mono font-black tracking-widest text-primary">
                {roomId}
              </span>
            </div>

            <div
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-background border border-border"
              title={connected ? '실시간 자동 동기화 중' : '연결 재시도 중'}
            >
              <span
                className={cn(
                  'w-2 h-2 rounded-full',
                  connected ? 'bg-success animate-pulse' : 'bg-destructive'
                )}
              />
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider hidden sm:inline">
                {connected ? 'LIVE' : 'OFFLINE'}
              </span>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="w-8 h-8 rounded-lg bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
              aria-label={isFullscreen ? '전체화면 종료' : '전체화면 전환'}
              title={isFullscreen ? '전체화면 종료' : '전체화면'}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        {/* 2. 메인 2단 레이아웃: 좌측 마을 광장(60%) + 우측 현황/공개 로그(40%) */}
        <div className="grid grid-cols-[minmax(0,1.48fr)_minmax(0,1fr)] gap-[clamp(0.6rem,1.3cqi,1.25rem)] p-[clamp(0.6rem,1.3cqi,1.25rem)] min-h-0">
          {/* 좌측 패널: 원형 마을 광장 (Town Square) */}
          <section
            className="bg-background rounded-2xl border border-border flex flex-col min-h-0 relative overflow-clip"
            aria-label="마을 광장 공개 보드"
          >
            {/* 광장 상단 얇은 라벨 + 범례 */}
            <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
              <span className="text-[clamp(0.65rem,0.9cqi,0.78rem)] font-black uppercase tracking-[0.22em] text-muted-foreground">
                TOWN SQUARE · 보기 전용
              </span>
              <div className="flex items-center gap-3 text-[clamp(0.6rem,0.82cqi,0.74rem)] font-semibold text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-warning" />
                  유령표
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-success" />
                  찬성
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-destructive" />
                  처형후보
                </span>
              </div>
            </div>

            {/* 자동 스케일 원형 캔버스 */}
            <div ref={squareHostRef} className="flex-1 min-h-0 relative w-full">
              {/* 배경 원형 테이블 가이드 링 */}
              <div
                style={{
                  width: `${boardGeometry.ringDiameter}px`,
                  height: `${boardGeometry.ringDiameter}px`,
                  left: `${boardGeometry.cx}px`,
                  top: `${boardGeometry.cy}px`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-border bg-card/40 shadow-inner pointer-events-none transition-all duration-300"
              />

              {/* 중앙 포컬 허브 (현재 단계 요약) */}
              <div
                style={{
                  width: `${Math.max(120, boardGeometry.ringDiameter * 0.56)}px`,
                  height: `${Math.max(120, boardGeometry.ringDiameter * 0.56)}px`,
                  left: `${boardGeometry.cx}px`,
                  top: `${boardGeometry.cy}px`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-background/90 border border-border flex flex-col items-center justify-center text-center p-3 pointer-events-none z-10 shadow-card"
              >
                {phase === 'lobby' && (
                  <>
                    <p className="text-[clamp(0.6rem,0.85cqi,0.75rem)] font-bold text-muted-foreground uppercase tracking-widest">
                      참여 코드
                    </p>
                    <p className="text-[clamp(1.2rem,2.5cqi,2.2rem)] font-mono font-black tracking-widest text-primary leading-tight my-1">
                      {roomId}
                    </p>
                    <p className="text-[clamp(0.65rem,0.95cqi,0.85rem)] font-semibold text-muted-foreground">
                      {players.length}명 대기 중
                    </p>
                  </>
                )}

                {phase === 'setup' && (
                  <>
                    <Users className="w-6 h-6 text-warning mb-1.5" />
                    <p className="text-[clamp(0.85rem,1.4cqi,1.25rem)] font-black text-foreground">
                      마도서 세팅 중
                    </p>
                    <p className="text-[clamp(0.62rem,0.85cqi,0.78rem)] text-muted-foreground mt-1 break-keep">
                      역할과 자리를 배정하고 있습니다
                    </p>
                  </>
                )}

                {phase === 'night' && (
                  <>
                    <Moon className="w-7 h-7 text-info mb-1.5" />
                    <p className="text-[clamp(0.95rem,1.65cqi,1.45rem)] font-black text-foreground">
                      {roomState.dayNumber}일차 밤
                    </p>
                    <p className="text-[clamp(0.62rem,0.85cqi,0.78rem)] text-muted-foreground mt-1 break-keep">
                      각자 스마트폰을 확인하세요
                    </p>
                  </>
                )}

                {phase === 'day' && (
                  <>
                    <Sun className="w-6 h-6 text-warning mb-1" />
                    <p className="text-[clamp(0.95rem,1.65cqi,1.45rem)] font-black text-foreground leading-tight">
                      {roomState.dayNumber}일차 낮
                    </p>
                    {executionCandidate ? (
                      <div className="mt-1.5 px-2.5 py-1 rounded-lg bg-destructive-tint border border-destructive/30">
                        <p className="text-[clamp(0.58rem,0.78cqi,0.7rem)] font-bold text-destructive uppercase">
                          처형 후보 ({roomState.highestVotes || 0}표)
                        </p>
                        <p className="text-[clamp(0.75rem,1.15cqi,1rem)] font-black text-foreground truncate max-w-[140px]">
                          {executionCandidate.name}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[clamp(0.62rem,0.85cqi,0.78rem)] text-muted-foreground mt-1">
                        토론 및 지목 진행 중
                      </p>
                    )}
                  </>
                )}

                {phase === 'voting' && activeNomination && (
                  <>
                    <p className="text-[clamp(0.58rem,0.82cqi,0.72rem)] font-bold text-primary uppercase tracking-widest">
                      실시간 투표
                    </p>
                    <p className="text-[clamp(0.78rem,1.2cqi,1.05rem)] font-black text-foreground truncate max-w-[160px] mt-0.5">
                      {roomState.players[activeNomination.targetUid]?.name || '대상'}
                    </p>
                    <div className="flex items-baseline gap-1 mt-1">
                      <span className="text-[clamp(1.5rem,3cqi,2.6rem)] font-black text-primary leading-none tabular-nums">
                        {activeYesCount}
                      </span>
                      <span className="text-[clamp(0.68rem,0.95cqi,0.85rem)] font-bold text-muted-foreground tabular-nums">
                        / {majorityNeeded}
                      </span>
                    </div>
                  </>
                )}

                {phase === 'end' && (
                  <>
                    <Crown
                      className={cn(
                        'w-7 h-7 mb-1',
                        roomState.winner === 'good' ? 'text-info' : 'text-destructive'
                      )}
                    />
                    <p
                      className={cn(
                        'text-[clamp(0.95rem,1.65cqi,1.45rem)] font-black',
                        roomState.winner === 'good' ? 'text-info' : 'text-destructive'
                      )}
                    >
                      {roomState.winner === 'good' ? '선 진영 승리' : '악 진영 승리'}
                    </p>
                    {roomState.winReason && (
                      <p className="text-[clamp(0.6rem,0.85cqi,0.78rem)] text-muted-foreground mt-1 break-keep">
                        {roomState.winReason}
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* 원형 플레이어 토큰 목록 (공개 정보만 렌더링) */}
              {players.map((player, index) => {
                const total = Math.max(players.length, 1);
                const angle = (index / total) * 2 * Math.PI - Math.PI / 2;
                const left = boardGeometry.cx + boardGeometry.radius * Math.cos(angle);
                const top = boardGeometry.cy + boardGeometry.radius * Math.sin(angle);

                const isDead = player.isDead;
                const hasGhostVote = player.hasGhostVote;
                const isTarget = highlightedTargetUid === player.uid;
                const isNominator = highlightedNominatorUid === player.uid;
                const hasVotedYes = highlightedYesUids.includes(player.uid);
                const isCandidate = roomState.executionTargetUid === player.uid;
                const hasNominatedToday = usedNominators.includes(player.uid);
                const wasNominatedToday = usedTargets.includes(player.uid);

                return (
                  <motion.div
                    key={player.uid}
                    initial={false}
                    animate={{ left, top, opacity: 1, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 220, damping: 24 }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center z-20"
                  >
                    {/* 플레이어 원형 배지 */}
                    <div
                      style={{
                        width: `${boardGeometry.tokenSize}px`,
                        height: `${boardGeometry.tokenSize}px`,
                      }}
                      className={cn(
                        'relative rounded-full border-2 flex items-center justify-center transition-colors duration-300 shadow-card',
                        isDead
                          ? 'bg-background border-border/60 text-text-disabled'
                          : 'bg-card border-border text-foreground',
                        isNominator && 'border-info ring-4 ring-info/25',
                        isTarget && 'border-warning ring-4 ring-warning/30',
                        isCandidate && 'border-destructive ring-4 ring-destructive/30'
                      )}
                    >
                      <span
                        className={cn(
                          'font-mono font-black leading-none',
                          boardGeometry.tokenSize < 46 ? 'text-xs' : 'text-sm',
                          isDead ? 'text-text-disabled' : 'text-text-secondary'
                        )}
                      >
                        {index + 1}
                      </span>

                      {/* 사망 표시 (공개) */}
                      {isDead && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="w-[108%] h-[2px] bg-destructive/70 rotate-45" />
                          <div className="w-[108%] h-[2px] bg-destructive/70 -rotate-45" />
                        </div>
                      )}

                      {/* 유령 투표권 보유 배지 (공개) */}
                      {isDead && hasGhostVote && (
                        <div
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-warning text-warning-foreground border-2 border-background flex items-center justify-center shadow"
                          title="유령 투표권 보유"
                        >
                          <Ghost className="w-3 h-3" />
                        </div>
                      )}

                      {/* 공개 찬성 투표 배지 */}
                      {hasVotedYes && (
                        <div
                          className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-success text-success-foreground border-2 border-background flex items-center justify-center shadow"
                          title="찬성"
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}

                      {/* 현재 처형 후보 배지 */}
                      {isCandidate && !isDead && (
                        <div
                          className="absolute -bottom-1.5 -right-1.5 w-5 h-5 rounded-full bg-destructive text-destructive-foreground border-2 border-background flex items-center justify-center shadow"
                          title="현재 처형 후보"
                        >
                          <Gavel className="w-3 h-3" />
                        </div>
                      )}
                    </div>

                    {/* 플레이어 이름 라벨 */}
                    <div className="mt-1.5 flex flex-col items-center">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-md border text-[clamp(0.62rem,0.88cqi,0.8rem)] font-bold max-w-[96px] truncate leading-tight',
                          isDead
                            ? 'bg-background/80 border-border/50 text-muted-foreground line-through'
                            : 'bg-card border-border text-foreground',
                          isTarget && 'border-warning/60 text-warning bg-warning-tint',
                          isCandidate && 'border-destructive/60 text-destructive bg-destructive-tint',
                          hasVotedYes && !isTarget && !isCandidate && 'border-success/50 text-success'
                        )}
                      >
                        {player.name}
                      </span>

                      {/* 낮/투표 중 오늘 지목권 사용 여부 표시 (공개 정보) */}
                      {(phase === 'day' || phase === 'voting') &&
                        (hasNominatedToday || wasNominatedToday) && (
                          <div className="flex items-center gap-1 mt-0.5">
                            {hasNominatedToday && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-info/70"
                                title="오늘 지목 완료"
                              />
                            )}
                            {wasNominatedToday && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-warning/70"
                                title="오늘 피지목 완료"
                              />
                            )}
                          </div>
                        )}
                    </div>
                  </motion.div>
                );
              })}

              {/* 참가자가 아직 없을 때 안내 */}
              {players.length === 0 && (
                <div className="absolute inset-0 flex items-end justify-center pb-6 pointer-events-none">
                  <p className="text-xs font-semibold text-muted-foreground">
                    플레이어가 방 코드({roomId})로 입장하면 이곳에 표시됩니다.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* 우측 패널: 상단 현재 단계 현황 + 하단 실시간 공개 로그/투표 기록 */}
          <aside className="grid grid-rows-[auto_minmax(0,1fr)] gap-[clamp(0.5rem,1cqi,0.85rem)] min-h-0">
            {/* 우측 상단: 단계별 핵심 공개 정보 카드 */}
            <section className="bg-background rounded-2xl border border-border p-[clamp(0.65rem,1.25cqi,1.1rem)] flex flex-col gap-2.5 shrink-0">
              {phase === 'voting' && activeNomination && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[clamp(0.65rem,0.9cqi,0.78rem)] font-black uppercase tracking-widest text-primary flex items-center gap-1.5">
                      <Vote className="w-3.5 h-3.5" />
                      현재 투표 진행 중
                    </span>
                    <span className="text-xs font-bold text-muted-foreground tabular-nums">
                      과반 {majorityNeeded}표
                      {roomState.highestVotes ? ` · 최고 ${roomState.highestVotes}표` : ''}
                    </span>
                  </div>

                  <div className="flex items-center justify-between bg-card px-3 py-2 rounded-xl border border-border">
                    <div className="min-w-0">
                      <p className="text-[10px] text-muted-foreground font-bold">지목자</p>
                      <p className="text-[clamp(0.78rem,1.1cqi,0.95rem)] font-bold text-foreground truncate">
                        {roomState.players[activeNomination.nominatorUid]?.name || '-'}
                      </p>
                    </div>
                    <span className="text-primary font-black text-sm px-2">→</span>
                    <div className="min-w-0 text-right">
                      <p className="text-[10px] text-warning font-bold">지목 대상</p>
                      <p className="text-[clamp(0.85rem,1.25cqi,1.1rem)] font-black text-warning truncate">
                        {roomState.players[activeNomination.targetUid]?.name || '-'}
                      </p>
                    </div>
                  </div>

                  {/* 찬성 게이지 바 */}
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-secondary overflow-clip">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all duration-300',
                          activeYesCount >= majorityNeeded ? 'bg-destructive' : 'bg-primary'
                        )}
                        style={{
                          width: `${Math.min(100, (activeYesCount / Math.max(majorityNeeded, 1)) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-foreground tabular-nums">
                        찬성 {activeYesCount}표
                      </span>
                      <span
                        className={
                          activeYesCount >= majorityNeeded
                            ? 'text-destructive'
                            : 'text-muted-foreground'
                        }
                      >
                        {activeYesCount >= majorityNeeded
                          ? '과반 충족!'
                          : `${majorityNeeded - activeYesCount}표 더 필요`}
                      </span>
                    </div>
                  </div>

                  {/* 현재 손을 든 찬성자 공개 명단 */}
                  <div className="flex flex-wrap gap-1 max-h-14 overflow-y-auto board-scroll-region">
                    {activeYesVoterUids.length > 0 ? (
                      activeYesVoterUids.map((uid) => (
                        <span
                          key={uid}
                          className="px-2 py-0.5 rounded-md bg-success-tint border border-success/30 text-success text-[11px] font-bold"
                        >
                          {roomState.players[uid]?.name}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        아직 찬성한 플레이어가 없습니다.
                      </span>
                    )}
                  </div>
                </>
              )}

              {phase === 'day' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[clamp(0.65rem,0.9cqi,0.78rem)] font-black uppercase tracking-widest text-info flex items-center gap-1.5">
                      <Sun className="w-3.5 h-3.5" />
                      오늘의 처형 현황
                    </span>
                    <span className="text-[11px] font-bold text-muted-foreground">
                      지목 진행 {nominationHistory.length}회
                    </span>
                  </div>

                  {executionCandidate ? (
                    <div className="flex items-center justify-between bg-destructive-tint border border-destructive/30 px-3.5 py-2.5 rounded-xl">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Gavel className="w-5 h-5 text-destructive shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold text-destructive uppercase">
                            현재 처형 후보
                          </p>
                          <p className="text-[clamp(0.9rem,1.35cqi,1.15rem)] font-black text-foreground truncate">
                            {executionCandidate.name}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-lg font-black text-destructive leading-none tabular-nums">
                          {roomState.highestVotes || 0}표
                        </p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          역전 필요 {(roomState.highestVotes || 0) + 1}표
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-card border border-border px-3.5 py-2.5 rounded-xl flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-foreground">현재 처형 후보 없음</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          처형 기준 과반수: {majorityNeeded}표 이상
                        </p>
                      </div>
                      <Gavel className="w-5 h-5 text-muted-foreground/50 shrink-0" />
                    </div>
                  )}

                  {lastExecutedPlayer && (
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                      <span className="inline-flex items-center gap-1">
                        <Skull className="w-3.5 h-3.5 text-destructive/80" />
                        직전 처형자
                      </span>
                      <span className="font-bold text-foreground">{lastExecutedPlayer.name}</span>
                    </div>
                  )}
                </>
              )}

              {phase === 'night' && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-[clamp(0.65rem,0.9cqi,0.78rem)] font-black uppercase tracking-widest text-info flex items-center gap-1.5">
                      <Moon className="w-3.5 h-3.5" />
                      {roomState.dayNumber}일차 밤 진행 중
                    </span>
                  </div>
                  <div className="bg-card border border-border px-3.5 py-3 rounded-xl space-y-1">
                    <p className="text-[clamp(0.78rem,1.05cqi,0.92rem)] font-bold text-foreground">
                      모든 플레이어는 스마트폰에서 밤 행동을 진행하세요.
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      스토리텔러가 밤 결산을 마치면 자동으로 아침이 밝습니다.
                    </p>
                  </div>
                  {lastExecutedPlayer && (
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                      <span>직전 처형자</span>
                      <span className="font-bold text-foreground">{lastExecutedPlayer.name}</span>
                    </div>
                  )}
                </>
              )}

              {(phase === 'lobby' || phase === 'setup') && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-[clamp(0.65rem,0.9cqi,0.78rem)] font-black uppercase tracking-widest text-warning flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      참가자 명단 ({players.length}명)
                    </span>
                    <span className="text-[11px] font-bold text-muted-foreground">
                      {phase === 'setup' ? '역할 배정 중' : '5명 이상 권장'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto board-scroll-region">
                    {players.length > 0 ? (
                      players.map((p, idx) => (
                        <span
                          key={p.uid}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-card border border-border text-xs font-bold text-foreground"
                        >
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {idx + 1}
                          </span>
                          <span>{p.name}</span>
                        </span>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        참가자를 기다리는 중입니다...
                      </p>
                    )}
                  </div>
                </>
              )}

              {phase === 'end' && (
                <>
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        'text-[clamp(0.65rem,0.9cqi,0.78rem)] font-black uppercase tracking-widest flex items-center gap-1.5',
                        roomState.winner === 'good' ? 'text-info' : 'text-destructive'
                      )}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      게임 결과
                    </span>
                  </div>
                  <div
                    className={cn(
                      'p-3 rounded-xl border space-y-2',
                      roomState.winner === 'good'
                        ? 'bg-info-tint border-info/30'
                        : 'bg-destructive-tint border-destructive/30'
                    )}
                  >
                    <p
                      className={cn(
                        'text-base font-black',
                        roomState.winner === 'good' ? 'text-info' : 'text-destructive'
                      )}
                    >
                      {roomState.winner === 'good' ? '선 진영의 승리!' : '악 진영의 승리!'}
                    </p>
                    {roomState.winReason && (
                      <p className="text-xs text-foreground/90 font-semibold">
                        승리 조건: {roomState.winReason}
                      </p>
                    )}
                    {roomState.winningPlayers && roomState.winningPlayers.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {roomState.winningPlayers.map((wp) => (
                          <span
                            key={wp.name}
                            className="px-2 py-0.5 rounded-md bg-background/80 border border-border text-[11px] font-bold text-foreground"
                          >
                            {wp.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>

            {/* 우측 하단: 실시간 공개 진행 로그 & 오늘의 투표 기록 */}
            <section className="bg-background rounded-2xl border border-border flex flex-col min-h-0 overflow-clip">
              {/* 탭 헤더 */}
              <div className="px-3 py-2 border-b border-border flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-card p-1 rounded-xl border border-border w-full">
                  <button
                    type="button"
                    onClick={() => setRightTab('logs')}
                    className={cn(
                      'flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                      rightTab === 'logs'
                        ? 'bg-secondary text-foreground border border-border'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <ScrollText className="w-3.5 h-3.5 text-primary" />
                    <span>공개 진행 로그</span>
                    {publicLogs.length > 0 && (
                      <span className="text-[10px] font-mono text-muted-foreground">
                        ({publicLogs.length})
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('votes')}
                    className={cn(
                      'flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer',
                      rightTab === 'votes'
                        ? 'bg-secondary text-foreground border border-border'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Vote className="w-3.5 h-3.5 text-info" />
                    <span>오늘 투표</span>
                    {nominationHistory.length > 0 && (
                      <span className="text-[10px] font-mono text-muted-foreground">
                        ({nominationHistory.length})
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* 내부 스크롤 영역 (페이지 전체는 스크롤되지 않음) */}
              <div className="flex-1 min-h-0 board-scroll-region p-3 space-y-2">
                {rightTab === 'logs' ? (
                  publicLogs.length > 0 ? (
                    publicLogs.map((log) => (
                      <div
                        key={log.id}
                        className="bg-card px-3 py-2 rounded-xl border border-border/80 flex items-start gap-2.5"
                      >
                        <span
                          className={cn(
                            'w-2 h-2 rounded-full mt-1.5 shrink-0',
                            LOG_TYPE_DOT[log.type] || 'bg-info'
                          )}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-[clamp(0.72rem,0.95cqi,0.84rem)] text-foreground font-semibold leading-snug break-keep">
                            {log.message}
                          </p>
                          <div className="flex items-center gap-2 mt-1 text-[10px] font-mono text-muted-foreground">
                            <span>D{log.dayNumber}</span>
                            <span>·</span>
                            <span>{formatTime(log.timestamp)}</span>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center py-6 px-4">
                      <ScrollText className="w-6 h-6 text-muted-foreground/40 mb-2" />
                      <p className="text-xs font-semibold text-muted-foreground">
                        아직 공개된 진행 기록이 없습니다.
                      </p>
                      <p className="text-[11px] text-text-tertiary mt-1">
                        게임이 진행되면 사망자 발표·투표·처형 기록이 실시간으로 표시됩니다.
                      </p>
                    </div>
                  )
                ) : nominationHistory.length > 0 ? (
                  [...nominationHistory].reverse().map((record, idx) => {
                    const reachedMajority = record.yesCount >= majorityNeeded;
                    return (
                      <div
                        key={`${record.targetUid}_${idx}`}
                        className="bg-card p-3 rounded-xl border border-border/80 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 text-xs font-bold">
                            <span className="text-muted-foreground truncate">
                              {record.nominatorName}
                            </span>
                            <span className="text-primary">→</span>
                            <span className="text-foreground truncate">{record.targetName}</span>
                          </div>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[11px] font-black shrink-0 tabular-nums border',
                              reachedMajority
                                ? 'bg-destructive-tint text-destructive border-destructive/30'
                                : 'bg-secondary text-muted-foreground border-border'
                            )}
                          >
                            찬성 {record.yesCount}표
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate">
                          찬성자: {(record.voterNames || []).join(', ') || '없음'}
                        </p>
                      </div>
                    );
                  })
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center py-6 px-4">
                    <Vote className="w-6 h-6 text-muted-foreground/40 mb-2" />
                    <p className="text-xs font-semibold text-muted-foreground">
                      오늘 진행된 투표가 없습니다.
                    </p>
                  </div>
                )}
              </div>
            </section>
          </aside>
        </div>

        {/* 공개 슬레이어 선언 연출 오버레이 (비공개 정보 isFake 절대 미노출) */}
        <AnimatePresence>
          {activeSlayerEvent && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-40 bg-background/85 backdrop-blur-sm flex items-center justify-center p-6"
            >
              <motion.div
                initial={{ scale: 0.92, y: 12 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-card border-2 border-destructive/60 rounded-2xl p-8 max-w-md w-full text-center shadow-elevated space-y-5"
              >
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-destructive-tint border border-destructive/30 text-destructive text-xs font-black uppercase tracking-widest">
                  <Flame className="w-4 h-4" />
                  슬레이어 선언
                </div>

                <div className="bg-background rounded-xl border border-border p-4 flex items-center justify-center gap-3 text-xl font-black">
                  <span className="text-foreground">{activeSlayerEvent.actorName}</span>
                  <span className="text-destructive text-sm">▶</span>
                  <span className="text-destructive">{activeSlayerEvent.targetName}</span>
                </div>

                {activeSlayerEvent.status === 'pending' ? (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <div className="w-7 h-7 border-3 border-destructive border-t-transparent rounded-full animate-spin" />
                    <p className="text-sm font-bold text-muted-foreground">
                      스토리텔러 판독 대기 중...
                    </p>
                  </div>
                ) : (
                  <p
                    className={cn(
                      'text-4xl font-black uppercase tracking-tight',
                      activeSlayerEvent.status === 'dead'
                        ? 'text-destructive'
                        : 'text-muted-foreground'
                    )}
                  >
                    {activeSlayerEvent.status === 'dead' ? '명중 · 사망!' : '빗나감 (MISS)'}
                  </p>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
