/** Server-only configuration. Never import from client components. */
export interface IntegrationEnv {
  /** 공공데이터포털 일반 인증키 — use the "Decoding" key (the client URL-encodes it) */
  DATA_GO_KR_KEY?: string;
  /** 도로명주소 검색 API 승인키 (business.juso.go.kr) */
  JUSO_API_KEY?: string;
  /** VWorld 인증키 and the domain it was issued for */
  VWORLD_API_KEY?: string;
  VWORLD_DOMAIN?: string;
}

export function integrationEnv(): IntegrationEnv {
  return {
    DATA_GO_KR_KEY: process.env.DATA_GO_KR_KEY || undefined,
    JUSO_API_KEY: process.env.JUSO_API_KEY || undefined,
    VWORLD_API_KEY: process.env.VWORLD_API_KEY || undefined,
    VWORLD_DOMAIN: process.env.VWORLD_DOMAIN || undefined,
  };
}
