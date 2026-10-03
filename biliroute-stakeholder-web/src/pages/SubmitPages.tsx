import { useCallback, useMemo } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { services } from '../api/api.ts';
import DestinationForm from '../components/destination/DestinationForm.tsx';
import { EmptyState, ErrorBanner, Loading } from '../components/common/ui.tsx';
import { useAssignment } from '../lib/useAssignment.ts';
import { useAsync } from '../lib/useAsync.ts';
import { destinationToForm, emptyFormValues, overlayProposal } from '../lib/proposal.ts';
import type { Destination, Submission } from '../types/index.ts';

const toList = (msg: string) => ({ state: { flash: msg } });

/** Propose changes to the assigned destination. Sends only fields that differ from the live record. */
export function EditDestinationPage() {
  const a = useAssignment();
  const nav = useNavigate();
  const original = useMemo(() => (a.data?.kind === 'assigned' ? destinationToForm(a.data.destination) : null), [a.data]);

  if (a.loading) return <Loading />;
  if (a.error) return <ErrorBanner message={a.error.message} onRetry={a.reload} />;
  if (a.data?.kind === 'unassigned') return <Navigate to="/my-destination/new" replace />;
  if (a.data?.kind === 'dangling' || !original) {
    return <div className="banner warn" role="alert">Your assigned destination no longer exists. Contact the Tourism Office.</div>;
  }
  return (
    <div className="stack">
      <div>
        <h1>Propose changes</h1>
        <p className="muted">Only the fields you change are sent. The live destination stays as it is until the Tourism Office approves.</p>
      </div>
      <DestinationForm
        mode="edit" initial={original} original={original}
        submitLabel="Review changes" confirmTitle="Submit these changes for review?"
        confirmNote={<p>Only the fields below will be proposed. Nothing is published until the Tourism Office approves it.</p>}
        send={(p) => services.createSubmission('edit', p, a.data?.kind === 'assigned' ? a.data.destination._id : undefined)}
        onDone={() => nav('/submissions', toList('Your changes were submitted and are pending Tourism Office review. They are not live yet.'))}
        onCancel={() => nav('/my-destination')}
      />
    </div>
  );
}

/** Propose a NEW destination. Only for unassigned stakeholders; the frontend never assigns anything. */
export function CreateDestinationPage() {
  const a = useAssignment();
  const nav = useNavigate();
  const initial = useMemo(() => emptyFormValues(), []);

  if (a.loading) return <Loading />;
  if (a.error) return <ErrorBanner message={a.error.message} onRetry={a.reload} />;
  if (a.data?.kind === 'assigned') {
    return (
      <EmptyState title="You already manage a destination">
        Each stakeholder manages one destination. <Link to="/my-destination/edit">Propose changes to it</Link> instead.
      </EmptyState>
    );
  }
  if (a.data?.kind === 'dangling') {
    return <div className="banner warn" role="alert">Your account points at a destination that no longer exists. Contact the Tourism Office before proposing a new one.</div>;
  }
  return (
    <div className="stack">
      <div>
        <h1>Propose a new destination</h1>
        <div className="banner info">
          A new destination is created as a <strong>draft</strong> only after the Tourism Office reviews and approves it. It will not be public until they publish it.
        </div>
      </div>
      <DestinationForm
        mode="create" initial={initial}
        submitLabel="Review submission" confirmTitle="Submit this destination for review?"
        confirmNote={<p>This sends a <strong>proposal</strong>. It is not published and nothing is created until the Tourism Office approves it.</p>}
        send={(p) => services.createSubmission('create', p)}
        onDone={() => nav('/submissions', toList('Your new destination was submitted and is pending Tourism Office review. It is not published.'))}
        onCancel={() => nav('/')}
      />
    </div>
  );
}

/** Correct and resubmit a REJECTED submission (same submission id, via the resubmit endpoint). */
export function ResubmitPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const load = useCallback(async (): Promise<{ sub: Submission | null; dest: Destination | null; dangling: boolean }> => {
    const subs = await services.mySubmissions();
    const sub = subs.find((s) => s._id === id) ?? null;
    if (!sub || sub.submissionType !== 'edit' || sub.status !== 'rejected') return { sub, dest: null, dangling: false };
    try {
      return { sub, dest: await services.myDestination(), dangling: false };
    } catch (e) {
      if (e && typeof e === 'object' && 'status' in e && (e as { status: number }).status === 404) return { sub, dest: null, dangling: true };
      throw e;
    }
  }, [id]);
  const r = useAsync(load);

  const forms = useMemo(() => {
    const sub = r.data?.sub;
    if (!sub) return null;
    if (sub.submissionType === 'create') return { initial: destinationToForm(sub.proposedData as Partial<Destination>), original: undefined };
    if (!r.data?.dest) return null;
    return { initial: destinationToForm(overlayProposal(r.data.dest, sub.proposedData)), original: destinationToForm(r.data.dest) };
  }, [r.data]);

  if (r.loading) return <Loading />;
  if (r.error) return <ErrorBanner message={r.error.message} onRetry={r.reload} />;
  const sub = r.data?.sub;
  if (!sub) return <EmptyState title="Submission not found">It may belong to another account. <Link to="/submissions">Back to submissions</Link></EmptyState>;
  if (sub.status !== 'rejected') {
    return <EmptyState title="Only rejected submissions can be resubmitted">This one is {sub.status}. <Link to="/submissions">Back to submissions</Link></EmptyState>;
  }
  if (r.data?.dangling || !forms) {
    return <div className="banner warn" role="alert">The destination this edit belonged to no longer exists, so it cannot be resubmitted.</div>;
  }

  return (
    <div className="stack">
      <div>
        <h1>Correct and resubmit</h1>
        <div className="banner warn"><strong>Reviewer notes:</strong> {sub.reviewNotes ?? 'No notes were left.'}</div>
      </div>
      <DestinationForm
        mode={sub.submissionType} initial={forms.initial} original={forms.original}
        submitLabel="Review resubmission" confirmTitle="Resubmit for review?"
        confirmNote={<p>This <strong>replaces the previous proposal</strong> on the same submission and sends it back to the Tourism Office as pending.</p>}
        send={(p) => services.resubmit(sub._id, p)}
        onDone={() => nav('/submissions', toList('Your corrected submission was resubmitted and is pending review again.'))}
        onCancel={() => nav('/submissions')}
      />
    </div>
  );
}
