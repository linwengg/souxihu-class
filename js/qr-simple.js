/* Minimal zero-dependency QR Code generator (Byte mode, ECC Level M, Versions 1-10)
 * Supports UTF-8 URLs up to ~180 bytes with zero external CDN dependencies.
 */
window.SimpleQR = (function () {
  const EC_CODEWORDS_M = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  const NUM_BLOCKS_M = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  const TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  const ALIGN_POS = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  ];

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsCompute(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
      rem[ecLen - 1] = 0;
      for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
    }
    return rem;
  }

  function utf8Bytes(str) {
    return Array.from(new TextEncoder().encode(str));
  }

  function chooseVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const dataCap = TOTAL_CODEWORDS[v] - EC_CODEWORDS_M[v] * NUM_BLOCKS_M[v];
      const headerBits = 4 + (v <= 9 ? 8 : 16);
      if (Math.ceil((headerBits + byteLen * 8) / 8) <= dataCap) return v;
    }
    throw new Error('URL 过长，超出二维码容量');
  }

  function buildDataCodewords(bytes, version) {
    const dataCap = TOTAL_CODEWORDS[version] - EC_CODEWORDS_M[version] * NUM_BLOCKS_M[version];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = dataCap * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let val = 0;
      for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
      codewords.push(val);
    }
    const padBytes = [0xec, 0x11];
    let p = 0;
    while (codewords.length < dataCap) {
      codewords.push(padBytes[p++ % 2]);
    }
    return codewords;
  }

  function interleave(dataCodewords, version) {
    const numBlocks = NUM_BLOCKS_M[version];
    const ecPerBlock = EC_CODEWORDS_M[version];
    const total = TOTAL_CODEWORDS[version];
    const dataTotal = total - ecPerBlock * numBlocks;
    const shortLen = Math.floor(dataTotal / numBlocks);
    const numLong = dataTotal % numBlocks;
    const numShort = numBlocks - numLong;

    const blocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < numBlocks; i++) {
      const len = shortLen + (i >= numShort ? 1 : 0);
      const blk = dataCodewords.slice(offset, offset + len);
      offset += len;
      blocks.push(blk);
      ecBlocks.push(rsCompute(blk, ecPerBlock));
    }

    const out = [];
    const maxDataLen = shortLen + (numLong > 0 ? 1 : 0);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < blocks[b].length) out.push(blocks[b][i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < numBlocks; b++) out.push(ecBlocks[b][i]);
    }
    return out;
  }

  function makeMatrix(text) {
    const bytes = utf8Bytes(text);
    const version = chooseVersion(bytes.length);
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Int8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, dark) => {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        modules[r][c] = dark ? 1 : 0;
        isFunc[r][c] = 1;
      }
    };

    // Finder patterns + separators
    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const dark =
            (dr >= 0 && dr <= 6 && (dc === 0 || dc === 6)) ||
            (dc >= 0 && dc <= 6 && (dr === 0 || dr === 6)) ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
          setFunc(r, c, dark);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const aligns = ALIGN_POS[version];
    for (const r of aligns) {
      for (const c of aligns) {
        if (isFunc[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(r + dr, c + dc, dark);
          }
        }
      }
    }

    // Reserve format info + dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      isFunc[8][size - 1 - i] = 1;
      isFunc[size - 1 - i][8] = 1;
    }
    setFunc(size - 8, 8, true);

    // Version info for v >= 7
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((bits >>> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, dark);
        setFunc(b, a, dark);
      }
    }

    // Place data bits
    const finalBytes = interleave(buildDataCodewords(bytes, version), version);
    let bitIdx = 0;
    const totalBits = finalBytes.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        const up = ((right + 1) & 2) === 0;
        const r = up ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (!isFunc[r][c]) {
            let dark = false;
            if (bitIdx < totalBits) {
              dark = ((finalBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
              bitIdx++;
            }
            // Apply mask 0: (r + c) % 2 === 0
            if ((r + c) % 2 === 0) dark = !dark;
            modules[r][c] = dark ? 1 : 0;
          }
        }
      }
    }

    // Format info for ECC Level M (00) + Mask 0 (000) => data = 0b00000 => 0x5412
    const formatBits = 0x5412;
    for (let i = 0; i <= 5; i++) modules[8][i] = (formatBits >>> (14 - i)) & 1;
    modules[8][7] = (formatBits >>> 8) & 1;
    modules[8][8] = (formatBits >>> 7) & 1;
    modules[7][8] = (formatBits >>> 6) & 1;
    for (let i = 9; i < 15; i++) modules[14 - i][8] = (formatBits >>> (14 - i)) & 1;

    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = (formatBits >>> i) & 1;
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = (formatBits >>> i) & 1;

    return { size, modules };
  }

  function renderToCanvas(canvas, text, options = {}) {
    const { size, modules } = makeMatrix(text);
    const scale = options.scale || 6;
    const quiet = options.quiet || 4;
    const label = options.label || '';
    const qrPx = (size + quiet * 2) * scale;
    const labelH = label ? 34 : 0;

    canvas.width = qrPx;
    canvas.height = qrPx + labelH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#0f172a';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (modules[r][c]) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }

    if (label) {
      ctx.fillStyle = '#0f766e';
      ctx.font = 'bold 16px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, canvas.width / 2, qrPx + 20);
    }
  }

  return { makeMatrix, renderToCanvas };
})();
