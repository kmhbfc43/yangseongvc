/**
 * 데모 모드: 브라우저 쿠키 하나로 켜고 끔. 켜져 있으면 관리·건축사·내 접수 화면의 데이터를
 * 서버 대신 이 브라우저 안의 예시 데이터에서 가져온다 (src/demo/router.ts). 실제 DB에는 읽기·쓰기 모두 하지 않음.
 */
export const DEMO_COOKIE = "demo";

export function isDemoClient(): boolean {
  return typeof document !== "undefined" && /(?:^|;\s*)demo=1(?:;|$)/.test(document.cookie);
}

export function setDemoCookie(on: boolean) {
  document.cookie = on ? `${DEMO_COOKIE}=1; path=/; max-age=86400; samesite=lax` : `${DEMO_COOKIE}=; path=/; max-age=0; samesite=lax`;
}
