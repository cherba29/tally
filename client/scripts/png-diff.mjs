import {deflateSync, inflateSync} from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodes a standard 8-bit non-interlaced RGB or RGBA PNG buffer into raw RGBA pixels.
 * @param {Buffer} buffer
 * @returns {{ width: number, height: number, data: Uint8Array }}
 */
export function decodePng(buffer) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 33 ||
    !buffer.subarray(0, 8).equals(PNG_SIGNATURE)
  ) {
    throw new Error('Invalid PNG header');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlaceMethod = 0;
  const idatChunks = [];

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) {
      throw new Error(`Truncated PNG chunk '${type}'`);
    }
    const chunkData = buffer.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      interlaceMethod = chunkData[12];
    } else if (type === 'IDAT') {
      idatChunks.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0) {
    throw new Error('Missing or invalid PNG IHDR chunk');
  }
  if (bitDepth !== 8 || interlaceMethod !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlaceMethod})`
    );
  }

  const bytesPerPixel = colorType === 6 ? 4 : 3;
  const stride = width * bytesPerPixel;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const expectedRawLength = height * (1 + stride);
  if (raw.length < expectedRawLength) {
    throw new Error(`Inflated PNG data too short (${raw.length} < ${expectedRawLength})`);
  }

  const reconstructed = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filterType = raw[y * (stride + 1)];
    const rowSrcStart = y * (stride + 1) + 1;
    const rowDstStart = y * stride;

    for (let x = 0; x < stride; x++) {
      const rawByte = raw[rowSrcStart + x];
      const left = x >= bytesPerPixel ? reconstructed[rowDstStart + x - bytesPerPixel] : 0;
      const up = y > 0 ? reconstructed[rowDstStart - stride + x] : 0;
      const upLeft =
        y > 0 && x >= bytesPerPixel ? reconstructed[rowDstStart - stride + x - bytesPerPixel] : 0;

      let value;
      switch (filterType) {
        case 0:
          value = rawByte;
          break;
        case 1:
          value = (rawByte + left) & 0xff;
          break;
        case 2:
          value = (rawByte + up) & 0xff;
          break;
        case 3:
          value = (rawByte + ((left + up) >> 1)) & 0xff;
          break;
        case 4:
          value = (rawByte + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(`Unsupported PNG filter type ${filterType} at row ${y}`);
      }
      reconstructed[rowDstStart + x] = value;
    }
  }

  if (bytesPerPixel === 4) {
    return {width, height, data: reconstructed};
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < reconstructed.length; i += 3, j += 4) {
    rgba[j] = reconstructed[i];
    rgba[j + 1] = reconstructed[i + 1];
    rgba[j + 2] = reconstructed[i + 2];
    rgba[j + 3] = 255;
  }
  return {width, height, data: rgba};
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Encodes raw RGBA pixels into an 8-bit PNG buffer.
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} rgba
 * @returns {Buffer}
 */
export function encodeRgbaPng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const dst = y * (stride + 1);
    raw[dst] = 0; // filter None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), dst + 1);
  }
  const compressed = deflateSync(raw, {level: 6});

  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Compares two PNG buffers pixel by pixel and produces a visual diff PNG when pixels differ.
 * @param {Buffer} expectedBuffer
 * @param {Buffer} actualBuffer
 * @param {{ channelTolerance?: number, maxDiffRatio?: number }} [options]
 */
export function comparePngBuffers(
  expectedBuffer,
  actualBuffer,
  {channelTolerance = 4, maxDiffRatio = 0.0001} = {}
) {
  const expected = decodePng(expectedBuffer);
  const actual = decodePng(actualBuffer);

  if (expected.width !== actual.width || expected.height !== actual.height) {
    return {
      match: false,
      dimensionMismatch: true,
      expectedWidth: expected.width,
      expectedHeight: expected.height,
      actualWidth: actual.width,
      actualHeight: actual.height,
      diffPixels: Math.max(expected.width * expected.height, actual.width * actual.height),
      totalPixels: Math.max(expected.width * expected.height, actual.width * actual.height),
      diffRatio: 1,
      maxChannelDiff: 255,
      diffPngBuffer: null,
    };
  }

  const {width, height} = expected;
  const totalPixels = width * height;
  const expData = expected.data;
  const actData = actual.data;
  const diffRgba = new Uint8Array(totalPixels * 4);

  let diffPixels = 0;
  let maxChannelDiff = 0;

  for (let p = 0; p < totalPixels; p++) {
    const idx = p * 4;
    const dr = Math.abs(expData[idx] - actData[idx]);
    const dg = Math.abs(expData[idx + 1] - actData[idx + 1]);
    const db = Math.abs(expData[idx + 2] - actData[idx + 2]);
    const da = Math.abs(expData[idx + 3] - actData[idx + 3]);
    const pixelMaxDiff = Math.max(dr, dg, db, da);
    if (pixelMaxDiff > maxChannelDiff) {
      maxChannelDiff = pixelMaxDiff;
    }

    if (pixelMaxDiff > channelTolerance) {
      diffPixels++;
      // Highlight differing pixels in vivid magenta.
      diffRgba[idx] = 255;
      diffRgba[idx + 1] = 0;
      diffRgba[idx + 2] = 128;
      diffRgba[idx + 3] = 255;
    } else {
      // Dim matching background to faint grayscale so diffs stand out clearly.
      const gray = Math.round(
        (0.299 * actData[idx] + 0.587 * actData[idx + 1] + 0.114 * actData[idx + 2]) * 0.3 + 178
      );
      diffRgba[idx] = gray;
      diffRgba[idx + 1] = gray;
      diffRgba[idx + 2] = gray;
      diffRgba[idx + 3] = 255;
    }
  }

  const diffRatio = totalPixels > 0 ? diffPixels / totalPixels : 0;
  const match = diffRatio <= maxDiffRatio;

  return {
    match,
    dimensionMismatch: false,
    expectedWidth: width,
    expectedHeight: height,
    actualWidth: width,
    actualHeight: height,
    diffPixels,
    totalPixels,
    diffRatio,
    maxChannelDiff,
    diffPngBuffer: diffPixels > 0 ? encodeRgbaPng(width, height, diffRgba) : null,
  };
}
