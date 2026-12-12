import { useState } from 'react';
import { fieldId, isUrlOk, type Project } from '../../lib/portfolio';
import { addItem, moveItem, newProject, pathString, removeItem } from '../../lib/portfolioEdit';
import { ConfirmDialog } from '../ConfirmDialog';
import { Icon } from '../Icon';
import { focusSoon, TextField, type Run } from './fields';

/** The image as the page will show it; a link that doesn't load gets a hint. Keyed by URL by the caller. */
function ImagePreview({ url }: { url: string }) {
  const [broken, setBroken] = useState(false);
  if (!url) return <div className="pf-thumb">No image: the page shows its placeholder.</div>;
  if (!isUrlOk(url)) return <div className="pf-thumb">Enter a full image link to see it here.</div>;
  if (broken) {
    return (
      <div className="pf-thumb broken" role="note">
        Couldn’t load this image. Check that the link opens the image file itself (not a page around it).
      </div>
    );
  }
  return <img className="pf-thumb" src={url} alt="Project image preview" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
}

function ProjectCard({ project, index, count, run, onDelete }: { project: Project; index: number; count: number; run: Run; onDelete: () => void }) {
  const base = ['projects', index] as const;
  const cardId = fieldId(pathString(base));
  const idAt = (i: number) => fieldId(pathString(['projects', i]));
  const name = project.title.trim() || `project ${index + 1}`;
  const move = (delta: number) => {
    const to = index + delta;
    if (!run((c) => moveItem(c, ['projects'], index, delta))) return;
    const atEdge = delta < 0 ? to === 0 : to === count - 1;
    const same = delta < 0 ? 'up' : 'down';
    const other = delta < 0 ? 'down' : 'up';
    focusSoon(`${idAt(to)}-${atEdge ? other : same}`);
  };
  return (
    <li>
      <fieldset className="pf-project" id={cardId} tabIndex={-1}>
        <legend>Project {index + 1}</legend>
        <TextField label="Title" path={[...base, 'title']} value={project.title} run={run} required />
        <TextField label="Description" path={[...base, 'description']} value={project.description} run={run} multiline rows={4} />
        <div className="pf-grid">
          <TextField label="GitHub link" path={[...base, 'githubLink']} value={project.githubLink} run={run} url placeholder="https://github.com/…" hint="Empty hides the button." />
          <TextField label="Demo link" path={[...base, 'demoLink']} value={project.demoLink} run={run} url placeholder="https://…" hint="Empty hides the button." />
        </div>
        <div className="pf-project-media">
          <TextField label="Image URL" path={[...base, 'image']} value={project.image} run={run} url placeholder="https://…/image.jpg" />
          <ImagePreview key={project.image} url={project.image} />
        </div>
        <div className="row wrap end">
          <button type="button" id={`${cardId}-up`} className="btn small ghost" aria-label={`Move ${name} up`} disabled={index <= 0} onClick={() => move(-1)}>
            <Icon name="up" />
            Up
          </button>
          <button type="button" id={`${cardId}-down`} className="btn small ghost" aria-label={`Move ${name} down`} disabled={index >= count - 1} onClick={() => move(1)}>
            <Icon name="down" />
            Down
          </button>
          <button type="button" className="btn small danger" onClick={onDelete}>
            <Icon name="trash" />
            Delete project
          </button>
        </div>
      </fieldset>
    </li>
  );
}

/** The project cards: title, description, links and image; add, delete (asks first), reorder. */
export function Projects({ projects, run }: { projects: readonly Project[]; run: Run }) {
  const [toDelete, setToDelete] = useState<number | null>(null);
  const listId = fieldId(pathString(['projects']));
  return (
    <div className="stack" id={listId} tabIndex={-1}>
      {projects.length === 0 ? (
        <p className="small muted">No projects yet.</p>
      ) : (
        <ol className="pf-list pf-projects">
          {projects.map((p, i) => (
            <ProjectCard key={i} project={p} index={i} count={projects.length} run={run} onDelete={() => setToDelete(i)} />
          ))}
        </ol>
      )}
      <div>
        <button
          type="button"
          id="pf-project-add"
          className="btn"
          onClick={() => {
            if (run((c) => addItem(c, ['projects'], newProject()))) focusSoon(fieldId(pathString(['projects', projects.length, 'title'])));
          }}
        >
          <Icon name="plus" />
          Add project
        </button>
      </div>
      {toDelete !== null && projects[toDelete] && (
        <ConfirmDialog
          title={`Delete “${projects[toDelete].title || `Project ${toDelete + 1}`}”?`}
          body="The project is removed from the working copy (nothing is saved until you press Save)."
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            const i = toDelete;
            setToDelete(null);
            if (run((c) => removeItem(c, ['projects'], i))) focusSoon(projects.length > 1 ? fieldId(pathString(['projects', Math.min(i, projects.length - 2)])) : 'pf-project-add');
          }}
          onClose={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
