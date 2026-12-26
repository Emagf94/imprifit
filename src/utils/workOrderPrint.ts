import {
  getDesignGroupId,
  type DesignItem,
  type PrintProvider,
  type SheetConfig,
} from '../store/useSheetStore';
import { calculateUsedHeightCm } from './nesting';

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Error cargando imagen'));
    img.src = src;
  });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Generates a crisp thumbnail Data URL of the current gang sheet layout.
 */
async function renderSheetThumbnailDataUrl(
  sheetConfig: SheetConfig,
  designs: DesignItem[],
): Promise<string> {
  const maxThumbSide = 760;
  const scale = Math.min(
    maxThumbSide / Math.max(1, sheetConfig.widthCm),
    maxThumbSide / Math.max(1, sheetConfig.heightCm),
  );
  const wPx = Math.max(120, Math.round(sheetConfig.widthCm * scale));
  const hPx = Math.max(120, Math.round(sheetConfig.heightCm * scale));

  const canvas = document.createElement('canvas');
  canvas.width = wPx;
  canvas.height = hPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, wPx, hPx);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, wPx - 2, hPx - 2);

  for (const item of designs) {
    try {
      const img = await loadImg(item.src);
      ctx.save();
      ctx.translate(item.xCm * scale, item.yCm * scale);
      if (item.rotation !== 0) {
        ctx.rotate((item.rotation * Math.PI) / 180);
      }
      ctx.drawImage(img, 0, 0, item.widthCm * scale, item.heightCm * scale);
      ctx.restore();
    } catch {
      // Skip unreadable items in thumbnail
    }
  }

  return canvas.toDataURL('image/png');
}

/**
 * Opens a clean print-ready Work Order window with @media print CSS so the user
 * can save directly as PDF or print for cutting & order delivery.
 */
export async function printWorkOrderPdf(
  sheetConfig: SheetConfig,
  designs: DesignItem[],
  provider?: PrintProvider,
): Promise<void> {
  if (designs.length === 0) return;

  const thumbnailUrl = await renderSheetThumbnailDataUrl(sheetConfig, designs);
  const usedHeightCm = calculateUsedHeightCm(designs);
  const modalityLabel =
    sheetConfig.modality === 'sublimation'
      ? 'Sublimación'
      : sheetConfig.modality === 'uv'
        ? 'DTF UV'
        : 'DTF';
  const dateStr = new Date().toLocaleString('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  // Group copies for clean work order table
  const groups = new Map<
    string,
    { primary: DesignItem; count: number }
  >();
  for (const item of designs) {
    const gid = getDesignGroupId(item);
    const existing = groups.get(gid);
    if (existing) existing.count++;
    else groups.set(gid, { primary: item, count: 1 });
  }

  const rowsHtml = Array.from(groups.values())
    .map(({ primary, count }) => {
      const tagBadge = primary.orderTag
        ? `<span class="tag">${escapeHtml(primary.orderTag)}</span>`
        : '<span class="muted">—</span>';
      return `
        <tr>
          <td><strong>${escapeHtml(primary.name)}</strong></td>
          <td class="mono">${primary.widthCm} × ${primary.heightCm} cm</td>
          <td class="mono center"><strong>${count}</strong></td>
          <td class="mono center">${primary.effectiveDpi} DPI</td>
          <td>${tagBadge}</td>
        </tr>
      `;
    })
    .join('');

  const printWindow = window.open('', '_blank', 'width=960,height=780');
  if (!printWindow) {
    window.alert(
      'Permite las ventanas emergentes para abrir la Hoja de Trabajo (PDF).',
    );
    return;
  }

  printWindow.document.write(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>ImpriFit - Hoja de Trabajo (${sheetConfig.widthCm}x${sheetConfig.heightCm} cm)</title>
    <style>
      * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
      body { margin: 0; padding: 28px; color: #0f172a; background: #ffffff; }
      .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; }
      .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
      .subtitle { font-size: 12px; color: #475569; margin-top: 2px; }
      .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
      .meta-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; background: #f8fafc; }
      .meta-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
      .meta-value { font-size: 14px; font-weight: 800; margin-top: 2px; }
      .layout { display: grid; grid-template-columns: 260px 1fr; gap: 20px; align-items: start; }
      .preview-box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px; background: #f8fafc; text-align: center; }
      .preview-box img { max-width: 100%; max-height: 460px; object-fit: contain; display: block; margin: 0 auto; }
      .preview-cap { font-size: 11px; color: #475569; margin-top: 8px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; border-bottom: 2px solid #cbd5e1; padding: 8px 6px; }
      td { border-bottom: 1px solid #e2e8f0; padding: 8px 6px; vertical-align: middle; }
      .mono { font-family: ui-monospace, Consolas, monospace; }
      .center { text-align: center; }
      .tag { display: inline-block; background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; border-radius: 999px; padding: 2px 8px; font-size: 11px; font-weight: 600; }
      .muted { color: #94a3b8; }
      .actions { margin-top: 20px; text-align: right; }
      .btn { background: #0f172a; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-size: 12px; font-weight: 600; cursor: pointer; }
      @media print {
        body { padding: 0; }
        .actions { display: none; }
      }
    </style>
  </head>
  <body>
    <div class="header">
      <div>
        <div class="brand">ImpriFit · Hoja de Trabajo</div>
        <div class="subtitle">Resumen de corte y entrega · ${escapeHtml(dateStr)}</div>
      </div>
      <div class="subtitle" style="text-align:right">
        <div><strong>Modalidad:</strong> ${escapeHtml(modalityLabel)}${sheetConfig.mirrorExport ? ' (Modo Espejo)' : ''}</div>
        ${provider ? `<div><strong>Proveedor:</strong> ${escapeHtml(provider.name)}</div>` : ''}
      </div>
    </div>

    <div class="meta-grid">
      <div class="meta-card">
        <div class="meta-label">Pliego</div>
        <div class="meta-value mono">${sheetConfig.widthCm} × ${sheetConfig.heightCm} cm</div>
      </div>
      <div class="meta-card">
        <div class="meta-label">Largo ocupado</div>
        <div class="meta-value mono">${usedHeightCm} cm (${(usedHeightCm / 100).toFixed(2)} m)</div>
      </div>
      <div class="meta-card">
        <div class="meta-label">Diseños únicos</div>
        <div class="meta-value mono">${groups.size}</div>
      </div>
      <div class="meta-card">
        <div class="meta-label">Total copias</div>
        <div class="meta-value mono">${designs.length}</div>
      </div>
    </div>

    <div class="layout">
      <div class="preview-box">
        ${thumbnailUrl ? `<img src="${thumbnailUrl}" alt="Vista previa del pliego" />` : ''}
        <div class="preview-cap">Miniatura del armado · 300 DPI</div>
      </div>

      <div>
        <table>
          <thead>
            <tr>
              <th>Diseño</th>
              <th>Medida</th>
              <th class="center">Copias</th>
              <th class="center">Calidad</th>
              <th>Pedido / Cliente</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>

    <div class="actions">
      <button class="btn" onclick="window.print()">Imprimir / Guardar PDF</button>
    </div>

    <script>
      window.onload = function () {
        setTimeout(function () { window.print(); }, 250);
      };
    </script>
  </body>
</html>`);
  printWindow.document.close();
}
