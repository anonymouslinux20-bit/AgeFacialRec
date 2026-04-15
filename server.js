import 'dotenv/config';
import { GoogleGenerativeAI } from "@google/generative-ai";
import express from "express";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize Google Generative AI with the API Key from your .env file
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Configure Multer for memory storage
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Only JPEG, PNG, or WEBP images are allowed."));
  },
});

app.use(express.json({ limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/analyze", upload.single("image"), async (req, res) => {
  try {
    let base64Data, mimeType;

    // Handle both Multer file uploads and raw base64 (for webcam)
    if (req.file) {
      base64Data = req.file.buffer.toString("base64");
      mimeType = req.file.mimetype;
    } else if (req.body.base64) {
      // Strip metadata prefix if present (e.g., "data:image/jpeg;base64,")
      base64Data = req.body.base64.replace(/^data:image\/\w+;base64,/, "");
      mimeType = req.body.mediaType || "image/jpeg";
    } else {
      return res.status(400).json({ error: "No image provided" });
    }

    // Configure model with safety settings to allow facial analysis
    const model = genAI.getGenerativeModel({ 
      model: "gemini-2.5-flash",
      generationConfig: { responseMimeType: "application/json" },
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
      ]
    });

    const prompt = `Analyze this image and estimate the age of any people visible. 
    Return a JSON object with this exact structure:
    {
      "faces": [
        {
          "id": 1,
          "estimatedAge": 25,
          "ageRange": "22-28",
          "confidence": "high",
          "description": "Short visual description",
          "facialFeatures": ["feature 1", "feature 2"],
          "ageIndicators": ["indicator 1"]
        }
      ],
      "totalFaces": 1,
      "analysisNote": "Brief note about accuracy"
    }
    If no face is detected, set totalFaces to 0 and faces to an empty array.`;

    const result = await model.generateContent([
      { inlineData: { data: base64Data, mimeType } },
      prompt
    ]);

    const response = await result.response;
    const text = response.text();
    const data = JSON.parse(text);

    res.json({ success: true, data });
  } catch (err) {
    console.error("Analysis error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n🔬 Face Age Scanner (Gemini Edition) running at http://localhost:${PORT}`);
});