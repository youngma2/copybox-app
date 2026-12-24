import { useState } from 'react';
import { FAQ_ITEMS, STORE } from '../config/store';
import { isKakaoOpen } from '../lib/kakao';

export default function FaqSection() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const [kakaoClosed, setKakaoClosed] = useState(false);

  // 화면을 띄워 둔 사이 시간이 지날 수 있어, 누르는 순간의 한국 시간으로 정합니다.
  function openKakao() {
    const open = isKakaoOpen();
    setKakaoClosed(!open);
    if (open) window.open(STORE.kakaoUrl, '_blank', 'noopener,noreferrer');
  }

  return (
    <section id="faq" className="container-page py-14 sm:py-20">
      <div className="min-w-0">
        <p className="text-xs font-bold tracking-[0.18em] text-brand-600">FAQ</p>
        <h2 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-900 sm:text-[32px]">자주 묻는 질문</h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-600">
          제작 기간·파일 형식·택배비·개인정보 처리까지 한 번에 확인하세요.
        </p>
      </div>

      <div className="mt-6 max-w-3xl">
        <div className="card divide-y divide-ink-100 overflow-hidden" data-testid="faq-list">
          {FAQ_ITEMS.map((item) => {
            const open = openId === item.id;
            return (
              <div key={item.id} className="min-w-0">
                <button
                  type="button"
                  data-testid={`faq-toggle-${item.id}`}
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : item.id)}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-ink-50/60 sm:px-5"
                >
                  <span className="min-w-0 break-words text-[13px] font-bold text-ink-900">Q. {item.question}</span>
                  <span className={`mt-0.5 shrink-0 text-[12px] font-bold text-brand-600 transition ${open ? 'rotate-45' : ''}`} aria-hidden="true">
                    +
                  </span>
                </button>
                {open && (
                  <p data-testid={`faq-answer-${item.id}`} className="break-words px-4 pb-4 text-[12px] leading-relaxed text-ink-600 sm:px-5">
                    {item.answer}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {STORE.kakaoHours && (
          <div className="mt-3 text-[11px] leading-relaxed text-ink-400">
            <button type="button" data-testid="faq-kakao" onClick={openKakao} className="py-1 underline underline-offset-4">
              급하신가요? 카카오톡으로 문의
            </button>
            {kakaoClosed && (
              <p data-testid="faq-kakao-closed" role="status" className="mt-1 text-ink-600">
                지금은 카톡 문의를 받는 시간이 아니에요. 내 주문 이력의 [이 주문 문의하기]에 남겨 주시면 순서대로 답글을 드려요.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
