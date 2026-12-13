import { inflate, inflateRaw } from 'pako';

function latin1(bytes: Uint8Array): string {
  let text = '';
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    text += String.fromCharCode(...bytes.subarray(index, index + size));
  }
  return text;
}

function unescapePdf(value: string): string {
  let out = '';
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] !== '\\') {
      out += value[index];
      continue;
    }
    const next = value[(index += 1)];
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next >= '0' && next <= '7') {
      let octal = next;
      for (let extra = 0; extra < 2 && value[index + 1] >= '0' && value[index + 1] <= '7'; extra += 1) {
        octal += value[(index += 1)];
      }
      out += String.fromCharCode(parseInt(octal, 8));
    } else if (next) out += next;
  }
  return out;
}

export function extractShownText(content: string): string {
  const parts: string[] = [];
  const literals = /\(((?:\\.|[^\\)])*)\)\s*Tj/g;
  for (const match of content.matchAll(literals)) parts.push(unescapePdf(match[1]));
  const arrays = /\[([\s\S]*?)\]\s*TJ/g;
  for (const match of content.matchAll(arrays)) {
    let line = '';
    for (const inner of match[1].matchAll(/\(((?:\\.|[^\\)])*)\)/g)) line += unescapePdf(inner[1]);
    if (line) parts.push(line);
  }
  return parts.join('\n');
}

function inflateStream(bytes: Uint8Array): string | null {
  try {
    return latin1(inflate(bytes));
  } catch {
    try {
      return latin1(inflateRaw(bytes));
    } catch {
      return null;
    }
  }
}

export function extractPdfText(data: Uint8Array): string | null {
  const raw = latin1(data);
  const chunks: string[] = [];
  let search = 0;
  while (search < raw.length) {
    const start = raw.indexOf('stream', search);
    if (start < 0) break;
    let dataStart = start + 'stream'.length;
    if (raw[dataStart] === '\r') dataStart += 1;
    if (raw[dataStart] === '\n') dataStart += 1;
    const end = raw.indexOf('endstream', dataStart);
    if (end < 0) break;
    let dataEnd = end;
    if (raw[dataEnd - 1] === '\n') dataEnd -= 1;
    if (raw[dataEnd - 1] === '\r') dataEnd -= 1;
    const dictStart = raw.lastIndexOf('<<', start);
    const dict = dictStart >= 0 ? raw.slice(dictStart, start) : '';
    const content = /FlateDecode/.test(dict) ? inflateStream(data.subarray(dataStart, dataEnd)) : raw.slice(dataStart, dataEnd);
    if (content) chunks.push(extractShownText(content));
    search = end + 'endstream'.length;
  }
  const text = chunks.join('\n').replace(/[ \t]+\n/g, '\n').trim();
  return text.length >= 8 ? text : null;
}
