import multer from "multer";

const storage = multer.memoryStorage();

export const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
      return;
    }
    cb(new Error("Only image uploads are allowed"));
  },
});

/** PDFs are validated by content in the resource controller before storage. */
export const pdfUpload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
});
