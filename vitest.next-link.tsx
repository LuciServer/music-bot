import React from 'react';

export default function NextLinkStub({
  href,
  children,
  ...props
}: {
  href: string | { pathname?: string };
  children?: React.ReactNode;
} & Record<string, unknown>) {
  return (
    <a href={typeof href === 'string' ? href : '#'} {...props}>
      {children}
    </a>
  );
}
