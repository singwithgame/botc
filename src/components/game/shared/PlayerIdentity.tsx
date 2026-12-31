import { memo, useEffect, useId, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, EyeOff } from 'lucide-react';
import { getRoleName } from '../../../constants/roles';
import type { RoleType, Alignment } from '../../../types/character';

interface PlayerIdentityProps {
  character: RoleType | null;
  fakeCharacter?: RoleType | null;
  alignment: Alignment | null;
  evilTeamInfo?: {
    demonName: string;
    minionNames: string[];
    bluffs: RoleType[];
  } | null;
  /**
   * 정체 열람 방식:
   * - 'hold'(기본): 버튼을 꾹 누르고 있는 동안에만 표시 (손을 떼면 즉시 가림)
   * - 'toggle': 눌러서 열고 다시 눌러 가림
   */
  mode?: 'hold' | 'toggle';
  defaultOpen?: boolean;
  playerName?: string;
}

export const PlayerIdentity = memo(({
  character,
  fakeCharacter,
  alignment,
  evilTeamInfo,
  mode = 'hold',
  defaultOpen = false,
  playerName
}: PlayerIdentityProps) => {
  // hold 모드에서는 실수로 열려 방치되지 않도록 항상 기본 숨김 상태로 시작합니다.
  const [isOpen, setIsOpen] = useState(mode === 'toggle' ? defaultOpen : false);
  const panelId = useId();
  const isHoldMode = mode === 'hold';

  // 탭 전환·화면 잠금·포인터 이탈 시에도 정체 카드가 열린 채 방치되지 않도록 안전하게 닫습니다.
  useEffect(() => {
    if (!isOpen) return;

    const closeCard = () => setIsOpen(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        closeCard();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (isHoldMode) {
      window.addEventListener('blur', closeCard);
      window.addEventListener('pointerup', closeCard);
      window.addEventListener('pointercancel', closeCard);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (isHoldMode) {
        window.removeEventListener('blur', closeCard);
        window.removeEventListener('pointerup', closeCard);
        window.removeEventListener('pointercancel', closeCard);
      }
    };
  }, [isOpen, isHoldMode]);

  if (!character) return null;
  const currentRoleName = getRoleName(fakeCharacter || character);

  const reveal = () => setIsOpen(true);
  const hide = () => setIsOpen(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 25 }}
      className="bg-card rounded-[2.5rem] border border-border backdrop-blur shadow-card overflow-hidden w-full transition-all duration-300"
    >
      <button
        type="button"
        onClick={isHoldMode ? undefined : () => setIsOpen((prev) => !prev)}
        onPointerDown={
          isHoldMode
            ? (e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                reveal();
              }
            : undefined
        }
        onPointerUp={isHoldMode ? hide : undefined}
        onPointerLeave={isHoldMode ? hide : undefined}
        onPointerCancel={isHoldMode ? hide : undefined}
        onBlur={isHoldMode ? hide : undefined}
        onContextMenu={isHoldMode ? (e) => e.preventDefault() : undefined}
        onKeyDown={(e) => {
          if (isHoldMode && (e.key === ' ' || e.key === 'Enter')) {
            e.preventDefault();
            reveal();
          } else if (e.key === 'Escape') {
            hide();
          }
        }}
        onKeyUp={
          isHoldMode
            ? (e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  hide();
                }
              }
            : undefined
        }
        aria-expanded={isOpen}
        aria-pressed={isHoldMode ? isOpen : undefined}
        aria-controls={panelId}
        className="w-full p-6 sm:p-8 flex items-center justify-between gap-3 hover:bg-muted transition-all group select-none touch-manipulation focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:outline-none"
      >
        <div className="flex items-center gap-4 sm:gap-5 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 shrink-0 rounded-full bg-primary/10 border border-primary/30 flex items-center justify-center text-xl sm:text-2xl shadow-inner group-hover:scale-110 transition-transform" aria-hidden="true">🎭</div>
          <div className="text-left min-w-0">
            <span className="block text-base sm:text-lg font-black text-foreground tracking-tight uppercase font-serif">나의 정체 확인</span>
            <span className="block text-xs text-muted-foreground mt-0.5 truncate">
              {isHoldMode
                ? isOpen
                  ? '손을 떼면 즉시 가려집니다'
                  : '꾹 누르고 있는 동안만 표시'
                : isOpen
                  ? '확인 후 다시 눌러 가려주세요'
                  : '주변 확인 후 눌러서 열기'}
            </span>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border transition-colors ${
            isOpen
              ? 'bg-primary text-primary-foreground border-primary'
              : 'bg-background text-muted-foreground border-border group-hover:border-primary/40'
          }`}
          aria-hidden="true"
        >
          {isOpen ? (
            <>
              <Eye className="w-3.5 h-3.5" />
              {isHoldMode ? '열람 중' : '가리기'}
            </>
          ) : (
            <>
              <EyeOff className="w-3.5 h-3.5" />
              {isHoldMode ? '꾹 눌러 확인' : '열어 확인'}
            </>
          )}
        </span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            id={panelId}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16, ease: 'easeInOut' }}
            className="overflow-hidden select-none"
          >
            <div className="p-6 sm:p-8 pt-0 space-y-6 sm:space-y-8 border-t border-border mt-2 bg-background">
              <div className="py-6 px-6 sm:px-8 bg-background rounded-[1.5rem] border border-border shadow-inner mt-4 sm:mt-6 text-center space-y-3">
                <p className="text-xs font-black text-muted-foreground uppercase tracking-widest mb-2">현재 나의 정체</p>
                <p className="text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-sky-100 to-sky-400 uppercase tracking-tighter italic">{currentRoleName}</p>
              </div>

              {alignment === 'evil' && evilTeamInfo && (
                <div className="p-5 sm:p-6 bg-rose-950/20 border border-rose-500/20 rounded-[1.5rem] space-y-5 sm:space-y-6 shadow-card text-center">
                  <p className="text-xs sm:text-sm font-black text-rose-500 uppercase tracking-widest border-b border-rose-500/10 pb-2 sm:pb-3">비밀 작전 브리핑</p>
                  <div className="grid grid-cols-1 gap-5 sm:gap-6">
                    <div>
                      <span className="block text-xs sm:text-xs text-muted-foreground font-black uppercase mb-1">악마(Demon)</span>
                      <span className="text-lg sm:text-xl text-rose-400 font-black uppercase tracking-tight italic underline decoration-rose-500/20">{evilTeamInfo.demonName}</span>
                    </div>
                    <div>
                      <span className="block text-xs sm:text-xs text-muted-foreground font-black uppercase mb-1">하수인(Minions)</span>
                      <span className="text-sm sm:text-base text-white font-bold leading-tight uppercase tracking-tight">{evilTeamInfo.minionNames.join(', ')}</span>
                    </div>
                    {evilTeamInfo.bluffs.length > 0 && character === 'imp' && playerName === evilTeamInfo.demonName && (
                      <div className="pt-3 sm:pt-4 border-t border-rose-500/10">
                        <span className="block text-xs sm:text-xs text-muted-foreground font-black uppercase mb-2 sm:mb-3 tracking-widest">악마 블러프</span>
                        <div className="flex flex-wrap gap-1.5 sm:gap-2 justify-center">
                          {evilTeamInfo.bluffs.map((b) => (
                            <span key={b} className="bg-primary/10 text-primary px-3 sm:px-4 py-1 sm:py-1.5 rounded-xl border border-primary/20 text-xs sm:text-xs font-black uppercase shadow-sm">
                              {getRoleName(b)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
});

PlayerIdentity.displayName = 'PlayerIdentity';
