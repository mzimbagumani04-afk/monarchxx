import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Move, Type as TypeIcon } from 'lucide-react';
import type { ElementOverride, ElementOverrides } from '@/lib/customizations';

type ElementInfo = {
  id: string;
  rect: { left: number; top: number; width: number; height: number };
  text: string;
  movable: boolean;
  textElement: boolean;
};

type Props = {
  frameRef: React.RefObject<HTMLIFrameElement | null>;
  overrides: ElementOverrides;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOverrideChange: (id: string, override: Partial<ElementOverride>) => void;
};

const IGNORE_TAGS = new Set(['HTML', 'BODY', 'SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD']);

function buildElementInfo(doc: Document, el: Element): ElementInfo | null {
  if (!el.getAttribute('data-cust-id')) return null;
  const id = el.getAttribute('data-cust-id') as string;
  const frameRect = doc.defaultView?.frameElement?.getBoundingClientRect();
  const rect = el.getBoundingClientRect();
  const text = (el.textContent ?? '').trim().slice(0, 80);
  const tag = el.tagName;
  const isInteractive = ['BUTTON', 'A', 'NAV', 'HEADER'].includes(tag);
  const isText = ['H1', 'H2', 'H3', 'H4', 'P', 'SPAN', 'B', 'STRONG', 'SMALL', 'LABEL', 'BUTTON', 'A'].includes(tag);
  return {
    id,
    rect: {
      left: rect.left - (frameRect?.left ?? 0),
      top: rect.top - (frameRect?.top ?? 0),
      width: rect.width,
      height: rect.height,
    },
    text,
    movable: true,
    textElement: isText || isInteractive,
  };
}

export default function CustomizerPreviewOverlay({ frameRef, overrides, selectedId, onSelect, onOverrideChange }: Props) {
  const [elements, setElements] = useState<ElementInfo[]>([]);
  const [dragging, setDragging] = useState<{ id: string; startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const refreshElements = useCallback(() => {
    const doc = frameRef.current?.contentDocument;
    if (!doc) return;
    const nodes = Array.from(doc.querySelectorAll('[data-cust-id]'));
    const infos = nodes.map((node) => buildElementInfo(doc, node)).filter((info): info is ElementInfo => info !== null);
    setElements(infos);
  }, [frameRef]);

  useEffect(() => {
    const interval = setInterval(refreshElements, 800);
    return () => clearInterval(interval);
  }, [refreshElements]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent<{ type?: string; ready?: boolean }>) => {
      if (event.origin !== window.location.origin || event.data?.type !== 'customizer-preview-ready') return;
      refreshElements();
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [refreshElements]);

  useEffect(() => {
    refreshElements();
  }, [refreshElements, overrides]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => {
      const dx = event.clientX - dragging.startX;
      const dy = event.clientY - dragging.startY;
      const newX = Math.round(dragging.baseX + dx);
      const newY = Math.round(dragging.baseY + dy);
      onOverrideChange(dragging.id, { x: newX, y: newY });
    };
    const onUp = () => setDragging(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, onOverrideChange]);

  const startDrag = (event: React.PointerEvent, info: ElementInfo) => {
    event.preventDefault();
    event.stopPropagation();
    onSelect(info.id);
    const existing = overrides[info.id] ?? {};
    setDragging({
      id: info.id,
      startX: event.clientX,
      startY: event.clientY,
      baseX: existing.x ?? 0,
      baseY: existing.y ?? 0,
    });
  };

  const selected = selectedId ? elements.find((info) => info.id === selectedId) : null;
  const selectedOverride = selectedId ? overrides[selectedId] : undefined;

  return (
    <div ref={containerRef} className="hud-preview-overlay">
      {elements.map((info) => {
        const override = overrides[info.id];
        const style: CSSProperties = {
          left: info.rect.left,
          top: info.rect.top,
          width: info.rect.width,
          height: info.rect.height,
          transform: `translate(${override?.x ?? 0}px, ${override?.y ?? 0}px)`,
        };
        const isSelected = selectedId === info.id;
        return (
          <div
            key={info.id}
            className={`hud-overlay-handle ${isSelected ? 'selected' : ''} ${info.textElement ? 'text' : ''}`}
            style={style}
            onPointerDown={(event) => startDrag(event, info)}
            onClick={(event) => { event.stopPropagation(); onSelect(info.id); }}
            title={info.id}
          >
            <span className="hud-overlay-tag">
              {info.textElement ? <TypeIcon size={9} /> : <Move size={9} />}
              {info.id.split(':')[1] ?? info.id}
            </span>
          </div>
        );
      })}
      {selected && selectedOverride && (
        <div className="hud-overlay-readout">
          <b>{selected.id}</b>
          <span>x: {selectedOverride.x ?? 0} • y: {selectedOverride.y ?? 0}</span>
        </div>
      )}
    </div>
  );
}
