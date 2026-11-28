import { createBrowserRouter } from 'react-router';
import AppShell from '@/layouts/AppShell';
import OverviewPage from '@/features/overview/OverviewPage';
import RecruitingPage from '@/features/recruiting/RecruitingPage';
import OnboardingPage from '@/features/onboarding/OnboardingPage';
import ProbationPage from '@/features/probation/ProbationPage';
import OneOnOnePage from '@/features/one-on-one/OneOnOnePage';
import OffboardingPage from '@/features/offboarding/OffboardingPage';
import NotFoundPage from '@/features/NotFoundPage';

/** handle: 헤더에 표시할 페이지 메타 (title / description / privacy) */
export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      {
        index: true,
        element: <OverviewPage />,
        handle: {
          title: 'Overview',
          description: '통합 HR AI 운영 현황',
          privacy: '민감정보 보호 모드',
        },
      },
      {
        path: 'recruiting',
        element: <RecruitingPage />,
        handle: {
          title: '채용 (Recruiting)',
          description: 'JD 기반 이력서 적합성 분석 및 채용 의사결정',
          privacy: '지원자 개인정보 마스킹',
        },
      },
      {
        path: 'onboarding',
        element: <OnboardingPage />,
        handle: {
          title: '온보딩 (Onboarding)',
          description: '신규 입사자별 맞춤 안내 자동 생성 및 체크리스트 관리',
          privacy: '민감정보 보호 모드',
        },
      },
      {
        path: 'probation',
        element: <ProbationPage />,
        handle: {
          title: '수습평가 (Probation Review)',
          description: '과거 기록 기반 평가 기준 생성 및 수습 전환 의사결정',
          privacy: '평가 열람 권한 제한',
        },
      },
      {
        path: 'one-on-one',
        element: <OneOnOnePage />,
        handle: {
          title: '원온원 (1:1 Meeting)',
          description: 'Notion 면담 기록 기반 팀별 반복 이슈 및 조직 인사이트',
          privacy: '비공개 면담 마스킹',
        },
      },
      {
        path: 'offboarding',
        element: <OffboardingPage />,
        handle: {
          title: '오프보딩 (Offboarding)',
          description: '퇴사 인터뷰 원인 분석 및 조직 개선 과제 추적',
          privacy: '퇴사자 익명화 보호',
        },
      },
      { path: '*', element: <NotFoundPage />, handle: { title: '페이지를 찾을 수 없음' } },
    ],
  },
]);
