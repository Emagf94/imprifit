import {
  Check,
  Loader2,
  Moon,
  Shirt,
  Sun,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useSheetStore, type DesignItem } from '../store/useSheetStore';
import { autoNestDesigns } from '../utils/nesting';
import {
  DEFAULT_SPORTS_FONTS,
  parsePlayerList,
  renderCombinedJerseyToDesign,
  renderTextToDesign,
  type SportsFontOption,
} from '../utils/textToDesign';
import { PRINT_DPI } from '../utils/units';

export interface NamesNumbersModalProps {
  onClose: () => void;
}

const SAMPLE_ROSTER = `MESSI, 10
GARCIA 7
MARTINEZ, 23
RODRIGUEZ 9`;

export function NamesNumbersModal({ onClose }: NamesNumbersModalProps) {
  const addDesign = useSheetStore((state) => state.addDesign);
  const setDesigns = useSheetStore((state) => state.setDesigns);

  const [rawList, setRawList] = useState(SAMPLE_ROSTER);
  const [fonts, setFonts] = useState<SportsFontOption[]>(DEFAULT_SPORTS_FONTS);
  const [selectedFontId, setSelectedFontId] = useState(
    DEFAULT_SPORTS_FONTS[0].id,
  );
  const [fillColor, setFillColor] = useState('#ffffff');
  const [enableStroke, setEnableStroke] = useState(true);
  const [strokeColor, setStrokeColor] = useState('#000000');
  const [strokeWidthMm, setStrokeWidthMm] = useState(1.5);
  const [uppercase, setUppercase] = useState(true);
  const [layoutMode, setLayoutMode] = useState<'separated' | 'combined'>(
    'separated',
  );
  const [numberHeightCm, setNumberHeightCm] = useState(22);
  const [nameHeightCm, setNameHeightCm] = useState(6);
  const [maxNameWidthCm, setMaxNameWidthCm] = useState(28);
  const [combinedGapCm, setCombinedGapCm] = useState(2);
  const [orderTag, setOrderTag] = useState('');
  const [previewDarkBg, setPreviewDarkBg] = useState(true);

  const [isGenerating, setIsGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState({ current: 0, total: 0 });
  const [fontError, setFontError] = useState<string | null>(null);

  const fontInputRef = useRef<HTMLInputElement | null>(null);

  const activeFont = useMemo(
    () => fonts.find((f) => f.id === selectedFontId) ?? fonts[0],
    [fonts, selectedFontId],
  );

  const parsedPlayers = useMemo(() => parsePlayerList(rawList), [rawList]);

  const counts = useMemo(() => {
    let names = 0;
    let numbers = 0;
    for (const entry of parsedPlayers) {
      if (entry.name) names++;
      if (entry.number) numbers++;
    }
    return { names, numbers };
  }, [parsedPlayers]);

  const previewPlayer = parsedPlayers[0] ?? { name: 'GARCIA', number: '10' };
  const previewName = uppercase
    ? previewPlayer.name.toUpperCase()
    : previewPlayer.name;
  const previewNumber = uppercase
    ? previewPlayer.number.toUpperCase()
    : previewPlayer.number;

  const handleUploadFont = async (file: File) => {
    setFontError(null);
    try {
      const buffer = await file.arrayBuffer();
      const baseName =
        file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '') ||
        `CustomFont${Date.now()}`;
      const familyName = `ImpriFit_${baseName}`;
      const face = new FontFace(familyName, buffer);
      await face.load();
      document.fonts.add(face);

      const newOption: SportsFontOption = {
        id: `custom-${Date.now()}`,
        label: `${baseName} (Subida)`,
        fontFamily: `"${familyName}", sans-serif`,
      };
      setFonts((prev) => [newOption, ...prev]);
      setSelectedFontId(newOption.id);
    } catch {
      setFontError(
        'No se pudo cargar la fuente. Usa un archivo .ttf, .otf o .woff2 válido.',
      );
    }
  };

  const handleGenerateAndAdd = async () => {
    if (parsedPlayers.length === 0) return;

    const totalItems =
      layoutMode === 'combined'
        ? parsedPlayers.length
        : counts.names + counts.numbers;

    if (totalItems === 0) return;

    setIsGenerating(true);
    setGenProgress({ current: 0, total: totalItems });

    const cleanTag = orderTag.trim() || undefined;
    const strokeOpt = enableStroke ? strokeColor : undefined;
    const strokeMm = enableStroke ? strokeWidthMm : 0;

    let done = 0;

    try {
      const createdIds: string[] = [];

      for (const player of parsedPlayers) {
        if (layoutMode === 'combined') {
          const rendered = await renderCombinedJerseyToDesign({
            name: player.name,
            number: player.number,
            fontFamily: activeFont.fontFamily,
            nameHeightCm,
            numberHeightCm,
            maxWidthCm: maxNameWidthCm,
            gapCm: combinedGapCm,
            fillColor,
            strokeColor: strokeOpt,
            strokeWidthMm: strokeMm,
            uppercase,
          });

          const src = URL.createObjectURL(rendered.blob);
          const label = [player.name, player.number]
            .filter(Boolean)
            .join(' #');

          const added = addDesign({
            name: label || 'Dorsal',
            orderTag: cleanTag,
            src,
            naturalWidth: rendered.widthPx,
            naturalHeight: rendered.heightPx,
            xCm: 0.5,
            yCm: 0.5,
            widthCm: rendered.widthCm,
            heightCm: rendered.heightCm,
            rotation: 0,
            effectiveDpi: PRINT_DPI,
            keepAspectRatio: true,
            bgRemoved: true,
            isProcessingBg: false,
          });
          createdIds.push(added.id);

          done++;
          setGenProgress({ current: done, total: totalItems });
        } else {
          if (player.name) {
            const renderedName = await renderTextToDesign({
              text: player.name,
              fontFamily: activeFont.fontFamily,
              fontSizeCm: nameHeightCm,
              maxWidthCm: maxNameWidthCm,
              fillColor,
              strokeColor: strokeOpt,
              strokeWidthMm: strokeMm,
              uppercase,
            });

            const src = URL.createObjectURL(renderedName.blob);
            const added = addDesign({
              name: uppercase ? player.name.toUpperCase() : player.name,
              orderTag: cleanTag,
              src,
              naturalWidth: renderedName.widthPx,
              naturalHeight: renderedName.heightPx,
              xCm: 0.5,
              yCm: 0.5,
              widthCm: renderedName.widthCm,
              heightCm: renderedName.heightCm,
              rotation: 0,
              effectiveDpi: PRINT_DPI,
              keepAspectRatio: true,
              bgRemoved: true,
              isProcessingBg: false,
            });
            createdIds.push(added.id);

            done++;
            setGenProgress({ current: done, total: totalItems });
          }

          if (player.number) {
            const renderedNumber = await renderTextToDesign({
              text: player.number,
              fontFamily: activeFont.fontFamily,
              fontSizeCm: numberHeightCm,
              maxWidthCm: Math.max(maxNameWidthCm, numberHeightCm * 1.4),
              fillColor,
              strokeColor: strokeOpt,
              strokeWidthMm: strokeMm,
              uppercase,
            });

            const src = URL.createObjectURL(renderedNumber.blob);
            const added = addDesign({
              name: `#${player.number}`,
              orderTag: cleanTag,
              src,
              naturalWidth: renderedNumber.widthPx,
              naturalHeight: renderedNumber.heightPx,
              xCm: 0.5,
              yCm: 0.5,
              widthCm: renderedNumber.widthCm,
              heightCm: renderedNumber.heightCm,
              rotation: 0,
              effectiveDpi: PRINT_DPI,
              keepAspectRatio: true,
              bgRemoved: true,
              isProcessingBg: false,
            });
            createdIds.push(added.id);

            done++;
            setGenProgress({ current: done, total: totalItems });
          }
        }
      }

      // Automatically pack all items onto the roll with MaxRects.
      if (createdIds.length > 0) {
        const { sheetConfig, designs } = useSheetStore.getState();
        const nested = autoNestDesigns(sheetConfig, designs);
        if (nested.placements.length > 0) {
          const placementMap = new Map(
            nested.placements.map((p) => [p.id, p]),
          );
          const packed: DesignItem[] = designs.map((item) => {
            const p = placementMap.get(item.id);
            return p
              ? { ...item, xCm: p.xCm, yCm: p.yCm, rotation: p.rotation }
              : item;
          });
          setDesigns(packed);
        }
      }

      onClose();
    } finally {
      setIsGenerating(false);
    }
  };

  const progressPct =
    genProgress.total > 0
      ? Math.round((genProgress.current / genProgress.total) * 100)
      : 0;

  // Approximate visual stroke for live CSS preview
  const previewTextShadow = enableStroke
    ? `-2px -2px 0 ${strokeColor}, 2px -2px 0 ${strokeColor}, -2px 2px 0 ${strokeColor}, 2px 2px 0 ${strokeColor}, 0 2px 0 ${strokeColor}, 0 -2px 0 ${strokeColor}, 2px 0 0 ${strokeColor}, -2px 0 0 ${strokeColor}`
    : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Generador de Nombres y Números deportivos"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Shirt className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Nombres y Números (Dorsales en lote)
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Genera PNGs a 300 DPI con contorno redondeado y auto-acomodo
                automático
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-column Body */}
        <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[1.25fr_1fr]">
          {/* Left Column: Roster & Style */}
          <div className="space-y-4">
            {/* Roster textarea */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="roster-textarea"
                  className="text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  Lista de jugadores (uno por línea)
                </label>
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                  {counts.names} nombres · {counts.numbers} números detectados
                </span>
              </div>
              <textarea
                id="roster-textarea"
                rows={5}
                value={rawList}
                onChange={(e) => setRawList(e.target.value)}
                placeholder={'MESSI, 10\nGARCIA 7\nDE LA CRUZ\t11'}
                className="w-full rounded-xl border border-zinc-300 bg-zinc-50 p-3 font-mono text-xs text-zinc-900 outline-none transition focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>

            {/* Font selector + Custom font upload */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Tipografía deportiva
                </span>
                <input
                  ref={fontInputRef}
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadFont(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fontInputRef.current?.click()}
                  className="flex items-center gap-1 rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  <Upload className="h-3 w-3" />
                  <span>Subir fuente .ttf / .otf</span>
                </button>
              </div>

              <select
                value={selectedFontId}
                onChange={(e) => setSelectedFontId(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {fonts.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              {fontError && (
                <p className="text-[11px] text-red-500">{fontError}</p>
              )}
            </div>

            {/* Colors, Stroke, Uppercase */}
            <div className="grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-950/60">
              <label className="flex items-center justify-between gap-2 text-xs">
                <span className="text-zinc-600 dark:text-zinc-300">
                  Color relleno
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={fillColor}
                    onChange={(e) => setFillColor(e.target.value)}
                    className="h-6 w-8 cursor-pointer rounded border border-zinc-300 bg-transparent dark:border-zinc-700"
                  />
                  <span className="font-mono text-[10px] uppercase text-zinc-500">
                    {fillColor}
                  </span>
                </div>
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                <span className="text-zinc-600 dark:text-zinc-300">
                  Todo MAYÚSCULAS
                </span>
                <input
                  type="checkbox"
                  checked={uppercase}
                  onChange={(e) => setUppercase(e.target.checked)}
                  className="h-4 w-4 accent-sky-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs sm:col-span-2">
                <span className="text-zinc-600 dark:text-zinc-300">
                  Contorno / borde redondeado
                </span>
                <input
                  type="checkbox"
                  checked={enableStroke}
                  onChange={(e) => setEnableStroke(e.target.checked)}
                  className="h-4 w-4 accent-sky-500"
                />
              </label>

              {enableStroke && (
                <>
                  <label className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      Color borde
                    </span>
                    <input
                      type="color"
                      value={strokeColor}
                      onChange={(e) => setStrokeColor(e.target.value)}
                      className="h-6 w-8 cursor-pointer rounded border border-zinc-300 bg-transparent dark:border-zinc-700"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      Grosor (mm)
                    </span>
                    <input
                      type="number"
                      min={0.3}
                      max={10}
                      step={0.1}
                      value={strokeWidthMm}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 0.1) setStrokeWidthMm(v);
                      }}
                      className="w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-right font-mono text-xs text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </label>
                </>
              )}
            </div>

            {/* Mode: Separated vs Combined */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Modo de generación
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLayoutMode('separated')}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                    layoutMode === 'separated'
                      ? 'border-sky-500 bg-sky-500/15 font-semibold text-sky-800 dark:text-sky-200'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                  }`}
                >
                  <div>Separados</div>
                  <div className="text-[10px] opacity-80">Ahorra más pliego</div>
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('combined')}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                    layoutMode === 'combined'
                      ? 'border-sky-500 bg-sky-500/15 font-semibold text-sky-800 dark:text-sky-200'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                  }`}
                >
                  <div>Combinados</div>
                  <div className="text-[10px] opacity-80">1 sola pieza lista</div>
                </button>
              </div>
            </div>

            {/* Dimensions in cm */}
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Alto número (cm)
                </span>
                <input
                  type="number"
                  min={3}
                  max={45}
                  step={0.5}
                  value={numberHeightCm}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) setNumberHeightCm(v);
                  }}
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Alto nombre (cm)
                </span>
                <input
                  type="number"
                  min={1.5}
                  max={25}
                  step={0.5}
                  value={nameHeightCm}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) setNameHeightCm(v);
                  }}
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Ancho máx. (cm)
                </span>
                <input
                  type="number"
                  min={5}
                  max={56}
                  step={0.5}
                  value={maxNameWidthCm}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 5) setMaxNameWidthCm(v);
                  }}
                  className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </label>
            </div>

            {layoutMode === 'combined' && (
              <label className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                <span className="text-zinc-600 dark:text-zinc-300">
                  Separación entre nombre y número (cm)
                </span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.5}
                  value={combinedGapCm}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 0) setCombinedGapCm(v);
                  }}
                  className="w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-right font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
                />
              </label>
            )}

            {/* Optional orderTag */}
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Etiqueta de pedido (opcional)
              </span>
              <input
                type="text"
                placeholder="Ej. Equipo Los Tigres"
                value={orderTag}
                onChange={(e) => setOrderTag(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-sky-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
          </div>

          {/* Right Column: Live Preview */}
          <div className="flex flex-col space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                <Type className="h-3.5 w-3.5 text-sky-500" />
                Vista previa en vivo
              </span>
              <button
                type="button"
                onClick={() => setPreviewDarkBg((prev) => !prev)}
                className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                {previewDarkBg ? (
                  <>
                    <Sun className="h-3 w-3 text-amber-400" />
                    <span>Fondo claro</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3 w-3 text-sky-500" />
                    <span>Fondo oscuro</span>
                  </>
                )}
              </button>
            </div>

            <div
              className={`flex flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border p-6 text-center transition-colors ${
                previewDarkBg
                  ? 'border-zinc-700 bg-zinc-950'
                  : 'border-zinc-300 bg-zinc-100'
              }`}
              style={{ minHeight: '280px' }}
            >
              {previewName && (
                <div
                  className="max-w-full truncate px-2 font-bold leading-none select-none"
                  style={{
                    fontFamily: activeFont.fontFamily,
                    color: fillColor,
                    fontSize: '36px',
                    textShadow: previewTextShadow,
                  }}
                >
                  {previewName}
                </div>
              )}

              {previewName && previewNumber && (
                <div
                  className="w-full"
                  style={{
                    height:
                      layoutMode === 'combined'
                        ? `${Math.max(8, combinedGapCm * 8)}px`
                        : '18px',
                  }}
                />
              )}

              {previewNumber && (
                <div
                  className="font-bold leading-none select-none"
                  style={{
                    fontFamily: activeFont.fontFamily,
                    color: fillColor,
                    fontSize: '112px',
                    textShadow: previewTextShadow,
                  }}
                >
                  {previewNumber}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
              <p>
                <strong>Medidas aproximadas:</strong> Nombre {nameHeightCm} cm
                (máx. {maxNameWidthCm} cm ancho) · Número {numberHeightCm} cm.
              </p>
              <p className="mt-1">
                Se generarán{' '}
                <strong className="text-zinc-900 dark:text-white">
                  {layoutMode === 'combined'
                    ? parsedPlayers.length
                    : counts.names + counts.numbers}
                </strong>{' '}
                piezas PNG a 300 DPI y se acomodarán automáticamente en el
                pliego.
              </p>
            </div>
          </div>
        </div>

        {/* Footer + Progress */}
        <div className="space-y-2 border-t border-zinc-200 bg-zinc-50 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
          {isGenerating && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-sky-700 dark:text-sky-300">
                <span>
                  Generando {genProgress.current}/{genProgress.total} piezas a
                  300 DPI...
                </span>
                <span className="font-mono font-bold">{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all duration-150"
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isGenerating}
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isGenerating || parsedPlayers.length === 0}
              onClick={() => void handleGenerateAndAdd()}
              className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-sky-500 disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generando...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>Agregar al pliego</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default NamesNumbersModal;
