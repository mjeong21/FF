import { Link } from 'react-router';
import { Compass } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/States';

export default function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={Compass}
        title="요청한 페이지를 찾을 수 없습니다"
        description="주소가 변경되었거나 삭제된 페이지입니다."
        action={
          <Link
            to="/"
            className="inline-flex h-10 items-center rounded-base bg-primary px-4 type-label-lg text-on-primary transition-state hover:bg-primary-container"
          >
            Overview로 이동
          </Link>
        }
      />
    </Card>
  );
}
