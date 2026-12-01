import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/Field';
import { StatusPill } from '@/components/ui/Badge';
import { formatDate } from '@/lib/format';
import { referenceTypes } from './companyCases';

export function CaseDialog({ initial = {}, onClose, onCreate }) {
  const fields = [
    ['name', '대상자 이름'],
    ['position', '직무'],
    ['team', '소속'],
    ['joinedAt', '입사일', 'date'],
    ['endsOn', '수습 종료일', 'date'],
    ['decisionDue', '결정 기한', 'date'],
    ['leaderName', '평가 리더'],
    ['decisionMaker', '소속 본부장 · 결정권자'],
  ];
  const [form, setForm] = useState(initial);
  const valid =
    fields.every(([name]) => form[name]?.trim()) &&
    form.joinedAt <= form.decisionDue &&
    form.decisionDue <= form.endsOn;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={initial.parentId ? '연장 후속 평가 시작' : '수습평가 케이스 시작'}
      description="가명 시연용 케이스의 일정과 담당자를 지정합니다."
      footer={
        <Button disabled={!valid} onClick={() => onCreate(form)}>
          케이스 시작
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([name, label, type]) => (
          <div key={name}>
            <Label htmlFor={`case-${name}`}>{label}</Label>
            <Input
              id={`case-${name}`}
              type={type || 'text'}
              value={form[name] || ''}
              onChange={(event) => setForm({ ...form, [name]: event.target.value })}
            />
          </div>
        ))}
      </div>
    </Dialog>
  );
}

const emptyRecord = { type: referenceTypes[0], title: '', date: '', note: '', status: '예정' };

export function ProgressDialog({ target, review, readOnly, onClose, onSave }) {
  const [draft, setDraft] = useState(emptyRecord);
  const [editing, setEditing] = useState(false);
  const records = review.references || [];
  const field = (name) => ({
    id: `progress-${name}`,
    value: draft[name] || '',
    onChange: (event) => setDraft({ ...draft, [name]: event.target.value }),
  });
  const save = () => {
    const item = {
      ...draft,
      id: draft.id || crypto.randomUUID(),
      title: draft.title.trim(),
      note: draft.note.trim(),
    };
    onSave(
      records.some((record) => record.id === item.id)
        ? records.map((record) => (record.id === item.id ? item : record))
        : [...records, item],
    );
    setEditing(false);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="lg"
      title="수습 진행 기록"
      description={`${target.name} · ${target.position}`}
      footer={
        editing && (
          <>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              취소
            </Button>
            <Button disabled={!draft.title.trim() || !draft.date} onClick={save}>
              진행 기록 반영
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <p className="type-body-sm text-on-surface-variant">
          평가 리더 {review.leaderName || '미지정'} · 결정권자 {review.decisionMaker || '미지정'} ·
          결정 기한 {formatDate(review.decisionDue)}
        </p>
        {review.parentId && <p className="type-body-sm">이전 평가 케이스 {review.parentId}</p>}
        {records.map((item) => (
          <div key={item.id} className="rounded-base border border-outline-variant p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="type-label-lg">{item.title}</h4>
              <StatusPill tone={item.status === '완료' ? 'success' : 'info'}>
                {item.status}
              </StatusPill>
              {!readOnly && !editing && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDraft(item);
                    setEditing(true);
                  }}
                >
                  수정
                </Button>
              )}
            </div>
            <p className="type-body-sm text-on-surface-variant">
              {item.type} · {formatDate(item.date)}
            </p>
            {item.note && <p className="mt-1 type-body-sm whitespace-pre-wrap">{item.note}</p>}
          </div>
        ))}
        {!records.length && <p className="type-body-sm">아직 등록된 일정이나 근거가 없습니다.</p>}
        {editing ? (
          <div className="grid gap-3 rounded-base border border-outline-variant p-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="progress-type">기록 구분</Label>
              <Select {...field('type')}>
                {referenceTypes.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="progress-title">제목</Label>
              <Input {...field('title')} />
            </div>
            <div>
              <Label htmlFor="progress-date">일자</Label>
              <Input type="date" {...field('date')} />
            </div>
            <div>
              <Label htmlFor="progress-status">상태</Label>
              <Select {...field('status')}>
                {['예정', '진행 중', '완료'].map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="progress-note">공유할 요지와 후속 조치</Label>
              <Textarea
                {...field('note')}
                placeholder="체크인 원문, 비공개 발언 또는 처우 정보는 입력하지 않습니다."
              />
            </div>
          </div>
        ) : (
          !readOnly && (
            <Button
              variant="secondary"
              onClick={() => {
                setDraft(emptyRecord);
                setEditing(true);
              }}
            >
              일정·근거 추가
            </Button>
          )
        )}
      </div>
    </Dialog>
  );
}
