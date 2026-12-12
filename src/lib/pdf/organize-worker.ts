import { OrganizerError, runPdfJob, type PdfJob } from './organize';

self.onmessage = async ({ data }: MessageEvent<PdfJob>) => {
  try {
    self.postMessage(await runPdfJob(data));
  } catch (error) {
    self.postMessage({ error: error instanceof OrganizerError ? error.message : 'Could not process these PDFs. Check the files or try a smaller batch.' });
  }
};
