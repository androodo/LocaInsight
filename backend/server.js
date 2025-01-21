/******************************************************
 * server.js
 * LocaInsight Backend
 ******************************************************/

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const axios = require("axios");
const { Configuration, OpenAIApi } = require("openai");

const app = express();
app.use(cors());
app.use(express.json());

// Load environment variables
const PORT = process.env.PORT || 4000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;

// Initialize OpenAI
const configuration = new Configuration({
  apiKey: OPENAI_API_KEY,
});
const openai = new OpenAIApi(configuration);

// Sample GET endpoint for testing server health
app.get("/", (req, res) => {
  res.send("LocaInsight Backend is running...");
});

/**
 * POST /api/gpt-recommendations
 * Body: { prompt: string }
 * Usage: 
 *  1. Client sends a prompt regarding user preferences.
 *  2. Server uses GPT-3.5 to generate a set of recommendations.
 */
app.post("/api/gpt-recommendations", async (req, res) => {
  try {
    const { prompt } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required." });
    }

    // Chat completion (GPT-3.5) example
    const response = await openai.createChatCompletion({
      model: "gpt-3.5-turbo",
      messages: [
        {
          role: "system",
          content:
            "You are a helpful travel assistant. Provide suggestions based on user input.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      max_tokens: 100,
      temperature: 0.7,
    });

    const gptMessage = response.data.choices[0].message.content.trim();
    return res.status(200).json({ recommendations: gptMessage });
  } catch (error) {
    console.error("Error in /api/gpt-recommendations:", error);
    return res.status(500).json({
      error: "An error occurred while generating GPT recommendations.",
    });
  }
});

/**
 * GET /api/nearby-places
 * Query params: lat, lng, radius
 * Usage:
 *  1. Client provides lat, lng, radius.
 *  2. Server fetches nearby places from Google Maps Places API.
 */
app.get("/api/nearby-places", async (req, res) => {
  try {
    const { lat, lng, radius } = req.query;

    if (!lat || !lng || !radius) {
      return res.status(400).json({ error: "lat, lng and radius are required." });
    }

    const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?key=${GOOGLE_MAPS_API_KEY}&location=${lat},${lng}&radius=${radius}&type=restaurant`;

    const response = await axios.get(url);
    // Return the results directly
    return res.status(200).json(response.data);
  } catch (error) {
    console.error("Error in /api/nearby-places:", error);
    return res
      .status(500)
      .json({ error: "An error occurred while fetching nearby places." });
  }
});

app.listen(PORT, () => {
  console.log(`LocaInsight Backend is running on port ${PORT}`);
});