/**
 * `.lkd` OEL clip decoder — TypeScript port of `decodeLKD` / `bmpToCanvas`
 * from youxufkhan/carozerra (MIT License, Copyright (c) 2026 Yousuf Khan).
 * See THIRD-PARTY-NOTICES.md in this folder.
 *
 * Format: "zLKD" header (20 bytes) -> gzip stream -> tar archive -> 24bpp BMP
 * of 256×(N×64) pixels (vertical strip of N 256×64 frames).
 */

export interface DecodedClip {
  frameCount: number;
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
}

const MAX_LKD_BYTES = 4 * 1024 * 1024;

export function readU32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

export function lkdMagic(bytes: Uint8Array): string {
  return String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
}

export function parseLkdFrameCount(buffer: ArrayBuffer): number {
  if (buffer.byteLength < 20) throw new Error('not a zLKD file');
  const view = new DataView(buffer);
  if (lkdMagic(new Uint8Array(buffer, 0, 4)) !== 'zLKD') throw new Error('not a zLKD file');
  const frameCount = readU32(view, 16);
  if (!Number.isFinite(frameCount) || frameCount < 1 || frameCount > 4096) {
    throw new Error('invalid frame count');
  }
  return frameCount;
}

export function bmpToCanvas(bmp: ArrayBuffer): HTMLCanvasElement {
  const view = new DataView(bmp);
  const dataOffset = readU32(view, 10);
  const width = view.getInt32(18, true);
  const height = view.getInt32(22, true);
  const bpp = view.getUint16(28, true);
  if (bpp !== 24) throw new Error(`expected 24bpp BMP, got ${bpp}`);
  if (width <= 0 || width > 1024 || height === 0 || Math.abs(height) > 8192) {
    throw new Error('invalid BMP dimensions');
  }
  const bottomUp = height > 0;
  const pixelHeight = Math.abs(height);
  const stride = (width * 3 + 3) & ~3;
  const pixels = new Uint8Array(bmp);
  if (dataOffset + stride * pixelHeight > pixels.length) {
    throw new Error('truncated BMP data');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = pixelHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas unavailable');
  const image = context.createImageData(width, pixelHeight);
  const out = image.data;
  for (let y = 0; y < pixelHeight; y += 1) {
    const sourceRow = bottomUp ? pixelHeight - 1 - y : y;
    const base = dataOffset + sourceRow * stride;
    for (let x = 0; x < width; x += 1) {
      const source = base + x * 3;
      const target = (y * width + x) * 4;
      // BMP stores BGR; PNG/canvas expects RGBA.
      out[target] = pixels[source + 2];
      out[target + 1] = pixels[source + 1];
      out[target + 2] = pixels[source];
      out[target + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function tarEntrySize(tar: Uint8Array): number {
  const header = new TextDecoder().decode(tar.subarray(124, 136));
  const size = Number.parseInt(header.replace(/\0.*/, '').trim(), 8);
  if (!Number.isFinite(size) || size <= 0) throw new Error('invalid tar entry size');
  return size;
}

/** Décode un buffer `.lkd` en bande verticale de frames (canvas 256×(N×64)). */
export async function decodeLKD(input: ArrayBuffer): Promise<DecodedClip> {
  if (input.byteLength < 20 || input.byteLength > MAX_LKD_BYTES) {
    throw new Error('unsupported clip size');
  }
  const frameCount = parseLkdFrameCount(input);
  const compressed = input.slice(20);
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is unavailable in this browser');
  }
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const tarBuffer = await new Response(stream).arrayBuffer();
  if (tarBuffer.byteLength < 512) throw new Error('invalid tar archive');
  const tar = new Uint8Array(tarBuffer);
  const size = tarEntrySize(tar);
  if (512 + size > tarBuffer.byteLength) throw new Error('truncated tar archive');
  const bmp = tarBuffer.slice(512, 512 + size);
  const canvas = bmpToCanvas(bmp);
  const width = canvas.width;
  const frameHeight = canvas.height / frameCount;
  if (!Number.isInteger(frameHeight) || frameHeight <= 0) {
    throw new Error('frame count does not divide clip height');
  }
  return { frameCount, width, height: frameHeight, canvas };
}
