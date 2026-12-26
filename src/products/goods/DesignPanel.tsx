import type { ReactNode } from 'react';
import PicturePicker from '../card/PicturePicker';
import { ENVELOPE_STYLES, GOODS_NAME, colorOptions, layoutOptions, type GoodsSpec, type GoodsText } from '../../config/goods';
import type { CardImage } from '../../lib/card-image';
import { GoodsFace } from './designs';
import { OptionGroup } from './parts';

/** 3단계 — 적은 글자가 들어간 디자인을 고릅니다 */
export default function DesignPanel({
  spec,
  text,
  onText,
  picture,
  pictureUrl,
  onPicture,
  copyright,
}: {
  spec: GoodsSpec;
  text: GoodsText;
  onText: (patch: Partial<GoodsText>) => void;
  picture: CardImage | null;
  pictureUrl: string | null;
  onPicture: (picture: CardImage | null) => void;
  /** 그림을 올렸을 때 나오는 저작권 확인 칸 */
  copyright: ReactNode;
}) {
  const kind = spec.type;
  const flyer = kind === 'flyer';
  // 고른 종이와 인쇄 색에 어울리는 것만, 추천이 맨 앞에 오게
  const layouts = layoutOptions(spec);
  const colors = colorOptions(spec);
  return (
    <section className="card overflow-hidden">
      <div className="space-y-6 px-4 py-5 md:px-6">
        <div>
          <div data-testid="goods-preview" className="grid place-items-center rounded-2xl bg-soft p-4">
            <GoodsFace both spec={spec} text={text} picture={pictureUrl} className={flyer ? 'w-full max-w-[300px] shadow-lift' : 'w-full max-w-[520px]'} label={`${GOODS_NAME[kind]} 미리보기`} />
          </div>
          <p className="opt-note mt-2 break-keep">
            옅은 글자는 아직 안 적은 칸이에요. 이 모습으로 시안을 만들어 보내 드리고, 확인하신 뒤에 인쇄해요.
            {flyer && spec.type === 'flyer' && spec.sides === 'double' ? ' 뒷면에 넣을 내용은 마지막 단계의 요청 사항에 적어 주세요.' : ''}
          </p>
        </div>

        <OptionGroup title="모양" note={spec.type === 'envelope' ? ENVELOPE_STYLES[spec.paper].tip : undefined}>
          <div className="grid grid-cols-3 gap-2">
            {layouts.map((row, index) => {
              const on = text.layout === row.id;
              return (
                <button key={row.id} type="button" aria-pressed={on} data-testid={`goods-layout-${row.id}`} onClick={() => onText({ layout: row.id })} className={`min-w-0 p-2 text-center ${on ? 'pick-on' : 'pick'}`}>
                  <span className="relative grid h-[104px] place-items-center rounded-xl bg-white p-1.5">
                    <GoodsFace spec={spec} text={{ ...text, layout: row.id }} picture={pictureUrl} className="max-h-[92px] w-full" />
                    {!flyer && index === 0 && <span className="absolute left-1 top-1 rounded-full bg-sun px-2 py-0.5 text-[12px] font-extrabold text-ink-900">추천</span>}
                  </span>
                  <span className="mt-1.5 block break-keep pb-0.5 text-[14px] font-extrabold">{row.name}</span>
                </button>
              );
            })}
          </div>
        </OptionGroup>

        <OptionGroup title="색">
          <div className="grid grid-cols-5 gap-2">
            {colors.map((row) => {
              const on = text.color === row.id;
              return (
                <button key={row.id} type="button" aria-pressed={on} data-testid={`goods-color-${row.id}`} onClick={() => onText({ color: row.id })} className={`min-w-0 px-1 py-2.5 text-center ${on ? 'pick-on' : 'pick'}`}>
                  <span className="mx-auto block h-8 w-8 rounded-full border-2 border-white" style={{ background: row.main }} />
                  <span className="mt-1 block text-[13px] font-bold">{row.name}</span>
                </button>
              );
            })}
          </div>
        </OptionGroup>

        <PicturePicker
          testId="goods-picture"
          title={flyer ? '사진' : '로고'}
          hint={flyer ? '파는 것이나 가게 사진 한 장을 가운데에 크게 넣어 드려요.' : '로고 그림이 있으면 회사 이름 옆에 넣어 드려요.'}
          sources={flyer ? ['camera', 'album'] : ['album', 'files']}
          qrKind={flyer ? 'image' : 'logo'}
          value={picture}
          onChange={onPicture}
        />
      </div>
      {picture && copyright}
    </section>
  );
}
