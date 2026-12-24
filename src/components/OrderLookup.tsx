import { useId, useState, type FormEvent } from 'react';
import { MAIL_ON } from '../config/privacy';
import { STORE } from '../config/store';
import { formatPhone, isValidEmail, isValidPhone, orderNumberInput } from '../lib/order';
import { store, storeMode } from '../lib/storage';

interface OrderLookupProps {
  /** 예전 알림 링크로 들어왔을 때 미리 채울 주문번호 */
  orderNumber?: string | null;
  /** 링크를 열지 못했을 때처럼 먼저 보여 줄 안내 */
  notice?: string | null;
  onLookup: (orderNumber: string, phone: string) => Promise<void>;
}

/** 비회원 주문 조회 — 주문번호 + 연락처. 번호를 잊었으면 주문 때 적은 메일로 다시 보냅니다. */
export default function OrderLookup({ orderNumber, notice, onLookup }: OrderLookupProps) {
  const [number, setNumber] = useState(orderNumber ?? '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  async function run(event: FormEvent, invalid: string | null, action: () => Promise<void>) {
    event.preventDefault();
    setError(invalid);
    if (invalid || busy) return;
    setBusy(true);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '잠시 후 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const lookup = (event: FormEvent) =>
    run(
      event,
      !number.trim() ? '주문번호를 적어 주세요.' : !isValidPhone(phone) ? '주문할 때 적은 연락처를 적어 주세요.' : null,
      () => onLookup(orderNumberInput(number), phone),
    );

  const resend = (event: FormEvent) =>
    run(event, isValidEmail(email) ? null : '메일 주소를 정확히 적어 주세요.', async () => {
      await store.requestOrderNumbers(email);
      setSent(true);
    });

  const canMail = storeMode === 'demo' || MAIL_ON;

  return (
    <div className="mx-auto w-full max-w-sm text-left" data-testid="order-lookup">
      {notice && (
        <p role="status" data-testid="order-lookup-notice" className="mb-4 rounded-xl bg-amber-50 px-3 py-2.5 text-[13px] leading-relaxed text-amber-900">
          {notice}
        </p>
      )}
      <form onSubmit={(event) => void lookup(event)} noValidate>
        <label htmlFor={`${id}-no`} className="block text-[13px] font-semibold text-ink-800">
          주문번호
        </label>
        <input
          id={`${id}-no`}
          type="text"
          data-testid="lookup-order-number"
          value={number}
          onChange={(event) => setNumber(event.target.value)}
          placeholder="CB-261225-123456"
          autoComplete="off"
          autoCapitalize="characters"
          className="field num mt-1"
        />
        <label htmlFor={`${id}-phone`} className="mt-3 block text-[13px] font-semibold text-ink-800">
          주문할 때 적은 연락처
        </label>
        <input
          id={`${id}-phone`}
          type="tel"
          inputMode="numeric"
          data-testid="lookup-phone"
          value={phone}
          onChange={(event) => setPhone(formatPhone(event.target.value))}
          placeholder="010-0000-0000"
          autoComplete="tel"
          className="field num mt-1"
        />
        <button type="submit" data-testid="lookup-submit" disabled={busy} className="btn-primary mt-4 w-full !py-3 disabled:opacity-60">
          {busy && !forgot ? '찾는 중…' : '주문 조회'}
        </button>
      </form>

      {!forgot && error && <LookupError message={error} />}

      <button
        type="button"
        data-testid="lookup-forgot"
        aria-expanded={forgot}
        onClick={() => {
          setForgot((current) => !current);
          setError(null);
          setSent(false);
        }}
        className="mt-3 w-full py-2 text-center text-[13px] font-semibold text-brand-700 underline underline-offset-4"
      >
        주문번호를 잊으셨나요?
      </button>

      {forgot &&
        (!canMail ? (
          <p className="mt-1 break-words text-[13px] leading-relaxed text-ink-600">
            {STORE.email}으로 성함과 연락처를 보내 주시면 찾아 드려요.
          </p>
        ) : sent ? (
          <p role="status" data-testid="lookup-sent" className="mt-1 rounded-xl bg-brand-50 px-3 py-2.5 text-[13px] leading-relaxed text-brand-800">
            {storeMode === 'demo'
              ? '시험 운영 중이라 메일은 실제로 나가지 않아요. 문을 열면 이 메일로 된 주문번호를 보내 드려요.'
              : '이 메일로 된 주문이 있으면 몇 분 안에 주문번호를 보내 드려요. 안 오면 스팸함을 보시고, 주문할 때 적은 메일이 맞는지 확인해 주세요.'}
          </p>
        ) : (
          <form onSubmit={(event) => void resend(event)} noValidate className="mt-1">
            <label htmlFor={`${id}-email`} className="block text-[13px] font-semibold text-ink-800">
              주문할 때 적은 메일
            </label>
            <input
              id={`${id}-email`}
              type="email"
              data-testid="lookup-email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              autoComplete="email"
              className="field mt-1"
            />
            <button type="submit" data-testid="lookup-email-submit" disabled={busy} className="btn-ghost mt-2 w-full !py-3 disabled:opacity-60">
              {busy ? '보내는 중…' : '메일로 주문번호 받기'}
            </button>
          </form>
        ))}
      {forgot && error && <LookupError message={error} />}
    </div>
  );
}

function LookupError({ message }: { message: string }) {
  return (
    <p role="alert" data-testid="lookup-error" className="mt-3 rounded-xl bg-rose-50 px-3 py-2.5 text-[13px] leading-relaxed text-rose-700">
      {message}
    </p>
  );
}
