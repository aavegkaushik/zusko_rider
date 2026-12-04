import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PaginationMeta } from '../../types/api';
import { Button } from './Button';

interface PaginationProps {
  meta: PaginationMeta;
  onPageChange: (nextPage: number) => void;
  isLoading?: boolean;
}

export function Pagination({ meta, onPageChange, isLoading = false }: PaginationProps) {
  if (meta.totalPages <= 1 && meta.totalItems <= meta.limit) {
    return null;
  }

  return (
    <nav
      aria-label="Tasks pagination"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white px-4 py-3"
    >
      <p className="text-xs font-medium text-neutral-600 sm:text-sm">
        Page <span className="font-bold text-[#0A0A0A]">{meta.page}</span> of{' '}
        <span className="font-bold text-[#0A0A0A]">{meta.totalPages}</span>{' '}
        <span className="text-neutral-500">({meta.totalItems} total)</span>
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={!meta.hasPrevPage || isLoading}
          onClick={() => onPageChange(meta.page - 1)}
          leftIcon={<ChevronLeft className="h-4 w-4" />}
        >
          Prev
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!meta.hasNextPage || isLoading}
          onClick={() => onPageChange(meta.page + 1)}
        >
          <span>Next</span>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </nav>
  );
}
