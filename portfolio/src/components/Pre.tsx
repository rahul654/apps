/** Full-screen loader shown until the first content is ready (a saved copy usually makes that instant). */
export default function Pre({ loading }: { loading: boolean }) {
  if (!loading) return null;
  return (
    <div className="preloader" role="status" aria-label="Loading">
      <span className="preloader-mark" aria-hidden="true" />
    </div>
  );
}
