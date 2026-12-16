/** Stands in for the PDF while it loads: a page-shaped skeleton the pages sweep in over (motion kit #5). */
export default function ResumeSkeleton() {
  return (
    <div className="resume-loading" role="status" aria-label="Loading the resume">
      <div className="resume-skel-page mo-skel" />
    </div>
  );
}
