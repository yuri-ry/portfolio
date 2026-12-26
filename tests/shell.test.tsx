import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ShellProvider, useShell } from '@/components/shell/ShellProvider';
import { UnifiedNavbar } from '@/components/shell/UnifiedNavbar';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
}));

function ToneToggleHarness() {
  const { setNavTone } = useShell();
  return (
    <button type="button" onClick={() => setNavTone('light')}>
      切换亮色顶栏
    </button>
  );
}

describe('UnifiedNavbar and ShellProvider (REQ-001)', () => {
  it('renders immediately with brand mark and escape links, and switches dark/light tone cleanly', () => {
    render(
      <ShellProvider>
        <UnifiedNavbar />
        <ToneToggleHarness />
      </ShellProvider>,
    );

    const header = screen.getByTestId('unified-navbar');
    expect(header).toHaveAttribute('data-surface-tone', 'dark');
    expect(screen.getByText('柚子')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /直达作品展厅/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /关于/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /简历/ })).toBeInTheDocument();

    fireEvent.click(screen.getByText('切换亮色顶栏'));
    expect(header).toHaveAttribute('data-surface-tone', 'light');
    expect(screen.getByRole('button', { name: /作品展厅/ })).toBeInTheDocument();
  });
});
