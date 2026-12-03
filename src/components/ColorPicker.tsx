import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { ChevronDown, X } from 'lucide-react';

type Props = {
  id: string;
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
};

type Hsv = { h: number; s: number; v: number };

function hexToHsv(hex: string): Hsv {
  const raw = hex.replace('#', '');
  const red = parseInt(raw.slice(0, 2), 16) / 255;
  const green = parseInt(raw.slice(2, 4), 16) / 255;
  const blue = parseInt(raw.slice(4, 6), 16) / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  let hue = 0;
  if (delta) {
    if (maximum === red) hue = ((green - blue) / delta) % 6;
    else if (maximum === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
  }
  return {
    h: (hue * 60 + 360) % 360,
    s: maximum === 0 ? 0 : delta / maximum,
    v: maximum
  };
}

function hsvToHex({ h, s, v }: Hsv) {
  const chroma = v * s;
  const section = h / 60;
  const x = chroma * (1 - Math.abs(section % 2 - 1));
  const [red, green, blue] = section < 1 ? [chroma, x, 0]
    : section < 2 ? [x, chroma, 0]
      : section < 3 ? [0, chroma, x]
        : section < 4 ? [0, x, chroma]
          : section < 5 ? [x, 0, chroma]
            : [chroma, 0, x];
  const match = v - chroma;
  return `#${[red, green, blue].map((channel) => Math.round((channel + match) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function validHex(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value);
}

export default function ColorPicker({ id, label, value, disabled = false, onChange }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value.toUpperCase());
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const hsv = hexToHsv(validHex(value) ? value : '#8299ff');

  useEffect(() => setDraft(value.toUpperCase()), [value]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('keydown', closeEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('keydown', closeEscape);
    };
  }, [open]);

  const openPicker = () => {
    if (disabled) return;
    if (!open) {
      const bounds = rootRef.current?.getBoundingClientRect();
      if (bounds) {
        setPosition({
          top: Math.max(8, Math.min(bounds.bottom + 8, window.innerHeight - 278)),
          left: Math.max(8, Math.min(bounds.right - 260, window.innerWidth - 268))
        });
      }
    }
    setOpen((current) => !current);
  };

  const updateSaturationValue = (event: PointerEvent<HTMLDivElement>) => {
    const area = areaRef.current;
    if (!area) return;
    const bounds = area.getBoundingClientRect();
    const saturation = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const brightness = 1 - Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    onChange(hsvToHex({ ...hsv, s: saturation, v: brightness }));
  };

  const updateHex = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value.toUpperCase();
    setDraft(next);
    if (validHex(next)) onChange(next);
  };

  return (
    <div className={`setting-field setting-color-field color-picker-field ${disabled ? 'is-disabled' : ''}`} ref={rootRef}>
      <label htmlFor={id}><strong>{label}</strong></label>
      <button
        id={id}
        type="button"
        className="color-picker-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${value}`}
        disabled={disabled}
        onClick={openPicker}
      >
        <span className="color-picker-swatch" style={{ backgroundColor: value }} />
        <code>{value.toUpperCase()}</code>
        <ChevronDown size={14} />
      </button>
      {open && position && <div
        className="color-picker-popover"
        role="dialog"
        aria-label={`Seleziona ${label.toLowerCase()}`}
        style={{ top: position.top, left: position.left }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="color-picker-popover-header">
          <strong>{label}</strong>
          <button type="button" className="icon-button" aria-label="Chiudi selettore colore" onClick={() => setOpen(false)}><X size={14} /></button>
        </div>
        <div
          ref={areaRef}
          className="color-picker-saturation"
          role="slider"
          aria-label="Saturazione e luminosità"
          aria-valuetext={value}
          tabIndex={0}
          style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            updateSaturationValue(event);
          }}
          onPointerMove={(event) => { if (event.buttons) updateSaturationValue(event); }}
          onKeyDown={(event) => {
            if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            const step = event.shiftKey ? 0.1 : 0.02;
            onChange(hsvToHex({
              ...hsv,
              s: Math.max(0, Math.min(1, hsv.s + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0))),
              v: Math.max(0, Math.min(1, hsv.v + (event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0)))
            }));
          }}
        >
          <span className="color-picker-saturation-white" />
          <span className="color-picker-saturation-black" />
          <i style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: value }} />
        </div>
        <label className="color-picker-hue">
          <span>Tonalità</span>
          <input
            type="range"
            min="0"
            max="359"
            value={Math.round(hsv.h)}
            aria-label="Tonalità"
            onChange={(event) => onChange(hsvToHex({ ...hsv, h: Number(event.target.value) }))}
          />
        </label>
        <label className="color-picker-hex">
          <span>HEX</span>
          <input value={draft} maxLength={7} spellCheck={false} onChange={updateHex} onBlur={() => setDraft(value.toUpperCase())} />
        </label>
      </div>}
    </div>
  );
}
