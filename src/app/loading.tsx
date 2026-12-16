/**
 * Global loading skeleton — designed state family (visual feeding 2):
 * arch mark + calm skeleton lines, no spinner dead-end, no copy that
 * needs a language (the shell language may not be known yet).
 */
export default function Loading() {
  return (
    <main className="loading-arch" aria-busy="true">
      <div className="loading-arch-card">
        <svg
          viewBox="0 0 24 24"
          className="loading-arch-mark h-10 w-10"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M5 21V11a7 7 0 0 1 14 0v10"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M12 3.5l1.1 2.6L15.7 7l-2.6 1.1L12 10.7l-1.1-2.6L8.3 7l2.6-.9L12 3.5z"
            fill="currentColor"
          />
        </svg>
        <div className="loading-skel" aria-hidden="true" />
        <div className="loading-skel short" aria-hidden="true" />
      </div>
    </main>
  );
}
