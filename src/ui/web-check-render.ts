import {zlibSync} from 'fflate';
import {bytesToBase64} from '../background/images';

const size = 512;
const signature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

function chunk(tag: string, data: Uint8Array): Uint8Array {
  const result = new Uint8Array(12 + data.length);
  const view = new DataView(result.buffer);
  view.setUint32(0, data.length);
  result.set(new TextEncoder().encode(tag), 4);
  result.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of result.subarray(4, -4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  view.setUint32(result.length - 4, crc ^ 0xffffffff);
  return result;
}

function stillLife(shape: 'cube' | 'sphere'): string {
  const pixels = new Uint8Array(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const shadow = 35 * Math.exp(-(((x - 260) / 120) ** 2) - (((y - 407) / 16) ** 2));
      const offset = y * (size * 3 + 1) + 1 + x * 3;
      const dx = x - 256;
      const edge = Math.abs(dx) * 0.48;
      const cubeY = y - 84;
      if (shape === 'cube' && Math.abs(dx) <= 134 && cubeY >= edge && cubeY <= 278 - edge) {
        pixels.set(cubeY <= 128 - edge ? [86, 160, 246] : dx < 0 ? [45, 114, 212] : [25, 78, 163], offset);
      } else {
        const nx = dx / 141;
        const ny = (y - 253) / 141;
        const radius = nx * nx + ny * ny;
        if (shape === 'sphere' && radius <= 1) {
          const light = Math.max(0, -0.48 * nx - 0.52 * ny + 0.70 * Math.sqrt(1 - radius));
          pixels.set([165 + 90 * light, 59 + 99 * light, 9 + 47 * light], offset);
        } else {
          pixels.set([242 - shadow, 245 - shadow, 249 - shadow], offset);
        }
      }
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, size);
  view.setUint32(4, size);
  header.set([8, 2], 8);
  const parts = [signature, chunk('IHDR', header), chunk('IDAT', zlibSync(pixels)), chunk('IEND', new Uint8Array())];
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return 'data:image/png;base64,' + bytesToBase64(bytes);
}

let previews: {blue: string; orange: string} | undefined;
export function channelCheckPreviews() {
  return previews ??= {blue: stillLife('cube'), orange: stillLife('sphere')};
}
