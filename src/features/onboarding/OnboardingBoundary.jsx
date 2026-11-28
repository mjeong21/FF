import { useEffect } from 'react';
import { Lock } from 'lucide-react';
import { useOnboarding } from '@/lib/api';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { useUiStore } from '@/stores/uiStore';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorBanner, PageSkeleton } from '@/components/ui/States';

/** 온보딩 데이터를 한 번 조회해 공유 스토어에 적재한 뒤 children 렌더 */
export function OnboardingBoundary({ hrOnly = false, children }) {
  const query = useOnboarding();
  const initialized = useOnboardingStore((s) => s.initialized);
  const init = useOnboardingStore((s) => s.init);
  const role = useUiStore((s) => s.onboardingRole);
  const setRole = useUiStore((s) => s.setOnboardingRole);

  useEffect(() => {
    if (query.data) init(query.data);
  }, [query.data, init]);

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
