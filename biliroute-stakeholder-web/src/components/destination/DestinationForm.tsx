import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog, ErrorBanner } from '../common/ui.tsx';
import { ApiError } from '../../lib/errors.ts';
import { mapBackendErrors } from '../../lib/errors.ts';
import {
  displayValue, flattenProposal, pathLabel, validateCreate, validateEdit,
  type FieldErrors, type FormValues,
} from '../../lib/proposal.ts';
import { DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES, type ProposedData, type Submission } from '../../types/index.ts';

interface Props {
  mode: 'create' | 'edit';
  initial: FormValues;
  /** Edit only: the live destination as a form, used to compute the minimal diff. */
  original?: FormValues;
  submitLabel: string;
  confirmTitle: string;
  confirmNote: ReactNode;
  send: (proposal: ProposedData) => Promise<Submission>;
  onDone: (s: Submission) => void;
  onCancel: () => void;
}

const idOf = (key: string) => `f-${key.replace(/\./g, '-')}`;

const ErrorsContext = createContext<FieldErrors>({});

// Module-level (NOT declared inside the form): a component created during render would remount on every keystroke and steal focus.
function Field({ k, label, hint, children }: { k: string; label: string; hint?: string; children: (p: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const err = useContext(ErrorsContext)[k];
  const id = idOf(k);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': !!err, 'aria-describedby': err ? `${id}-e` : hint ? `${id}-h` : undefined })}
      {hint && !err && <span className="hint" id={`${id}-h`}>{hint}</span>}
      {err && <span className="err" id={`${id}-e`}>{err}</span>}
    </div>
  );
}

export default function DestinationForm({ mode, initial, original, submitLabel, confirmTitle, confirmNote, send, onDone, onCancel }: Props) {
  const [v, setV] = useState<FormValues>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [apiMessage, setApiMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<ProposedData | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  const set = <K extends keyof FormValues>(k: K, val: FormValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const listSet = <K extends 'otherFees' | 'packages' | 'gallery'>(k: K, i: number, patch: Partial<FormValues[K][number]>) =>
    setV((p) => ({ ...p, [k]: p[k].map((x, j) => (j === i ? { ...x, ...patch } : x)) as FormValues[K] }));
  const listDel = (k: 'otherFees' | 'packages' | 'gallery', i: number) =>
    setV((p) => ({ ...p, [k]: p[k].filter((_, j) => j !== i) as never }));

  const showErrors = (errs: FieldErrors, gen: string[], msg: string | null) => {
    setErrors(errs); setGeneral(gen); setApiMessage(msg);
    requestAnimationFrame(() => summaryRef.current?.focus());
  };

  const review = () => {
    setApiMessage(null);
    const { built, errors: errs } = mode === 'edit' && original
      ? validateEdit(original, v, DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES)
      : validateCreate(v, DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES);
    if (Object.keys(errs).length > 0) { showErrors(errs, [], null); return; }
    if (Object.keys(built.proposal).length === 0) { showErrors({}, ['You have not changed anything. Edit at least one field before submitting.'], null); return; }
    setErrors({}); setGeneral([]);
    setPending(built.proposal);
  };

  const confirm = async () => {
    if (!pending || lock.current) return; // ref lock: a fast double-click cannot send twice
    lock.current = true; setBusy(true);
    try {
      const s = await send(pending);
      onDone(s); // navigate only after the API confirmed
    } catch (e) {
      setPending(null);
      if (e instanceof ApiError) {
        const mapped = mapBackendErrors(e.fieldErrors);
        showErrors(mapped.fieldErrors, mapped.general, e.message);
      } else showErrors({}, [], 'Something went wrong. Nothing was submitted.');
    } finally { lock.current = false; setBusy(false); }
  };

  const summary = Object.entries(errors);
  const hasProblems = summary.length > 0 || general.length > 0 || apiMessage;

  // ---- field helpers -------------------------------------------------------
  const text = (k: string, label: string, key: keyof FormValues, hint?: string, type = 'text') => (
    <Field k={k} label={label} hint={hint}>{(p) => <input {...p} type={type} value={v[key] as string} onChange={(e) => set(key, e.target.value as never)} />}</Field>
  );
  const num = (k: string, label: string, key: keyof FormValues, hint?: string) => text(k, label, key, hint, 'text');
  const area = (k: string, label: string, key: keyof FormValues, hint?: string, rows = 4) => (
    <Field k={k} label={label} hint={hint}>{(p) => <textarea {...p} rows={rows} value={v[key] as string} onChange={(e) => set(key, e.target.value as never)} />}</Field>
  );

  const flat = pending ? flattenProposal(pending) : [];

  return (
    <ErrorsContext.Provider value={errors}>
    <form onSubmit={(e) => { e.preventDefault(); review(); }} noValidate>
      {hasProblems && (
        <div ref={summaryRef} tabIndex={-1} style={{ marginBottom: '1rem' }}>
          <ErrorBanner
            message={apiMessage ?? (summary.length + general.length > 0 ? 'Please fix the following before submitting:' : 'Please check the form.')}
            details={[...general, ...summary.map(([k, m]) => `${k.replace(/\./g, ' › ')}: ${m}`)]}
          />
        </div>
      )}

      <fieldset>
        <legend>Basics</legend>
        {text('name', 'Name *', 'name')}
        <Field k="category" label="Category *">
          {(p) => (
            <select {...p} value={v.category} onChange={(e) => set('category', e.target.value)}>
              <option value="">Select…</option>
              {DESTINATION_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </Field>
        {area('description', 'Description', 'description')}
      </fieldset>

      <fieldset>
        <legend>Location</legend>
        <div className="cols">
          {text('municipality', 'Municipality *', 'municipality')}
          {text('barangay', 'Barangay', 'barangay')}
          {text('province', 'Province', 'province')}
          {text('region', 'Region', 'region')}
        </div>
        <div className="cols">
          {num('latitude', 'Latitude *', 'latitude', '-90 to 90')}
          {num('longitude', 'Longitude *', 'longitude', '-180 to 180')}
        </div>
        {errors.geoJson && <p className="err" role="alert" style={{ color: 'var(--bad)' }}>{errors.geoJson}</p>}
      </fieldset>

      <fieldset>
        <legend>Fees (PHP)</legend>
        <div className="cols">
          {num('entrance', 'Entrance fee', 'entrance', 'Use 0 if free')}
          {num('environmental', 'Environmental fee', 'environmental', 'Use 0 if none')}
          {num('cottage', 'Cottage fee', 'cottage', 'Leave blank if not applicable')}
        </div>
        <h3>Other fees</h3>
        {v.otherFees.map((f, i) => (
          <div className="list-item" key={i}>
            <div className="cols">
              <Field k={`otherFees.${i}.label`} label="Label">{(p) => <input {...p} value={f.label} onChange={(e) => listSet('otherFees', i, { label: e.target.value })} />}</Field>
              <Field k={`otherFees.${i}.amount`} label="Amount">{(p) => <input {...p} value={f.amount} onChange={(e) => listSet('otherFees', i, { amount: e.target.value })} />}</Field>
            </div>
            <button type="button" className="btn small secondary" onClick={() => listDel('otherFees', i)}>Remove fee</button>
          </div>
        ))}
        <button type="button" className="btn small secondary" onClick={() => setV((p) => ({ ...p, otherFees: [...p.otherFees, { label: '', amount: '' }] }))}>Add other fee</button>
      </fieldset>

      <fieldset>
        <legend>Travel information</legend>
        <div className="cols">
          {text('travelTime', 'Travel time from Naval', 'travelTime')}
          {num('fare', 'Estimated fare from Naval', 'fare')}
          {text('mobileSignal', 'Mobile signal', 'mobileSignal')}
          {text('bestSeason', 'Best visiting season', 'bestSeason')}
          <Field k="difficulty" label="Difficulty">
            {(p) => (
              <select {...p} value={v.difficulty} onChange={(e) => set('difficulty', e.target.value)}>
                <option value="">Not set</option>
                {TRAVEL_DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            )}
          </Field>
        </div>
        {area('transportModes', 'Transport modes', 'transportModesText', 'One per line', 3)}
      </fieldset>

      <fieldset>
        <legend>Visitor content</legend>
        {area('thingsToDo', 'Things to do', 'thingsToDoText', 'One per line', 3)}
        {area('whatToBring', 'What to bring', 'whatToBringText', 'One per line', 3)}
        {area('safetyReminders', 'Safety reminders', 'safetyRemindersText', 'One per line', 3)}
      </fieldset>

      <fieldset>
        <legend>Tour packages</legend>
        {errors.packages && <p role="alert" style={{ color: 'var(--bad)' }}>{errors.packages}</p>}
        {v.packages.map((pk, i) => (
          <div className="list-item" key={i}>
            <div className="cols">
              <Field k={`packages.${i}.name`} label="Package name *">{(p) => <input {...p} value={pk.name} onChange={(e) => listSet('packages', i, { name: e.target.value })} />}</Field>
              <Field k={`packages.${i}.price`} label="Price per person *">{(p) => <input {...p} value={pk.price} onChange={(e) => listSet('packages', i, { price: e.target.value })} />}</Field>
              <Field k={`packages.${i}.duration`} label="Duration *">{(p) => <input {...p} value={pk.duration} onChange={(e) => listSet('packages', i, { duration: e.target.value })} />}</Field>
            </div>
            <Field k={`packages.${i}.inclusions`} label="Inclusions" hint="One per line">{(p) => <textarea {...p} rows={2} value={pk.inclusionsText} onChange={(e) => listSet('packages', i, { inclusionsText: e.target.value })} />}</Field>
            <label className="check"><input type="checkbox" checked={pk.isPopular} onChange={(e) => listSet('packages', i, { isPopular: e.target.checked })} /> Popular package</label>{' '}
            <button type="button" className="btn small secondary" onClick={() => listDel('packages', i)}>Remove package</button>
          </div>
        ))}
        <button type="button" className="btn small secondary" onClick={() => setV((p) => ({ ...p, packages: [...p.packages, { name: '', price: '', duration: '', inclusionsText: '', isPopular: false }] }))}>Add package</button>
      </fieldset>

      <fieldset>
        <legend>Gallery</legend>
        <p className="hint muted small">Images are added by URL. Uploading files is not available yet.</p>
        {errors.gallery && <p role="alert" style={{ color: 'var(--bad)' }}>{errors.gallery}</p>}
        {v.gallery.map((g, i) => (
          <div className="list-item" key={i}>
            <div className="cols">
              <Field k={`gallery.${i}.url`} label="Image URL *">{(p) => <input {...p} value={g.url} onChange={(e) => listSet('gallery', i, { url: e.target.value })} />}</Field>
              <Field k={`gallery.${i}.caption`} label="Caption">{(p) => <input {...p} value={g.caption} onChange={(e) => listSet('gallery', i, { caption: e.target.value })} />}</Field>
            </div>
            <label className="check"><input type="checkbox" checked={g.isPrimary} onChange={(e) => listSet('gallery', i, { isPrimary: e.target.checked })} /> Primary image</label>{' '}
            <button type="button" className="btn small secondary" onClick={() => listDel('gallery', i)}>Remove image</button>
          </div>
        ))}
        <button type="button" className="btn small secondary" onClick={() => setV((p) => ({ ...p, gallery: [...p.gallery, { url: '', caption: '', isPrimary: false }] }))}>Add image</button>
      </fieldset>

      <div className="form-actions">
        <button className="btn" type="submit" disabled={busy}>{submitLabel}</button>
        <button className="btn secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>

      {pending && (
        <ConfirmDialog title={confirmTitle} confirmLabel="Submit for review" busy={busy} onConfirm={confirm} onCancel={() => setPending(null)}>
          <div className="stack">
            <div>{confirmNote}</div>
            <div className="table-wrap">
              <table>
                <thead><tr><th scope="col">Field</th><th scope="col">Value sent</th></tr></thead>
                <tbody>{flat.map(([path, val]) => <tr key={path}><td>{pathLabel(path)}</td><td>{displayValue(val)}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        </ConfirmDialog>
      )}
    </form>
    </ErrorsContext.Provider>
  );
}
