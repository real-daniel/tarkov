import { createWorker, PSM } from "tesseract.js";
let engine;
let report;
export async function scan(file, progress) {
  report = progress;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(2, 2700 / bitmap.width, 3600 / bitmap.height);
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = frame.data;
  // Turn pale grey and gold foreground text into dark text on white.
  let average = 0;
  for (let i = 0; i < pixels.length; i += 4) average += pixels[i + 1];
  const dark = (average * 4) / pixels.length < 135;
  for (let i = 0; i < pixels.length; i += 4) {
    const v = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) / 4;
    const ink = dark ? 255 - v : v;
    pixels[i] =
      pixels[i + 1] =
      pixels[i + 2] =
        Math.min(255, Math.max(0, (ink - 120) * 2 + 128));
    pixels[i + 3] = 255;
  }
  ctx.putImageData(frame, 0, 0);
  if (!engine) {
    const root = location.origin + "/ocr";
    engine = createWorker("eng", 1, {
      workerPath: root + "/worker.min.js",
      corePath: root,
      langPath: root,
      logger: (m) => {
        if (m.status === "recognizing text")
          report(Math.round(m.progress * 100));
      },
    });
  }
  try {
    const worker = await engine;
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const result = await worker.recognize(canvas);
    return result.data.text;
  } catch (error) {
    engine = null;
    throw error;
  } finally {
    report = undefined;
  }
}
