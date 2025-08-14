// index.js
const express = require('express');
const dotenv = require('dotenv');
const multer = require('multer');
const { GoogleGenerativeAI } = require('@google/generative-ai');

dotenv.config();
const app = express();

// JSON untuk endpoint teks saja
app.use(express.json());

// Multer untuk multipart (gambar/audio) — simpan di RAM
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB per file, sesuaikan kebutuhan
    files: 6,                   // max total file
  },
  fileFilter: (req, file, cb) => {
    // terima gambar & audio umum
    const okTypes = [
      /^image\//,
      /^audio\//,
      // tambah lain jika perlu, mis. application/pdf
    ];
    const allowed = okTypes.some((re) => re.test(file.mimetype));
    if (!allowed) return cb(new Error(`MIME tidak didukung: ${file.mimetype}`));
    cb(null, true);
  }
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: 'models/gemini-1.5-flash' });

// Helper: ubah file buffer ke inlineData part
function fileToInlinePart(file) {
  return {
    inlineData: {
      data: file.buffer.toString('base64'),
      mimeType: file.mimetype
    }
  };
}

/**
 * 1) Endpoint gabungan: prompt + gambar + audio (multipart/form-data)
 *    Field:
 *      - prompt        (Text)    — optional tapi sebaiknya ada
 *      - image         (File)    — bisa multiple (0..4)
 *      - audio         (File)    — opsional (0..1)
 */
app.post(
  '/generate',
  upload.fields([
    { name: 'image', maxCount: 4 },
    { name: 'audio', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const prompt = (req.body.prompt || '').toString();

      // Kumpulkan parts: teks + semua file
      const parts = [];
      if (prompt) parts.push({ text: prompt });

      const images = req.files?.image || [];
      const audio = req.files?.audio || [];

      // mapping gambar
      for (const img of images) parts.push(fileToInlinePart(img));
      // mapping audio
      for (const au of audio) parts.push(fileToInlinePart(au));

      if (parts.length === 0) {
        return res.status(400).json({
          error: 'Kirim minimal prompt teks atau satu file di field "image"/"audio".'
        });
      }

      const result = await model.generateContent(parts);
      const text = result.response.text();
      return res.json({ output: text });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: String(err?.message || err) });
    }
  }
);

/**
 * 2) Endpoint teks saja (application/json)
 *    Body: { "prompt": "..." }
 */
app.post('/generate-text', async (req, res) => {
  try {
    const { prompt } = req.body || {};
    if (!prompt) return res.status(400).json({ error: 'prompt wajib' });

    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return res.json({ output: text });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: String(err?.message || err) });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server ready at http://localhost:${PORT}`));
