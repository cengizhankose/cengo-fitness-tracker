import type { ReactNode } from 'react'
import { cx } from './cx'

export interface CardProps {
  title?: ReactNode
  /** Right side of the header row (badge, value, small link). */
  aside?: ReactNode
  footer?: ReactNode
  /** Drops body padding and divides children with hairlines — for ListRow lists. */
  flush?: boolean
  /** Element for the card. Default 'section'. */
  as?: 'section' | 'div' | 'article' | 'li'
  /** Heading level for `title`. Default 'h2'. */
  titleAs?: 'h2' | 'h3'
  className?: string
  children?: ReactNode
}

/** Borderless surface block with optional header (title + aside) and footer. Never nest cards. */
export function Card({
  title,
  aside,
  footer,
  flush = false,
  as: Tag = 'section',
  titleAs: Title = 'h2',
  className,
  children,
}: CardProps) {
  const hasHeader = title != null || aside != null
  return (
    <Tag className={cx('overflow-hidden rounded-lg bg-card', className)}>
      {hasHeader && (
        <div className="flex min-h-6 items-center justify-between gap-3 px-4 pt-4 last:pb-4">
          {title != null && <Title className="min-w-0 text-base font-semibold">{title}</Title>}
          {aside != null && <div className="ml-auto shrink-0 text-sm text-text-muted">{aside}</div>}
        </div>
      )}
      {children != null &&
        (flush ? (
          <div className={cx('divide-y divide-border', hasHeader && 'mt-2')}>{children}</div>
        ) : (
          <div className={cx('px-4 pb-4', hasHeader ? 'pt-3' : 'pt-4')}>{children}</div>
        ))}
      {footer != null && <div className="border-t border-border px-4 py-3">{footer}</div>}
    </Tag>
  )
}
