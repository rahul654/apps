import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { formatDateTime } from '../../lib/format';
import { base64ToBytes, bytesToBase64, checkResumeBytes, checkResumeFile, formatBytes, readBytes, resumeUploadName, type ResumeInfo } from '../../lib/resume';
import { deleteResume, fetchResume, fetchResumeInfo, resumeErrorText, uploadResume } from '../../store/resume';
import { ConfirmDialog } from '../ConfirmDialog';
import { Icon } from '../Icon';

export const RESUME_PAGE_URL = 'https://rahul654.github.io/apps/portfolio/#/resume';

type Info = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; resume: ResumeInfo | null };
type Busy = { kind: 'reading' | 'uploading'; name: string; size: number } | { kind: 'deleting' | 'preview' } | null;
type Message = { kind: 'ok' | 'error'; text: string } | null;

/**
 * The portfolio's resume PDF: shows the current file, uploads/replaces, deletes and previews it.
 * Every action goes to the script at once; none of it is part of the content's Save.
 */
export function ResumeCard() {
  const [info, setInfo] = useState<Info>({ status: 'loading' });
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<Message>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewUrl = useRef<string | null>(null);

  const load = useCallback(async () => {
    setInfo({ status: 'loading' });
    try {
      setInfo({ status: 'ready', resume: await fetchResumeInfo() });
    } catch (err) {
      setInfo({ status: 'error', message: resumeErrorText(err) });
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    };
  }, [load]);

  const resume = info.status === 'ready' ? info.resume : null;
  const working = busy !== null;

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMessage(null);
    const problem = checkResumeFile(file);
    if (problem) {
      setMessage({ kind: 'error', text: problem });
      return;
    }
    setBusy({ kind: 'reading', name: file.name, size: file.size });
    try {
      const bytes = await readBytes(file);
      const bad = checkResumeBytes(bytes);
      if (bad) {
        setMessage({ kind: 'error', text: bad });
        return;
      }
      const data = bytesToBase64(bytes);
      setBusy({ kind: 'uploading', name: file.name, size: bytes.length });
      const uploaded = await uploadResume(resumeUploadName(file.name), data);
      setInfo({ status: 'ready', resume: uploaded });
      setMessage({ kind: 'ok', text: `Uploaded ${uploaded.name}. The portfolio shows it now.` });
    } catch (err) {
      setMessage({ kind: 'error', text: `Couldn’t upload ${file.name}: ${resumeErrorText(err)}` });
    } finally {
      setBusy(null);
    }
  };

  const preview = async () => {
    setMessage(null);
    setBlockedUrl(null);
    // Opened during the click, so popup blockers allow it; the PDF goes in once it has arrived.
    const win = window.open('', '_blank');
    if (win) {
      try {
        win.document.title = 'Loading the resume…';
        win.document.body.textContent = 'Loading the resume…';
      } catch {
        /* a browser that doesn't give the blank tab's document: it just stays blank */
      }
    }
    setBusy({ kind: 'preview' });
    try {
      const file = await fetchResume();
      if (!file) {
        win?.close();
        setInfo({ status: 'ready', resume: null });
        setMessage({ kind: 'error', text: 'There’s no resume any more.' });
        return;
      }
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
      const url = URL.createObjectURL(new Blob([base64ToBytes(file.data) as BlobPart], { type: 'application/pdf' }));
      previewUrl.current = url;
      if (win && !win.closed) win.location.href = url;
      else setBlockedUrl(url);
    } catch (err) {
      win?.close();
      setMessage({ kind: 'error', text: `Couldn’t open the resume: ${resumeErrorText(err)}` });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setConfirmDelete(false);
    setMessage(null);
    setBusy({ kind: 'deleting' });
    try {
      await deleteResume();
      setInfo({ status: 'ready', resume: null });
      setBlockedUrl(null);
      setMessage({ kind: 'ok', text: 'Deleted. The portfolio no longer shows a resume.' });
    } catch (err) {
      setMessage({ kind: 'error', text: `Couldn’t delete the resume: ${resumeErrorText(err)}` });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="card pf-section resume-card" id="pf-resume" aria-labelledby="pf-resume-h" aria-busy={working || info.status === 'loading'}>
      <div className="section-head">
        <div className="section-title">
          <h2 id="pf-resume-h">Resume</h2>
          <p className="small muted">One PDF, shown on the portfolio’s Resume page. Uploading or deleting goes live at once; it isn’t part of Save.</p>
        </div>
        <span className="tag accent">Saved at once</span>
      </div>

      {message && (
        <div className={`banner ${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
          <Icon name={message.kind === 'error' ? 'alert' : 'check'} />
          <span className="grow break">{message.text}</span>
          <button type="button" className="icon-btn sm" aria-label="Dismiss" onClick={() => setMessage(null)}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      <div className="resume-file">
        <span className={`file-tile${resume ? '' : ' empty'}`} aria-hidden="true">
          <Icon name="file" size={24} />
        </span>
        <div className="resume-text" role="status">
          {info.status === 'loading' ? (
            <>
              <span className="sr-only">Checking the resume…</span>
              <span className="skeleton line" />
              <span className="skeleton line short" />
            </>
          ) : info.status === 'error' ? (
            <>
              <span className="resume-name">Couldn’t check the resume</span>
              <span className="small error-text break">{info.message}</span>
            </>
          ) : resume ? (
            <>
              <span className="resume-name break">{resume.name}</span>
              <span className="small muted">
                {formatBytes(resume.size)} · updated {formatDateTime(resume.updatedAt)}
              </span>
            </>
          ) : (
            <>
              <span className="resume-name">No resume yet</span>
              <span className="small muted">Upload a PDF of up to 5 MB.</span>
            </>
          )}
        </div>
      </div>

      {busy && busy.kind !== 'preview' && (
        <div className="progress-row" role="status">
          <span className="spinner" aria-hidden="true" />
          <span className="small">
            {busy.kind === 'reading'
              ? `Reading ${busy.name}…`
              : busy.kind === 'uploading'
                ? `Uploading ${busy.name} (${formatBytes(busy.size)})…`
                : 'Deleting the resume…'}
          </span>
          <span className="progress" aria-hidden="true">
            <span />
          </span>
        </div>
      )}

      {blockedUrl && (
        <p className="small">
          The browser blocked the new tab.{' '}
          <a href={blockedUrl} target="_blank" rel="noopener noreferrer">
            Open the PDF
          </a>
        </p>
      )}

      <div className="row wrap resume-actions">
        {info.status === 'error' && (
          <button type="button" className="btn" onClick={() => void load()} disabled={working}>
            Try again
          </button>
        )}
        <button type="button" className={`btn${resume ? '' : ' primary'}`} onClick={() => fileRef.current?.click()} disabled={working || info.status === 'loading'}>
          <Icon name="upload" />
          {resume ? 'Replace' : 'Upload PDF'}
        </button>
        {resume && (
          <>
            <button type="button" className="btn" onClick={() => void preview()} disabled={working}>
              {busy?.kind === 'preview' ? <span className="spinner" aria-hidden="true" /> : <Icon name="eye" />}
              Preview
            </button>
            <a className="btn" href={RESUME_PAGE_URL} target="_blank" rel="noopener noreferrer">
              <Icon name="external" />
              View on site
            </a>
            <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)} disabled={working}>
              <Icon name="trash" />
              Delete
            </button>
          </>
        )}
      </div>
      <input
        ref={fileRef}
        id="pf-resume-file"
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void onPick(e)}
      />
      {confirmDelete && resume && (
        <ConfirmDialog
          title="Delete the resume?"
          body={`${resume.name} is removed from the portfolio at once. A copy stays in the backups.`}
          confirmLabel="Delete"
          danger
          onConfirm={remove}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </section>
  );
}
