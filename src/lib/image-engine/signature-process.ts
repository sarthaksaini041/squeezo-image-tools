import { createSurface, getSurfaceContext } from './decode';
import { lanczosResizeRgba } from './lanczos';

/**
 * Estimates local paper illumination over a coarse spatial grid and removes shadows/yellowing
 * before applying Lanczos-3 downscaling so crisp dark/blue ink stays clean against pure white paper.
 */
export function processSignatureCropToRgba(
  bitmap: ImageBitmap,
  srcW: number,
  srcH: number,
  cropBox: { left: number; top: number; right: number; bottom: number },
  outW: number,
  outH: number,
  whiteCleanup: number,
  inkContrast: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(outW * outH * 4);
  // Fill pure white canvas matte
  out.fill(255);

  const sx = Math.max(0, Math.floor(cropBox.left * srcW));
  const sy = Math.max(0, Math.floor(cropBox.top * srcH));
  const sw = Math.max(1, Math.min(srcW - sx, Math.floor((cropBox.right - cropBox.left) * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.floor((cropBox.bottom - cropBox.top) * srcH)));

  // Extract trimmed full-resolution source crop onto pure white matte (preserving full ink detail before downscaling)
  const cropSurf = createSurface(sw, sh);
  const cropCtx = getSurfaceContext(cropSurf);
  cropCtx.fillStyle = '#ffffff';
  cropCtx.fillRect(0, 0, sw, sh);
  cropCtx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  const cropData = cropCtx.getImageData(0, 0, sw, sh).data;

  if (whiteCleanup > 0 || inkContrast > 0) {
    // 1. Coarse local paper background estimation (handles uneven phone lighting/shadows)
    const gridX = Math.min(24, Math.max(4, Math.floor(sw / 16)));
    const gridY = Math.min(12, Math.max(3, Math.floor(sh / 16)));
    const cellLum = new Float32Array(gridX * gridY);

    for (let gy = 0; gy < gridY; gy++) {
      const y0 = Math.floor((gy * sh) / gridY);
      const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * sh) / gridY));
      for (let gx = 0; gx < gridX; gx++) {
        const x0 = Math.floor((gx * sw) / gridX);
        const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * sw) / gridX));

        // Build 64-bin luminance histogram inside cell to estimate 88th percentile (local paper brightness)
        const hist = new Uint32Array(64);
        let count = 0;
        const step = Math.max(1, Math.floor(((x1 - x0) * (y1 - y0)) / 128));
        for (let y = y0; y < y1; y += step > 2 ? 2 : 1) {
          for (let x = x0; x < x1; x += step > 1 ? 2 : 1) {
            const p = (y * sw + x) * 4;
            const lum = 0.299 * cropData[p] + 0.587 * cropData[p + 1] + 0.114 * cropData[p + 2];
            hist[Math.min(63, Math.floor(lum / 4))]++;
            count++;
          }
        }
        const targetRank = Math.max(1, Math.round(count * 0.88));
        let cum = 0;
        let p88 = 255;
        for (let b = 0; b < 64; b++) {
          cum += hist[b];
          if (cum >= targetRank) {
            p88 = b * 4 + 2;
            break;
          }
        }
        cellLum[gy * gridX + gx] = Math.max(115, p88);
      }
    }

    // Smooth coarse grid horizontally + vertically with [1,2,1]/4 kernel
    const smoothed = new Float32Array(cellLum);
    for (let gy = 0; gy < gridY; gy++) {
      for (let gx = 0; gx < gridX; gx++) {
        const l = cellLum[gy * gridX + Math.max(0, gx - 1)];
        const c = cellLum[gy * gridX + gx];
        const r = cellLum[gy * gridX + Math.min(gridX - 1, gx + 1)];
        smoothed[gy * gridX + gx] = 0.25 * l + 0.5 * c + 0.25 * r;
      }
    }
    const localBg = new Float32Array(smoothed);
    for (let gy = 0; gy < gridY; gy++) {
      for (let gx = 0; gx < gridX; gx++) {
        const t = smoothed[Math.max(0, gy - 1) * gridX + gx];
        const c = smoothed[gy * gridX + gx];
        const b = smoothed[Math.min(gridY - 1, gy + 1) * gridX + gx];
        localBg[gy * gridX + gx] = 0.25 * t + 0.5 * c + 0.25 * b;
      }
    }

    // 2. Illumination compensation + smooth paper cleanup + ink contrast enhancement
    const cleanupBlend = whiteCleanup / 100;
    const whiteThresh = 252 - whiteCleanup * 0.65;
    const softBand = 16;
    const contrastFactor = 1 + (inkContrast / 100) * 1.9;
    const inkShift = inkContrast * 0.3;

    for (let y = 0; y < sh; y++) {
      const fy = ((y + 0.5) / sh) * gridY - 0.5;
      const gy0 = Math.max(0, Math.min(gridY - 1, Math.floor(fy)));
      const gy1 = Math.max(0, Math.min(gridY - 1, gy0 + 1));
      const ty = Math.max(0, Math.min(1, fy - gy0));

      for (let x = 0; x < sw; x++) {
        const fx = ((x + 0.5) / sw) * gridX - 0.5;
        const gx0 = Math.max(0, Math.min(gridX - 1, Math.floor(fx)));
        const gx1 = Math.max(0, Math.min(gridX - 1, gx0 + 1));
        const tx = Math.max(0, Math.min(1, fx - gx0));

        const bg00 = localBg[gy0 * gridX + gx0];
        const bg10 = localBg[gy0 * gridX + gx1];
        const bg01 = localBg[gy1 * gridX + gx0];
        const bg11 = localBg[gy1 * gridX + gx1];
        const estBg =
          (bg00 * (1 - tx) + bg10 * tx) * (1 - ty) + (bg01 * (1 - tx) + bg11 * tx) * ty;

        const gain = 1 + (255 / estBg - 1) * cleanupBlend;
        const idx = (y * sw + x) * 4;
        const nr = Math.min(255, cropData[idx] * gain);
        const ng = Math.min(255, cropData[idx + 1] * gain);
        const nb = Math.min(255, cropData[idx + 2] * gain);
        const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;

        // Contrast-enhanced ink channels
        const ir = Math.max(0, Math.min(255, 136 + (nr - 136) * contrastFactor - inkShift));
        const ig = Math.max(0, Math.min(255, 136 + (ng - 136) * contrastFactor - inkShift));
        const ib = Math.max(0, Math.min(255, 136 + (nb - 136) * contrastFactor - inkShift));

        if (whiteCleanup > 0 && lum >= whiteThresh) {
          cropData[idx] = 255;
          cropData[idx + 1] = 255;
          cropData[idx + 2] = 255;
        } else if (whiteCleanup > 0 && lum > whiteThresh - softBand) {
          // Smooth anti-aliased ramp from crisp ink into pure white paper
          const t = (lum - (whiteThresh - softBand)) / softBand;
          const s = t * t * (3 - 2 * t);
          cropData[idx] = Math.round(ir + (255 - ir) * s);
          cropData[idx + 1] = Math.round(ig + (255 - ig) * s);
          cropData[idx + 2] = Math.round(ib + (255 - ib) * s);
        } else {
          cropData[idx] = Math.round(ir);
          cropData[idx + 1] = Math.round(ig);
          cropData[idx + 2] = Math.round(ib);
        }
        cropData[idx + 3] = 255;
      }
    }
  }

  // 3. Resize cleaned full-resolution crop with Lanczos-3 onto centered rectangle with safe margins
  const padX = outW * 0.05;
  const padY = outH * 0.06;
  const availW = Math.max(1, outW - padX * 2);
  const availH = Math.max(1, outH - padY * 2);
  const scale = Math.min(availW / sw, availH / sh);
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const dx = Math.max(0, Math.floor((outW - dw) / 2));
  const dy = Math.max(0, Math.floor((outH - dh) / 2));

  const resized = lanczosResizeRgba(cropData, sw, sh, dw, dh, {
    backgroundColor: '#ffffff',
    linearLight: true,
  });

  for (let y = 0; y < dh && dy + y < outH; y++) {
    const srcRowStart = y * dw * 4;
    const dstRowStart = ((dy + y) * outW + dx) * 4;
    const copyBytes = Math.min(dw, outW - dx) * 4;
    out.set(resized.data.subarray(srcRowStart, srcRowStart + copyBytes), dstRowStart);
  }

  return out;
}
