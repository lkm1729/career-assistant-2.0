import type { ReactNode } from 'react';
import { externalLink } from '../shared/letter-print';

export function ContactLink({
  href,
  children,
  className,
}: {
  href?: string;
  children?: ReactNode;
  className?: string;
}) {
  const safe = href && externalLink(href);
  if (!safe) return <span>{children}</span>;
  return (
    <a
      className={className}
      href={safe}
      title={safe}
      onClick={(event) => {
        event.preventDefault();
        void window.career?.design.openContact(safe).catch(() => {});
      }}
    >
      {children}
    </a>
  );
}
