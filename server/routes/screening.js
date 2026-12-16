const express = require('express');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const auth = require('../middleware/auth');
const { rankResumes } = require('../utils/nlp');

const router = express.Router();

// All screening routes require authentication.
router.use(auth);

// Multer: memory storage, PDF only, max 5MB per file, up to 10 files.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  },
});

// --- Screen/rank multiple resumes against one job description ---
// Field names: "resumes" (PDF files, up to 10) and "jobDescription" (text).
// NOTE: No LLM/Groq call here. No resume text is stored.
router.post('/', (req, res) => {
  upload.array('resumes', 10)(req, res, async (err) => {
    // Handle multer errors with clear 400 messages (same patterns as existing routes).
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, message: 'File too large. Max size is 5MB per file' });
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({ success: false, message: 'Too many files. Maximum is 10 resumes' });
      }
      return res.status(400).json({ success: false, message: err.message });
    }
    if (err) {
      if (err.message === 'Only PDF files are allowed') {
        return res.status(400).json({ success: false, message: err.message });
      }
      return res.status(400).json({ success: false, message: err.message || 'Upload failed' });
    }

    try {
      const jobDescription = typeof req.body.jobDescription === 'string' ? req.body.jobDescription.trim() : '';
      const files = Array.isArray(req.files) ? req.files : [];

      // Validate inputs.
      if (files.length === 0) {
        return res.status(400).json({ success: false, message: 'At least one resume PDF is required' });
      }
      if (!jobDescription) {
        return res.status(400).json({ success: false, message: 'Job description is required' });
      }

      // Parse each PDF. A single bad file must NOT fail the whole request.
      const readable = [];
      const skipped = [];

      for (const file of files) {
        try {
          const data = await pdfParse(file.buffer);
          const text = typeof data.text === 'string' ? data.text.trim() : '';
          if (!text) {
            skipped.push({ name: file.originalname, reason: 'No readable text found in PDF' });
            continue;
          }
          readable.push({ name: file.originalname, text });
        } catch (parseErr) {
          skipped.push({ name: file.originalname, reason: 'Failed to parse PDF' });
        }
      }

      if (readable.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No readable resumes to rank',
          skipped,
        });
      }

      // Rank using our classical NLP pipeline only (no LLM).
      const ranking = rankResumes(readable, jobDescription);

      return res.json({
        success: true,
        ranking,
        skipped,
        totalScreened: ranking.length,
      });
    } catch (e) {
      console.error('Screening error:', e.message || e);
      return res.status(500).json({ success: false, message: 'Screening failed' });
    }
  });
});

module.exports = router;
