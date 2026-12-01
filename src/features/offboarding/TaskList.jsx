import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { formatDate, formatDateTime } from '@/lib/format';
import { toast } from '@/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { Label, Select, Textarea } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/States';
import { useFollowUp } from './api';
import { TASK_STATUS } from './labels';

/** 리더 전달 과제와 후속 조치 기록 — 기능 흐름 6 */
export function TaskList({ tasks, role }) {
  return (
    <Card as="section" aria-labelledby="tasks-title" className="flex flex-col gap-3">
      <CardHeader
        as="h3"
        title={<span id="tasks-title">리더 전달 과제 및 후속 조치</span>}
        description={
          role === 'leader'
            ? '진행 상황과 후속 조치를 기록해 주세요. 기록은 HR 담당자와 공유됩니다.'
            : '리더가 상태를 바꾸면 여기 쌓입니다. HR 담당자는 메모를 남길 수 있습니다.'
        }
      />
      {tasks.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="전달한 개선 과제가 없습니다"
          description="HR 검토를 저장한 뒤 개선 과제를 리더에게 전달하면 여기서 후속 조치를 관리합니다."
        />
      ) : (
        <ul className="divide-y divide-outline-variant">
          {[...tasks].reverse().map((t) => (
            <TaskItem key={t.id} task={t} role={role} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function TaskItem({ task: t, role }) {
  const followUp = useFollowUp();
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(false);
  const isLeader = role === 'leader';

  const submit = (e) => {
    e.preventDefault();
    followUp.mutate(
      { id: t.id, by: isLeader ? '현업 리더' : 'HR 담당자', note, ...(isLeader && status ? { status } : {}) },
      {
        onSuccess: () => {
          setNote('');
          setStatus('');
          toast('후속 조치를 기록했습니다.');
        },
        onError: (err) => toast(err.message),
      },
    );
  };

  const history = [...t.history].reverse();
  const shown = open ? history : history.slice(0, 2);

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="type-label-lg text-on-surface">{t.title}</div>
          <div className="type-body-sm text-on-surface-variant tabular-nums">
            {t.targetDivision} · 담당 {t.owner} · 기한 {formatDate(t.due)}
          </div>
        </div>
        <StatusPill tone={TASK_STATUS[t.status]}>{t.status}</StatusPill>
      </div>

      <ol aria-label="후속 조치 기록" className="flex flex-col gap-1 border-l-2 border-outline-variant pl-3">
        {shown.map((h, i) => (
          <li key={i} className="type-body-sm text-on-surface">
            <span className="type-mono-sm text-on-surface-variant">{formatDateTime(h.at)}</span>{' '}
            <span className="type-label-md">{h.by}</span>
            {h.status && <span className="text-on-surface-variant"> · 상태 → {h.status}</span>}
            <div className="text-on-surface-variant">{h.note}</div>
          </li>
        ))}
        {history.length > 2 && (
          <li>
            <button type="button" onClick={() => setOpen((o) => !o)} className="type-label-sm text-primary hover:underline">
              {open ? '접기' : `이전 기록 ${history.length - 2}건 더 보기`}
            </button>
          </li>
        )}
      </ol>

      <form onSubmit={submit} className="flex flex-col gap-2">
        {isLeader && (
          <div className="flex items-center gap-2">
            <Label htmlFor={`status-${t.id}`} className="mb-0 shrink-0">
              상태 변경
            </Label>
            <Select id={`status-${t.id}`} size="sm" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">유지 ({t.status})</option>
              {Object.keys(TASK_STATUS)
                .filter((s) => s !== t.status && s !== '전달됨')
                .map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
            </Select>
          </div>
        )}
        <Textarea
          aria-label={`${t.title} 후속 조치 내용`}
          rows={2}
          className="type-body-sm"
          placeholder={isLeader ? '진행한 조치나 다음 계획을 적어 주세요.' : 'HR 메모 (예: 리더에게 진행 상황 문의)'}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" variant="secondary" loading={followUp.isPending} disabled={!note.trim()}>
            {isLeader ? '후속 조치 기록' : 'HR 메모 추가'}
          </Button>
        </div>
      </form>
    </li>
  );
}
