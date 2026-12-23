/** Marks a test copy of the app, so it is not mistaken for the live one. */
export function TestVersionLabel() {
  return (
    <div
      data-testid="test-version-label"
      // Sits between the footer's links. Placed with styles, because new Tailwind
      // classes would also change the live app's CSS.
      style={{ bottom: 8, left: 'max(50%, 205px)', transform: 'translateX(-50%)' }}
      className="fixed z-50 px-2 py-0.5 rounded-full border border-amber-500/25 bg-white dark:bg-[#171C26] text-[10px] font-medium whitespace-nowrap text-amber-700 dark:text-amber-300 pointer-events-none"
    >
      Test version
    </div>
  );
}
