import type { BindingId } from '../../config/pricing';

/** src/assets/binding/ 에 넣은 실물 사진 — 파일 이름은 coil · wire · none */
const PHOTOS = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../assets/binding/*.{jpg,jpeg,png,webp}', { eager: true, query: '?url', import: 'default' }),
  ).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]),
);

/** 그림이 하나라도 남아 있는지 — "이해를 돕는 그림" 안내에 씁니다 */
export function hasBindingDrawing(ids: BindingId[]): boolean {
  return ids.some((id) => !PHOTOS[id]);
}

const HOLES = { coil: [15, 31, 47, 63, 79], wire: [14, 34, 54, 74] };

/** 제본 모양 — 실물 사진이 있으면 사진, 없으면 간단한 그림 */
export default function BindingPicture({ id }: { id: BindingId }) {
  if (PHOTOS[id]) return <img src={PHOTOS[id]} alt="" className="aspect-[4/3] w-full rounded-[13px] object-cover" />;
  return (
    <svg viewBox="0 0 120 90" className="block aspect-[4/3] w-full rounded-[13px] bg-white" aria-hidden="true">
      {id === 'none' ? (
        <g fill="#fff" stroke="#7A8397" strokeWidth="1.5">
          <path d="M40 16h48v62H40z" transform="rotate(7 64 47)" />
          <path d="M38 14h48v62H38z" transform="rotate(2 62 45)" />
          <path d="M34 12h48v62H34z" />
          <path d="M42 26h32M42 36h32M42 46h20" stroke="#D5D9E3" strokeWidth="2.5" />
        </g>
      ) : (
        <>
          {/* 뒤 검정 커버 · 종이 · 앞 백색 반투명 커버 */}
          <path d="M38 6h76v82H38z" fill="#1F2430" />
          <path d="M34 4h75v80H34z" fill="#fff" stroke="#D5D9E3" />
          <path d="M66 24h32M66 36h32M66 48h20" stroke="#7A8397" strokeWidth="3" />
          <path d="M31 2h74v80H31z" fill="#F4F7FC" fillOpacity="0.72" stroke="#A9B2C4" />
          {(id === 'coil' ? HOLES.coil : HOLES.wire).map((y) =>
            id === 'coil' ? (
              <g key={y} fill="none" strokeLinecap="round">
                <circle cx="45" cy={y - 6} r="3" fill="#3C4557" />
                <path d={`M45 ${y - 6}C32 ${y - 16} 10 ${y - 9} 10 ${y + 1}S30 ${y + 13} 38 ${y + 9}`} stroke="#6FA8DC" strokeWidth="6" />
                <path d={`M45 ${y - 6}C32 ${y - 16} 10 ${y - 9} 10 ${y + 1}S30 ${y + 13} 38 ${y + 9}`} stroke="#DDF0FF" strokeWidth="3.4" />
              </g>
            ) : (
              <g key={y} fill="none" strokeLinecap="round">
                <path d={`M41 ${y - 6}h9v12h-9z`} fill="#3C4557" />
                {[y - 3, y + 3].map((line) => (
                  <path key={line} d={`M46 ${line}C40 ${line - 5} 12 ${line - 6} 12 ${line + 2}C12 ${line + 6} 24 ${line + 6} 31 ${line + 5}`} stroke="#8A919F" strokeWidth="2.8" />
                ))}
              </g>
            ),
          )}
        </>
      )}
    </svg>
  );
}
