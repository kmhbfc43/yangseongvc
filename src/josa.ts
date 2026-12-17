/**
 * 받침에 맞는 조사: josa("D-2026-0001", "을/를") → "D-2026-0001을". 화면에 "을(를)"을 쓰지 않기 위해.
 * 숫자는 읽는 소리(영·일·이·삼…), 괄호·따옴표는 건너뜀. 영문 등은 받침 없음으로 봄.
 */
type Pair = "을/를" | "이/가" | "은/는" | "와/과" | "으로/로";
const DIGIT_JONG: Record<string, number> = { "0": 21, "1": 8, "2": 0, "3": 16, "4": 0, "5": 0, "6": 1, "7": 8, "8": 8, "9": 0 };

function lastJong(word: string): number {
  const s = word.replace(/[\s)\]」』"'”’.·,]+$/u, "");
  const ch = s.slice(-1);
  if (!ch) return 0;
  const c = ch.charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28;
  if (ch in DIGIT_JONG) return DIGIT_JONG[ch]!;
  return 0;
}

export function josa(word: string, pair: Pair): string {
  const j = lastJong(word);
  const [withJong, noJong] = pair.split("/") as [string, string];
  if (pair === "으로/로") return word + (j === 0 || j === 8 ? "로" : "으로");
  // 와/과: 받침 있으면 과
  if (pair === "와/과") return word + (j ? "과" : "와");
  return word + (j ? withJong : noJong);
}
