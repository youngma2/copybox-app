import { useCallback, useEffect, useState } from 'react';
import { cardSizeOption } from '../../config/business-card';
import { FILES_API_URL } from '../../config/files';
import { GALLERY } from '../../lib/card-gallery';
import { buildDesign } from '../../lib/card-templates';
import { readPicks, score, templateKey, type Picks } from '../../lib/logo-rank';
import { CardThumb } from '../../products/card/design/CardFace';

const SIZE = cardSizeOption('standard');

/** 명함 템플릿마다 본 수·고른 수·주문 수 — 많이 고른 것부터. 손님 화면은 업종에 맞는 것끼리 이 순위로 보입니다. */
export default function AdminTemplates() {
  const [picks, setPicks] = useState<Picks | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    void readPicks().then((rows) => (rows ? setPicks(rows) : setFailed(true)));
  }, []);
  useEffect(load, [load]);

  if (failed) {
    return (
      <div className="rounded-xl border border-ink-200 p-6 text-center text-sm text-ink-600">
        횟수를 불러오지 못했어요.
        <button type="button" onClick={load} className="btn-ghost mx-auto mt-3 block">
          다시 불러오기
        </button>
      </div>
    );
  }
  if (!picks) return null;
  const rows = GALLERY.map((row) => ({ row, at: picks[templateKey(row.id)] ?? ([0, 0, 0] as Picks[string]) })).sort((a, b) => score(b.at) - score(a.at));
  return (
    <>
      {!FILES_API_URL && <p className="mb-3 text-[12px] text-ink-500">시안 · 이 브라우저에서 고른 횟수</p>}
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="admin-templates">
        {rows.map(({ row, at }, index) => (
          <li key={row.id} data-testid={`admin-template-${row.id}`} className="flex flex-col rounded-xl border border-ink-200 bg-white p-3">
            <p className="flex items-center gap-2 text-[13px] font-bold text-ink-900">
              <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink-100 text-[12px]">{index + 1}</span>
              {row.label}
            </p>
            <div className="mt-2 grid flex-1 place-items-center rounded-lg bg-ink-50 p-2">
              <CardThumb design={buildDesign({ template: row, size: SIZE, fields: [], logo: null, trade: row.trades?.[0] })} logo={null} className={row.tall ? 'h-[130px]' : 'w-full'} />
            </div>
            <dl className="mt-2 grid grid-cols-3 text-center">
              {['봄', '고름', '주문'].map((label, no) => (
                <div key={label}>
                  <dt className="text-[11px] text-ink-500">{label}</dt>
                  <dd className="num text-[15px] font-bold text-ink-900">{at[no].toLocaleString('ko-KR')}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
    </>
  );
}
