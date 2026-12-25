import { prepareLogo, type CardImage } from '../../../lib/card-image';
import PicturePicker from '../PicturePicker';

/** 로고 넣기 — [직접 제작]과 [템플릿 고르기]가 같이 씁니다 */
export default function LogoField({
  value,
  whiteError,
  onChange,
  onMake,
}: {
  value: CardImage | null;
  whiteError: string | null;
  onChange: (picture: CardImage | null) => void;
  onMake: () => void;
}) {
  return (
    <PicturePicker
      testId="card-ai-logo"
      title="로고"
      hint="사진·PNG·PDF·AI·SVG 파일을 넣을 수 있어요."
      sources={['album', 'files']}
      qrKind="logo"
      skipLabel="로고 없이 하기"
      prepare={prepareLogo}
      whiteError={whiteError}
      value={value}
      onChange={onChange}
      extra={
        <button
          type="button"
          data-testid="logo-maker-open"
          onClick={onMake}
          className="mt-2 min-h-11 w-full rounded-xl border border-brand-600 bg-white px-3 text-[13px] font-bold text-brand-700"
        >
          로고가 없으면 여기서 로고 만들기
        </button>
      }
    />
  );
}
