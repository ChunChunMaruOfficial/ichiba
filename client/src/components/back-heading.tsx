import { BackControl, type BackProps } from "./ui";

export function BackHeading({ children, action, ...back }: BackProps & {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-1 sm:gap-4">
      <div className="flex min-w-0 max-w-full items-center gap-2 sm:gap-3">
        <BackControl {...back} />
        <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
      </div>
      {action && <div className="ml-auto flex shrink-0 items-center">{action}</div>}
    </div>
  );
}
