import { useEffect } from 'react';
import { Lock } from 'lucide-react';
import { useOnboarding } from '@/lib/api';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { useUiStore } from '@/stores/uiStore';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorBanner, PageSkeleton } from '@/components/ui/States';

/** 온보딩 데이터를 서버에서 조회해 공유 스토어에 적재한 뒤 children 렌더 */
export function OnboardingBoundary({ hrOnly = false, children }) {
  const query = useOnboarding();
  const initialized = useOnboardingStore((s) => s.initialized);
  const hydrate = useOnboardingStore((s) => s.hydrate);
  const role = useUiStore((s) => s.onboardingRole);
  const setRole = useUiStore((s) => s.setOnboardingRole);

  // 화면에 들어올 때마다 서버(DB)에서 다시 읽어 반영한다 — 대화만 스토어에 남는다
  useEffect(() => {
    if (query.data) hydrate(query.data);
  }, [query.data, hydrate]);

  if (query.isError && !initialized) return <ErrorBanner onRetry={() => query.refetch()} />;
  if (!initialized) return <PageSkeleton />;

  if (hrOnly && role !== 'hr') {
    return (
      <Card>
        <EmptyState
          icon={Lock}
          title="HR 담당자 전용 화면입니다"
          description="입사자 질문, 진행률 등 온보딩 운영 정보는 HR 담당자만 볼 수 있습니다. 신규 입사자 화면에서는 표시되지 않습니다."
          action={<Button onClick={() => setRole('hr')}>HR 담당자로 전환</Button>}
        />
      </Card>
    );
  }

  return children;
}
