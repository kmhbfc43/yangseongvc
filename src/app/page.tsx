import AddressSearch from "./_components/AddressSearch";

export default function Home() {
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "48px 20px", fontFamily: "system-ui, -apple-system, 'Apple SD Gothic Neo', sans-serif", lineHeight: 1.6 }}>
      <p style={{ color: "#1f3a5f", fontWeight: 600, margin: 0 }}>개발 미리보기</p>
      <h1 style={{ margin: "4px 0 8px" }}>특정건축물 통합 양성화 실무 플랫폼</h1>
      <p style={{ color: "#444", marginTop: 0 }}>
        「특정건축물 정리에 관한 특별조치법」(2026.12.17 시행, 신고기간 2028.6.16까지)에 따른 양성화 신고를
        건축사사무소와 연결합니다. 현재는 주소 검색만 공개되어 있습니다.
      </p>
      <AddressSearch />
      <p style={{ color: "#888", fontSize: 13, marginTop: 32 }}>
        주소 정보: 행정안전부 도로명주소 API. 이 화면은 시험용이며 접수·계산 화면은 준비 중입니다.
      </p>
    </main>
  );
}
