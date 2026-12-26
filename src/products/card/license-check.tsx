import { useEffect, useState } from 'react';
import { LICENSE_AGREE_ERROR, licenseNumberIssue, licenseTrade, type CardLicense } from '../../config/license';
import LicenseField from '../shared/LicenseField';
import type { CardInfo } from '../../config/business-card';

const FIELD_ID = 'card-license';
/** 번호를 적는 단계 (넣을 내용) */
const LICENSE_STEP = 2;

/** 등록번호가 필요한 업종 — 번호를 적고 체크해야 다음 단계와 주문으로 넘어갑니다. 업종을 바꾸면 체크도 풀립니다. */
export function useLicenseCheck({ info, onChange, current, go }: { info: CardInfo; onChange: (license: CardLicense) => void; current: number; go: (step: number) => void }) {
  const [checked, setChecked] = useState(false);
  const [warned, setWarned] = useState(false);
  const trade = licenseTrade(info.industry, info.company, info.license?.trade);
  const number = info.license?.number ?? '';
  const message = (trade && licenseNumberIssue(number)) ?? (trade && !checked ? LICENSE_AGREE_ERROR : null);

  useEffect(() => {
    setChecked(false);
    setWarned(false);
  }, [trade]);

  function fix() {
    setWarned(true);
    if (current !== LICENSE_STEP) go(LICENSE_STEP);
    window.setTimeout(() => document.getElementById(FIELD_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 140);
  }

  const field = trade && (
    <LicenseField
      id={FIELD_ID}
      item="명함"
      trade={trade}
      number={number}
      checked={checked}
      error={warned ? message : null}
      onNumberChange={(next) => onChange({ trade: info.license?.trade, number: next })}
      onCheckedChange={setChecked}
    />
  );

  return {
    trade,
    field,
    checked,
    /** 주문서에 넘기는 안내 — 빠진 것이 있을 때만 */
    issue: message ? { message, onFix: fix } : null,
    /** 번호 칸에서 앞으로 못 넘어가게 할지 */
    blocks: (next: number) => message !== null && current === LICENSE_STEP && next > LICENSE_STEP,
    fix,
  };
}
