import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import Guide from './Guide.svelte';
import { COPY } from '../copy';

function setup(step: 1 | 2 | 3) {
  const onSkip = vi.fn();
  const onDone = vi.fn();
  render(Guide, { step, onSkip, onDone });
  return { onSkip, onDone };
}

describe('Guide', () => {
  it('按步骤给出提示，前两步没有「知道了」', () => {
    setup(1);
    expect(screen.getByText(COPY.guide.step1)).toBeTruthy();
    expect(screen.getByText('1/3')).toBeTruthy();
    expect(screen.queryByText(COPY.guide.next)).toBeNull();
  });

  it('第 3 步才出现「知道了」，点击回调 onDone', async () => {
    const { onDone } = setup(3);
    expect(screen.getByText(COPY.guide.step3)).toBeTruthy();
    await fireEvent.click(screen.getByText(COPY.guide.next));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('任何一步都能跳过', async () => {
    const { onSkip } = setup(2);
    expect(screen.getByText(COPY.guide.step2)).toBeTruthy();
    await fireEvent.click(screen.getByText(COPY.guide.skip));
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('以 status 角色播报，读屏能听到当前一步', () => {
    setup(2);
    expect(screen.getByRole('status').textContent).toContain(COPY.guide.step2);
  });
});
