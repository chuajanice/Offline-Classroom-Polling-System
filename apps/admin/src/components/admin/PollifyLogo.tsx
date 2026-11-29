// Pollify logo: the same image the classroom (professor) app uses, from public/pollify-logo.png.
// Replace that file to change the logo in both places in the sidebar.
export function PollifyLogo({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/pollify-logo.png" alt="" aria-hidden="true" width={64} height={64} className={`${className ?? ""} object-contain`} />
  );
}
