import { page } from 'vitest/browser';
import { render, type RenderResult } from 'vitest-browser-react';

import App from '../App';
import { createQueryClient } from '../queryClient';

export async function renderApp(): Promise<RenderResult> {
  const screen = await render(<App client={createQueryClient()} />);
  await page.getByRole('heading', { level: 1, name: 'Onde aceita Ticket' }).hover();
  return screen;
}
