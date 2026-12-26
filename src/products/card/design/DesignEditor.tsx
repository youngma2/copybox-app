import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CardSize } from '../../../config/business-card';
import { HISTORY_MAX, ITEM_MAX, LICENSE_GONE, SAFE_MM } from '../../../config/card-design';
import { won } from '../../../lib/format';
import { hashParam } from '../../../lib/hash';
import { findProblems, isMovable, type CardDesign, type CardLogo, type FieldText, type MovableItem, type Problem, type SideKey, type TextItem } from '../../../lib/card-design';
import { licenseMissing } from '../../../lib/card-license';
import { IconClose } from '../../../components/Icons';
import { QrReceiveButton } from '../../../components/QrReceive';
import { CardFace, frameOf, measureItem, useGlyphs } from './CardFace';
import { ColorPanel, FontPanel, PalettePanel, PlacePanel, SizePanel, TemplatePanel, TextPanel, type Edit } from './panels';
import { ToolButton } from './parts';
import { addLogo } from './useCardDesign';
import { moveBy, patchItem, useGesture, viewBoxOf, wholeView, type View } from './useGesture';

type ItemTab = 'text' | 'font' | 'size' | 'color' | 'place';
type CardTab = 'template' | 'palette' | 'add';

const ITEM_TABS: { id: ItemTab; label: string }[] = [
  { id: 'text', label: '글자' },
  { id: 'font', label: '글꼴' },
  { id: 'size', label: '크기' },
  { id: 'color', label: '색' },
  { id: 'place', label: '자리' },
];
const CARD_TABS: { id: CardTab; label: string }[] = [
  { id: 'template', label: '틀' },
  { id: 'palette', label: '전체 색' },
  { id: 'add', label: '글자·로고 넣기' },
];

const SIDE_LABEL: Record<SideKey, string> = { front: '앞면', back: '뒷면' };

/** 명함 그림을 뺀 나머지(위 막대·아래 칸) 높이 — 선 굵기 어림에만 씁니다 */
const CHROME_PX = 370;

/** 폰 자판이 올라오면 보이는 만큼만 씁니다 */
function useVisibleHeight() {
  const [area, setArea] = useState(() => ({ top: window.visualViewport?.offsetTop ?? 0, height: window.visualViewport?.height ?? window.innerHeight }));
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setArea({ top: viewport.offsetTop, height: viewport.height });
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  return area;
}

/** 명함 꾸미기 — 글자·로고를 손가락으로 옮기고 크기·글꼴·색을 바꿉니다. 고치는 대로 저장됩니다. */
export default function DesignEditor({
  design,
  double,
  backPrice,
  fields,
  size,
  logo,
  onChange,
  onDouble,
  onPickLogo,
  onMakeLogo,
  onClose,
  onDone,
}: {
  design: CardDesign;
  /** 양면 인쇄를 골랐는지 */
  double: boolean;
  /** 양면으로 바꿀 때 더하는 금액 */
  backPrice: number;
  fields: FieldText[];
  size: CardSize;
  logo: CardLogo | null;
  onChange: (next: CardDesign) => void;
  onDouble: () => void;
  /** 넣은 뒤 알려 줄 말이 있으면 돌려줍니다 */
  onPickLogo: (file: File) => Promise<string | null>;
  onMakeLogo: () => void;
  onClose: () => void;
  onDone: () => void;
}) {
  // 끄는 동안의 모습은 여기에만 두고, 손을 떼면 주문서에 넘깁니다.
  const [work, setWork] = useState(design);
  const latest = useRef(design);
  const sent = useRef(design);
  const past = useRef<CardDesign[]>([]);
  const future = useRef<CardDesign[]>([]);
  const lastKey = useRef<{ key: string; at: number } | null>(null);

  const [side, setSide] = useState<SideKey>('front');
  const [seenBack, setSeenBack] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [itemTab, setItemTab] = useState<ItemTab>('text');
  const [cardTab, setCardTab] = useState<CardTab>('template');
  const [view, setView] = useState<View>(() => wholeView(design));
  const [note, setNote] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<Problem[] | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const area = useVisibleHeight();

  const show = useCallback((next: CardDesign) => {
    latest.current = next;
    setWork(next);
  }, []);

  const send = useCallback(() => {
    if (latest.current === sent.current) return;
    sent.current = latest.current;
    onChange(latest.current);
  }, [onChange]);

  const remember = useCallback((before: CardDesign, key = '') => {
    const now = Date.now();
    const same = key && lastKey.current?.key === key && now - lastKey.current.at < 1200;
    lastKey.current = key ? { key, at: now } : null;
    if (same) return;
    past.current = [...past.current.slice(1 - HISTORY_MAX), before];
    future.current = [];
  }, []);

  const commit = useCallback(
    (next: CardDesign, key = '') => {
      remember(latest.current, key);
      show(next);
      send();
      setNote(null);
    },
    [remember, show, send],
  );

  const travel = useCallback(
    (from: typeof past, to: typeof past) => {
      const next = from.current[from.current.length - 1];
      if (!next) return;
      from.current = from.current.slice(0, -1);
      to.current = [...to.current, latest.current];
      lastKey.current = null;
      show(next);
      send();
      setNote(null);
    },
    [show, send],
  );
  const undo = useCallback(() => travel(past, future), [travel]);
  const redo = useCallback(() => travel(future, past), [travel]);

  // 로고를 새로 넣는 것처럼 밖에서 바뀐 것
  useEffect(() => {
    if (design === sent.current) return;
    remember(latest.current);
    sent.current = design;
    show(design);
  }, [design, remember, show]);

  // 가로·세로가 바뀌면 전체가 보이게
  useEffect(() => {
    setView({ zoom: 1, cx: work.widthMm / 2, cy: work.heightMm / 2 });
  }, [work.widthMm, work.heightMm, side]);

  const items = work[side].items.filter(isMovable);
  const item = items.find((row) => row.id === selected) ?? null;
  const { ready, failed, retry } = useGlyphs(double ? [...work.front.items, ...work.back.items] : work[side].items);
  const frame = item && frameOf(item, logo);
  const sides: SideKey[] = double ? ['front', 'back'] : ['front'];
  const problems = ready ? findProblems(work, sides, (row) => measureItem(row, logo), logo) : [];
  const here = problems.filter((row) => row.side === side);
  const mine = here.find((row) => row.itemId !== null && row.itemId === selected);

  const gesture = useGesture({ svg, design: work, side, logo, selected, view, setView, select: setSelected, begin: remember, change: show });
  const wasDragging = useRef(false);
  useLayoutEffect(() => {
    if (wasDragging.current && !gesture.dragging) send();
    wasDragging.current = gesture.dragging;
  }, [gesture.dragging, send]);

  const edit: Edit = (change, key) => {
    if (item) commit(patchItem(latest.current, side, item.id, change), key && `${side}/${item.id}/${key}`);
  };

  const remove = useCallback(() => {
    if (!selected) return;
    const now = latest.current;
    commit({ ...now, edited: true, [side]: { ...now[side], items: now[side].items.filter((row) => row.id !== selected && row.id !== `plate-${selected}`) } });
    setSelected(null);
  }, [selected, side, commit]);

  function add(next: MovableItem) {
    const now = latest.current;
    if (now[side].items.length >= ITEM_MAX) return setNote('더 넣을 수 없어요. 안 쓰는 글자를 빼 주세요.');
    commit({ ...now, edited: true, [side]: { ...now[side], items: [...now[side].items, next] } });
    setSelected(next.id);
    setItemTab(next.kind === 'logo' ? 'size' : 'text');
  }

  function addText(row?: FieldText) {
    const fresh: TextItem = {
      kind: 'text',
      id: row?.key ?? `new-${Date.now().toString(36)}`,
      field: row?.key,
      sample: row ? undefined : true,
      text: row?.text ?? '새 글자',
      font: 'gothic',
      bold: false,
      sizePt: 8,
      spacing: 0,
      color: 'text',
      align: 'center',
      x: work.widthMm / 2,
      y: work.heightMm / 2 + 1,
    };
    add(fresh);
  }

  const goSide = (next: SideKey) => {
    setSide(next);
    setSelected(null);
    if (next === 'back') setSeenBack(true);
  };

  function finish() {
    if (failed || !ready) {
      retry();
      return setNote(failed ? '글꼴을 받지 못했어요. 인터넷 연결을 확인해 주세요.' : '글꼴을 받는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    }
    const block = problems.find((row) => row.block);
    if (block) {
      setSide(block.side);
      setSelected(block.itemId);
      setItemTab('text');
      return setNote(block.message);
    }
    if (licenseMissing(work, fields, sides)) {
      if (!double) setSide('front');
      setSelected(null);
      setCardTab('add');
      return setNote(LICENSE_GONE);
    }
    if (double && !seenBack) {
      goSide('back');
      return setNote('뒷면이에요. 확인하고 [다 했어요]를 한 번 더 눌러 주세요.');
    }
    if (problems.length > 0) return setWarnings(problems);
    onDone();
  }

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // 위에 로고 만들기 창이 떠 있으면 그 창의 키입니다.
      if (hashParam('logo')) return;
      const typing = (event.target as Element | null)?.closest?.('input, textarea');
      if (event.key === 'Escape') return selected ? setSelected(null) : onClose();
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        return event.shiftKey ? redo() : undo();
      }
      if (!selected) return;
      if (event.key === 'Delete' || event.key === 'Backspace') return remove();
      const step = event.shiftKey ? 2 : 0.2;
      const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (!move) return;
      event.preventDefault();
      commit(patchItem(latest.current, side, selected, (row) => moveBy(row, move[0], move[1])), `${side}/${selected}/nudge`);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected, side, undo, redo, remove, commit, onClose]);

  const itemTabs = item?.kind === 'logo' ? ITEM_TABS.filter((row) => row.id === 'size' || row.id === 'place') : ITEM_TABS;
  const tab = itemTabs.some((row) => row.id === itemTab) ? itemTab : 'size';
  const used = new Set(items.map((row) => (row.kind === 'text' ? row.field : 'logo')));
  const unused = fields.filter((row) => !used.has(row.key));
  // 받침이 밑선 아래로 내려오는 만큼 상자를 조금 더 내려 그립니다.
  const bottom = (frame?.b ?? 0) + 0.6 + (item?.kind === 'text' ? item.sizePt * 0.035 : 0);
  // 확대해도 선과 손잡이 굵기는 그대로 보이게
  const unit = Math.max((work.widthMm + 10) / window.innerWidth, (work.heightMm + 10) / Math.max(120, area.height - CHROME_PX)) / view.zoom;

  return createPortal(
    <div
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="명함 꾸미기"
      data-testid="design-editor"
      style={{ top: area.top, height: area.height }}
      className="fixed inset-x-0 z-50 flex flex-col bg-ink-100 outline-none"
    >
      <header className="flex items-center gap-1 border-b border-ink-200 bg-white px-1.5 py-1.5">
        <button type="button" onClick={onClose} aria-label="닫기" data-testid="design-close" className="grid h-11 w-11 place-items-center rounded-full text-ink-700">
          <IconClose className="h-5 w-5" />
        </button>
        <button type="button" onClick={undo} disabled={past.current.length === 0} data-testid="design-undo" className="h-11 rounded-xl px-2.5 text-[14px] font-bold text-ink-800 disabled:opacity-35">
          되돌리기
        </button>
        <button type="button" onClick={redo} disabled={future.current.length === 0} data-testid="design-redo" className="h-11 rounded-xl px-2.5 text-[14px] font-bold text-ink-800 disabled:opacity-35">
          다시
        </button>
        <button type="button" onClick={finish} data-testid="design-done" className="btn-primary ml-auto h-11 !px-4 !py-0 !text-[15px]">
          다 했어요
        </button>
      </header>

      <div className="flex items-center gap-1.5 px-3 pt-2">
        {(['front', 'back'] as SideKey[]).map((key) => (
          <ToolButton key={key} testId={`design-side-${key}`} active={side === key} onClick={() => goSide(key)}>
            {SIDE_LABEL[key]}
          </ToolButton>
        ))}
        <span className="flex-1" />
        <ToolButton testId="design-zoom-out" label="작게 보기" disabled={view.zoom <= 1} onClick={() => gesture.zoomTo(view.zoom / 1.5 < 1.05 ? 1 : view.zoom / 1.5)}>
          −
        </ToolButton>
        <ToolButton testId="design-zoom-in" label="크게 보기" disabled={view.zoom >= 5} onClick={() => gesture.zoomTo(view.zoom * 1.5)}>
          크게 보기
        </ToolButton>
      </div>

      <div className="relative min-h-0 flex-1">
        <svg
          ref={svg}
          data-testid="design-canvas"
          data-ready={ready}
          viewBox={viewBoxOf(work, view)}
          className="absolute inset-0 h-full w-full touch-none select-none"
          {...gesture.handlers}
        >
          <CardFace design={work} side={side} logo={logo} bleed={1} />
          <g fill="none" strokeWidth={unit} pointerEvents="none">
            <rect x={0} y={0} width={work.widthMm} height={work.heightMm} stroke="#E11D48" />
            <rect
              x={SAFE_MM}
              y={SAFE_MM}
              width={work.widthMm - SAFE_MM * 2}
              height={work.heightMm - SAFE_MM * 2}
              stroke="#7A8397"
              strokeDasharray={`${unit * 4} ${unit * 4}`}
            />
            {here.map((row) => {
              const bad = items.find((one) => one.id === row.itemId);
              const box = bad && frameOf(bad, logo);
              return box && <rect key={`${row.itemId}${row.message}`} x={box.l - 0.6} y={box.t - 0.6} width={box.r - box.l + 1.2} height={box.b - box.t + 1.2} stroke="#E11D48" strokeWidth={unit * 1.5} strokeDasharray={`${unit * 3} ${unit * 2}`} />;
            })}
            {gesture.lines.map((line) =>
              line.axis === 'x' ? (
                <line key="x" data-testid="design-snap-x" x1={line.at} x2={line.at} y1={-5} y2={work.heightMm + 5} stroke="#EC4899" strokeWidth={unit * 1.5} />
              ) : (
                <line key="y" data-testid="design-snap-y" y1={line.at} y2={line.at} x1={-5} x2={work.widthMm + 5} stroke="#EC4899" strokeWidth={unit * 1.5} />
              ),
            )}
          </g>
          {frame && (
            <g data-testid="design-selection">
              <rect x={frame.l - 0.6} y={frame.t - 0.6} width={frame.r - frame.l + 1.2} height={bottom - frame.t + 0.6} fill="none" stroke="#2E64F0" strokeWidth={unit * 2} pointerEvents="none" />
              <circle data-grip data-testid="design-grip" cx={frame.r + 0.6} cy={bottom} r={unit * 8} fill="#FFFFFF" stroke="#2E64F0" strokeWidth={unit * 2.5} />
            </g>
          )}
        </svg>
        {!ready && !failed && (
          <p role="status" className="pointer-events-none absolute inset-x-0 top-2 text-center text-[13px] font-semibold text-ink-600">
            글꼴을 받는 중이에요…
          </p>
        )}
        {failed && (
          <div role="alert" className="absolute inset-x-3 top-2 flex items-center justify-between gap-2 rounded-xl bg-white p-2 pl-3 text-[13px] font-semibold text-rose-700 shadow-card">
            글꼴을 받지 못했어요.
            <ToolButton onClick={retry} testId="design-font-retry">
              다시 받기
            </ToolButton>
          </div>
        )}
      </div>

      {(note ?? mine?.message) ? (
        <p role="status" data-testid="design-note" className="px-4 pb-1.5 text-center text-[13px] font-bold text-rose-700">
          {note ?? mine?.message}
        </p>
      ) : (
        <p className="px-4 pb-1.5 text-center text-[13px] text-ink-600">
          {item ? '끌어서 옮기고, 동그라미를 끌면 크기가 바뀌어요.' : '빨간 선에서 잘려요. 글자는 점선 안에 두세요.'}
        </p>
      )}

      <section className="border-t border-ink-200 bg-white pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-[640px]">
          <div className="flex items-center gap-0.5 border-b border-ink-100 px-1.5" role="tablist">
            {(item ? itemTabs : CARD_TABS).map((row) => {
              const on = item ? row.id === tab : row.id === cardTab;
              return (
                <button
                  key={row.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  data-testid={`design-tab-${row.id}`}
                  onClick={() => (item ? setItemTab(row.id as ItemTab) : setCardTab(row.id as CardTab))}
                  className={`h-11 border-b-2 px-3 text-[14px] font-bold ${on ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-600'}`}
                >
                  {row.label}
                </button>
              );
            })}
            {item && (
              <button type="button" onClick={remove} data-testid="design-remove" className="ml-auto h-11 px-3 text-[14px] font-bold text-rose-600">
                빼기
              </button>
            )}
          </div>
          <div className="h-[168px] overflow-y-auto overscroll-contain px-3 py-3" data-testid="design-panel">
            {item ? (
              <>
                {tab === 'text' && item.kind === 'text' && <TextPanel key={item.id} item={item} edit={edit} />}
                {tab === 'font' && item.kind === 'text' && <FontPanel item={item} edit={edit} />}
                {tab === 'size' && <SizePanel item={item} frame={frame} edit={edit} />}
                {tab === 'color' && item.kind === 'text' && <ColorPanel item={item} design={work} side={side} edit={edit} />}
                {tab === 'place' && <PlacePanel frame={frame} design={work} edit={edit} />}
              </>
            ) : side === 'back' && !double ? (
              <div className="text-center">
                <p className="text-[14px] font-bold text-ink-900">지금은 앞면만 인쇄해요.</p>
                <button type="button" data-testid="design-double" onClick={onDouble} className="btn-ghost mt-3 w-full !py-3">
                  양면으로 바꾸기 (200매에 +{won(backPrice)})
                </button>
              </div>
            ) : (
              <>
                {cardTab === 'template' && <TemplatePanel design={work} side={side} fields={fields} size={size} logo={logo} onPick={commit} />}
                {cardTab === 'palette' && <PalettePanel design={work} side={side} onPick={(next, key) => commit(next, `card/${side}/${key}`)} />}
                {cardTab === 'add' && (
                  <div className="flex flex-wrap gap-2">
                    <ToolButton testId="design-add-text" onClick={() => addText()}>
                      + 새 글자
                    </ToolButton>
                    {unused.map((row) => (
                      <ToolButton key={row.key} testId={`design-add-${row.key}`} onClick={() => addText(row)}>
                        + {row.label}
                      </ToolButton>
                    ))}
                    {logo && !used.has('logo') && (
                      <ToolButton
                        testId="design-add-logo"
                        onClick={() => {
                          commit({ ...addLogo(latest.current, side), edited: true });
                          setSelected('logo');
                        }}
                      >
                        + 로고
                      </ToolButton>
                    )}
                    <ToolButton testId="design-pick-logo" onClick={() => logoInput.current?.click()}>
                      {logo ? '로고 바꾸기' : '+ 로고 사진'}
                    </ToolButton>
                    <input
                      ref={logoInput}
                      type="file"
                      accept="image/*"
                      aria-label="로고 사진"
                      data-testid="design-logo-file"
                      className="sr-only"
                      tabIndex={-1}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file) onPickLogo(file).then((message) => message && setNote(message)).catch((error: unknown) => setNote(error instanceof Error ? error.message : '로고를 열지 못했어요. 다른 파일을 골라 주세요.'));
                      }}
                    />
                    <QrReceiveButton
                      kind="logo"
                      testId="design-qr-logo"
                      label={logo ? 'QR로 로고 바꾸기' : 'QR로 로고 받기'}
                      onFile={async (file) => setNote(await onPickLogo(file))}
                      className="min-h-11 rounded-xl border border-ink-200 bg-white px-3.5 text-[14px] font-bold text-ink-800"
                    />
                    <ToolButton testId="design-make-logo" onClick={onMakeLogo}>
                      로고 만들기
                    </ToolButton>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {warnings && (
        <div className="absolute inset-0 grid place-items-end bg-ink-900/50 sm:place-items-center" role="alertdialog" aria-labelledby="design-warning-title" data-testid="design-warnings">
          <div className="w-full max-w-[480px] rounded-t-3xl bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5 sm:rounded-3xl">
            <h3 id="design-warning-title" className="text-[17px] font-extrabold text-ink-900">
              한 번 더 봐 주세요
            </h3>
            <ul className="mt-2 max-h-[30dvh] space-y-1.5 overflow-y-auto text-[14px] leading-relaxed text-ink-800">
              {warnings.map((row, index) => (
                <li key={index}>
                  {double && `${SIDE_LABEL[row.side]} · `}
                  {row.message}
                </li>
              ))}
            </ul>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" data-testid="design-keep" onClick={onDone} className="btn-ghost !px-2 !py-3">
                이대로 할게요
              </button>
              <button
                type="button"
                data-testid="design-fix"
                onClick={() => {
                  setSide(warnings[0].side);
                  setSelected(warnings[0].itemId);
                  setWarnings(null);
                }}
                className="btn-primary !px-2 !py-3"
              >
                고칠게요
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

