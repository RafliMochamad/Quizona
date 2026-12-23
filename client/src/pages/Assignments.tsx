import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, CalendarClock, CheckCircle2, ClipboardList, Clock, Copy, ExternalLink, Link2, Plus, Timer, Trash2, Users } from 'lucide-react';
import { Badge, Button, Card, ConfirmDialog, CoverImage, EmptyState, PageLoader, ProgressBar } from '../components/ui';
import { assignmentApi } from '../services/api';
import type { Assignment } from '../types';
import { formatDate, formatDateTime, getErrorMessage, timeAgo } from '../utils/format';

export default function Assignments() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = useState<Assignment | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['assignments'], queryFn: assignmentApi.list });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => assignmentApi.remove(id),
    onSuccess: () => {
      toast.success('Assignment deleted.');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['assignments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const copyLink = async (a: Assignment) => {
    const url = `${window.location.origin}/assignment/${a.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(a.id);
      toast.success('Assignment link copied!');
      setTimeout(() => setCopiedId((c) => (c === a.id ? null : c)), 1800);
    } catch {
      toast.error('Could not copy. Copy the link manually.');
    }
  };

  if (isLoading) return <PageLoader label="Loading assignments..." />;
  if (isError) {
    return <EmptyState title="Could not load assignments" description="Check your connection and try again." action={<Button onClick={() => refetch()}>Try again</Button>} />;
  }

  const assignments = data?.assignments || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Assignments</h1>
          <p className="mt-1 text-sm text-muted">Share a code so players can complete a quiz at their own pace, with an optional deadline and time limit.</p>
        </div>
        <Button onClick={() => navigate('/library')}>
          <Plus className="h-4 w-4" /> Assign a quiz
        </Button>
      </div>

      {assignments.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="No assignments yet"
          description="Open one of your quizzes in My Library and choose Assign, or use the button below to pick a quiz."
          action={<Button onClick={() => navigate('/library')}>Choose a quiz to assign</Button>}
        />
      ) : (
        <div className="space-y-5">
          {assignments.map((a) => {
            const url = `${window.location.origin}/assignment/${a.code}`;
            const total = a.participants.length;
            const completed = a.participants.filter((p) => p.status === 'COMPLETED').length;
            const closed = !!a.deadline && new Date(a.deadline).getTime() < Date.now();
            const maxScore = a.participants[0]?.maxScore || 0;
            return (
              <Card key={a.id} className="overflow-hidden">
                <div className="flex flex-col gap-4 border-b border-primary-100/70 p-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-4">
                    <CoverImage src={a.quiz.coverImage} title={a.quiz.title} theme={a.quiz.theme} className="h-20 w-28 shrink-0 sm:h-24 sm:w-36" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/quiz/${a.quiz.id}`} className="truncate text-lg font-extrabold hover:text-primary">{a.quiz.title}</Link>
                        <Badge variant={closed ? 'danger' : 'success'}>{closed ? 'Closed' : 'Open'}</Badge>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-muted">
                        <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> Created {timeAgo(a.createdAt)}</span>
                        <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {total} {total === 1 ? 'participant' : 'participants'} · {completed} completed</span>
                        {a.timeLimitSec ? (
                          <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5" /> {Math.round(a.timeLimitSec / 60)} min limit</span>
                        ) : (
                          <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5" /> No time limit</span>
                        )}
                        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {a.deadline ? `Due ${formatDateTime(a.deadline)}` : 'No deadline'}</span>
                      </div>
                      {total > 0 && (
                        <div className="mt-3 flex items-center gap-2">
                          <ProgressBar value={(completed / total) * 100} className="h-2 max-w-[220px]" barClassName="bg-success" />
                          <span className="text-xs font-bold text-muted">{Math.round((completed / total) * 100)}% done</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => copyLink(a)}>
                      {copiedId === a.id ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copiedId === a.id ? 'Copied' : 'Copy link'}
                    </Button>
                    <a href={url} target="_blank" rel="noreferrer noopener">
                      <Button size="sm" variant="outline">
                        <ExternalLink className="h-3.5 w-3.5" /> Open
                      </Button>
                    </a>
                    <Button size="sm" variant="ghost" className="text-danger hover:bg-red-50 hover:text-danger" onClick={() => setDeleteTarget(a)} aria-label={`Delete assignment for ${a.quiz.title}`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid gap-5 p-5 lg:grid-cols-[1fr_1.6fr]">
                  <div className="rounded-2xl bg-gradient-to-br from-primary-50 via-white to-primary-50 p-4 text-center ring-1 ring-primary-100">
                    <p className="text-[11px] font-extrabold uppercase tracking-widest text-muted">Assignment code</p>
                    <p className="mt-1 select-all text-3xl font-extrabold tracking-[0.18em] text-primary">{a.code}</p>
                    <p className="mt-2 flex items-center justify-center gap-1 break-all text-[11px] font-medium text-muted">
                      <Link2 className="h-3 w-3 shrink-0" /> {url}
                    </p>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-muted">Participants</p>
                    {a.participants.length === 0 ? (
                      <div className="rounded-2xl border-2 border-dashed border-primary-100 px-4 py-6 text-center text-sm text-muted">
                        No one has joined yet. Share the code <span className="font-bold text-ink">{a.code}</span> or the link above.
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-2xl border border-primary-100/80">
                        <div className="grid grid-cols-[1.4fr_0.9fr_0.7fr_1fr] gap-2 bg-canvas/70 px-4 py-2 text-[10px] font-extrabold uppercase tracking-wider text-muted">
                          <span>Nickname</span>
                          <span>Status</span>
                          <span>Score</span>
                          <span>Finished</span>
                        </div>
                        <div className="max-h-64 divide-y divide-primary-100/60 overflow-y-auto">
                          {a.participants.map((p) => (
                            <div key={p.id} className="grid grid-cols-[1.4fr_0.9fr_0.7fr_1fr] items-center gap-2 px-4 py-2.5 text-sm">
                              <span className="truncate font-bold">{p.nickname}</span>
                              <span>
                                <Badge variant={p.status === 'COMPLETED' ? 'success' : 'warning'}>{p.status === 'COMPLETED' ? 'Completed' : 'In progress'}</Badge>
                              </span>
                              <span className="font-extrabold text-primary">{p.score}{maxScore ? <span className="font-semibold text-muted">/{maxScore}</span> : null}</span>
                              <span className="truncate text-xs text-muted">{p.completedAt ? formatDate(p.completedAt) : '-'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-soft">
        <p className="text-sm text-muted">Want to create a new assignment? Pick a quiz from your library first.</p>
        <Link to="/library">
          <Button variant="secondary">
            Go to My Library <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title="Delete this assignment?"
        message={`The code ${deleteTarget?.code || ''} will stop working and all participant progress for it will be removed.`}
        confirmLabel="Delete assignment"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
