import { useState } from 'react';
import { fieldId, MAX_EXPERIENCE, MAX_POINTS, type ExperienceItem } from '../../lib/portfolio';
import { addExperience, moveExperience, pathString, removeExperience } from '../../lib/portfolioEdit';
import { ConfirmDialog } from '../ConfirmDialog';
import { Icon } from '../Icon';
import { focusSoon, TextField, TextList, type Run } from './fields';

const ADD_ID = 'pf-experience-add';
const cardId = (i: number) => fieldId(pathString(['experience', i]));

function jobName(job: ExperienceItem, index: number): string {
  const name = [job.role.trim(), job.company.trim()].filter(Boolean).join(' at ');
  return name || `job ${index + 1}`;
}

function JobCard({ job, index, count, run, onDelete }: { job: ExperienceItem; index: number; count: number; run: Run; onDelete: () => void }) {
  const base = ['experience', index] as const;
  const id = cardId(index);
  const name = jobName(job, index);
  const move = (delta: number) => {
    const to = index + delta;
    if (!run((c) => moveExperience(c, index, delta))) return;
    const atEdge = delta < 0 ? to === 0 : to === count - 1;
    const same = delta < 0 ? 'up' : 'down';
    const other = delta < 0 ? 'down' : 'up';
    focusSoon(`${cardId(to)}-${atEdge ? other : same}`);
  };
  return (
    <li>
      <fieldset className="pf-project" id={id} tabIndex={-1}>
        <legend>Experience {index + 1}</legend>
        <div className="pf-grid">
          <TextField label="Role" path={[...base, 'role']} value={job.role} run={run} required placeholder="Senior Software Engineer" />
          <TextField label="Company" path={[...base, 'company']} value={job.company} run={run} required />
          <TextField label="Period" path={[...base, 'period']} value={job.period} run={run} placeholder="2021 – present" hint="Empty hides it." />
          <TextField label="Location" path={[...base, 'location']} value={job.location} run={run} placeholder="Mumbai, India" />
        </div>
        <TextField label="Summary" path={[...base, 'summary']} value={job.summary} run={run} multiline rows={3} />
        <TextList
          title="Points"
          path={[...base, 'points']}
          items={job.points}
          run={run}
          itemLabel={(j) => `Experience ${index + 1} point ${j + 1}`}
          addLabel="Add point"
          multiline
          max={MAX_POINTS}
          hint={`What you built or did there, one per line. Up to ${MAX_POINTS}.`}
        />
        <div className="row wrap end">
          <button type="button" id={`${id}-up`} className="btn small ghost" aria-label={`Move ${name} up`} disabled={index <= 0} onClick={() => move(-1)}>
            <Icon name="up" />
            Up
          </button>
          <button type="button" id={`${id}-down`} className="btn small ghost" aria-label={`Move ${name} down`} disabled={index >= count - 1} onClick={() => move(1)}>
            <Icon name="down" />
            Down
          </button>
          <button type="button" className="btn small danger" onClick={onDelete}>
            <Icon name="trash" />
            Delete job
          </button>
        </div>
      </fieldset>
    </li>
  );
}

/** The experience timeline, newest first: role, company, period, location, summary and points per job. */
export function Experience({ items, run }: { items: readonly ExperienceItem[]; run: Run }) {
  const [toDelete, setToDelete] = useState<number | null>(null);
  const listId = fieldId(pathString(['experience']));
  const full = items.length >= MAX_EXPERIENCE;
  return (
    <div className="stack" id={listId} tabIndex={-1}>
      <div className="row wrap between">
        <p className="small muted">Newest first: the top job is the current one. New jobs are added at the top.</p>
        <button
          type="button"
          id={ADD_ID}
          className="btn"
          disabled={full}
          onClick={() => {
            if (run(addExperience)) focusSoon(fieldId(pathString(['experience', 0, 'role'])));
          }}
        >
          <Icon name="plus" />
          Add job
        </button>
      </div>
      {items.length === 0 ? (
        <p className="small muted">No jobs yet.</p>
      ) : (
        <ol className="pf-list pf-projects">
          {items.map((job, i) => (
            <JobCard key={i} job={job} index={i} count={items.length} run={run} onDelete={() => setToDelete(i)} />
          ))}
        </ol>
      )}
      {toDelete !== null && items[toDelete] && (
        <ConfirmDialog
          title={`Delete “${jobName(items[toDelete], toDelete)}”?`}
          body="The job is removed from the working copy (nothing is saved until you press Save)."
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            const i = toDelete;
            setToDelete(null);
            if (run((c) => removeExperience(c, i))) focusSoon(items.length > 1 ? cardId(Math.min(i, items.length - 2)) : ADD_ID);
          }}
          onClose={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
