'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, X } from 'lucide-react';
import { siteConfig } from '@/lib/siteConfig';
import { withBasePath } from '@/lib/basePath';
import { useShell } from './ShellProvider';

export function AboutDrawer() {
  const { isAboutOpen, aboutFocusSection, closeAbout } = useShell();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'fallback'>('idle');

  useEffect(() => {
    if (!isAboutOpen) return;

    const raf = requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
      if (aboutFocusSection === 'resume')
        document
          .querySelector('[data-testid="about-resume-section"]')
          ?.scrollIntoView?.({ block: 'nearest' });
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const stops = closeBtnRef.current
          ?.closest('aside')
          ?.querySelectorAll<HTMLElement>('button,a[href]');
        if (!stops?.length) return;
        const first = stops[0]!,
          last = stops[stops.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAbout();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isAboutOpen, closeAbout, aboutFocusSection]);

  if (!isAboutOpen) {
    return null;
  }

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(siteConfig.about.contactCopyValue);
        setCopyStatus('copied');
        setTimeout(() => setCopyStatus('idle'), 2000);
        return;
      }
      setCopyStatus('fallback');
    } catch {
      setCopyStatus('fallback');
    }
  };

  return (
    <div
      data-testid="about-drawer-backdrop"
      data-lenis-prevent=""
      className="fixed inset-0 z-50 flex items-end justify-end bg-[#0b100d]/55 backdrop-blur-xs sm:items-stretch"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAbout();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="关于葛仁佑与联系方式"
        className="relative flex max-h-[88dvh] w-full flex-col overflow-y-auto rounded-t-3xl border-t border-[rgba(20,28,23,0.12)] bg-[#f6f5f0] p-6 text-[#141c17] shadow-2xl sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-3xl sm:border-t-0 sm:border-l sm:p-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(20,28,23,0.1)] pb-5">
          <div>
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#5b7a11]">
              {siteConfig.brandEn}
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-[#141c17]">
              {siteConfig.realName} · {siteConfig.brandName}
            </h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={closeAbout}
            aria-label="关闭关于抽屉"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[rgba(20,28,23,0.14)] text-[#141c17] transition-colors hover:bg-[#141c17]/[0.06] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-[#46534a]">
          <div>
            <p className="font-medium text-[#141c17]">{siteConfig.about.roleLine}</p>
            <p className="mt-2.5">{siteConfig.about.bio}</p>
          </div>

          <div>
            <h3 className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#5b7a11]">
              核心能力方向
            </h3>
            <ul className="mt-3 grid grid-cols-1 gap-2">
              {siteConfig.about.capabilities.map((cap) => (
                <li
                  key={cap}
                  className="flex items-center gap-2.5 rounded-xl border border-[rgba(20,28,23,0.09)] bg-white/75 px-3.5 py-2.5 text-xs font-medium text-[#141c17]"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#5b7a11]" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>

          <div
            data-testid="about-resume-section"
            className={`rounded-2xl border p-4 transition-colors ${
              aboutFocusSection === 'resume'
                ? 'border-[#5b7a11] bg-[#eceae0]'
                : 'border-[rgba(20,28,23,0.12)] bg-[#eceae0]/70'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[#141c17]">
              <FileText className="h-4 w-4 text-[#5b7a11]" aria-hidden="true" />
              <span>简历 PDF</span>
            </div>
            {siteConfig.about.hasResumeFile ? (
              <div className="mt-3">
                <a
                  href={withBasePath(siteConfig.about.resumePath)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#141c17] px-4 text-xs font-medium text-[#f6f5f0] transition-colors hover:bg-[#243329]"
                >
                  <span>打开 / 下载简历 PDF</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-[#46534a]">
                {siteConfig.about.resumePlaceholderNote}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[rgba(20,28,23,0.12)] bg-white/80 p-4">
            <h3 className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#4a564e]">
              联系方式与主页
            </h3>
            <div className="mt-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[rgba(20,28,23,0.1)] bg-[#f6f5f0] px-3 py-2">
                <span className="break-all font-mono-tech text-xs text-[#141c17] select-all">
                  {siteConfig.about.contactDisplay}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[#141c17] px-3 text-xs font-medium text-[#f6f5f0] transition-colors hover:bg-[#243329] cursor-pointer"
                >
                  {copyStatus === 'copied' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#d9ea4e]" aria-hidden="true" />
                      <span>已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>复制链接</span>
                    </>
                  )}
                </button>
              </div>
              {copyStatus === 'fallback' && (
                <p className="text-[11px] text-[#5b7a11]">
                  当前环境不支持自动剪贴板，请直接选中上方链接复制。
                </p>
              )}
              <a
                href={siteConfig.about.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[rgba(20,28,23,0.14)] px-3 text-xs font-medium text-[#141c17] transition-colors hover:bg-[#141c17]/[0.05]"
              >
                <span>打开 GitHub 主页</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
