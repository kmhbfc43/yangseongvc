/**
 * Line drawings for violation kinds and building types. The violating part is filled in the
 * register's "위반건축물" yellow so owners can match the picture to their own building.
 */
const S = { stroke: "var(--ink)", strokeWidth: 2.2, fill: "none", strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
const Y = { fill: "var(--stamp)", stroke: "var(--ink)", strokeWidth: 2.2, strokeLinejoin: "round" as const };
const ground = <line x1="6" y1="82" x2="114" y2="82" {...S} />;
const win = (x: number, y: number, k = 0) => <rect key={`${x}-${y}-${k}`} x={x} y={y} width="10" height="9" {...S} strokeWidth={1.6} />;

export type PictoName =
  | "rooftop" | "balcony" | "piloti" | "whole_building" | "split_units" | "ngs_housing" | "unknown"
  | "villa" | "detached" | "multi_household" | "ngs_building";

export function Picto({ name, title }: { name: PictoName; title?: string }) {
  return (
    <svg viewBox="0 0 120 90" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      {body(name)}
    </svg>
  );
}

function body(name: PictoName) {
  switch (name) {
    case "rooftop":
      return (<>
        {ground}
        <rect x="28" y="34" width="56" height="48" {...S} />
        {[40, 52, 64].map((y) => [36, 52, 68].map((x) => win(x, y)))}
        <rect x="52" y="16" width="28" height="18" {...Y} />
        <rect x="58" y="22" width="8" height="12" {...S} strokeWidth={1.6} />
      </>);
    case "balcony":
      return (<>
        {ground}
        <rect x="30" y="18" width="50" height="64" {...S} />
        {[26, 44, 62].map((y) => [38, 58].map((x) => win(x, y)))}
        <rect x="80" y="38" width="18" height="18" {...Y} />
        <line x1="80" y1="56" x2="98" y2="56" {...S} />
      </>);
    case "piloti":
      return (<>
        {ground}
        <rect x="24" y="16" width="70" height="42" {...S} />
        {[24, 40].map((y) => [32, 52, 72].map((x) => win(x, y)))}
        <line x1="24" y1="58" x2="24" y2="82" {...S} /><line x1="94" y1="58" x2="94" y2="82" {...S} />
        <rect x="50" y="58" width="44" height="24" {...Y} />
        <rect x="64" y="66" width="9" height="16" {...S} strokeWidth={1.6} />
      </>);
    case "whole_building":
      // 허가받은 본채(흰색) 옆에 허가 없이 지은 별채(노랑)
      return (<>
        {ground}
        <rect x="14" y="30" width="48" height="52" {...S} />
        <path d="M10 32 L38 14 L66 32" {...S} />
        {[42, 60].map((y) => [22, 42].map((x) => win(x, y)))}
        <rect x="72" y="48" width="38" height="34" {...Y} />
        <path d="M68 50 L91 36 L114 50" {...Y} fill="none" />
        <rect x="86" y="64" width="10" height="18" {...S} strokeWidth={1.6} />
      </>);
    case "split_units":
      return (<>
        <rect x="16" y="14" width="88" height="62" {...S} />
        <line x1="60" y1="14" x2="60" y2="76" {...S} />
        <rect x="60" y="14" width="44" height="62" fill="var(--stamp)" opacity=".55" />
        <line x1="82" y1="14" x2="82" y2="52" stroke="var(--ink)" strokeWidth={2.2} strokeDasharray="5 4" />
        <path d="M30 76 v-12 a12 12 0 0 1 12 0" {...S} strokeWidth={1.6} />
        <path d="M66 76 v-10 a10 10 0 0 1 10 0" {...S} strokeWidth={1.6} />
        <path d="M86 76 v-10 a10 10 0 0 1 10 0" {...S} strokeWidth={1.6} />
        <rect x="16" y="14" width="88" height="62" {...S} />
      </>);
    case "ngs_housing":
      return (<>
        {ground}
        <rect x="22" y="22" width="76" height="60" {...S} />
        <path d="M18 40 h84 l-6 10 H24 z" {...S} />
        {[22, 38, 54, 70, 86].map((x) => <line key={x} x1={x} y1="40" x2={x - 2} y2="50" {...S} strokeWidth={1.4} />)}
        <rect x="34" y="56" width="52" height="26" {...Y} />
        <path d="M42 76 v-8 h18 a6 6 0 0 1 6 6 v2 M42 72 h24 M70 76 h10" {...S} strokeWidth={1.8} />
        {[28, 52, 76].map((x) => win(x, 26))}
      </>);
    case "villa":
      return (<>
        {ground}
        <rect x="26" y="12" width="68" height="70" {...S} />
        {[20, 34, 48, 62].map((y) => [34, 54, 74].map((x) => win(x, y)))}
        <rect x="54" y="72" width="12" height="10" {...S} strokeWidth={1.6} />
      </>);
    case "detached":
      return (<>
        {ground}
        <path d="M28 44 L60 18 L92 44" {...S} />
        <rect x="34" y="44" width="52" height="38" {...S} />
        {win(42, 54)}{win(68, 54)}
        <rect x="55" y="64" width="11" height="18" {...S} strokeWidth={1.6} />
      </>);
    case "multi_household":
      return (<>
        {ground}
        <rect x="24" y="22" width="64" height="60" {...S} />
        {[30, 48, 66].map((y) => [32, 48, 64].map((x) => win(x, y)))}
        <path d="M88 82 L100 70 M88 64 L100 52 M88 46 L100 34" {...S} strokeWidth={1.8} />
        <line x1="100" y1="34" x2="100" y2="82" {...S} strokeWidth={1.8} />
      </>);
    case "ngs_building":
      return (<>
        {ground}
        <rect x="24" y="14" width="72" height="68" {...S} />
        {[22, 38].map((y) => [32, 55, 78].map((x) => win(x, y)))}
        <path d="M20 54 h80 l-5 8 H25 z" {...S} />
        <rect x="32" y="64" width="56" height="18" {...S} strokeWidth={1.6} />
      </>);
    case "unknown":
    default:
      return (<>
        <circle cx="60" cy="45" r="30" {...S} />
        <path d="M50 37 a10 10 0 1 1 14 9 c-3 2 -4 4 -4 8" {...S} strokeWidth={3} />
        <circle cx="60" cy="63" r="2.4" fill="var(--ink)" />
      </>);
  }
}
