import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { won } from '../../lib/format';
import { hashParam, hashPath, withParam } from '../../lib/hash';
import { navigate, useHash } from '../../lib/nav';
import { IconArrowRight } from '../../components/Icons';

export interface OrderStep {
  /** 위쪽 단계 표시에 쓰는 짧은 이름 */
  short: string;
  title: string;
}

/**
 * 폰·태블릿 화면의 단계별 주문 — 한 번에 한 단계만 보여 줍니다(PC는 전체를 한 화면에).
 *
 * 단계는 주소(#/a4?step=2)에 남겨서 휴대폰 뒤로가기로 앞 단계로 돌아갑니다.
 * 입력값·파일이 사라지지 않도록 다른 단계는 지우지 않고 숨기기만 합니다.
 */
export function useOrderSteps(route: string, count: number, done: boolean) {
  const hash = useHash();
  const here = hashPath(hash) === hashPath(route);
  const asked = Number(hashParam('step', hash) ?? 1);
  // 가격표·안내를 보는 동안에는 주소에 단계가 없으므로 마지막 단계를 기억합니다.
  const last = useRef(1);
  const step = here ? (Number.isInteger(asked) ? Math.min(count, Math.max(1, asked)) : 1) : last.current;

  useEffect(() => {
    if (last.current === step) return;
    last.current = step;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step]);

  const go = useCallback(
    (next: number) => navigate(next <= 1 ? route : withParam(route, 'step', String(next))),
    [route],
  );

  /** 주문이 끝나면 단계와 상관없이 주문 확인서(마지막 단계)만 보여 줍니다. */
  const current = done ? count : step;
  const only = (...steps: number[]) => (steps.includes(current) ? '' : 'max-lg:hidden');

  return { current, go, only };
}

/** 파란 머리의 단계 표시와 제목 — 눌러서 그 단계로 바로 갈 수 있습니다. children 은 제목 아래의 그림·단가. */
export function OrderStepHeader({
  steps,
  current,
  onGo,
  children,
}: {
  steps: OrderStep[];
  current: number;
  onGo: (step: number) => void;
  children?: ReactNode;
}) {
  return (
    <div className="bg-brand-600 pt-1 text-white lg:hidden" data-testid="order-steps">
      <div className="container-page">
        <ol className="flex gap-0.5" aria-label="주문 단계">
          {steps.map((step, index) => {
            const no = index + 1;
            const active = no === current;
            return (
              <li key={step.short}>
                <button
                  type="button"
                  data-testid={`order-step-${no}`}
                  aria-current={active ? 'step' : undefined}
                  aria-label={`${no}단계 ${step.short}`}
                  onClick={() => onGo(no)}
                  className="grid h-11 min-w-[36px] place-items-center"
                >
                  <span
                    className={`num flex h-7 min-w-[28px] items-center justify-center rounded-full text-[14px] font-bold ${
                      active ? 'bg-sun px-3 text-ink-900' : 'bg-brand-deep text-white'
                    }`}
                  >
                    {active ? `${no} ${step.short}` : no}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <h2 className="mt-1 break-keep text-[26px] font-extrabold leading-tight tracking-[-0.035em]">{steps[current - 1].title}</h2>
        {children && <div className="pt-5">{children}</div>}
      </div>
      <div className="sheet-top mt-6" />
    </div>
  );
}

/** 아래 메뉴 바로 위 — 지금 금액과 [이전]·[다음] */
export function OrderStepBar({
  steps,
  current,
  title,
  total,
  onGo,
}: {
  steps: OrderStep[];
  current: number;
  title: string;
  total: number;
  onGo: (step: number) => void;
}) {
  const last = steps.length;
  if (current >= last) return null;
  return (
    <div
      data-testid="order-step-bar"
      className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 bg-ink-900 px-4 py-2.5 text-white shadow-lift lg:hidden"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[12px] font-medium text-brand-200">{title}</p>
          <p className="num text-[23px] font-black leading-tight tracking-tight text-white" data-testid="step-total">
            {won(total)}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {current > 1 && (
            <button
              type="button"
              data-testid="step-prev"
              onClick={() => onGo(current - 1)}
              className="px-3 py-3 text-[15px] font-semibold text-white"
            >
              이전
            </button>
          )}
          <button
            type="button"
            data-testid="step-next"
            onClick={() => onGo(current + 1)}
            className="btn-sun !px-6 !py-3.5 !text-[16px]"
          >
            {current === last - 1 ? '주문하기' : '다음'}
            <IconArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
