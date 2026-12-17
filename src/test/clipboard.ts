import { onTestFinished, vi, type Mock } from 'vitest';

type WriteText = (text: string) => Promise<void>;

export function stubClipboard(writeText: WriteText): Mock<WriteText> {
  return vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText);
}

export function removeClipboard(): void {
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });
}
