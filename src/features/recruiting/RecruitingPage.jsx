import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Sparkles, XCircle } from 'lucide-react';
import { sendJson, simulateAi, useRecruiting } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { RECORD_STATUS } from '@/lib/constants';
import { useUiStore } from '@/stores/uiStore';
import { toast } from '@/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { StatusPill } from '@/components/ui/Badge';
import { Label, Select, Textarea } from '@/components/ui/Field';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { Table, TableContainer, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { AiDraftPanel, EvidenceItem } from '@/components/ai/AiDraftPanel';
import { ConfirmedMeta, HumanReviewPanel } from '@/components/ai/HumanReviewPanel';

const LOCAL_STATUS = {
  ...RECORD_STATUS,
  ON_HOLD: { label: '보류', tone: 'neutral' },
};

const REQUIREMENT_RESULT = {
  met: { label: '충족', tone: 'success', icon: CheckCircle2, iconClass: 'text-success' },
  check: { label: '추가 확인', tone: 'warning', icon: AlertTriangle, iconClass: 'text-warning' },
  unmet: { label: '미충족', tone: 'error', icon: XCircle, iconClass: 'text-error' },
};

const PENDING = ['HR_REVIEW', 'LEADER_APPROVAL', 'REVISION_REQUESTED'];

const statusOf = (c) => ({
  tone: LOCAL_STATUS[c.status].tone,
  label: c.statusLabel ?? LOCAL_STATUS[c.status].label,
});

export default function RecruitingPage() {
  const query = useRecruiting();
  return <QueryBoundary query={query}>{(data) => <Recruiting data={data} />}</QueryBoundary>;
}

function Recruiting({ data }) {
  const [jobs, setJobs] = useState(data.jobs);
  const [jobId, setJobId] = useState(data.jobs[0].id);
  const [resumes, setResumes] = useState(data.resumes);
  const [candidates, setCandidates] = useState(data.candidates);
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(data.candidates[0].id);
  const [analyzing, setAnalyzing] = useState(false);
  const fileRef = useRef(null);

  const job = jobs.find((j) => j.id === jobId);
  const visible = useMemo(
    () => (filter === 'all' ? candidates : candidates.filter((c) => PENDING.includes(c.status))),
    [candidates, filter],
  );
  const selected = candidates.find((c) => c.id === selectedId);

  // 서버(DB)에 저장하고, 서버가 돌려준 기록으로 바꾼다
  const updateCandidate = async (id, patch) => {
    const saved = await sendJson('PATCH', `/api/recruiting/candidates/${encodeURIComponent(id)}`, patch);
    setCandidates((list) => list.map((c) => (c.id === id ? saved : c)));
  };

  const runAnalysis = async () => {
    setAnalyzing(true);
    await simulateAi(1500);
    try {
      const r = await sendJson('POST', '/api/recruiting/analyze');
      setCandidates(r.candidates);
      toast(`지원자 ${r.analyzed}명의 JD 적합성 분석을 완료했습니다.`);
    } catch (e) {
      toast(`분석을 저장하지 못했습니다: ${e.message}`);
    }
    setAnalyzing(false);
  };

  const onFiles = async (e) => {
    const names = Array.from(e.target.files ?? []).map((f) => f.name);
    e.target.value = '';
    if (!names.length) return;
    try {
      const r = await sendJson('POST', '/api/recruiting/resumes', { files: names });
      setResumes(r.resumes);
      toast(`이력서 ${r.added}개를 등록했습니다. 연락처·주소는 자동 마스킹됩니다.`);
    } catch (err) {
      toast(`이력서를 등록하지 못했습니다: ${err.message}`);
    }
  };
  const saveRequirements = () =>
    sendJson('PATCH', `/api/recruiting/jobs/${encodeURIComponent(jobId)}`, {
      requirements: job.requirements,
    }).catch((e) => toast(`자격 요건을 저장하지 못했습니다: ${e.message}`));

  return (
    <div className="flex flex-col gap-6">
      {/* 1. JD & 이력서 등록 */}
      <Card as="section" aria-labelledby="input-title" className="flex flex-col gap-4">
        <CardHeader
          title={<span id="input-title">1. 채용 공고(JD) 및 지원자 이력서 등록</span>}
          description="공고 JD와 이력서를 업로드하면 AI가 필수 요건 충족 여부와 면접 질문을 자동으로 생성합니다."
          actions={
            <Button variant="ai" leftIcon={Sparkles} loading={analyzing} onClick={runAnalysis}>
              {analyzing ? 'AI 분석 중…' : 'AI 적합성 분석 실행'}
            </Button>
          }
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2 rounded-base border border-outline-variant bg-surface-container-low p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="jd-select" className="mb-0 type-label-lg">
                채용 공고 JD 선택 및 입력
              </Label>
              <span className="type-mono-sm text-success">{job.file}</span>
            </div>
            <Select id="jd-select" value={jobId} onChange={(e) => setJobId(e.target.value)}>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </Select>
            <Textarea
              aria-label="JD 핵심 자격 요건"
              className="type-body-sm"
              value={job.requirements}
              onBlur={saveRequirements}
              onChange={(e) =>
                setJobs((list) =>
                  list.map((j) => (j.id === jobId ? { ...j, requirements: e.target.value } : j)),
                )
              }
            />
          </div>

          <div className="flex flex-col justify-between gap-2 rounded-base border border-outline-variant bg-surface-container-low p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="type-label-lg text-on-surface">지원자 이력서 업로드</span>
              <span className="type-body-sm text-on-surface-variant tabular-nums">
                총 {resumes.length}개 파일 등록됨
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-base border border-dashed border-outline bg-surface-container-lowest p-4">
              <div className="flex items-center gap-2">
                <FileUp size={24} strokeWidth={1.75} className="shrink-0 text-primary" aria-hidden />
                <div>
                  <div className="type-label-md text-on-surface">PDF, DOCX 이력서 및 포트폴리오 첨부</div>
                  <div className="type-body-sm text-on-surface-variant">
                    개인식별정보(연락처·주소)는 업로드 시 자동 마스킹됩니다.
                  </div>
                </div>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.doc,.docx"
                multiple
                className="sr-only"
                aria-label="이력서 파일 선택"
                onChange={onFiles}
              />
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                파일 추가
              </Button>
            </div>
            <ul className="flex flex-wrap gap-1" aria-label="등록된 이력서">
              {resumes.map((r, i) => (
                <li
                  key={`${r}-${i}`}
                  className="rounded-sm bg-surface-container px-2 py-0.5 type-mono-sm text-on-surface-variant"
                >
                  {r}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      {/* 2. 지원자 목록 + 상세 */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <Card as="section" padded={false} aria-labelledby="list-title" className="overflow-hidden xl:col-span-5">
          <CardHeader
            className="border-b border-outline-variant px-4 py-4"
            title={<span id="list-title">2. 지원자 목록 ({candidates.length}명)</span>}
            actions={
              <SegmentedControl
                label="지원자 필터"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: '전체' },
                  { value: 'pending', label: '검토 대기' },
                ]}
              />
            }
          />
          {visible.length === 0 ? (
            <EmptyState title="검토 대기 중인 지원자가 없습니다" description="모든 지원자의 검토가 완료되었습니다." />
          ) : (
            <TableContainer>
              <Table>
                <THead>
                  <tr>
                    <Th>지원자</Th>
                    <Th align="right">적합도</Th>
                    <Th>검토 상태</Th>
                  </tr>
                </THead>
                <TBody>
                  {visible.map((c) => {
                    const s = statusOf(c);
                    return (
                      <Tr key={c.id} selected={c.id === selectedId} onActivate={() => setSelectedId(c.id)}>
                        <Td>
                          <div className="type-label-lg text-on-surface">{c.name}</div>
                          <div className="type-body-sm text-on-surface-variant">{c.summary}</div>
                        </Td>
                        <Td
                          align="right"
                          className={
                            c.score >= 80
                              ? 'type-mono-sm text-primary tabular-nums'
                              : 'type-mono-sm text-on-surface-variant tabular-nums'
                          }
                        >
                          {c.score}점
                        </Td>
                        <Td>
                          <StatusPill tone={s.tone}>{s.label}</StatusPill>
                        </Td>
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
            </TableContainer>
          )}
        </Card>

        <section aria-label="AI 적합성 분석 및 의사결정" className="flex flex-col gap-4 xl:col-span-7">
          {selected && (
            <CandidateDetail
              key={selected.id}
              candidate={selected}
              jobFile={job.file}
              jobTitle={job.title}
              onUpdate={(patch) => updateCandidate(selected.id, patch)}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function CandidateDetail({ candidate: c, jobFile, jobTitle, onUpdate }) {
  const role = useUiStore((s) => s.role);
  const [hrNote, setHrNote] = useState(c.hrNote);
  const [leaderNote, setLeaderNote] = useState(c.leaderNote);
  const s = statusOf(c);

  const hrEditable = role === 'hr' && ['HR_REVIEW', 'REVISION_REQUESTED'].includes(c.status);
  const leaderEditable = role === 'leader' && c.status === 'LEADER_APPROVAL';
  const decided = c.status === 'APPROVED' || c.status === 'ON_HOLD';

  const [saving, setSaving] = useState(false);
  // 상태 문구 · 판단 시각은 서버가 정한다
  const run = async (patch, done) => {
    setSaving(true);
    try {
      await onUpdate(patch);
      toast(done);
    } catch (e) {
      toast(`저장하지 못했습니다: ${e.message}`);
    }
    setSaving(false);
  };
  const saveHr = () => run({ hrNote }, 'HR 검토 메모를 저장했습니다.');
  const confirmHr = () =>
    run(
      { hrNote, status: 'LEADER_APPROVAL' },
      `${c.name} 검토를 확정하고 ${c.leaderName}에게 전달했습니다.`,
    );
  const approve = () =>
    run({ leaderNote, status: 'APPROVED' }, `${c.name} 1차 면접 진행을 승인했습니다.`);
  const hold = () => run({ leaderNote, status: 'ON_HOLD' }, `${c.name} 채용 판단을 보류했습니다.`);

  return (
    <>
      <AiDraftPanel
        title={`${c.name} · AI 적합성 분석 결과`}
        kind="analysis"
        source={`분석 기준: ${jobFile}`}
        generatedAt={formatDateTime(c.analysis.generatedAt)}
        aside={
          <div className="text-right">
            <div className="type-label-sm text-on-surface-variant">종합 적합도</div>
            <div className="type-headline-lg text-primary tabular-nums">{c.score} / 100</div>
          </div>
        }
      >
        <p className="-mt-2 type-body-sm text-on-surface-variant">지원 포지션: {jobTitle}</p>

        <div className="flex flex-col gap-2">
          <h3 className="type-headline-sm text-on-surface">필수 요건 충족 여부</h3>
          <div className="flex flex-col gap-1">
            {c.analysis.requirements.map((r) => {
              const res = REQUIREMENT_RESULT[r.result];
              return (
                <EvidenceItem
                  key={r.title}
                  icon={res.icon}
                  iconClassName={res.iconClass}
                  title={r.title}
                  evidence={r.evidence}
                  status={<StatusPill tone={res.tone}>{res.label}</StatusPill>}
                />
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="type-headline-sm text-on-surface">AI 면접 질문 추천</h3>
          <ol className="flex flex-col gap-1">
            {c.analysis.questions.map((q, i) => (
              <li
                key={q}
                className="rounded-base border border-outline-variant bg-surface-container-lowest p-3 type-body-sm text-on-surface"
              >
                <span className="mr-1.5 type-label-md text-on-ai-container">[검증 질문 {i + 1}]</span>
                {q}
              </li>
            ))}
          </ol>
        </div>
      </AiDraftPanel>

      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
        <HumanReviewPanel
          title="HR 결과 검토 및 수정"
          role="hr"
          owner="박서연 HR 매니저"
          status={
            c.status === 'HR_REVIEW' || c.status === 'REVISION_REQUESTED' ? (
              <StatusPill tone="warning">사람 검토 필수</StatusPill>
            ) : (
              <StatusPill tone="success">검토 확정</StatusPill>
            )
          }
          locked={role !== 'hr' && !decided && ['HR_REVIEW', 'REVISION_REQUESTED'].includes(c.status)}
          footer={
            hrEditable && (
              <>
                <Button variant="secondary" size="sm" onClick={saveHr} disabled={saving}>
                  수정 저장
                </Button>
                <Button size="sm" onClick={confirmHr} disabled={saving || !hrNote.trim()}>
                  검토 확정 및 리더 전달
                </Button>
              </>
            )
          }
        >
          <div>
            <Label htmlFor={`hr-note-${c.id}`} className="type-body-sm font-normal text-on-surface-variant">
              AI 분석 요약 보완 메모 (현업 리더에게 함께 전달됨)
            </Label>
            <Textarea
              id={`hr-note-${c.id}`}
              className="type-body-sm"
              value={hrNote}
              placeholder="AI 분석 결과에 대한 HR 검토 의견을 입력하세요."
              disabled={!hrEditable}
              onChange={(e) => setHrNote(e.target.value)}
            />
          </div>
        </HumanReviewPanel>

        <HumanReviewPanel
          title="현업 리더 채용 판단"
          role="leader"
          owner={c.leaderName}
          status={<StatusPill tone={s.tone}>{s.label}</StatusPill>}
          locked={role !== 'leader' && c.status === 'LEADER_APPROVAL'}
          footer={
            leaderEditable && (
              <>
                <Button variant="secondary" size="sm" onClick={hold} disabled={saving}>
                  보류
                </Button>
                <Button size="sm" onClick={approve} disabled={saving}>
                  1차 면접 진행 승인
                </Button>
              </>
            )
          }
        >
          <div>
            <Label htmlFor={`leader-note-${c.id}`} className="type-body-sm font-normal text-on-surface-variant">
              디자인 리드 검토 의견 ({c.leaderName})
            </Label>
            <Textarea
              id={`leader-note-${c.id}`}
              className="type-body-sm"
              value={leaderNote}
              placeholder={
                c.status === 'HR_REVIEW' || c.status === 'REVISION_REQUESTED'
                  ? 'HR 검토가 확정되면 입력할 수 있습니다.'
                  : '면접 진행 여부 및 중점 확인 사항을 입력하세요.'
              }
              disabled={!leaderEditable}
              onChange={(e) => setLeaderNote(e.target.value)}
            />
          </div>
          {decided && c.decidedAt && <ConfirmedMeta by={c.leaderName} at={formatDateTime(c.decidedAt)} />}
        </HumanReviewPanel>
      </div>
    </>
  );
}
