import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <section
      data-surface-tone="light"
      className="yuzu-grain relative flex min-h-screen flex-col items-center justify-center bg-[#f6f5f0] px-6 text-center text-[#141c17]"
    >
      <p className="font-mono-tech text-xs uppercase tracking-[0.26em] text-[#5b7a11]">
        404 · ARCHIVE ENTRY NOT FOUND
      </p>
      <h1 className="mt-4 font-display text-3xl font-semibold sm:text-5xl">
        该作品页面不存在或已迁移
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-[#46534a]">
        你可以直接返回作品展厅，浏览当前已归档的全部案例。
      </p>
      <Link
        href="/#gallery"
        className="mt-8 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#141c17] px-6 text-sm font-medium text-[#d9ea4e] transition-opacity hover:opacity-90"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>返回作品展厅</span>
      </Link>
    </section>
  );
}
