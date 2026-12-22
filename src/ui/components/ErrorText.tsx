/** What went wrong, announced to screen readers when it appears. Nothing when all is well. */
export function ErrorText({ children }: { children: string | undefined }) {
  return children ? (
    <p role="alert" className="text-destructive text-sm">
      {children}
    </p>
  ) : null;
}
