import { ArrowLeft } from 'lucide-react';

import { PioneerFaceplate } from '../features/theme/pioneer/PioneerFaceplate';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';

export function CarScreen() {
  const { t } = useI18n();
  const { navigate } = useRouter();

  return (
    <div className="pvfd-root flex min-h-dvh w-full flex-col items-center justify-center gap-3 bg-[#04070b] p-2 text-[var(--pvfd-text-main)] sm:p-4">
      <div className="flex w-full max-w-[1080px] items-center justify-between px-1">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#2a323d] bg-[#0c121a] px-3 text-xs font-semibold tracking-wide text-[#c8d7e2] transition-colors hover:border-[var(--pvfd-tint)] hover:text-[var(--pvfd-tint)]"
        >
          <ArrowLeft className="size-4" />
          {t('car.exit')}
        </button>
        <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#6f8191]">
          {t('car.modeLabel')} · 800×480 / 1024×600
        </p>
      </div>
      <PioneerFaceplate />
      <p className="max-w-[1080px] px-2 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-[#566572]">
        {t('car.hint')}
      </p>
    </div>
  );
}
