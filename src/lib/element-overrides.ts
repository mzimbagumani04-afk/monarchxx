import type { ElementOverride, ElementOverrides } from '@/lib/customizations';

export const FONT_FAMILIES = [
  { label: 'Inter (System)', value: "'Inter', sans-serif" },
  { label: 'Barlow Condensed', value: "'Barlow Condensed', 'Inter', sans-serif" },
  { label: 'Georgia (Serif)', value: "Georgia, serif" },
  { label: 'Monospace', value: "'SFMono-Regular', Consolas, monospace" },
  { label: 'Arial', value: "Arial, Helvetica, sans-serif" },
];

export const FONT_WEIGHTS = [
  { label: 'Regular', value: '400' },
  { label: 'Medium', value: '500' },
  { label: 'Bold', value: '700' },
  { label: 'Black', value: '900' },
];

export function applyOverrideToElement(element: HTMLElement, override: ElementOverride | undefined) {
  if (!override) return;
  if (typeof override.x === 'number' || typeof override.y === 'number') {
    element.style.transform = `translate(${override.x ?? 0}px, ${override.y ?? 0}px)`;
    element.style.zIndex = '5';
  }
  if (typeof override.fontFamily === 'string') element.style.fontFamily = override.fontFamily;
  if (typeof override.fontSize === 'number') element.style.fontSize = `${override.fontSize}px`;
  if (override.fontWeight !== undefined) element.style.fontWeight = String(override.fontWeight);
  if (typeof override.color === 'string') element.style.color = override.color;
  if (typeof override.letterSpacing === 'string') element.style.letterSpacing = override.letterSpacing;
  if (typeof override.lineHeight === 'string') element.style.lineHeight = override.lineHeight;
  if (typeof override.text === 'string' && override.text.length > 0) element.textContent = override.text;
}

export function applyElementOverrides(root: Document | ShadowRoot | HTMLElement, overrides: ElementOverrides) {
  for (const [id, override] of Object.entries(overrides)) {
    const element = (root as Document | HTMLElement).querySelector?.(`[data-cust-id="${CSS.escape(id)}"]`) as HTMLElement | null;
    if (element) applyOverrideToElement(element, override);
  }
}
