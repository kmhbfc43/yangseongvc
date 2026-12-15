import SelfCheck from "./_components/SelfCheck";

export default function Home() {
  return (
    <main className="wrap">
      <header className="site">
        <div className="tag">특정건축물 통합 양성화 실무 플랫폼 · 시험 운영</div>
        <h1>우리 건물, 양성화 신고 대상일까?</h1>
        <p>
          「특정건축물 정리에 관한 특별조치법」(2026.12.17 시행, 신고기간 2028.6.16까지).
          주소를 넣으면 건축물대장과 토지 정보를 불러와 신고 대상 여부와 예상 과태료·취득세를 미리 계산합니다.
        </p>
      </header>
      <SelfCheck />
      <footer className="site">
        자료: 행정안전부 도로명주소 API · 국토교통부 건축HUB 건축물대장 · 국토교통부 VWorld 토지정보.
        이 결과는 참고용이며 법적 효력이 없습니다. 최종 판단과 금액은 관할 구청 심의와 건축사 현장조사로 정해집니다.
        자가진단 입력 내용은 상담을 신청할 때만 저장됩니다.
      </footer>
    </main>
  );
}
