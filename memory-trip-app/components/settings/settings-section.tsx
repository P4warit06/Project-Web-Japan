/** One part of the Settings page: a heading, an optional line of explanation, then the controls. */
export function SettingsSection({
  id,
  title,
  hint,
  children,
}: {
  /** Unique on the page: the heading names the section for screen readers. */
  id: string;
  title: string;
  hint?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-1 text-lg font-semibold">
        {title}
      </h2>
      {hint && <p className="mb-3 max-w-[36rem] text-soft">{hint}</p>}
      {children}
    </section>
  );
}
