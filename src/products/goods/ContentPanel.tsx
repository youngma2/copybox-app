import type { ReactNode } from 'react';
import Uploader, { type UploadedFileMeta } from '../../components/Uploader';
import { FLYER_REPORT, GOODS_NAME, REFUSED_LINES, REFUSED_NOTE, flyerPaper, flyerSize, envelopeSize, type GoodsMake, type GoodsSpec, type GoodsText } from '../../config/goods';
import { OptionGroup, PickRow, TextField } from './parts';

const MAKES: { id: GoodsMake; title: string; sub: string }[] = [
  { id: 'design', title: '디자인 고르기', sub: '글자만 적으면 디자인에 바로 들어가요.' },
  { id: 'file', title: '완성된 파일 올리기', sub: '만들어 둔 파일이 있으면 그대로 인쇄해요.' },
];

function sizeNote(spec: GoodsSpec): string {
  if (spec.type === 'envelope') {
    const size = envelopeSize(spec.size);
    return `앞면을 ${size.widthMm}×${size.heightMm}mm 크기로 만들어 주세요. 글자와 로고는 가장자리에서 5mm 넘게 안쪽에 두시면 안전해요.`;
  }
  const size = flyerSize(spec.size);
  const bleed = flyerPaper(spec.paper).bleedMm;
  return `잘리는 자리까지 사방 ${bleed}mm씩 크게, ${size.widthMm + bleed * 2}×${size.heightMm + bleed * 2}mm로 만들어 주세요.${spec.sides === 'double' ? ' 앞뒤를 PDF 한 파일에 2쪽으로 넣어 주세요.' : ''}`;
}

/** 2단계 — 만드는 방법과 넣을 내용. 전단지는 받지 않는 업종과 신고 확인이 함께 나옵니다 */
export default function ContentPanel({
  spec,
  text,
  onText,
  onSpec,
  file,
  onFile,
  copyright,
  errors,
}: {
  spec: GoodsSpec;
  text: GoodsText;
  onText: (patch: Partial<GoodsText>) => void;
  onSpec: (spec: GoodsSpec) => void;
  file: UploadedFileMeta | null;
  onFile: (file: UploadedFileMeta | null) => void;
  /** 파일을 올렸을 때 나오는 저작권 확인 칸 */
  copyright: ReactNode;
  errors: { refused: string | null; industry: string | null; content: string | null; file: string | null; report: string | null };
}) {
  const kind = spec.type;
  const flyer = kind === 'flyer';
  const name = GOODS_NAME[kind];
  const shop = flyer ? '가게 이름' : '회사 이름';

  const refused = (
    <div data-testid="goods-refused" className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-4">
      <p className="text-[16px] font-extrabold text-ink-900">이런 {name}는 만들지 않아요</p>
      <ul className="mt-2 grid gap-1.5 text-[14px] leading-snug text-ink-800">
        {REFUSED_LINES[kind].map((line) => (
          <li key={line} className="break-keep">
            · {line}
          </li>
        ))}
      </ul>
      <p className="mt-2.5 break-keep text-[13px] leading-relaxed text-ink-600">{REFUSED_NOTE[kind]}</p>
      {errors.refused && (
        <p role="alert" data-testid="goods-refused-error" className="mt-2 break-keep text-[14px] font-bold text-rose-600">
          {errors.refused}
        </p>
      )}
    </div>
  );

  return (
    <div className="grid gap-4">
      <section className="card space-y-6 px-4 py-5 md:px-6">
        <OptionGroup title={`${name}를 어떻게 만들까요?`}>
          <div className="grid gap-2 sm:grid-cols-2">
            {MAKES.map((row) => (
              <PickRow key={row.id} on={text.make === row.id} title={row.title} sub={row.sub} testId={`goods-make-${row.id}`} onPick={() => onText({ make: row.id })} />
            ))}
          </div>
        </OptionGroup>
        {flyer && (
          <TextField id="goods-industry" label="업종" value={text.industry} placeholder="예: 빵집" onChange={(industry) => onText({ industry })} error={errors.industry} />
        )}
        <div id="goods-refused-box">{refused}</div>
        {text.make === 'design' && (
          <>
            {flyer && (
              <>
                <TextField id="goods-headline" label="큰 제목" value={text.headline} placeholder="예: 1월 5일 문 엽니다" maxLength={30} onChange={(headline) => onText({ headline })} error={errors.content} />
                <TextField id="goods-body" label="알리고 싶은 내용" value={text.body} placeholder="예: 문 여는 주 내내 소금빵 3개 사면 1개 더" rows={4} maxLength={200} onChange={(body) => onText({ body })} />
              </>
            )}
            <TextField id="goods-company" label={shop} value={text.company} placeholder={flyer ? '예: 오늘빵집' : '예: 한결디자인'} maxLength={30} onChange={(company) => onText({ company })} error={flyer ? null : errors.content} />
            <TextField id="goods-phone" label="전화번호" type="tel" value={text.phone} placeholder="031-000-0000" maxLength={40} onChange={(phone) => onText({ phone })} />
            <TextField id="goods-address" label="주소" value={text.address} placeholder="건물 이름과 층까지 적어 주세요" onChange={(address) => onText({ address })} />
            <TextField id="goods-extra" label={flyer ? '한 줄 더 (여는 시간 등)' : '한 줄 더 (홈페이지, 메일 등)'} value={text.extra} placeholder={flyer ? '예: 매일 아침 8시부터' : '예: www.example.com'} onChange={(extra) => onText({ extra })} />
          </>
        )}
      </section>

      {text.make === 'file' && (
        <div id="goods-file">
          <Uploader variant="card" itemName={name} file={file} pages={1} onFileChange={onFile} onPagesChange={() => undefined} footer={file ? copyright : undefined} />
          <p className="opt-note mt-2 break-keep px-1">{sizeNote(spec)}</p>
          {errors.file && (
            <p role="alert" data-testid="goods-file-error" className="mt-2 px-1 text-[14px] font-bold text-rose-600">
              {errors.file}
            </p>
          )}
        </div>
      )}

      {spec.type === 'flyer' && (
        <section id="goods-report" className="card px-4 py-5 md:px-6">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={spec.reportAck}
              onChange={(event) => onSpec({ ...spec, reportAck: event.target.checked })}
              data-testid="goods-report-ack"
              aria-invalid={Boolean(errors.report)}
              className="mt-0.5 h-6 w-6 shrink-0 rounded-md border-2 border-brand-600 text-brand-600 focus:ring-brand-500"
            />
            <span className="break-keep text-[15px] font-bold leading-snug text-ink-900">{FLYER_REPORT.label}</span>
          </label>
          <p className="mt-2 break-keep pl-9 text-[13px] leading-relaxed text-ink-600">{FLYER_REPORT.note}</p>
          {errors.report && (
            <p role="alert" data-testid="goods-report-error" className="mt-2 pl-9 text-[14px] font-bold text-rose-600">
              {errors.report}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
