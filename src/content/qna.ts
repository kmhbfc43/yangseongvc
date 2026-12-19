/**
 * 질의응답 (검색용 콘텐츠).
 *
 * 파이프라인: ① 여기에 질문을 추가 → ② QNA_TREE의 알맞은 가지에 id를 넣음
 * → ③ `npm test` (tests/content/qna.test.ts)가 트리·id·관련 질문·출처를 검사
 * → ④ 빌드가 /qna(트리·검색), /qna/[id](질문별 페이지), sitemap.xml, 구조화 데이터(FAQPage·Breadcrumb)를 만듦.
 *
 * 문장은 소유자가 읽는 말로 짧게, 결론을 먼저. 근거 원문은 출처 링크로 보냅니다.
 * 내용 검토: 대표 건축사 (LEGAL_REVIEW I1)
 */

export type Verdict = "possible" | "conditional" | "impossible" | "info";
export const VERDICT_LABEL: Record<Verdict, string> = { possible: "가능", conditional: "조건부 가능", impossible: "불가", info: "안내" };

export type SourceKind = "가이드라인" | "질의회신" | "법령해석" | "행정심판" | "판례" | "민원 FAQ" | "법령" | "해설";
export interface QnaSource { kind: SourceKind; label: string; url?: string; date?: string }

export interface Qna {
  /** 주소에 쓰는 영문 id (바꾸면 검색에 잡힌 주소가 깨지니 한 번 정하면 그대로) */
  id: string;
  /** 사람들이 검색창에 칠 법한 질문 */
  q: string;
  /** 한 줄 결론 (검색 결과 설명·목록에 표시) */
  short: string;
  verdict: Verdict;
  /** 본문 문단 */
  body: string[];
  /** 같은 뜻의 검색어 (사이트 안 검색·메타 키워드) */
  keywords: string[];
  sources: QnaSource[];
  related?: string[];
  updated: string;
}

const G = (date = "2026-12-17"): QnaSource => ({ kind: "가이드라인", label: "국토교통부 특정건축물 업무처리 가이드라인 질의응답", date });
const CHIHO: QnaSource = { kind: "해설", label: "2026 가이드라인 핵심 정리 (치호건축사사무소)", url: "https://chiho.co.kr/blogroom/yangsunghwa-law-2026-guideline", date: "2026-12-18" };
const OLD_LAW = "2014년 특별조치법에 대한 해석이지만, 2026년 법도 같은 구조의 조문을 두고 있어 같은 결론이 될 가능성이 큽니다.";

export const QNA: Qna[] = [
  // ───────── 대상 여부: 지역·구역
  {
    id: "moa-town",
    q: "모아타운(소규모주택정비 관리지역)에 있는 집도 양성화할 수 있나요?",
    short: "모아타운이라는 이유만으로 제외되지는 않습니다. 다만 따로 정비구역으로 지정됐는지는 확인해야 합니다.",
    verdict: "possible",
    body: [
      "양성화에서 빠지는 곳은 도시정비법에 따른 「정비구역」 등입니다. 모아타운은 「빈집 및 소규모주택 정비에 관한 특례법」의 소규모주택정비 관리지역으로, 정비구역과는 다른 제도입니다.",
      "그래서 모아타운 안에 있다는 것만으로는 제외 대상이 아닙니다. 같은 땅이 별도로 정비구역이나 다른 적용 제외 구역에 들어가 있는지는 토지이용계획확인원으로 따로 확인하세요.",
    ],
    keywords: ["모아타운", "소규모주택정비", "관리지역", "정비구역", "재개발", "가로주택"],
    sources: [{ kind: "질의회신", label: "국토교통부 회신 (모아타운 적용 여부)", url: "https://m.blog.naver.com/civilagent/224315794141", date: "2026-06" }],
    related: ["greenbelt-repair", "district-plan"],
    updated: "2026-12-19",
  },
  {
    id: "greenbelt-repair",
    q: "개발제한구역 지정 전에 지은 집을 지정 후에 대수선했다면 양성화 대상인가요?",
    short: "대상이 아닙니다. 지정 이후에 대수선한 건축물은 특별조치법을 적용할 수 없다는 해석입니다.",
    verdict: "impossible",
    body: [
      "집 자체는 개발제한구역 지정 전에 지었더라도, 지정된 뒤에 대수선을 했다면 그 건축물은 특별조치법 적용 대상이 아니라고 법제처가 해석했습니다.",
      `${OLD_LAW} 2026년 법 제3조 제2항 제2호 단서도 같은 문언입니다.`,
    ],
    keywords: ["개발제한구역", "그린벨트", "대수선", "지정 전", "지정 후"],
    sources: [{ kind: "법령해석", label: "법제처 안건번호 14-0417", url: "https://www.moleg.go.kr/lawinfo/nwLwAnInfo.mo?cs_seq=107174&mid=a10106020000&rowIdx=2368", date: "2014-07-24" }],
    related: ["moa-town", "farmland-permit"],
    updated: "2026-12-19",
  },
  {
    id: "rural-unregistered",
    q: "2006년 5월 전에 비도시지역에 지은, 건축물대장에 없는 작은 주택도 대상인가요?",
    short: "연면적 200㎡ 미만·3층 미만이면 허가·신고 없이 지은 건물로 보고 양성화 대상에 포함됩니다.",
    verdict: "possible",
    body: [
      "2006년 5월 이전 비도시지역(읍·면 등)에서는 일정 규모 이하 주택을 허가·신고 없이 지을 수 있었습니다. 이런 집이 건축물대장에 올라 있지 않다면 무허가 건축물로 보고 양성화 대상에 넣는다는 것이 가이드라인 답변입니다.",
      "건축법 위반 사항이 따로 없다면, 이행강제금을 기준으로 하는 과태료를 매기는 것은 적절하지 않다는 안내도 있습니다.",
    ],
    keywords: ["미등재", "대장 없음", "무허가 주택", "비도시지역", "읍면", "2006년", "농촌 주택", "200㎡", "시골집"],
    sources: [G(), { kind: "민원 FAQ", label: "부천시 특정건축물 민원 FAQ", url: "https://www.bucheon.go.kr/site/program/board/faqboard/list?boardtypeid=27014&currentpage=2&menuid=148005002004&pagesize=10" }, CHIHO],
    related: ["unregistered-fine"],
    updated: "2026-12-19",
  },

  // ───────── 대상 여부: 용도·면적 기준
  {
    id: "residential-ratio",
    q: "주거용 비율 50%는 어떻게 계산하나요? 상가를 늘린 부분도 같이 양성화되나요?",
    short: "서류상 용도가 아니라 실제 쓰는 용도로, 무단 증축 면적까지 합쳐 계산합니다. 전체가 50% 이상이면 상가 증축분도 함께 됩니다.",
    verdict: "info",
    body: [
      "건축물대장의 용도가 아니라 지금 실제로 주거로 쓰는 면적을 봅니다. 무단으로 늘린 면적도 모두 넣어 계산합니다.",
      "상가 부분을 무단으로 늘렸더라도, 건물 전체의 실제 주거 비율이 50% 이상이면 상가 증축분까지 한꺼번에 양성화할 수 있습니다. 층 하나의 용도를 어떻게 보느냐에 따라 비율이 크게 달라지니(예: 44% → 72%) 층별로 실제 용도를 확인하세요.",
    ],
    keywords: ["주거비율", "주거용 50%", "근린생활시설", "상가주택", "용도 비율", "실제 용도"],
    sources: [G(), CHIHO],
    related: ["partition-ngs", "multi-household-660"],
    updated: "2026-12-19",
  },
  {
    id: "multi-household-660",
    q: "대장에는 단독주택인데 실제로는 다가구처럼 쓰고 있으면 어떤 기준을 적용하나요?",
    short: "실제 구조·용도가 다가구면 다가구 기준(연면적 660㎡ 이하)을 적용합니다. 무단 증축 면적도 포함해 계산합니다.",
    verdict: "info",
    body: [
      "건축물대장의 용도보다 실제 구조와 쓰임을 봅니다. 여러 가구가 나뉘어 사는 다가구 구조라면 다가구주택 기준인 연면적 660㎡ 이하를 적용합니다.",
      "660㎡에는 무단으로 늘린 면적도 들어갑니다. 합쳐서 670㎡처럼 기준을 넘으면 대상이 아닙니다.",
    ],
    keywords: ["다가구", "단독주택", "660㎡", "연면적 기준", "가구 분리"],
    sources: [G(), CHIHO],
    related: ["rooftop-floors", "demolish-after"],
    updated: "2026-12-19",
  },

  // ───────── 대상 여부: 대지·건물 조건
  {
    id: "two-buildings",
    q: "한 대지에 건물이 두 동 이상 있으면 어떻게 판단하나요?",
    short: "동마다 따로 판단합니다. 다만 본 건물에 딸린 게 분명한 창고·화장실은 본 건물을 늘린 것으로 합쳐 봅니다.",
    verdict: "info",
    body: [
      "한 대지 안에 건물이 여러 동이면 동별로 대상 여부를 봅니다.",
      "마당의 창고나 화장실처럼 본 건물에 딸린 부속 시설이 분명하면 별도 동으로 보지 않고 본 건물의 증축으로 합산합니다. 이 경우 본 건물의 면적 기준에 영향을 줄 수 있습니다.",
    ],
    keywords: ["2동", "두 동", "별동", "부속건물", "창고", "화장실", "한 대지"],
    sources: [G(), CHIHO],
    related: ["multi-household-660"],
    updated: "2026-12-19",
  },
  {
    id: "encroachment",
    q: "건물 일부가 옆집 땅을 침범하고 있어도 양성화할 수 있나요?",
    short: "침범한 상태로는 안 됩니다. 침범 부분 땅을 나누어 사거나 사용 권한을 확보한 뒤에는 가능합니다.",
    verdict: "conditional",
    body: [
      "건축물은 소유자의 땅, 땅 주인이 동의한 땅, 또는 사용에 제한이 없는 공공 땅 위에 있어야 합니다.",
      "옆 대지를 침범하고 있다면 침범 부분을 분할해 매입하거나 사용 승낙을 받아 권리를 확보한 뒤 신청하세요. 이웃과의 분쟁 자체는 민사로 해결합니다.",
    ],
    keywords: ["대지 침범", "옆집 땅", "경계 침범", "사용승낙", "토지 분할"],
    sources: [G(), CHIHO],
    related: ["other-law-violations"],
    updated: "2026-12-19",
  },
  {
    id: "demolish-after",
    q: "면적 기준을 넘는데, 지금 일부를 철거해서 기준에 맞추면 되나요?",
    short: "안 됩니다. 2023년 12월 31일 당시 면적으로 판단합니다. 다만 심의 중 건축위원회가 보완을 요구하면 고칠 수 있습니다.",
    verdict: "impossible",
    body: [
      "대상 여부는 2023년 12월 31일 당시 상태로 판단합니다. 그때 이미 면적 기준을 넘었다면 지금 일부를 헐어 기준 안으로 맞춰도 대상이 되지 않습니다.",
      "건축위원회 심의 과정에서 보완을 요구받아 고치는 것은 가능합니다.",
    ],
    keywords: ["철거", "면적 초과", "기준일", "2023년 12월 31일", "보완"],
    sources: [G(), CHIHO],
    related: ["multi-household-660", "shared-area"],
    updated: "2026-12-19",
  },

  // ───────── 위반 유형별
  {
    id: "rooftop-floors",
    q: "다가구주택 옥상에 옥탑을 올려 층수가 늘었어도 양성화되나요?",
    short: "됩니다. 옥탑 증축으로 4~5개 층이 되어도 가능하며, 대장에는 「특별조치법에 따른 사용승인」으로 구분해 적습니다.",
    verdict: "possible",
    body: [
      "다가구주택에 옥탑을 늘려 층수가 4~5개 층이 된 경우도 양성화할 수 있다는 것이 가이드라인 답변입니다.",
      "승인되면 건축물대장에 「특별조치법에 따른 사용승인」으로 구분해 기재합니다. 면적은 무단 증축분을 합쳐 660㎡ 이하여야 합니다.",
    ],
    keywords: ["옥탑", "옥탑방", "층수 증가", "다가구 옥상", "5층"],
    sources: [G(), CHIHO],
    related: ["multi-household-660", "shared-area"],
    updated: "2026-12-19",
  },
  {
    id: "shared-area",
    q: "다세대주택 필로티·옥상 같은 공용부분을 늘린 경우는요?",
    short: "늘어난 면적을 지분대로 나눠 각 세대 전용면적에 더했을 때 모든 세대가 85㎡ 이하여야 합니다. 한 세대라도 넘으면 불가.",
    verdict: "conditional",
    body: [
      "여러 세대가 함께 쓰는 공간이면, 늘어난 면적을 소유자 지분대로 나눠 각 세대 전용면적에 더합니다. 그렇게 더한 뒤 모든 세대가 85㎡ 이하일 때만 가능합니다. 한 세대라도 85㎡를 넘으면 대상이 아닙니다.",
      "한 세대만 쓰는 옥상 증축이면 그 세대 면적에만 더합니다.",
      "공용부분을 바꾸는 것이므로 「집합건물의 소유 및 관리에 관한 법률」 제15조에 따른 결의(구분소유자 동의)를 증명하는 서류가 필요합니다.",
    ],
    keywords: ["다세대", "필로티", "옥상 증축", "공용부분", "85㎡", "전용면적", "집합건물법", "구분소유자 동의"],
    sources: [G(), CHIHO],
    related: ["rooftop-floors", "demolish-after"],
    updated: "2026-12-19",
  },
  {
    id: "partition-ngs",
    q: "방 쪼개기(세대·가구 늘리기)나 근생빌라도 양성화되나요?",
    short: "됩니다. 다만 피난·방화·마감재료와 소방시설 기준을 지켜야 하고, 주차장 면제 특례가 적용되지 않습니다.",
    verdict: "conditional",
    body: [
      "세대·가구·호수를 늘린 대수선(방 쪼개기)과 근린생활시설을 주택으로 쓰는 근생빌라도 대상입니다. 다만 건축법 제49조(피난), 제50조(방화), 제52조(마감재료)와 「소방시설 설치 및 관리에 관한 법률」 제12조 기준을 반드시 지켜야 합니다.",
      "칸막이 벽만 세운 것은 세대를 늘린 것으로 보지 않습니다.",
      "이런 경우는 주차장 설치 면제 특례가 적용되지 않으므로 주차장을 설치하거나 설치비용을 내야 합니다 (아래 「주차장」 질문 참고).",
    ],
    keywords: ["방 쪼개기", "세대 분리", "가구 분리", "근생빌라", "근린생활시설 주택", "호수 증가", "소방시설", "피난", "방화"],
    sources: [G(), { kind: "법령", label: "특정건축물 정리에 관한 특별조치법 제6조 제1항 제3호, 제7조" }, CHIHO],
    related: ["partition-parking", "residential-ratio"],
    updated: "2026-12-19",
  },
  {
    id: "balcony-sunlight",
    q: "최상층 발코니에 지붕·창호를 달아 일조권 기준을 넘었는데 양성화되나요?",
    short: "원칙적으로 가능합니다. 다만 이웃 일조에 현저한 지장이 있으면 건축위원회 심의에서 불가 결정이 날 수 있습니다.",
    verdict: "conditional",
    body: [
      "최상층 발코니에 지붕과 창호를 설치해 일조권 높이 제한을 넘긴 경우도 원칙적으로는 양성화할 수 있습니다.",
      "그러나 인근 주민의 일조에 현저한 지장을 준다면 건축위원회 심의에서 불가로 결정될 수 있습니다.",
    ],
    keywords: ["발코니", "베란다 확장", "일조권", "정북 일조", "지붕", "창호", "섀시"],
    sources: [G(), CHIHO],
    related: ["other-law-violations"],
    updated: "2026-12-19",
  },
  {
    id: "other-law-violations",
    q: "건폐율·용적률 초과, 정화조, 이웃과의 이격거리 위반이 있어도 되나요?",
    short: "특별조치법에 따른 사용승인은 가능합니다. 하지만 다른 법 위반까지 적법해지지는 않고, 민법 이격거리 문제는 민사로 해결합니다.",
    verdict: "possible",
    body: [
      "건폐율·용적률 초과, 정화조 기준, 민법의 경계 이격거리(50cm) 위반이 있어도 특별조치법에 따른 사용승인을 받을 수 있습니다.",
      "다만 사용승인은 건축법상 사용을 허용하는 것일 뿐, 다른 법령 위반까지 해결되는 것은 아닙니다. 이웃과의 이격거리 문제는 민사로 따로 해결해야 합니다.",
    ],
    keywords: ["건폐율", "용적률", "정화조", "이격거리", "50cm", "민법", "경계"],
    sources: [G(), CHIHO],
    related: ["farmland-permit", "district-plan", "encroachment"],
    updated: "2026-12-19",
  },

  // ───────── 도로·소방
  {
    id: "blind-lot",
    q: "집 앞 도로가 좁거나 맹지인데 양성화할 수 있나요?",
    short: "도로 폭 3m 미만이어도, 소방서와 협의해 「소방에 지장 없음」을 인정받으면 도로·건축선 기준을 적용하지 않을 수 있습니다.",
    verdict: "conditional",
    body: [
      "특별조치법은 도로 폭 3m 이상을 기준으로 합니다. 이에 못 미쳐도 다음 중 하나에 해당하면 관할 소방서와 협의해 「소방에 지장 없음」을 인정받아 도로·건축선 기준의 적용을 배제할 수 있습니다 (시행령 제7조).",
      "· 폭 4m 이상 도로에서 30m 이내\n· 소화전에서 20m 이내\n· 공원·광장·하천처럼 건축할 수 없는 공지에 접함",
      "현장조사서 「도로와의 관계」 칸에는 실제 도로 폭과 소화전까지 직선거리를 함께 적습니다.",
    ],
    keywords: ["맹지", "도로 폭", "3m", "4m", "소화전", "소방서 협의", "건축선", "막다른 도로", "골목"],
    sources: [G(), { kind: "법령", label: "특정건축물 정리에 관한 특별조치법 시행령 제7조" }, CHIHO],
    related: ["partition-ngs"],
    updated: "2026-12-19",
  },

  // ───────── 승인 뒤 효력 (다른 법과의 관계)
  {
    id: "farmland-permit",
    q: "농지·산지전용 허가 없이 지은 집이 양성화되면 전용허가도 받은 것이 되나요?",
    short: "아닙니다. 사용승인을 받아도 농지전용·산지전용 허가를 받은 것으로 보지 않습니다.",
    verdict: "info",
    body: [
      "특별조치법의 사용승인은 건축법상 사용을 예외적으로 허용하는 것입니다. 농지전용허가나 산지전용허가를 받지 않은 상태는 그대로 남아 각 법에 따라 따로 관리됩니다.",
      OLD_LAW,
    ],
    keywords: ["농지전용", "산지전용", "농지", "임야", "전용허가", "의제"],
    sources: [{ kind: "법령해석", label: "법제처 안건번호 14-0477", url: "https://govbrief.kr/interpretations/325101/", date: "2014-09-01" }],
    related: ["other-law-violations", "district-plan"],
    updated: "2026-12-19",
  },
  {
    id: "district-plan",
    q: "지구단위계획에 맞지 않는 건물도 양성화되면 위반이 해소되나요?",
    short: "아닙니다. 사용승인을 받아도 지구단위계획 위반 상태까지 해소되지는 않습니다.",
    verdict: "info",
    body: [
      "국토계획법상 지구단위계획에 어긋나는 건축물이 특별조치법으로 사용승인을 받더라도, 지구단위계획 위반은 그대로 남는다는 해석입니다.",
      OLD_LAW,
    ],
    keywords: ["지구단위계획", "국토계획법", "도시계획", "위반 해소"],
    sources: [{ kind: "법령해석", label: "법제처 안건번호 14-0678", url: "https://govbrief.kr/interpretations/324853/", date: "2014-12-01" }],
    related: ["farmland-permit", "urban-park"],
    updated: "2026-12-19",
  },
  {
    id: "urban-park",
    q: "도시자연공원구역 안 불법건축물이 양성화되면 「기존 건축물」로 인정되나요?",
    short: "아닙니다. 대장에 올라도 도시공원법상 기존 건축물로 보지 않습니다.",
    verdict: "info",
    body: [
      "도시자연공원구역으로 정해질 당시 불법이던 건축물이 나중에 특별조치법으로 사용승인을 받아 건축물대장에 올랐더라도, 도시공원법에서 말하는 「기존 건축물」에는 해당하지 않는다는 해석입니다. 증·개축 등 기존 건축물에 주는 허용 범위를 기대하기 어렵습니다.",
      OLD_LAW,
    ],
    keywords: ["도시자연공원구역", "도시공원법", "기존 건축물", "공원"],
    sources: [{ kind: "법령해석", label: "법제처 안건번호 15-0634", url: "https://www.law.go.kr/LSW/cgmExpcInfoP.do?cgmExpcDatSeq=21104&mode=2&ofiClsCd=350103", date: "2015-12-30" }],
    related: ["district-plan"],
    updated: "2026-12-19",
  },

  // ───────── 비용
  {
    id: "partition-parking",
    q: "방 쪼개기나 근생빌라는 주차장을 새로 만들어야 하나요?",
    short: "주차장 면제 특례가 적용되지 않아 주차장을 설치하거나 설치비용을 내야 합니다. 지자체 조례로 감면될 수 있습니다.",
    verdict: "conditional",
    body: [
      "일반적인 양성화는 주차장을 더 설치할 의무가 없지만, 세대·가구·호수를 늘린 대수선과 근생빌라는 예외입니다. 주차장법 제19조에 따라 부설주차장을 설치하거나 설치비용을 내야 합니다.",
      "지자체 조례로 비용을 감면하는 곳이 있으니 관할 시·군·구청에 확인하세요. 전세사기피해주택을 매수한 경우에는 예외가 있다는 안내도 있습니다.",
      "주차장 자리를 방으로 바꾼 경우는 주차장법 제19조의4에 따른 별도 문제입니다.",
    ],
    keywords: ["주차장", "주차장 설치비", "부설주차장", "면제", "감면", "조례", "전세사기"],
    sources: [G(), { kind: "법령", label: "특정건축물 정리에 관한 특별조치법 제7조" }, CHIHO],
    related: ["partition-ngs"],
    updated: "2026-12-19",
  },
  {
    id: "unregistered-fine",
    q: "건축법 위반 없이 대장에만 없던 집도 과태료를 내나요?",
    short: "건축법 위반 사항이 전혀 없다면 이행강제금을 기준으로 한 과태료 부과는 적절하지 않다는 안내가 있습니다.",
    verdict: "info",
    body: [
      "과태료는 위반 건축물에 매기던 이행강제금을 기준으로 산정합니다. 2006년 5월 이전 비도시지역 소규모 주택처럼 당시 허가·신고 없이 지을 수 있었고 건축법 위반 사항이 없다면, 이 기준의 과태료를 매기는 것은 적절하지 않다는 것이 부천시 FAQ와 가이드라인의 안내입니다.",
      "최종 부과 여부는 관할 시·군·구청이 정합니다.",
    ],
    keywords: ["과태료", "이행강제금", "미등재", "위반 없음", "부과"],
    sources: [G(), { kind: "민원 FAQ", label: "부천시 특정건축물 민원 FAQ", url: "https://www.bucheon.go.kr/site/program/board/faqboard/list?boardtypeid=27014&currentpage=2&menuid=148005002004&pagesize=10" }],
    related: ["rural-unregistered"],
    updated: "2026-12-19",
  },

  // ───────── 승인 뒤 취소·분쟁
  {
    id: "revoke",
    q: "사용승인을 받은 뒤 대상이 아니었던 것으로 밝혀지면 취소되나요?",
    short: "허가권자가 직권취소할 수 있지만, 공익상 필요가 소유자의 신뢰보호보다 클 때만 가능합니다. 사실을 숨기거나 속였다면 보호받지 못합니다.",
    verdict: "conditional",
    body: [
      "사용승인에 하자가 있으면 허가권자(시·군·구청장)가 직권으로 취소할 수 있습니다. 다만 취소로 얻는 공익과 소유자가 입는 불이익(신뢰보호)을 비교해 공익이 더 클 때만 취소할 수 있습니다.",
      "신청할 때 사실을 숨기거나 거짓으로 신청했다면 신뢰이익을 보호받을 수 없습니다. 현장조사와 신고서는 사실대로 작성하세요.",
    ],
    keywords: ["직권취소", "사용승인 취소", "신뢰보호", "허위 신청", "취소"],
    sources: [{ kind: "민원 FAQ", label: "국토교통부 민원마당 FAQ #2841 (건축기획팀-4134)", url: "https://eminwon.molit.go.kr/faqList.do?pageIndex=887" }],
    related: ["burden-proof", "revoke-court"],
    updated: "2026-12-19",
  },
  {
    id: "burden-proof",
    q: "나중에 「주거용이 아니었다」며 취소하려면 누가 증명해야 하나요?",
    short: "행정청이 증명해야 합니다. 영업허가·사업자등록 같은 객관적 자료로 당시 주거용이 아니었음을 보여야 합니다.",
    verdict: "info",
    body: [
      "감사 등으로 뒤늦게 사용승인을 직권취소하려면, 행정청이 당시 주거용이 아니었다는 사실을 영업허가·사업자등록 같은 객관적 자료로 입증해야 합니다.",
      "입증이 부족하거나, 공익과 소유자 불이익을 비교하지 않고 한 취소는 위법하다는 행정심판 재결이 있습니다. 승인 당시 실제 주거로 썼다는 자료(전입신고, 공과금 등)를 보관해 두면 좋습니다.",
    ],
    keywords: ["입증책임", "주거용 증명", "행정심판", "감사", "직권취소"],
    sources: [{ kind: "행정심판", label: "서울특별시행정심판위원회 2017-00546", url: "https://www.law.go.kr/LSW/deccInfoP.do?deccSeq=261375&mode=3", date: "2017-12-11" }],
    related: ["revoke", "residential-ratio"],
    updated: "2026-12-19",
  },
  {
    id: "revoke-court",
    q: "사용승인 직권취소가 위법하다고 본 판결이 있나요?",
    short: "있습니다. 하자가 있어도 취소할 중대한 공익이 없고 지자체 책임도 있다면, 주거 안정을 해치는 취소는 위법이라고 본 판결입니다.",
    verdict: "info",
    body: [
      "서울행정법원은 종전 사용승인에 하자가 있더라도, 취소를 정당화할 만한 중대한 공익상 필요가 없고 승인한 지자체에도 책임이 있는 경우라면 주거생활의 안정을 해치는 직권취소는 위법하다고 판단했습니다.",
    ],
    keywords: ["판례", "직권취소 위법", "서울행정법원", "주거 안정"],
    sources: [{ kind: "판례", label: "서울행정법원 2018구합2605", url: "https://sladmin.scourt.go.kr/dcboard/new/DcNewsViewAction.work?cbub_code=000220&gubun=44&pageIndex=3&scode_kname=&searchWord=&seqnum=20393", date: "2018-10-11" }],
    related: ["revoke", "burden-proof"],
    updated: "2026-12-19",
  },
];

/** 분류 트리: 대분류 → (중분류) → 질문 id. 질문은 트리에 딱 한 번 (주 분류), 다른 곳은 related로 연결 */
export interface QnaNode { id: string; title: string; desc?: string; children?: QnaNode[]; items?: string[] }

export const QNA_TREE: QnaNode[] = [
  {
    id: "eligibility", title: "우리 집이 대상인가요", desc: "지역, 용도·면적, 대지 조건으로 대상 여부를 봅니다.",
    children: [
      { id: "area", title: "지역·구역", items: ["moa-town", "greenbelt-repair", "rural-unregistered"] },
      { id: "use", title: "용도·면적 기준", items: ["residential-ratio", "multi-household-660"] },
      { id: "site", title: "대지·건물 조건", items: ["two-buildings", "encroachment", "demolish-after"] },
    ],
  },
  {
    id: "violation", title: "위반 유형별", desc: "옥탑, 공용부분, 방 쪼개기, 발코니 등",
    items: ["rooftop-floors", "shared-area", "partition-ngs", "balcony-sunlight", "other-law-violations"],
  },
  { id: "road", title: "도로·소방", desc: "도로 폭이 모자라거나 맹지인 경우", items: ["blind-lot"] },
  { id: "cost", title: "비용 (과태료·주차장)", items: ["partition-parking", "unregistered-fine"] },
  {
    id: "after", title: "승인 뒤 효력", desc: "양성화돼도 다른 법의 문제는 남습니다.",
    items: ["farmland-permit", "district-plan", "urban-park"],
  },
  { id: "revoke", title: "승인 취소·분쟁", items: ["revoke", "burden-proof", "revoke-court"] },
];

export const QNA_BY_ID: Record<string, Qna> = Object.fromEntries(QNA.map((x) => [x.id, x]));

/** 질문 → 트리 경로 (대분류, 중분류). 빵부스러기·구조화 데이터용 */
export function qnaPath(id: string): QnaNode[] {
  const walk = (nodes: QnaNode[], trail: QnaNode[]): QnaNode[] | null => {
    for (const n of nodes) {
      if (n.items?.includes(id)) return [...trail, n];
      if (n.children) { const r = walk(n.children, [...trail, n]); if (r) return r; }
    }
    return null;
  };
  return walk(QNA_TREE, []) ?? [];
}

/** 트리 노드 아래의 모든 질문 id (순서대로) */
export function nodeItems(n: QnaNode): string[] {
  return [...(n.items ?? []), ...(n.children ?? []).flatMap(nodeItems)];
}

/** 사이트 안 검색: 띄어쓰기 무시, 모든 낱말이 질문·결론·본문·검색어 어딘가에 있으면 */
export function searchQna(query: string, list: Qna[] = QNA): Qna[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const words = query.trim().split(/\s+/).map(norm).filter(Boolean);
  if (!words.length) return [];
  const scored = list.map((x) => {
    const head = norm(`${x.q} ${x.keywords.join(" ")}`);
    const all = norm(`${head} ${x.short} ${x.body.join(" ")}`);
    if (!words.every((w) => all.includes(w))) return null;
    return { x, score: words.filter((w) => head.includes(w)).length };
  }).filter((r): r is { x: Qna; score: number } => r != null);
  return scored.sort((a, b) => b.score - a.score).map((r) => r.x);
}

/** 구조화 데이터·메타 설명용 평문 */
export const answerText = (x: Qna) => `${x.short} ${x.body.join(" ")}`.replace(/\s+/g, " ").trim();
