import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { paperLook, cardSizeOption, type CardInfo, type CardPaper, type CardSize, type PaperFill } from '../../../config/business-card';
import { fieldTexts, hasLogo, isMovable, readDesign, resizeDesign, syncDesign, type CardDesign, type CardLogo, type CardSide, type FieldText, type SideKey } from '../../../lib/card-design';
import { keepLicense } from '../../../lib/card-license';
import { buildDesign, templateOf, tradeOf } from '../../../lib/card-templates';
import { readDraft, writeDraft } from '../../draft-store';

/** 로고 파일을 화면에 올릴 그림으로. 읽는 중이거나 그림이 아니면 null */
function useCardLogo(file: File | null): CardLogo | null {
  const [logo, setLogo] = useState<CardLogo | null>(null);
  useEffect(() => {
    setLogo(null);
    if (!file) return;
    let stale = false;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (!stale && image.naturalWidth > 0) setLogo({ url, width: image.naturalWidth, height: image.naturalHeight });
    };
    image.src = url;
    return () => {
      stale = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return logo;
}

function withoutLogo(design: CardDesign): CardDesign {
  const strip = (side: CardSide): CardSide => ({ ...side, items: side.items.filter((item) => item.kind !== 'logo' && !item.id.startsWith('plate-')) });
  return { ...design, front: strip(design.front), back: strip(design.back) };
}

export function addLogo(design: CardDesign, key: SideKey): CardDesign {
  const w = 18;
  const side = design[key];
  const items = [...side.items, { kind: 'logo' as const, id: 'logo', x: design.widthMm - w - 6, y: 6, w }];
  return { ...design, [key]: { ...side, items } };
}

/** 틀을 바꿉니다 — 고친 글자와 직접 넣은 글자는 남기고 자리만 새로 잡습니다. */
export function changeTemplate(design: CardDesign, id: string, fields: FieldText[], size: CardSize, logo: CardLogo | null): CardDesign {
  const texts = [...design.front.items, ...design.back.items].filter((item) => item.kind === 'text');
  const typed = new Map(texts.flatMap((item) => (item.field && item.typed && !item.field.includes('/') ? [[item.field, item] as const] : [])));
  const known = new Set(fields.map((row) => row.key));
  const rows = [
    ...fields.map((row) => ({ ...row, text: typed.get(row.key)?.text.replace(/\s*\n\s*/g, ' ') ?? row.text })),
    ...[...typed].filter(([key]) => !known.has(key)).map(([key, item]) => ({ key, label: key, text: item.text })),
  ];
  const next = buildDesign({ template: templateOf(id), size: cardSizeOption(size), fields: rows, logo, trade: design.trade, keep: design });
  const side = (key: SideKey): CardSide => ({
    ...next[key],
    items: [
      ...next[key].items.map((item) => (item.kind === 'text' && item.field && typed.has(item.field) ? { ...item, typed: true } : item)),
      ...design[key].items
        .filter((item) => isMovable(item) && item.kind === 'text' && !item.field && item.id.startsWith('new-'))
        .map((item) => ({ ...item, x: (item.x * next.widthMm) / design.widthMm, y: (item.y * next.heightMm) / design.heightMm })),
    ],
  });
  return { ...next, front: side('front'), back: side('back'), edited: design.edited };
}

/** 용지·인쇄 면만 바꿔 적습니다. 손님이 고친 모습은 그대로 둡니다 */
function onPaper(design: CardDesign, sheet: string | null, fill: PaperFill, single: boolean): CardDesign {
  const { sheet: _sheet, fill: _fill, single: _single, ...rest } = design;
  return { ...rest, ...(sheet ? { sheet: sheet as `#${string}` } : {}), ...(fill === 'both' ? {} : { fill }), ...(single ? { single: true as const } : {}) };
}

/** 손님이 만드는 명함([직접 제작]·[템플릿 고르기]) — 주문서에 적은 글자·규격·로고를 따라가며 꾸민 내용을 들고 있습니다. */
export function useCardDesign({ draft, info, english, size, paper, double, logoFile }: { draft: 'card-design' | 'card-template'; info: CardInfo; english: boolean; size: CardSize; paper: CardPaper; double: boolean; logoFile: File | null }) {
  const [design, setDesign] = useState<CardDesign | null>(() => readDraft(draft, null));
  /** [다 했어요]를 누른 뒤 바뀐 게 없음 */
  const [done, setDone] = useState(false);
  const logo = useCardLogo(logoFile);
  const fields = useMemo(() => fieldTexts(info, english), [info, english]);
  /** 템플릿에 넣을 업종 그림 */
  const trade = draft === 'card-template' ? (tradeOf(info.industry, info.company)?.id ?? null) : null;
  /** 용지와 인쇄 면에 따라 모습이 달라집니다 */
  const { sheet, fill } = paperLook(paper);
  const single = !double;
  const lastLogo = useRef(logoFile);

  useEffect(() => writeDraft(draft, design), [draft, design]);

  useEffect(() => {
    if (logoFile && !logo) return;
    const removed = lastLogo.current !== null && logoFile === null;
    const replaced = logoFile !== lastLogo.current;
    lastLogo.current = logoFile;
    if (!design) return;
    let next: CardDesign;
    if (!design.edited) {
      next = buildDesign({ template: templateOf(design.template), size: cardSizeOption(size), fields, logo, trade: trade ?? undefined, keep: design, sheet, fill, single });
    } else {
      next = onPaper(syncDesign(resizeDesign(design, cardSizeOption(size)), fields), sheet, fill, single);
      if (removed) next = withoutLogo(next);
      if (replaced && logo && !hasLogo(next)) next = addLogo(next, 'front');
      next = keepLicense(next, fields, single, logo);
    }
    if (JSON.stringify(next) !== JSON.stringify(design)) setDesign(next);
    else if (!replaced) return;
    setDone(false);
    // 꾸민 내용(design)이 바뀔 때가 아니라 주문서가 바뀔 때만 맞춥니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields, size, sheet, fill, single, logoFile, logo, trade]);

  /** 틀을 새로 채웁니다 */
  const build = (id: string, works?: string[]) => buildDesign({ template: templateOf(id), size: cardSizeOption(size), fields, logo, trade: trade ?? undefined, keep: design, sheet, fill, single, works: works ?? design?.works });

  const finish = useCallback(() => setDone(true), []);

  return {
    design,
    done,
    logo,
    fields,
    trade,
    sheet,
    fill,
    single,
    change(next: CardDesign) {
      setDesign(next);
      setDone(false);
    },
    finish,
    start: (id: string) => {
      setDesign(design ? changeTemplate({ ...onPaper(design, sheet, fill, single), trade: trade ?? undefined }, id, fields, size, logo) : build(id));
      setDone(false);
    },
    /** 하는 일을 고칩니다. null 이면 업종에 맞춘 것으로 */
    setWorks(works: string[]) {
      if (!design) return;
      setDesign(build(design.template, works));
      setDone(false);
    },
    /** 다시 주문·새 주문 */
    reset(saved?: unknown) {
      setDesign(saved ? readDesign(saved) : null);
      setDone(false);
    },
  };
}
