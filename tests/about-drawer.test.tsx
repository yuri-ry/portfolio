import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ShellProvider, useShell } from '@/components/shell/ShellProvider';
import { AboutDrawer } from '@/components/shell/AboutDrawer';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
}));

function Opener() {
  const { openAbout } = useShell();
  return (
    <button type="button" onClick={(e) => openAbout({ triggerEl: e.currentTarget })}>
      打开关于
    </button>
  );
}

describe('AboutDrawer (REQ-011 / NFR-007)', () => {
  it('opens, supports Escape close, shows resume slot, and degrades gracefully without clipboard', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });

    render(
      <ShellProvider>
        <Opener />
        <AboutDrawer />
      </ShellProvider>,
    );

    fireEvent.click(screen.getByText('打开关于'));
    expect(screen.getByRole('dialog', { name: /关于葛仁佑/ })).toBeInTheDocument();
    expect(screen.getByTestId('about-resume-section')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /复制链接/ }));
    await waitFor(() => {
      expect(screen.getByText(/当前环境不支持自动剪贴板/)).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('copies contact URL cleanly when navigator.clipboard is available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(
      <ShellProvider>
        <Opener />
        <AboutDrawer />
      </ShellProvider>,
    );

    fireEvent.click(screen.getByText('打开关于'));
    fireEvent.click(screen.getByRole('button', { name: /复制链接/ }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(screen.getByText('已复制')).toBeInTheDocument();
    });
  });
});
