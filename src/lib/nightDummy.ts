// 오프라인 대면 모임에서 비능력자 플레이어의 화면 터치 유무로 역할이 드러나지 않도록
// 제공하는 로컬 위장용 두 자리 덧셈 문제 유틸리티입니다.

export interface DummyMathProblem {
  x: number;
  y: number;
}

/**
 * 10~99 범위의 두 자리 자연수 덧셈 문제를 생성합니다.
 */
export function createDummyMathProblem(randomFn: () => number = Math.random): DummyMathProblem {
  const clamp = (value: number) => Math.min(99, Math.max(10, Math.floor(value * 90) + 10));
  return {
    x: clamp(randomFn()),
    y: clamp(randomFn()),
  };
}

/**
 * 사용자 입력 문자열이 덧셈 문제의 정답과 정확히 일치하는지 판별합니다.
 */
export function isDummyMathAnswerCorrect(problem: DummyMathProblem, rawAnswer: string): boolean {
  const trimmed = rawAnswer.trim();
  if (!/^\d+$/.test(trimmed)) return false;
  return Number(trimmed) === problem.x + problem.y;
}
