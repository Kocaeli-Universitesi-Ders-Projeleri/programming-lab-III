import {LocalOcr,OCR_MAX_PAGES} from './localOcr.js';
import { CloudVisionOcr } from './cloudVisionOcr.js';
import { OcrSpaceOcr } from './ocrSpace.js';
import { inspectSignatureArea, reportSignatureArea } from './signatureArea.js';
import yauzl from 'yauzl';
import { XMLParser } from 'fast-xml-parser';
import type { DocumentExtractionResult, ExtractionSegment } from '@kou/shared';
import { completeEk16Fields, extractionResult, mapFields, unavailableExtraction } from './fieldMapping.js';
import { canonicalEk16 } from './realEk16Mapping.js';

export abstract class DocumentExtractor {
  abstract supports(mime: string): boolean;
  abstract extract(bytes: Buffer): Promise<DocumentExtractionResult>;
}
function cloudReader() {
  const space = new OcrSpaceOcr();
  return space.configured ? space : new CloudVisionOcr();
}
type Node = Record<string, unknown>;
const children = (value: unknown): Node[] => Array.isArray(value) ? value as Node[] : [];
function containsVisualMark(nodes: Node[]): boolean {
  return nodes.some(node => Object.entries(node).some(([tag, value]) =>
    ['drawing', 'pict', 'ink'].includes(tag) || containsVisualMark(children(value))));
}
function nodeText(nodes: Node[]): string {
  return nodes.map(node => {
    // Word content-control checkboxes carry their state in sdtPr, not visible text.
    if (node.sdt) {
      const content = children(node.sdt);
      const state = property(content.filter(n => n.sdtPr), 'checked');
      if (state !== undefined) return ['1','true','on'].includes(state) ? '☑' : '☐';
    }
    return Object.entries(node).filter(([key]) => key !== ':@').map(([key, value]) => key === '#text' ? String(value) : key === 'br' ? '\n' : key === 'tab' ? '\t' : nodeText(children(value)) + (key === 'p' ? '\n' : '')).join(''); }).join('');
}
function property(nodes: Node[], tag: string): string | undefined {
  for (const node of nodes) for (const [key, value] of Object.entries(node)) {
    if (key === tag) return String((node[':@'] as Record<string, unknown> | undefined)?.['@_val'] ?? 'continue');
    if (key !== ':@') { const result = property(children(value), tag); if (result !== undefined) return result; }
  }
}
export class DocxExtractor extends DocumentExtractor {
  supports(mime: string) { return mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'; }
  async extract(bytes: Buffer) {
    const xml = await new Promise<string>((resolve, reject) => {
      yauzl.fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
        if (error || !zip) { reject(new Error('DOCX_READ')); return; }
        let found = false;
        zip.on('error', reject); zip.on('end', () => { if (!found) reject(new Error('DOCX_XML_MISSING')); });
        zip.on('entry', entry => {
          if (entry.fileName !== 'word/document.xml') { zip.readEntry(); return; }
          found = true;
          zip.openReadStream(entry, (error, stream) => {
            if (error || !stream) { zip.close(); reject(new Error('DOCX_READ')); return; }
            const chunks: Buffer[] = []; let size = 0;
            stream.on('data', chunk => { size += chunk.length; if (size > 4 * 1024 * 1024) { stream.destroy(new Error('DOCX_LIMIT')); } else chunks.push(chunk); });
            stream.on('error', () => { zip.close(); reject(new Error('DOCX_READ')); });
            stream.on('end', () => { zip.close(); try { resolve(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); } catch { reject(new Error('DOCX_ENCODING')); } });
          });
        }); zip.readEntry();
      });
    });
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('DOCX_XML_UNSAFE');
    const tree = new XMLParser({ preserveOrder: true, ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, parseAttributeValue: false, trimValues: false, processEntities: true }).parse(xml) as Node[];
    const segments: ExtractionSegment[] = []; let table = 0, paragraph = 0;
    const visit = (nodes: Node[]) => {
      for (const node of nodes) for (const [tag, value] of Object.entries(node)) {
        if (segments.length > 10000) throw new Error('DOCX_LIMIT');
        if (tag === 'tbl') {
          table++; let row = 0;
          for (const item of children(value)) if (item.tr) {
            row++; let column = 1;
            for (const itemCell of children(item.tr)) if (itemCell.tc) {
              const cell = children(itemCell.tc), span = Number(property(cell, 'gridSpan') ?? 1), merge = property(cell, 'vMerge');
              if (!Number.isInteger(span) || span < 1 || span > 100) throw new Error('DOCX_SPAN');
              segments.push({ text: merge === 'continue' ? '' : nodeText(cell).trim(), location: { kind: 'DOCX_CELL', table, row, column, gridSpan: span, ...(merge ? { verticalMerge: merge } : {}), ...(containsVisualMark(cell) ? { hasVisualContent: true } : {}) } }); column += span;
            }
          }
        } else if (tag === 'p') segments.push({ text: nodeText(children(value)).trim(), location: { kind: 'PARAGRAPH', paragraph: ++paragraph } });
        else if (tag !== ':@') visit(children(value));
      }
    }; visit(tree);
    return extractionResult('DocxExtractor', segments);
  }
}
export class PdfExtractor extends DocumentExtractor {
  supports(mime: string) { return mime === 'application/pdf'; }
  async extract(bytes: Buffer) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: Uint8Array.from(bytes), disableFontFace: true, useSystemFonts: false, useWorkerFetch: false, useWasm: false, stopAtErrors: true, verbosity: 0, maxImageSize: 16000000 });
    const segments: ExtractionSegment[] = [], errors:string[]=[];
    const ocr=new LocalOcr(), vision=cloudReader();
    let ocrPages=0, visionPages=0, completeNativePages=0, usedVision=false;
    const signatureAreas: ('EMPTY' | 'CONTENT_PRESENT')[] = [];
    const addRasterPage = async (image: Buffer, recognized: ExtractionSegment[]) => {
      segments.push(...recognized);
      const signature = await inspectSignatureArea(image, recognized).catch(() => undefined);
      if (signature) signatureAreas.push(signature);
    };
    try {
      const pdf = await task.promise;
      if (pdf.numPages > 30) throw new Error('PDF_PAGE_LIMIT');
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        const page = await pdf.getPage(pageNo), content = await page.getTextContent();
        const items = content.items.filter((item): item is import('pdfjs-dist/types/src/display/api.js').TextItem => 'str' in item).filter(item => item.str.trim());
        if (items.length > 10000) throw new Error('PDF_TEXT_LIMIT');
        const nativeSegments: ExtractionSegment[] = [];
        items.sort((a, b) => Math.abs(a.transform[5] - b.transform[5]) > 2 ? b.transform[5] - a.transform[5] : a.transform[4] - b.transform[4]);
        let line: typeof items = [];
        const flush = () => { if (!line.length) return; nativeSegments.push({ text: line.map(item => item.str).join('\t'), location: { kind: 'PDF_LINE', page: pageNo, x: line[0]!.transform[4], y: line[0]!.transform[5], pieces: line.map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height })) } }); line = []; };
        for (const item of items) { if (line.length && Math.abs(line[0]!.transform[5] - item.transform[5]) > 2) flush(); line.push(item); } flush();
        const nativeTemplate = canonicalEk16(nativeSegments);
        const nativeFields = mapFields(nativeSegments, nativeTemplate);
        const completeNativeForm = nativeTemplate && completeEk16Fields(nativeFields);
        let rendered: Buffer | undefined;
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(3, 2400 / base.width, 3200 / base.height);
        const viewport = page.getViewport({ scale });
        const render = async () => {
          if (rendered) return rendered;
          if(viewport.width*viewport.height>12000000)throw new Error('OCR_PIXEL_LIMIT');
          const {createCanvas}=await import('@napi-rs/canvas');
          const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
          await page.render({canvas:canvas as any,canvasContext:canvas.getContext('2d') as any,viewport}).promise;
          rendered=canvas.toBuffer('image/png');
          return rendered;
        };
        if (completeNativeForm) {
          completeNativePages++;
          segments.push(...nativeSegments);
          try {
            const rasterSegments = nativeSegments.map(segment => ({ ...segment, location: { ...segment.location, pieces: segment.location.pieces?.map(piece => {
              const [x1, y1] = viewport.convertToViewportPoint(piece.x, piece.y + piece.height);
              const [x2, y2] = viewport.convertToViewportPoint(piece.x + piece.width, piece.y);
              return { text: piece.text.replace(/Ġ/g, 'İ').replace(/[Ģġ]/g, 'ş'), x: Math.min(x1!, x2!), y: Math.min(y1!, y2!), width: Math.abs(x2!-x1!), height: Math.abs(y2!-y1!) };
            }) } }));
            const signature = await inspectSignatureArea(await render(), rasterSegments, 40);
            if (signature) signatureAreas.push(signature);
          } catch { /* The signature remains available for manual inspection. */ }
          page.cleanup();
          continue;
        }
        if (vision.configured && visionPages < OCR_MAX_PAGES) {
          visionPages++;
          try {
            const image = await render();
            const recognized = await vision.recognize(image, pageNo);
            if (vision instanceof OcrSpaceOcr) errors.push(...vision.warnings.splice(0));
            if (recognized.length) {
              const recognizedFields = mapFields(recognized).filter(field => field.normalizedValue !== null);
              if (nativeFields.some(field => field.extractionStatus === 'EXTRACTED') && recognizedFields.every(field => nativeFields.some(native => native.fieldName === field.fieldName && native.extractionStatus === 'EXTRACTED'))) {
                segments.push(...nativeSegments);
                const signature = await inspectSignatureArea(image, recognized).catch(() => undefined);
                if (signature) signatureAreas.push(signature);
                page.cleanup();
                continue;
              }
              await addRasterPage(image, recognized);
              usedVision = true;
              page.cleanup();
              continue;
            }
          } catch (error) {
            errors.push(`Sayfa ${pageNo}: ${vision.failureMessage(error)} Yerleşik okuyucu kullanıldı.`);
          }
        }
        if(!items.length){
          if(ocrPages>=OCR_MAX_PAGES){errors.push('Sayfa '+pageNo+': OCR sayfa sınırı nedeniyle manuel inceleme gerekli.');page.cleanup();continue;}
          ocrPages++;
          try {
            const image = await render();
            await addRasterPage(image, await ocr.recognize(image, pageNo));
          }
          catch { errors.push('Sayfa '+pageNo+': OCR tamamlanamadı; manuel inceleme gerekli.'); }
          page.cleanup();continue;
        }
        segments.push(...nativeSegments);
        page.cleanup();
      }
      const result=extractionResult('PdfExtractor', segments,errors,ocrPages||usedVision?(segments.some(s=>s.location.kind==='PDF_LINE')?'MIXED':'OCR'):'TEXT_LAYER');
      if (signatureAreas.length === 1) reportSignatureArea(result, signatureAreas[0]);
      if(usedVision)result.handwritingEngine=vision.engine;
      if(ocrPages)result.extractionErrors.push('Yerel OCR kullanılan sayfalarda el yazısını belge üzerinden kontrol edin.');
      if(vision.configured&&visionPages+completeNativePages<pdf.numPages)result.extractionErrors.push('El yazısı analizi ilk üç sayfayla sınırlıdır.');
      if(errors.length&&result.status==='EXTRACTED')result.status='PARTIAL';
      return result;
    } finally { await ocr.close();await task.destroy(); }
  }
}
export class DocExtractor extends DocumentExtractor {
  supports(mime: string) { return mime === 'application/msword'; }
  async extract(bytes: Buffer) {
    const { default: WordExtractor } = await import('word-extractor');
    const doc = await new WordExtractor().extract(bytes);
    const text = doc.getBody({ filterUnicode: false });
    if (text.length > 500000) throw new Error('DOC_TEXT_LIMIT');
    return extractionResult('DocExtractor', text.split(/\r?\n|\r|\x07/).map((text, index) => ({ text, location: { kind: 'DOC_TEXT', paragraph: index + 1 } })), ['Eski DOC metninde hücre/görsel yerleşim doğrulanmadı.']);
  }
}
export class ImageOcrExtractor extends DocumentExtractor {
  supports(mime: string) { return ['image/jpeg', 'image/png'].includes(mime); }
  async extract(bytes: Buffer) {
    const ocr=new LocalOcr(), vision=cloudReader(), errors: string[] = [];
    let cloudText: ExtractionSegment[] = [];
    const resultFor = async (segments: ExtractionSegment[], handwriting = false) => {
      const result = extractionResult('ImageOcrExtractor', segments, errors, 'OCR');
      if (handwriting) result.handwritingEngine = vision.engine;
      reportSignatureArea(result, await inspectSignatureArea(bytes, segments).catch(() => undefined));
      return result;
    };
    try {
      if (vision.configured) {
        try {
          const segments = await vision.recognize(bytes, 1);
          if (vision instanceof OcrSpaceOcr) errors.push(...vision.warnings.splice(0));
          if (segments.length) {
            if (!(vision instanceof OcrSpaceOcr) || mapFields(segments).some(field => field.normalizedValue !== null)) return await resultFor(segments, true);
            cloudText = segments;
          }
        } catch (error) {
          errors.push(`${vision.failureMessage(error)} Yerel OCR denendi.`);
        }
      }
      errors.push('Yerel OCR ile okunan el yazısını belge üzerinden kontrol edin.');
      try {
        const local = await ocr.recognize(bytes);
        if (cloudText.length && !mapFields(local).some(field => field.normalizedValue !== null)) {
          const localLength = local.reduce((sum, segment) => sum + segment.text.length, 0);
          const cloudLength = cloudText.reduce((sum, segment) => sum + segment.text.length, 0);
          if (cloudLength >= localLength) return await resultFor(cloudText, true);
        }
        return await resultFor(local);
      } catch (error) {
        errors.push(error instanceof Error && error.message === 'OCR_TIMEOUT'
          ? 'Yerel OCR süre sınırını aştı. Manuel inceleme gerekli.'
          : 'Yerel OCR tamamlanamadı. Manuel inceleme gerekli.');
        return await resultFor(cloudText, cloudText.length > 0);
      }
    }
    finally{await ocr.close();}
  }
}
export class ExtractionService {
  readonly #extractors: readonly DocumentExtractor[];
  constructor(extractors: readonly DocumentExtractor[] = [new DocxExtractor(), new PdfExtractor(), new DocExtractor(), new ImageOcrExtractor()]) { this.#extractors = extractors; }
  async extract(bytes: Buffer, mime: string): Promise<DocumentExtractionResult> {
    const extractor = this.#extractors.find(extractor => extractor.supports(mime));
    if (!extractor) return unavailableExtraction('Bu biçim için otomatik okuyucu bulunamadı.');
    try { return await extractor.extract(bytes); }
    catch { const result = unavailableExtraction('Belge metni veya alanları güvenilir biçimde okunamadı. Manuel inceleme gerekli.'); result.extractorName = extractor.constructor.name; result.status = 'FAILED'; return result; }
  }
}
