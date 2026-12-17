import { useState } from 'react';
import { Monitor, Check, Link2 } from 'lucide-react';
import { Button } from '../../ui/button';
import { getPublicBoardUrl, openPublicBoardWindow } from '../../../lib/boardUrl';
import { cn } from '../../../lib/utils/cn';

interface PublicBoardLauncherProps {
  roomId: string;
  variant?: 'card' | 'compact' | 'floating';
  className?: string;
}

/**
 * 어드민(ST)·대기실 화면에서 공용 보드(#/board/방코드)를 새 창으로 열거나
 * 공유 링크를 복사할 수 있는 재사용 런처 컴포넌트입니다.
 */
export function PublicBoardLauncher({
  roomId,
  variant = 'card',
  className,
}: PublicBoardLauncherProps) {
  const [copied, setCopied] = useState(false);

  const handleOpen = () => {
    openPublicBoardWindow(roomId);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getPublicBoardUrl(roomId));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 클립보드 권한이 막힌 환경에서는 프롬프트로 URL 제공
      window.prompt('공용 보드 URL을 복사하세요:', getPublicBoardUrl(roomId));
    }
  };

  if (variant === 'floating') {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className={cn(
          'inline-flex items-center gap-1.5 bg-card/90 hover:bg-accent text-foreground border border-border px-3 py-1.5 rounded-lg text-xs font-bold tracking-wide transition-colors backdrop-blur shadow-card cursor-pointer',
          className
        )}
        title="공용 보드 새 창으로 열기"
      >
        <Monitor className="w-3.5 h-3.5 text-primary" />
        <span>공용 보드</span>
      </button>
    );
  }

  if (variant === 'compact') {
    return (
      <div className={cn('inline-flex items-center gap-1.5', className)}>
        <Button
          type="button"
          onClick={handleOpen}
          variant="outline"
          size="xs"
          className="rounded-lg text-xs font-bold border-border hover:border-primary/40"
        >
          <Monitor className="w-3.5 h-3.5 text-primary" />
          공용 보드 열기
        </Button>
        <Button
          type="button"
          onClick={handleCopyLink}
          variant="ghost"
          size="xs"
          className="rounded-lg px-2 text-muted-foreground hover:text-foreground"
          aria-label="공용 보드 링크 복사"
          title="공용 보드 URL 복사"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Link2 className="w-3.5 h-3.5" />}
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'bg-card rounded-xl p-3.5 border border-border flex flex-col gap-2.5 w-full text-left',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-brand-tint border border-primary/20 flex items-center justify-center shrink-0">
            <Monitor className="w-4 h-4 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">공용 보드 화면 (16:9)</p>
            <p className="text-[11px] text-muted-foreground truncate">
              태블릿·모니터용 보기 전용 화면 (비밀 정보 차단)
            </p>
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          type="button"
          onClick={handleOpen}
          variant="secondary"
          size="sm"
          className="flex-1 rounded-lg text-xs font-bold border border-border hover:border-primary/40"
        >
          <Monitor className="w-3.5 h-3.5 text-primary" />
          새 창으로 띄우기
        </Button>
        <Button
          type="button"
          onClick={handleCopyLink}
          variant="outline"
          size="sm"
          className="rounded-lg text-xs font-bold px-3"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-success" />
              복사됨
            </>
          ) : (
            <>
              <Link2 className="w-3.5 h-3.5" />
              링크 복사
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
