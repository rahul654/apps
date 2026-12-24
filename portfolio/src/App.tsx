import { lazy, Suspense, useEffect, useState, type MouseEvent } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import About from './components/About/About';
import Footer from './components/Footer';
import Home from './components/Home/Home';
import Navbar from './components/Navbar';
import Pre from './components/Pre';
import Projects from './components/Projects/Projects';
import ResumeSkeleton from './components/Resume/ResumeSkeleton';
import ScrollToTop from './components/ScrollToTop';
import { useSlow } from './hooks/reveal';
import { loadContent } from './lib/content';
import { Reveal } from './lib/motion/motion';
import { ContentContext } from './store/content';
import { startResumeInfo } from './store/resume';
import type { Content } from './types';

// The Resume page (and pdf.js behind it) is its own chunk, loaded when the page is opened.
const Resume = lazy(() => import('./components/Resume/Resume'));

type Load = { status: 'loading' } | { status: 'ready'; content: Content } | { status: 'error' };

/** The content: the saved copy, the script's reply or the bundled file; a background refresh may replace it later. */
function useLoadedContent(): Load {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    loadContent({ onUpdate: (loaded) => live && setLoad({ status: 'ready', content: loaded.content }) }).then(
      (loaded) => live && setLoad({ status: 'ready', content: loaded.content }),
      () => live && setLoad({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, []);
  return load;
}

/** The hash is the router's, so the skip link moves focus itself instead of following "#main". */
function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault();
  document.getElementById('main')?.focus();
}

export default function App() {
  const load = useLoadedContent();
  const content = load.status === 'ready' ? load.content : null;
  // The page sweeps in after the preloader only after a real wait (not for a saved copy).
  const slowLoad = useSlow(load.status === 'loading');

  useEffect(() => {
    startResumeInfo();
  }, []);

  useEffect(() => {
    if (content) document.title = content.documentTitle;
  }, [content]);

  return (
    <>
      <Pre loading={load.status === 'loading'} />
      {content && (
        <a className="skip-link" href="#main" onClick={skipToContent}>
          Skip to content
        </a>
      )}
      <Reveal loading={slowLoad} skeleton={null}>
        {content && (
          <ContentContext.Provider value={content}>
            <div className="app">
              <Navbar />
              <ScrollToTop />
              <main id="main" tabIndex={-1}>
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/project" element={<Projects />} />
                  <Route path="/about" element={<About />} />
                  <Route
                    path="/resume"
                    element={
                      <Suspense
                        fallback={
                          <div className="page resume-section">
                            <div className="container section-tight resume-content">
                              <div className="resume-viewer">
                                <ResumeSkeleton />
                              </div>
                            </div>
                          </div>
                        }
                      >
                        <Resume />
                      </Suspense>
                    }
                  />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </main>
              <Footer />
            </div>
          </ContentContext.Provider>
        )}
        {load.status === 'error' && (
          <p className="load-error" role="alert">
            This page couldn't load. Please reload it.
          </p>
        )}
      </Reveal>
    </>
  );
}
