import { memo, useEffect, useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PlayerRecordsProps {
  messageHistory?: string[];
  defaultOpen?: boolean;
  /**
   * 기록 열람 방식:
   * - 'toggle'(기본): 기본 접힘 상태에서 주변 확인 후 열어 읽고 다시 가림
   * - 'hold': 꾹 누르고 있는 동안에만 기록을 표시
   */
  mode?: 'toggle' | 'hold';
}

export const PlayerRecords = memo(({
  messageHistory,
  defaultOpen = false,
  mode = 'toggle'
}: PlayerRecordsProps) => {
  const isHoldMode = mode === 'hold';
  // 옆 사람에게 밤 기록이 기본 노출되지 않도록 기본값은 접힘(false)으로 유지합니다.
  const [isOpen, setIsOpen] = useState(isHoldMode ? false : defaultOpen);
  const panelId = useId();

  // 화면 전환·잠금 시 열려 있던 기록을 자동으로 가려 엿보기를 방지합니다.
  useEffect(() => {
    if (!isOpen) return;

    const closeRecords = () => setIsOpen(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        closeRecords();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (isHoldMode) {
      window.addEventListener('blur', closeRecords);
      window.addEventListener('pointerup', closeRecords);
      window.addEventListener('pointercancel', closeRecords);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (isHoldMode) {
        window.removeEventListener('blur', closeRecords);
        window.removeEventListener('pointerup', closeRecords);
        window.removeEventListener('pointercancel', closeRecords);
      }
    };
  }, [isOpen, isHoldMode]);

  const reveal = () => setIsOpen(true);
  const hide = () => setIsOpen(false);
  const recordCount = messageHistory?.length ?? 0;

  return (
    <div className="bg-card rounded-[2.5rem] border border-border backdrop-blur shadow-card overflow-hidden w-full transition-all duration-300">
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
          <div className="w-10 h-10 sm:w-12 sm:h-12 shrink-0 rounded-full bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-xl sm:text-2xl shadow-inner group-hover:scale-110 transition-transform" aria-hidden="true">📜</div>
          <div className="text-left min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-black text-foreground tracking-tight uppercase font-serif">기록 아카이브</span>
              {recordCount > 0 && (
                <span className="text-[11px] font-bold text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 rounded-full">
                  {recordCount}건
                </span>
              )}
            </div>
            <span className="block text-xs text-muted-foreground mt-0.5 truncate">
              {isHoldMode
                ? isOpen
                  ? '손을 떼면 즉시 가려집니다'
                  : '꾹 누르고 있는 동안만 표시'
                : isOpen
                  ? '확인 후 다시 눌러 가려주세요'
                  : '주변 확인 후 눌러서 열람'}
            </span>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border transition-colors ${
            isOpen
              ? 'bg-indigo-500 text-white border-indigo-400'
              : 'bg-background text-muted-foreground border-border group-hover:border-indigo-500/40'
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

      {isOpen && (
        <div id={panelId} className="p-6 sm:p-8 pt-0 space-y-4 animate-fade-in border-t border-border mt-2 bg-background">
          <div className="space-y-3 mt-4 sm:mt-6 pr-2">
            {messageHistory && messageHistory.length > 0 ? (
              messageHistory.map((msg, i) => (
                <div key={i} className="p-4 sm:p-5 bg-card rounded-[1.25rem] border border-border shadow-lg text-sm sm:text-base text-foreground italic font-serif leading-relaxed relative overflow-hidden group">
                  <div className="absolute top-0 left-0 w-1 h-full bg-indigo-500/20 group-hover:bg-indigo-500 transition-colors"></div>
                  <div className="flex justify-between items-center mb-2 sm:mb-3">
                    <span className="text-xs sm:text-xs font-black text-indigo-400/60 uppercase tracking-[0.2em]">기록 #{i + 1}</span>
                    <span className="text-xs font-bold text-muted-foreground font-mono text-xs uppercase">밤 {i + 1}</span>
                  </div>
                  <div className="pl-1 sm:pl-2 space-y-1">
                    {msg.split('\n').filter((line) => !line.trim().endsWith('없음')).length > 0 ? (
                      msg.split('\n').filter((line) => !line.trim().endsWith('없음')).map((line, j) => (
                        <p key={j}>{line}</p>
                      ))
                    ) : (
                      <p className="text-muted-foreground italic">특이사항 없음</p>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="py-10 sm:py-12 px-6 text-center border-2 border-dashed border-border rounded-[2rem] bg-background shadow-inner">
                <p className="text-muted-foreground font-black uppercase tracking-widest text-xs sm:text-xs font-serif">복구된 기록이 없습니다.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

PlayerRecords.displayName = 'PlayerRecords';
