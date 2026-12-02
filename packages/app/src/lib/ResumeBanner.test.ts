import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import ResumeBanner from './ResumeBanner.svelte';

function setup(plies = 23, seats = '你执红') {
  const onResume = vi.fn();
  const onDiscard = vi.fn();
  const onDismiss = vi.fn();
  render(ResumeBanner, { plies, seats, onResume, onDiscard, onDismiss });
  return { onResume, onDiscard, onDismiss };
}

describe('ResumeBanner', () => {
  it('显示步数与身份', () => {
    setup(23, '你执黑');
    expect(screen.getByText('有一局没下完')).toBeTruthy();
    expect(screen.getByText('第 23 步 · 你执黑')).toBeTruthy();
  });

  it('三个动作各自回调', async () => {
    const { onResume, onDiscard, onDismiss } = setup();
    await fireEvent.click(screen.getByText('继续下'));
    expect(onResume).toHaveBeenCalledOnce();

    await fireEvent.click(screen.getByText('重新开局'));
    expect(onDiscard).toHaveBeenCalledOnce();

    await fireEvent.click(screen.getByLabelText('关闭'));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
