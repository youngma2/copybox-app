import { useState } from 'react';
import { won } from '../../lib/format';
import {
  CARD_DUMMY,
  CARD_MAX_UNITS,
  CARD_MIN_UNITS,
  CARD_MOOD_CUSTOM,
  CARD_MOOD_OPTIONS,
  CARD_OPEN_BADGE,
  CARD_PAPER_OPTIONS,
  CARD_PRINT_OPTIONS,
  CARD_PROOF,
  CARD_SHEETS_PER_UNIT,
  CARD_SIZE_OPTIONS,
  cardPaperPhotoUrl,
  cardUnitPrice,
  type CardInfo,
  type CardPaper,
  type CardPrintMode,
  type CardSize,
} from '../../config/business-card';
import { CARD_SHIPPING_FEE } from '../../config/delivery';
import { Segmented, Stepper, type SegmentedOption } from '../shared/Fields';
import CardAddressField from './CardAddressField';
import type { CardOptions } from './quote';
import { AI_CREDIT_NOTICE, AI_PROOF, EXTRA_CONTACT_LABEL, EXTRA_CONTACT_MAX, type ExtraContact, type ExtraContactKind } from '../../config/ai-proof';

/** 전화·휴대폰·팩스·이메일을 [+ 추가]로 여러 줄 (줄마다 [✕]) */
function ExtraContactsEditor({ value, onChange }: { value: ExtraContact[]; onChange: (next: ExtraContact[]) => void }) {
  const kinds = Object.keys(EXTRA_CONTACT_LABEL) as ExtraContactKind[];
  function patch(index: number, next: Partial<ExtraContact>) {
    onChange(value.map((row, i) => (i === index ? { ...row, ...next } : row)));
  }
  return (
    <div className="mt-2.5" data-testid="card-extra-contacts">
      {value.map((row, index) => (
        <div key={index} className="mb-1.5 flex items-center gap-1.5">
          <select
            value={row.kind}
            aria-label="연락처 종류"
            onChange={(event) => patch(index, { kind: event.target.value as ExtraContactKind })}
            className="field !w-[88px] shrink-0 !py-2 !text-[12px]"
          >
            {kinds.map((kind) => (
              <option key={kind} value={kind}>
                {EXTRA_CONTACT_LABEL[kind]}
              </option>
            ))}
          </select>
          <input
            value={row.value}
            data-testid={`card-extra-contact-${index}`}
            onChange={(event) => patch(index, { value: event.target.value })}
            placeholder={row.kind === 'email' ? 'name@example.com' : '02-000-0000'}
            className="field min-w-0 flex-1 !py-2 !text-[12px]"
          />
          <button
            type="button"
            aria-label="이 줄 지우기"
            onClick={() => onChange(value.filter((_, i) => i !== index))}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-ink-200 bg-white text-[12px] text-ink-500 hover:bg-ink-50"
          >
            ✕
          </button>
        </div>
      ))}
      {value.length < EXTRA_CONTACT_MAX && (
        <button
          type="button"
          data-testid="card-extra-contact-add"
          onClick={() => onChange([...value, { kind: 'phone', value: '' }])}
          className="rounded-lg border border-dashed border-ink-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-600 hover:bg-ink-50"
        >
          + 연락처 추가 (전화·휴대폰·팩스·이메일)
        </button>
      )}
    </div>
  );
}

/** 용지 샘플 사진 — 사진을 넣은 용지에만 보입니다. */
function PaperSample({ paperId }: { paperId: CardPaper }) {
  const option = CARD_PAPER_OPTIONS.find((row) => row.id === paperId) ?? CARD_PAPER_OPTIONS[0];
  const photo = cardPaperPhotoUrl(option);
  if (!photo) return null;
  return (
    <span
      data-testid={`paper-sample-${paperId}`}
      className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-ink-100 bg-ink-50/70 text-[8px] font-semibold leading-tight text-ink-400"
    >
      <img src={photo} alt={`${option.name} 샘플`} className="h-full w-full object-cover" />
    </span>
  );
}

type CardTextField = Exclude<keyof CardInfo, 'proofSource' | 'extraContacts' | 'aiMode' | 'manualRequest' | 'make' | 'fileUse' | 'photoBase' | 'backDesign' | 'design'>;

const CARD_INFO_FIELDS: { key: CardTextField; label: string; placeholder: string; testId: string }[] = [
  { key: 'name', label: '성함', placeholder: CARD_DUMMY.name, testId: 'card-info-name' },
  { key: 'title', label: '직함', placeholder: CARD_DUMMY.title, testId: 'card-info-title' },
  { key: 'company', label: '회사 · 상호', placeholder: CARD_DUMMY.company, testId: 'card-info-company' },
  { key: 'industry', label: '업종', placeholder: CARD_DUMMY.industry, testId: 'card-info-industry' },
  { key: 'phone', label: '연락처', placeholder: CARD_DUMMY.phone, testId: 'card-info-phone' },
  { key: 'email', label: '이메일', placeholder: CARD_DUMMY.email, testId: 'card-info-email' },
];

/** 명함 옵션 — 이 화면에는 명함 값만 있습니다. */
export default function CardOptionsPanel({
  value,
  onChange,
  mobilePart,
  infoFor = 'design',
}: {
  value: CardOptions;
  /** 폰·태블릿에서 보여 줄 부분 — 종이·수량 / 명함에 넣을 내용 (PC는 모두) */
  mobilePart: 'spec' | 'info';
  /** 명함 글자 칸 — design 시안에 넣을 내용 / make 직접 꾸밀 명함에 채울 내용 / template 템플릿에 채울 내용(업종도) / edit 올린 파일에서 바꿀 정보만 / none 필요 없음(올린 파일 그대로) */
  infoFor?: 'design' | 'make' | 'template' | 'edit' | 'none';
  onChange: (patch: Partial<CardOptions>) => void;
}) {
  const printOptions: SegmentedOption<CardPrintMode>[] = CARD_PRINT_OPTIONS.map((option) => ({
    value: option.id,
    label: option.label,
    sub: `200매 ${won(cardUnitPrice(value.paper, option.id))}`,
  }));

  const presetMood = CARD_MOOD_OPTIONS.some((option) => option.label === value.info.mood) ? value.info.mood : '';
  const [customMood, setCustomMood] = useState(() => Boolean(value.info.mood.trim()) && !presetMood);
  const moodChoice = presetMood ? presetMood : customMood ? CARD_MOOD_CUSTOM : '';

  function patchCardInfo(patch: Partial<CardInfo>) {
    onChange({ info: { ...value.info, ...patch } });
  }

  return (
    <section className="card" aria-labelledby="card-options-title">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-4 max-lg:hidden sm:px-5 md:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-sun/20 text-ink-800">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <rect x="3" y="7" width="18" height="10" rx="1.5" />
              <path d="M6.5 13.5h5M6.5 10.5h7" />
            </svg>
          </span>
          <h3 id="card-options-title" className="text-[15px] font-bold tracking-tight text-ink-900">
            명함 옵션
          </h3>
        </div>
      </div>

      <div className={`space-y-5 px-4 py-5 sm:px-5 md:px-6 md:py-6 ${mobilePart === 'spec' ? '' : 'max-lg:hidden'}`}>
        {/* 규격 — 대표 2종 */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
            <span className="text-[13px] font-bold text-ink-800">명함 규격</span>
          </div>
          <div role="group" aria-label="명함 규격" className="grid grid-cols-2 gap-2">
            {CARD_SIZE_OPTIONS.map((option) => {
              const selected = option.id === value.size;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`card-size-${option.id}`}
                  onClick={() => onChange({ size: option.id as CardSize })}
                  className={`relative grid h-24 min-w-0 place-items-center rounded-xl border text-center transition ${
                    selected
                      ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                      : 'border-ink-100 bg-ink-50/60 hover:border-ink-200'
                  }`}
                >
                  {/* 실제 비율 그대로, 두 칸을 같은 배율(1mm = 1.36px)로 연하게 그린 명함 — 칸보다 늘 작습니다 */}
                  <span
                    aria-hidden="true"
                    data-testid={`card-shape-${option.id}`}
                    style={{ width: option.widthMm * 1.36, height: option.heightMm * 1.36 }}
                    className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[3px] border bg-white/60 ${
                      selected ? 'border-brand-200' : 'border-ink-200/70'
                    }`}
                  />
                  <span className="relative">
                    <span className={`block truncate text-[13px] font-bold ${selected ? 'text-brand-700' : 'text-ink-900'}`}>
                      {option.short}
                    </span>
                    <span className={`text-[10px] font-semibold ${selected ? 'text-brand-600' : 'text-ink-400'}`}>
                      {option.caption}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="h-px bg-ink-100" />

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
            <span className="text-[13px] font-bold text-ink-800">용지</span>
            <span className="flex items-center gap-2 text-[11px] text-ink-600">
              {CARD_SHEETS_PER_UNIT}매 가격
              <span className="rounded-full bg-sun/70 px-2 py-0.5 text-[10px] font-bold text-ink-900">{CARD_OPEN_BADGE}</span>
            </span>
          </div>
          <div className="grid gap-2" role="group" aria-label="명함 용지">
            {CARD_PAPER_OPTIONS.map((option) => {
              const selected = option.id === value.paper;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`card-paper-${option.id}`}
                  onClick={() => onChange({ paper: option.id })}
                  className={`flex min-w-0 items-center gap-3 rounded-xl border px-2.5 py-2.5 text-left transition ${
                    selected
                      ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                      : 'border-ink-100 bg-white hover:border-ink-200 hover:bg-ink-50/60'
                  }`}
                >
                  <PaperSample paperId={option.id} />
                  <span className="min-w-0 flex-1">
                    <span className={`block break-words text-[13px] font-bold ${selected ? 'text-brand-700' : 'text-ink-900'}`}>
                      {option.name}
                    </span>
                    <span className={`mt-0.5 block break-words text-[10px] leading-relaxed ${selected ? 'text-brand-600' : 'text-ink-500'}`}>
                      {option.gsm}g/㎡ · {option.texture}
                    </span>
                  </span>
                  <span className={`num shrink-0 text-right text-[12px] font-extrabold ${selected ? 'text-brand-700' : 'text-ink-900'}`}>
                    {won(cardUnitPrice(option.id, value.print))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-bold text-ink-800">인쇄 면</span>
          </div>
          <Segmented
            label="인쇄 면"
            testIdPrefix="card-print"
            columns="grid-cols-2"
            value={value.print}
            options={printOptions}
            onChange={(print) => onChange({ print })}
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-bold text-ink-800">수량</span>
          </div>
          <Stepper
            value={value.units}
            min={CARD_MIN_UNITS}
            max={CARD_MAX_UNITS}
            onChange={(units) => onChange({ units })}
            label="명함 수량"
            testId="card-units-input"
            unit="묶음"
          />
          <p className="mt-1.5 text-[10px] text-ink-400">
            1묶음 = 200매 · 지금은 <strong className="font-semibold text-ink-700">{value.units * CARD_SHEETS_PER_UNIT}매</strong>
          </p>
        </div>

      </div>

      <div className={`space-y-5 px-4 py-5 sm:px-5 md:px-6 md:py-6 lg:pt-0 ${mobilePart === 'info' ? '' : 'max-lg:hidden'}`}>
        {infoFor !== 'none' && (
        <>
        <div className="rounded-xl border border-ink-100 bg-ink-50/40 px-3 py-3" data-testid="card-info">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-[13px] font-bold text-ink-800">{infoFor === 'edit' ? '바꿀 정보' : '명함에 넣을 정보'}</span>
            {infoFor === 'edit' && <span className="text-[12px] text-ink-600">바꿀 것만 적어 주세요.</span>}
          </div>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {CARD_INFO_FIELDS.filter((field) => infoFor === 'design' || infoFor === 'template' || field.key !== 'industry').map((field) => (
              <div key={field.key}>
                <label htmlFor={`card-info-${field.key}`} className="mb-1 block text-[11px] font-semibold text-ink-700">
                  {field.label}
                </label>
                <input
                  id={`card-info-${field.key}`}
                  data-testid={field.testId}
                  type={field.key === 'email' ? 'email' : field.key === 'phone' ? 'tel' : 'text'}
                  value={value.info[field.key]}
                  onChange={(event) => patchCardInfo({ [field.key]: event.target.value } as Partial<CardInfo>)}
                  placeholder={field.placeholder}
                  className="field !py-2 !text-[12px]"
                />
              </div>
            ))}
            <div className="sm:col-span-2">
              <CardAddressField value={value.info.address} onChange={(address) => patchCardInfo({ address })} />
            </div>
          </div>

          <ExtraContactsEditor value={value.info.extraContacts ?? []} onChange={(extraContacts) => patchCardInfo({ extraContacts })} />

          <div className="mt-2.5">
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-ink-700">
              <input
                id="card-english-toggle"
                data-testid="card-english-toggle"
                type="checkbox"
                checked={value.english}
                onChange={(event) => onChange({ english: event.target.checked })}
                className="h-3.5 w-3.5 shrink-0 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
              />
              영문명 입력
            </label>
            {value.english && (
              <div className="mt-1.5">
                <label htmlFor="card-info-english" className="mb-1 block text-[11px] font-semibold text-ink-700">
                  영문명 · 영문 직함
                </label>
                <input
                  id="card-info-english"
                  data-testid="card-info-english"
                  type="text"
                  value={value.info.englishName}
                  onChange={(event) => patchCardInfo({ englishName: event.target.value })}
                  placeholder="예) Gil-dong Hong / CEO"
                  className="field !py-2 !text-[12px]"
                />
              </div>
            )}
          </div>

          {infoFor === 'design' && (
          <>
          <div className="mt-2.5">
            <label htmlFor="card-info-brand" className="mb-1 block text-[11px] font-semibold text-ink-700">
              회사 · 브랜드 대략적인 설명
            </label>
            <textarea
              id="card-info-brand"
              data-testid="card-info-brand-description"
              rows={2}
              value={value.info.brandDescription}
              onChange={(event) => patchCardInfo({ brandDescription: event.target.value })}
              placeholder={`예) ${CARD_DUMMY.brandDescription}`}
              className="field resize-none !py-2 !text-[12px]"
            />
          </div>

          <div className="mt-2.5">
            <label htmlFor="card-info-mood-select" className="mb-1 block text-[11px] font-semibold text-ink-700">
              원하는 명함 분위기
            </label>
            <select
              id="card-info-mood-select"
              data-testid="card-info-mood"
              value={moodChoice}
              onChange={(event) => {
                const choice = event.target.value;
                if (choice === CARD_MOOD_CUSTOM) {
                  setCustomMood(true);
                  patchCardInfo({ mood: '' });
                  return;
                }
                setCustomMood(false);
                patchCardInfo({ mood: choice });
              }}
              className="field !py-2 !text-[12px]"
            >
              <option value="">분위기를 골라 주세요</option>
              {CARD_MOOD_OPTIONS.map((option) => (
                <option key={option.id} value={option.label}>
                  {option.label}
                </option>
              ))}
              <option value={CARD_MOOD_CUSTOM}>{CARD_MOOD_CUSTOM}</option>
            </select>
            {moodChoice && moodChoice !== CARD_MOOD_CUSTOM && (
              <p className="mt-1 text-[10px] text-ink-400">
                {CARD_MOOD_OPTIONS.find((option) => option.label === moodChoice)?.hint}
              </p>
            )}
            {moodChoice === CARD_MOOD_CUSTOM && (
              <input
                id="card-info-mood-custom"
                data-testid="card-info-mood-custom"
                type="text"
                value={value.info.mood}
                onChange={(event) => patchCardInfo({ mood: event.target.value })}
                placeholder="원하는 분위기를 직접 적어 주세요 (예: 한지 느낌의 은은한 베이지)"
                className="field mt-1.5 !py-2 !text-[12px]"
              />
            )}
          </div>
          </>
          )}
          <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
            비워 두셔도 됩니다. 예시 문구(홍길동 · 010-0000-0000 · hong@example.com)는 입력 예시일 뿐 저장되지 않습니다.
          </p>
        </div>

        {infoFor !== 'make' && infoFor !== 'template' && (
        <div>
          <label htmlFor="card-text" className="mb-1.5 block text-[13px] font-bold text-ink-800">
            추가 문구 · 요청 <span className="text-[10px] font-medium text-ink-400">(선택)</span>
          </label>
          <textarea
            id="card-text"
            data-testid="card-text"
            rows={3}
            value={value.text}
            onChange={(event) => onChange({ text: event.target.value })}
            placeholder={'예) 앞면은 이름·연락처, 뒷면은 계좌와 영업시간을 넣고 싶어요.'}
            className="field resize-none text-[13px]"
          />
        </div>
        )}
        </>
        )}

        <div className="space-y-2 rounded-xl border border-sun/60 bg-sun/10 px-3 py-3 max-lg:hidden text-[11px] leading-relaxed text-ink-700">
          <p className="font-bold text-ink-900">🕒 명함은 {CARD_PROOF.leadLabel}입니다.</p>
          <p>
            주문 접수 → <strong className="font-semibold">시안 확인 요청</strong> → 고객{' '}
            <strong className="font-semibold">[시안 확정(OK)]</strong> 후 인쇄·재단이 시작됩니다. 시안 확인 전에는 인쇄가 진행되지 않습니다.
          </p>
          <p className="font-semibold text-amber-800">※ {AI_CREDIT_NOTICE}</p>
        </div>

        <div className="grid gap-2 text-[11px] leading-relaxed text-ink-600 max-lg:hidden sm:grid-cols-2">
          <p className="rounded-lg bg-ink-50/80 px-3 py-2">
            <strong className="font-semibold text-ink-800">택배 배송 {won(CARD_SHIPPING_FEE)}</strong> · 방문 수령 없이
            배송비만 받습니다 (포장재비 없음)
          </p>
          <p className="rounded-lg bg-mint/5 px-3 py-2">
            <strong className="font-semibold text-mint">시안 확인</strong> · {CARD_PROOF.leadLabel} · 시안 총{' '}
            {AI_PROOF.credits}번
          </p>
        </div>
      </div>
    </section>
  );
}
