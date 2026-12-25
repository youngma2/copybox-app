import { LINE_HEIGHT, fieldText, ptToMm, type CardItem, type CardSide, type ColorRef, type TextItem } from './card-design';
import { M, contactBlock, logoIn, plate, put, rect, roughWidth, wrap, type Room } from './card-templates';
import type { GalleryTemplate } from './card-gallery';

/**
 * 전화번호를 가장 크게 쓰는 업종의 템플릿 — 대리운전·이사·용달·중고차·폐차·철거.
 * 앞면은 번호, 뒷면은 이름·카톡과 당근 아이디·하는 일 (영민님 2026-12-26).
 */

const YELLOW = '#FFD21F';
const INK = '#1B1F24';
const shape = (id: string, name: string, x: number, y: number, w: number, h: number, color: ColorRef): CardItem => ({ kind: 'shape', id, shape: name, x, y, w, h, color });

/** 번호를 안 적었으면 예시 번호 — 내용을 적어야 끝낼 수 있습니다 */
const phoneOf = (room: Room) => room.text('phone') || '010-0000-0000';
const bigPhone = (room: Room, y: number, color: ColorRef, width = room.w - 7) => put('phone', phoneOf(room), room.w / 2, y, { size: 38, font: 'anton', align: 'center', color, width });

const nameKey = (room: Room) => (room.text('company') ? 'company' : 'name');
/** 상호(없으면 이름) — 로고가 있으면 로고 */
function title(room: Room, y: number, size: number, width: number, color: ColorRef, onColor: boolean): CardItem[] {
  if (room.logo) {
    const item = logoIn(room.logo, 5.5, 4, Math.min(width, 46), y - 5);
    return onColor ? plate(item, room.logo) : [item];
  }
  return named(room, 5.5, y, { size, font: 'heavy', color, width }, y - 3);
}

/** 상호 한 줄 — 길어서 작아지면 height 안에서 두 줄로 나눠 크게 */
function named(room: Room, x: number, y: number, style: Parameters<typeof put>[4], height: number): TextItem[] {
  const text = room.text(nameKey(room));
  const one = put(nameKey(room), text, x, y, style);
  if (!one.length || one[0].sizePt >= 14 || one[0].sizePt === style.size) return one;
  for (let sizePt = Math.min(14, Math.floor(height / 2.4 / ptToMm(1))); sizePt > Math.min(7, one[0].sizePt); sizePt -= 0.5) {
    const lines = wrap(text, style.width / ptToMm(sizePt));
    const rows = lines.split('\n');
    if (rows.length === 2 && rows.every((row) => roughWidth(row) * ptToMm(sizePt) <= style.width)) return [{ ...one[0], text: lines, sizePt, y: y - ptToMm(sizePt) * LINE_HEIGHT }];
  }
  return one;
}

/** 놓인 글자의 폭 (어림) */
const wide = (items: TextItem[]) => Math.max(0, ...items.flatMap((item) => item.text.split('\n').map((row) => roughWidth(row) * ptToMm(item.sizePt))));

/** 상호에 업종이 드러나는지 — '든든이사' 는 그대로, '든든' 이면 업종을 따로 적습니다 */
const says = (room: Room) => !room.label || room.text('company').replace(/\s/g, '').includes(room.label);

/** 색 띠에 적는 하는 일. 한 면만 인쇄하면 꼭 있어야 하는 등록번호를 대신 적습니다 */
function band(room: Room, height: number, bg: ColorRef, color: ColorRef, { size = 12, words, inset = M }: { size?: number; words?: string; inset?: number } = {}): CardItem[] {
  const y = room.h - height;
  const style = { font: 'heavy' as const, align: 'center' as const, color, width: room.w - inset * 2 };
  const under = y + height / 2 + ptToMm(size) * 0.36;
  const license = room.single && words === undefined ? room.text('license') : '';
  const text = words ?? [...(says(room) ? [] : [room.label]), ...room.works.slice(0, 3)].filter(Boolean).join(' · ');
  // 하는 일을 모르는 업종은 주소나 직함
  const spare = ['address', 'title', 'email'].find((key) => room.text(key)) ?? '';
  // 두 줄이 되면 작게, 아래 안전선에 맞춥니다
  const small = (key: string): TextItem[] => {
    const set = { size: 9, min: 5.5, bold: true, align: 'center' as const, color, width: style.width };
    const one = put(key, room.text(key), room.w / 2, Math.min(y + height / 2 + 1.1, room.h - 3.7), set);
    return one[0]?.text.includes('\n') ? put(key, room.text(key), room.w / 2, room.h - 3.8, { ...set, size: 6, min: 5.5 }) : one;
  };
  return [
    rect('band', -1, y, room.w + 2, height + 1, bg),
    ...(license
      ? small('license')
      : text
        ? put('', text, room.w / 2, under, { ...style, size, spacing: 0.04 }).map((item) => ({ ...item, id: 'words', field: undefined }))
        : small(spare)),
  ];
}

const WORK_ICONS: [RegExp, string][] = [
  [/시내|도심|사무실|회사|빌딩|건물/, 'buildings'],
  [/장거리|지방|전국/, 'mountains'],
  [/오토바이|바이크|퀵/, 'motorcycle'],
  [/화물|트럭|용달/, 'truck'],
  [/사고|수리|정비/, 'wrench'],
  [/원상|철거|해체/, 'hammer'],
  [/상가|매장|가게/, 'storefront'],
  [/법인|단체|매입|삽니다|원룸|열쇠/, 'key'],
  [/보관|짐|포장|택배/, 'package'],
  [/견적|상담|시세/, 'calculator'],
  [/가전|세탁|냉장/, 'washing-machine'],
  [/가구|소파|침대/, 'armchair'],
  [/가정|주택|집|아파트|빌라/, 'house-line'],
  [/시외|승용|차/, 'car'],
  [/청소|폐기물/, 'broom'],
];
const workIcon = (text: string) => WORK_ICONS.find(([words]) => words.test(text))?.[1] ?? 'star';

interface Tone {
  bg: ColorRef;
  /** 그림과 아래 띠 */
  mark: ColorRef;
  /** 띠 위 글자 */
  on: ColorRef;
}

const isId = (row: { text: string }) => /^(카톡|당근) /.test(row.text);

/** 카톡·당근 아이디 — 색 네모와 아이디 */
function idChip(room: Room, key: string, x: number, y: number, w: number): CardItem[] {
  const texts = new Map([[key, room.contacts.find((row) => row.key === key)?.text ?? '']]);
  const kind = (texts.get(key) ?? '').split(' ')[0];
  const label = (id: string, text: string, left: number, bottom: number, style: Parameters<typeof put>[4]): TextItem[] => put('', text, left, bottom, style).map((item) => ({ ...item, id: `${id}-${key}`, field: undefined }));
  const id = put(`${key}/id`, fieldText(texts, `${key}/id`) ?? '', x + 14, y + 10.6, { size: 11, bold: true, min: 5, width: w - 15.5 });
  return [
    rect(`chip-${key}`, x, y, w, 13.4, 'soft'),
    shape(`spot-${key}`, 'chip', x + 1.7, y + 1.7, 10, 10, kind === '카톡' ? '#F7D83C' : '#F0803C'),
    ...label('kind', kind, x + 6.7, y + 7.8, { size: 9, bold: true, align: 'center', color: '#2B2118', width: 9 }),
    ...(id[0]?.text.includes('\n') ? [] : label('hint', `${kind} 아이디`, x + 14, y + 5, { size: 6, width: w - 15 })),
    ...id,
  ];
}

function workRow(room: Room, y: number, tone: Tone, columns: number, step: number, width: number, left: number): CardItem[] {
  const cell = width / columns;
  return room.works.flatMap((text, index) => {
    const x = left + (index % columns) * cell + cell / 2;
    const top = y + Math.floor(index / columns) * step;
    return [
      shape(`work-icon-${index}`, `iconline-${workIcon(text)}`, x - 3, top, 6, 6, tone.mark),
      ...put('', text, x, top + 9.7, { size: 7.5, bold: true, align: 'center', width: cell - 1.5 }).map((item) => ({ ...item, id: `work-${index}`, field: undefined })),
    ];
  });
}

/** 뒷면 — 상호·이름, 아이디, 하는 일, 아래 띠에 번호와 등록번호 */
const sheetBack = (tone: Tone) => (room: Room): CardSide => {
  const tall = room.h > room.w;
  const edge = tall ? 5 : M;
  const full = room.w - edge * 2;
  const license = room.text('license');
  const foot = tall ? (license ? 13.4 : 10) : 9.4;
  const top = room.h - foot;
  const ids = room.contacts.filter(isId).slice(0, 2);
  const rest = [
    ...(room.text('english') ? [{ key: 'english', label: '영문명', text: room.text('english') }] : []),
    ...room.contacts.filter((row) => row.key !== 'phone' && row.key !== 'license' && !ids.includes(row)),
  ];
  const head: CardItem[] = tall
    ? [
        ...put('company', room.text('company'), room.w / 2, 11, { size: 13, bold: true, align: 'center', width: full }),
        ...put('name', room.text('name'), room.w / 2 - 1, 17, { size: 9, bold: true, align: room.text('title') ? 'right' : 'center', width: full / 2 - 1 }),
        ...put('title', room.text('title'), room.w / 2 + 1, 17, { size: 8, min: 5.5, down: true, align: room.text('name') ? 'left' : 'center', width: full / 2 - 1 }),
      ]
    : (() => {
        const job = put('title', room.text('title'), room.w - edge, 10.2, { size: 8, min: 5.5, align: 'right', width: 20 });
        const used = job.length ? wide(job) + 2 : 0;
        return [...job, ...put('company', room.text('company'), edge, 10.4, { size: 13, bold: true, width: 39 }), ...put('name', room.text('name'), room.w - edge - used, 10.2, { size: 10, bold: true, align: 'right', width: full - 40 - used })];
      })();

  const from = tall ? 21 : 13.4;
  const chip = tall || ids.length === 1 ? full : (full - 2) / 2;
  const chips = ids.flatMap((row, index) => idChip(room, row.key, tall ? edge : edge + index * (chip + 2), tall ? from + index * 15 : from, chip));
  const after = from + (ids.length ? (tall ? ids.length * 15 : 14.8) : 0);
  const space = top - after;
  const rows = tall ? Math.ceil(room.works.length / 2) : 1;
  const need = room.works.length ? rows * (tall ? 12.5 : 11.2) : 0;
  // 자리가 모자라면 연락처가 먼저 — 적은 내용이 빠지면 안 됩니다
  const talk = rest.length ? Math.min(space - 2, Math.max(4, rest.length * 4)) : 0;
  const both = need > 0 && need + talk + 2 <= space;
  const list = rest.length ? contactBlock(room, edge, after + (both ? talk : (space + talk) / 2) - 0.4, talk, { size: 8, width: full }, rest) : [];
  const start = after + (both ? talk : 0);
  const works = need > 0 && (both || !rest.length) ? workRow(room, start + (top - start - need) / 2 + 0.6, tone, tall ? 2 : 4, 12.5, full, edge) : [];

  const phone = tall || !license ? { x: tall ? room.w / 2 : edge, align: tall ? ('center' as const) : ('left' as const), width: full } : { x: edge, align: 'left' as const, width: 36 };
  return {
    bg: tone.bg,
    items: [
      ...head,
      ...chips,
      ...list,
      ...works,
      rect('band', -1, top, room.w + 2, foot + 1, tone.mark),
      ...put('phone', phoneOf(room), phone.x, tall && license ? top + 5.4 : top + foot / 2 + (tall ? 1.95 : 1.65), { size: tall ? 12 : 12.5, font: 'anton', spacing: 0.03, color: tone.on, align: phone.align, width: phone.width }),
      ...put('license', license, tall ? room.w / 2 : room.w - edge, tall ? top + 7.7 : top + foot / 2 + 0.7, { size: 6.5, min: 5, down: tall, align: tall ? 'center' : 'right', color: tone.on, width: tall ? full : full - 34 }),
    ],
  };
};

/** 상자 하나 (위·왼쪽·오른쪽 면과 테이프) */
const carton = (id: string, x: number, y: number, size: number, faces: [ColorRef, ColorRef, ColorRef]): CardItem[] => {
  const w = size * 1.732;
  const face = (name: string, color: ColorRef) => shape(`${id}-${name}`, `box-${name}`, x - w / 2, y, w, size * 2, color);
  return [face('top', faces[0]), face('left', faces[1]), face('right', faces[2]), face('tape', '#F3E3C6')];
};
const KRAFT: [ColorRef, ColorRef, ColorRef] = ['#E3BE8C', '#C99A62', '#A97A47'];
const PAINTED: [ColorRef, ColorRef, ColorRef] = ['tint', 'accent', 'deep'];

export const CALL_TEMPLATES: GalleryTemplate[] = [
  {
    id: 'nightcity',
    label: '밤 도심',
    trades: ['driver'],
    calls: true,
    colors: ['#14213D', '#141414', '#56358A', '#1F6B45'],
    accent: '#14213D',
    front: (room) => {
      const foot = 9.2;
      const floor = room.h - foot;
      const word = says(room) ? '' : room.label;
      return {
        bg: 'accent',
        items: [
          shape('city', 'city', 0, floor - 9, room.w, 9, 'tint'),
          shape('city-lights', 'city-lights', 0, floor - 9, room.w, 9, YELLOW),
          ...title(room, 13.4, 25, word ? room.w - 52 : room.w - 11, 'paper', true),
          ...put('', word, room.w - 5.5, 13.4, { size: 25, font: 'heavy', align: 'right', color: YELLOW, width: 38 }).map((item) => ({ ...item, id: 'trade', field: undefined })),
          ...bigPhone(room, 30, 'paper'),
          ...band({ ...room, label: '' }, foot, YELLOW, 'accent'),
        ],
      };
    },
    back: sheetBack({ bg: 'accent', mark: YELLOW, on: 'accent' }),
  },
  {
    id: 'cartons',
    label: '쌓은 상자',
    trades: ['moving', 'delivery'],
    calls: true,
    colors: ['#B8262C', '#1F6B45', '#1B2B5E', '#D2561A'],
    accent: '#B8262C',
    front: (room) => {
      const x = room.w - 16;
      const s = 4.8;
      const line = (id: string, dx: number, y: number) => shape(id, 'iconline-package', x + dx - 6, y, 12, 12, 'accent');
      return {
        bg: '#F9F1E2',
        items: [
          ...(room.bare
            ? [line('mark-a', 0, 0.8), line('mark-b', -5.6, 10.2), line('mark-c', 5.6, 10.2)]
            : [
                ...carton('box-a', x, 6.4, s, KRAFT),
                ...carton('box-b', x - 4.2, 8.9, s, PAINTED),
                ...carton('box-c', x + 4.2, 8.9, s, KRAFT),
                ...carton('box-d', x, 11.4, s, ['#EBCB9E', '#D3A771', '#B5854F']),
                ...carton('box-e', x, 1.8, s, PAINTED),
              ]),
          ...title(room, 16, 36, room.w - 34, 'text', false),
          ...bigPhone(room, 37.2, 'accent'),
          ...band(room, 9.2, 'accent', 'onAccent'),
        ],
      };
    },
    back: sheetBack({ bg: '#F9F1E2', mark: 'accent', on: 'onAccent' }),
  },
  {
    id: 'cargo',
    label: '트럭',
    trades: ['cargo', 'moving', 'delivery'],
    calls: true,
    colors: ['#D8431A', '#1B2B5E', '#1F6B45', '#56358A'],
    accent: '#D8431A',
    front: (room) => {
      const [x, y, k] = [room.w - 32.5, 4.7, 0.88];
      const part = (name: string, color: ColorRef) => shape(name, name, x, y, 30 * k, 14 * k, color);
      return {
        bg: 'accent',
        items: [
          ...(room.bare
            ? [shape('mark', 'iconline-truck', room.w - 30, -3, 25, 25, 'accent')]
            : [part('truck-box', '#FFF6E6'), part('truck-ribs', '#E6D3B4'), part('truck-dark', INK), part('truck-window', '#CFE0EA'), part('truck-light', YELLOW), part('truck-hubs', '#C8CCD0'), rect('ground', x - 0.5, y + 14 * k, 28, 0.35, INK)]),
          ...title(room, 16, 34, room.w - 41, 'paper', true),
          ...bigPhone(room, 36, YELLOW),
          ...band(room, 9.5, INK, YELLOW),
        ],
      };
    },
    back: sheetBack({ bg: '#FFF9EF', mark: 'accent', on: 'onAccent' }),
  },
  {
    id: 'numberplate',
    label: '번호판',
    trades: ['usedcar', 'car', 'driver'],
    calls: true,
    colors: ['#17479E', '#1F6B45', '#141414', '#B8262C'],
    accent: '#17479E',
    front: (room) => {
      const top = 16.2 + (room.h - 50) / 2;
      const license = put('license', room.text('license'), room.w - 5.5, 10.4, { size: 6.5, min: 5, align: 'right', color: 'paper', width: 33 });
      const deal = room.label === '중고차' && !room.edited ? `${says(room) ? '' : '중고차 '}삽니다 · 팝니다` : undefined;
      return {
        bg: 'accent',
        items: [
          ...title(room, 12.7, 26, license.length ? room.w - 46 : room.w - 11, 'paper', true),
          ...license,
          shape('plate-face', 'plate-face', 3, top, room.w - 6, 20, 'paper'),
          shape('mark-plate', 'plate-frame', 3, top, room.w - 6, 20, INK),
          ...bigPhone(room, top + 15.5, INK, room.w - 11),
          ...band({ ...room, single: false }, 10.5, YELLOW, 'accent', { size: 15, words: deal }),
        ],
      };
    },
    back: sheetBack({ bg: 'accent', mark: YELLOW, on: 'accent' }),
  },
  {
    id: 'recycle',
    label: '도는 화살표',
    trades: ['scrap', 'clean'],
    calls: true,
    colors: ['#13603A', '#1B2B5E', '#141414', '#0F6E7C'],
    accent: '#13603A',
    front: (room) => ({
      bg: 'paper',
      items: [
        rect('head', -1, -1, room.w + 2, 19, 'accent'),
        shape('mark-recycle', 'recycle', room.w - 21, 1.2, 16, 16, YELLOW),
        ...title(room, 13.4, 29, room.w - 30, 'paper', true),
        ...bigPhone(room, 34.8 + (room.h - 50) / 2, 'accent'),
        ...band(room, 10.5, YELLOW, 'accent'),
      ],
    }),
    back: sheetBack({ bg: '#F3F8F1', mark: 'accent', on: 'onAccent' }),
  },
  {
    id: 'bricks',
    label: '벽돌',
    trades: ['demolish', 'build', 'interior'],
    calls: true,
    colors: ['#1F1D1A', '#1B2B5E', '#5E3A22', '#1F6B45'],
    accent: '#1F1D1A',
    front: (room) => {
      const foot = 10.5;
      const wall = (name: string, color: ColorRef) => shape(name, name, room.w - 30, 0, 32, 19, color);
      const tape = (id: string, x: number) => shape(id, 'hazard', x, room.h - foot, 21, foot + 0.5, '#FFC91F');
      return {
        bg: '#FFC91F',
        items: [
          wall('bricks-a', '#C4553A'),
          wall('bricks-b', '#B24A31'),
          wall('bricks-c', '#A34029'),
          ...title(room, 16, 34, room.w - 37, 'accent', false),
          ...bigPhone(room, 35.6, 'accent'),
          ...band(room, foot, 'accent', '#FFC91F', { inset: 22 }),
          tape('hazard-a', -1),
          tape('hazard-b', room.w - 20.5),
        ],
      };
    },
    back: sheetBack({ bg: 'accent', mark: '#FFC91F', on: 'accent' }),
  },
  {
    id: 'threelines',
    label: '세 줄 번호',
    tall: true,
    trades: ['driver', 'cargo', 'moving'],
    calls: true,
    colors: ['#0B5D4A', '#1B2B5E', '#141414', '#B8262C'],
    accent: '#0B5D4A',
    front: (room) => {
      const c = room.w / 2;
      const word = says(room) ? '' : room.label;
      const texts = new Map([['phone', phoneOf(room)]]);
      const rows = [0, 1, 2].filter((index) => fieldText(texts, `phone/${index}`));
      const step = rows.length > 2 ? 19.8 : 24;
      const first = (19 + room.h - 8.5) / 2 + 7.7 - ((rows.length - 1) * step) / 2;
      const style = { font: 'heavy' as const, align: 'center' as const, width: room.w - 8 };
      return {
        bg: YELLOW,
        items: [
          rect('head', -1, -1, room.w + 2, 20, 'accent'),
          ...(room.logo ? plate(logoIn(room.logo, 9, 4, room.w - 18, 11, 'center'), room.logo) : named(room, c, word ? 8.6 : 12.4, { ...style, size: word ? 18 : 21, color: 'paper' }, word ? 6.2 : 9)),
          ...(room.logo ? [] : put('', word, c, 16.2, { ...style, size: 21, color: YELLOW }).map((item) => ({ ...item, id: 'trade', field: undefined }))),
          ...rows.flatMap((index, row) => put(`phone/${index}`, fieldText(texts, `phone/${index}`) ?? '', c, first + row * step, { size: 50, font: 'anton', spacing: 0.02, align: 'center', color: 'accent', width: room.w - 7 })),
          ...band({ ...room, label: '' }, 8.5, 'accent', 'onAccent', { size: 10, inset: 4 }),
        ],
      };
    },
    back: sheetBack({ bg: 'paper', mark: 'accent', on: 'onAccent' }),
  },
];
