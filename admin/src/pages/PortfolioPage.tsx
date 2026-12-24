import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Banner, EditorHeader, LoadingPage, SaveBar } from '../components/EditorChrome';
import { Icon } from '../components/Icon';
import { TextField, TextList, type Run } from '../components/portfolio/fields';
import { HistoryDialog } from '../components/portfolio/HistoryDialog';
import { Experience } from '../components/portfolio/Experience';
import { Highlights } from '../components/portfolio/Highlights';
import { IconList } from '../components/portfolio/IconList';
import { Projects } from '../components/portfolio/Projects';
import { ResumeCard } from '../components/portfolio/ResumeCard';
import { SocialLinks } from '../components/portfolio/SocialLinks';
import seedJson from '../data/portfolio-seed.json';
import { fieldId, friendlyMessage, parentPath, parsePortfolio, PortfolioError, type PortfolioContent } from '../lib/portfolio';
import { setAt } from '../lib/portfolioEdit';
import { Reveal } from '../lib/motion/motion';
import { useStore } from '../store/createStore';
import { discard, dismissConflict, edit, loadPortfolio, portfolio, replaceWorking, save } from '../store/portfolio';

const SITE_URL = 'https://rahul654.github.io/apps/portfolio/';

type Notice = { kind: 'ok' | 'error'; text: string } | null;
type PendingImport = { content: PortfolioContent; fileName: string } | null;

function downloadJson(content: PortfolioContent, name: string) {
  const blob = new Blob([`${JSON.stringify(content, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Focuses the field that edits `path`, or the nearest enclosing list/section that has an id. */
function focusPath(path: string) {
  for (let p: string | null = path; p; p = parentPath(p)) {
    const el = document.getElementById(fieldId(p));
    if (el) {
      el.scrollIntoView?.({ block: 'center' });
      el.focus();
      return;
    }
  }
}

function problemOf(err: unknown): string {
  if (err instanceof SyntaxError) return 'not a JSON file.';
  if (err instanceof PortfolioError) return friendlyMessage(err);
  return err instanceof Error ? err.message : String(err);
}

function Section({ id, title, children, note }: { id: string; title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section className="card pf-section" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title}</h2>
      {note && <p className="small muted">{note}</p>}
      {children}
    </section>
  );
}

function Editor({ content, run }: { content: PortfolioContent; run: Run }) {
  const a = content.aboutCard;
  const f = content.footer;
  return (
    <div className="pf-sections">
      <Section id="pf-general" title="General">
        <TextField label="Browser tab title" path={['documentTitle']} value={content.documentTitle} run={run} required />
      </Section>

      <Section id="pf-hero" title="Hero" note="The top of Home: your name, the headline under it and the typewriter lines.">
        <TextField
          label="Headline"
          path={['headline']}
          value={content.headline}
          run={run}
          placeholder="I build products end to end, …"
          hint="One line under the name. Empty hides it."
        />
        <TextList
          title="Titles"
          path={['titles']}
          items={content.titles}
          run={run}
          itemLabel={(i) => `Title line ${i + 1}`}
          addLabel="Add line"
          hint="The typewriter lines on Home."
          problem={content.titles.some((t) => t.trim()) ? null : 'Add at least one non-empty line.'}
        />
      </Section>

      <Section id="pf-highlights-section" title="Highlights">
        <Highlights items={content.highlights} run={run} labelledBy="pf-highlights-section-h" />
      </Section>

      <Section id="pf-home" title="Home">
        <TextList
          title="About me paragraphs"
          path={['home2', 'detailsAboutMe']}
          items={content.home2.detailsAboutMe}
          run={run}
          itemLabel={(i) => `About me paragraph ${i + 1}`}
          addLabel="Add paragraph"
          multiline
          hint="Shown under “Let me introduce myself”."
        />
      </Section>

      <Section id="pf-about" title="About card">
        <div className="pf-grid">
          <TextField label="Name" path={['aboutCard', 'name']} value={a.name} run={run} />
          <TextField label="Full name" path={['aboutCard', 'fullname']} value={a.fullname} run={run} />
          <TextField label="Location" path={['aboutCard', 'location']} value={a.location} run={run} />
          <TextField label="Quote" path={['aboutCard', 'quote']} value={a.quote} run={run} />
        </div>
        <TextField label="Current job" path={['aboutCard', 'employment']} value={a.employment} run={run} multiline rows={2} />
        <TextField label="Education" path={['aboutCard', 'education']} value={a.education} run={run} multiline rows={2} />
        <TextList title="Hobbies" path={['aboutCard', 'hobbieslist']} items={a.hobbieslist} run={run} itemLabel={(i) => `Hobby ${i + 1}`} addLabel="Add hobby" />
      </Section>

      <Section id="pf-experience-section" title="Experience">
        <Experience items={content.experience} run={run} />
      </Section>

      <Section id="pf-skills" title="Skills and tools" note="Icons from react-icons: Devicons (Di), Simple Icons (Si) and Tabler (Tb). Click an icon to change it.">
        <IconList listKey="skillsetIconName" title="Skills" noun="Skill" names={content.skillsetIconName} run={run} />
        <IconList listKey="toolsSkillsetIconName" title="Tools" noun="Tool" names={content.toolsSkillsetIconName} run={run} />
      </Section>

      <Section id="pf-github" title="GitHub">
        <div className="pf-grid">
          <TextField label="GitHub user name" path={['githubUserName']} value={content.githubUserName} run={run} hint="Used for the contributions calendar." />
          <TextField label="GitHub profile URL" path={['githubProfile']} value={content.githubProfile} run={run} url placeholder="https://github.com/…" />
        </div>
        <label className="switch" htmlFor="pf-showGithubProfile">
          <span className="mo-switch">
            <input
              id="pf-showGithubProfile"
              type="checkbox"
              role="switch"
              checked={content.showGithubProfile}
              onChange={(e) => run((c) => setAt(c, ['showGithubProfile'], e.target.checked))}
            />
            <span className="mo-switch-knob" aria-hidden="true" />
          </span>
          <span>Show the GitHub contributions calendar on About</span>
        </label>
      </Section>

      <Section id="pf-contact" title="Contact">
        <TextField
          label="Email"
          path={['email']}
          value={content.email}
          run={run}
          email
          placeholder="name@example.com"
          hint="Shown as a contact link. Empty hides it."
        />
      </Section>

      <Section id="pf-footer" title="Footer">
        <div className="pf-grid">
          <TextField label="Footer text" path={['footer', 'footerText']} value={f.footerText} run={run} />
          <TextField label="Copyright text" path={['footer', 'copyrightText']} value={f.copyrightText} run={run} />
        </div>
        <SocialLinks links={f.footerSocialDetails} run={run} />
      </Section>

      <Section id="pf-projects-section" title="Projects">
        <Projects projects={content.projects} run={run} />
      </Section>
    </div>
  );
}

export function PortfolioPage() {
  const st = useStore(portfolio);
  const { working, dirty, saving, revision, updatedAt, conflict } = st;
  const [history, setHistory] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadPortfolio();
  }, []);

  const flash = useCallback((kind: 'ok' | 'error', text: string) => setNotice({ kind, text }), []);

  const run: Run = useCallback(
    (fn) => {
      try {
        edit(fn);
        return true;
      } catch (err) {
        flash('error', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [flash],
  );

  const doSave = useCallback(async () => {
    const s = portfolio.get();
    if (!s.working || s.saving) return;
    setNotice(null);
    const result = await save();
    if (result.ok) {
      flash('ok', `Saved. Now revision ${portfolio.get().revision}.`);
      return;
    }
    if (!result.conflict && result.path) focusPath(result.path);
  }, [flash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (portfolio.get().dirty) void doSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doSave]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const applyImport = (content: PortfolioContent, fileName: string) => {
    replaceWorking(content);
    setPendingImport(null);
    flash('ok', `Imported ${fileName}: ${content.projects.length} projects. Save to keep it.`);
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let content: PortfolioContent;
    try {
      content = parsePortfolio(JSON.parse(await file.text()));
    } catch (err) {
      flash('error', `Couldn’t import ${file.name}: ${problemOf(err)}`);
      return;
    }
    if (portfolio.get().working) setPendingImport({ content, fileName: file.name });
    else applyImport(content, file.name);
  };

  const startFromSite = () => {
    try {
      replaceWorking(parsePortfolio(seedJson));
      flash('ok', 'Loaded the content the site ships with. Edit it, then Save.');
    } catch (err) {
      flash('error', `The bundled copy isn’t valid: ${problemOf(err)}`);
    }
  };

  const importInput = (
    <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} />
  );

  if (st.load === 'error') {
    return (
      <main className="page narrow">
        <div className="card stack empty-state" role="alert">
          <span className="empty-icon" aria-hidden="true">
            <Icon name="alert" />
          </span>
          <h1>Couldn’t load the portfolio</h1>
          <p className="break">{st.loadError}</p>
          <button type="button" className="btn primary" onClick={() => void loadPortfolio(true)}>
            Try again
          </button>
        </div>
      </main>
    );
  }

  return (
    <Reveal loading={st.load === 'idle' || st.load === 'loading'} skeleton={<LoadingPage label="Loading the portfolio…" kind="portfolio" />}>
      <main className={`page${dirty ? ' has-savebar' : ''}`}>
        {importInput}
        <EditorHeader
          title="Portfolio"
          revision={revision}
          updatedAt={updatedAt}
          dirty={dirty}
          saving={saving}
          canSave={!!working}
          onSave={() => void doSave()}
          onDiscard={() => setConfirmDiscard(true)}
          onImport={() => fileRef.current?.click()}
          onExport={() => working && downloadJson(working, `portfolio-content-r${revision}${dirty ? '-edited' : ''}.json`)}
          canExport={!!working}
          onHistory={() => setHistory(true)}
          extra={
            <a className="btn" href={SITE_URL} target="_blank" rel="noopener noreferrer">
              <Icon name="external" />
              View site
            </a>
          }
        />

        {notice && (
          <Banner kind={notice.kind} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Banner>
        )}
        {st.saveError && !notice && <Banner kind="error">{st.saveError}</Banner>}
        {conflict !== null && (
          <Banner
            kind="warn"
            actions={
              <span className="row wrap">
                <button type="button" className="btn small" onClick={() => void loadPortfolio(true)}>
                  Reload and lose your changes
                </button>
                <button type="button" className="btn small ghost" onClick={dismissConflict}>
                  Keep editing
                </button>
              </span>
            }
          >
            Changed elsewhere (now revision {conflict}). Export JSON first if you want a copy of your changes.
          </Banner>
        )}

        {!working ? (
          <div className="card stack empty-state">
            <span className="empty-icon" aria-hidden="true">
              <Icon name="portfolio" />
            </span>
            <h2>No portfolio saved yet</h2>
            <p className="muted">Start from the content the portfolio page ships with, or import a portfolio JSON file.</p>
            <div className="row wrap">
              <button type="button" className="btn primary" onClick={startFromSite}>
                Start from the current site
              </button>
              <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                Import JSON file
              </button>
            </div>
          </div>
        ) : (
          <Editor content={working} run={run} />
        )}
        <ResumeCard />

        <SaveBar dirty={dirty} saving={saving} onSave={() => void doSave()} onDiscard={() => setConfirmDiscard(true)} />
        {history && <HistoryDialog dirty={dirty} onClose={() => setHistory(false)} onRestored={(rev) => flash('ok', `Restored. Now revision ${rev}.`)} />}
        {confirmDiscard && (
          <ConfirmDialog
            title="Discard changes?"
            body="Every change since the last save is thrown away."
            confirmLabel="Discard"
            danger
            onConfirm={() => {
              discard();
              setConfirmDiscard(false);
              setNotice(null);
            }}
            onClose={() => setConfirmDiscard(false)}
          />
        )}
        {pendingImport && (
          <ConfirmDialog
            title="Replace the working copy?"
            body={`${pendingImport.fileName} has ${pendingImport.content.projects.length} projects. It replaces everything in the editor (nothing is saved until you press Save).`}
            confirmLabel="Replace"
            onConfirm={() => applyImport(pendingImport.content, pendingImport.fileName)}
            onClose={() => setPendingImport(null)}
          />
        )}
      </main>
    </Reveal>
  );
}
