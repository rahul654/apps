import { useCallback, useEffect, useState } from 'react';
import { FiDownload, FiExternalLink } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { forgetResume, getResume, peekResume, ResumeError, type ResumeFile } from '../../lib/resume';
import { setResumeInfo, useResumeInfo } from '../../store/resume';
import AppsShowcase from '../AppsShowcase';
import PageHead from '../PageHead';
import ResumeSkeleton from './ResumeSkeleton';
import ResumeViewer from './ResumeViewer';

type FileLoad = { status: 'loading' } | { status: 'empty' } | { status: 'ready'; file: ResumeFile } | { status: 'error'; message: string };

function errorMessage(e: unknown): string {
  if (e instanceof ResumeError && e.kind === 'network') return 'Couldn’t load the resume. Check your connection and try again.';
  if (e instanceof ResumeError && e.kind === 'pdf') return 'The resume file couldn’t be opened.';
  return 'The resume couldn’t be loaded right now. Please try again.';
}

function downloadName(name: string): string {
  return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}

/** A Blob URL for the PDF while the page shows it (Download and Open), revoked afterwards. */
function useBlobUrl(file: ResumeFile | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const made = URL.createObjectURL(new Blob([file.data.slice()], { type: 'application/pdf' }));
    setUrl(made);
    return () => {
      URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [file]);
  return url;
}

export default function Resume() {
  const info = useResumeInfo();
  const [attempt, setAttempt] = useState(0);
  // What to wait for: the info (first visit), nothing (no resume), or this version of the file (any = info unknown).
  const key =
    info.status === 'loading' ? 'wait' : info.status === 'error' ? 'any' : info.resume ? `v:${info.resume.updatedAt}` : 'none';
  const expected = key.startsWith('v:') ? key.slice(2) : undefined;
  const [load, setLoad] = useState<FileLoad>(() => {
    const hit = key === 'wait' || key === 'none' ? null : peekResume(expected);
    return hit ? { status: 'ready', file: hit } : { status: 'loading' };
  });

  useEffect(() => {
    if (key === 'wait') {
      setLoad({ status: 'loading' });
      return;
    }
    if (key === 'none') {
      setLoad({ status: 'empty' });
      return;
    }
    const hit = peekResume(expected);
    if (hit) {
      setLoad((prev) => (prev.status === 'ready' && prev.file === hit ? prev : { status: 'ready', file: hit }));
      return;
    }
    let live = true;
    setLoad({ status: 'loading' });
    getResume(expected).then(
      (file) => {
        if (!live) return;
        if (!file) {
          setLoad({ status: 'empty' });
          setResumeInfo(null);
          return;
        }
        setLoad({ status: 'ready', file });
        setResumeInfo({ name: file.name, size: file.size, updatedAt: file.updatedAt });
      },
      (e: unknown) => live && setLoad({ status: 'error', message: errorMessage(e) }),
    );
    return () => {
      live = false;
    };
  }, [key, expected, attempt]);

  const file = load.status === 'ready' ? load.file : null;
  const url = useBlobUrl(file);
  const onViewerError = useCallback((message: string) => setLoad({ status: 'error', message }), []);
  const retry = () => {
    forgetResume();
    setAttempt((a) => a + 1);
  };

  const actions = file && (
    <div className="resume-actions">
      <a className={`button button-primary${url ? '' : ' is-disabled'}`} href={url ?? undefined} download={downloadName(file.name)} aria-disabled={!url}>
        <FiDownload aria-hidden="true" /> Download
      </a>
      <a className={`button button-ghost${url ? '' : ' is-disabled'}`} href={url ?? undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!url}>
        <FiExternalLink aria-hidden="true" /> Open
      </a>
    </div>
  );

  return (
    <div className="page resume-section">
      <PageHead title="My resume" lead="The full picture of my experience, as a PDF." actions={actions} />
      <div className="container section-tight resume-content">
        {load.status === 'loading' && (
          <div className="resume-viewer">
            <ResumeSkeleton />
          </div>
        )}

        {load.status === 'empty' && (
          <div className="resume-message">
            <p>No resume yet. Please check back soon.</p>
            <Link to="/" className="button button-primary">
              Back to Home
            </Link>
          </div>
        )}

        {load.status === 'error' && (
          <div className="resume-message" role="alert">
            <p>{load.message}</p>
            <button type="button" className="button button-primary" onClick={retry}>
              Try again
            </button>
          </div>
        )}

        {file && <ResumeViewer key={file.updatedAt} data={file.data} onError={onViewerError} />}
      </div>
      <div className="container section">
        <AppsShowcase />
      </div>
    </div>
  );
}
