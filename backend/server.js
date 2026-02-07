/******************************************************
 * server.js
 * LocaInsight Backend
 * 
 * Features:
 * - GPT-3.5 powered travel recommendations
 * - Google Maps Places API integration
 * - Response caching (in-memory + DynamoDB)
 * - Response time tracking & metrics
 ******************************************************/

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const axios = require("axios");
const { Configuration, OpenAIApi } = require("openai");
const cache = require("./cache");

const app = express();
app.use(cors());
app.use(express.json());

// Add response time tracking middleware
app.use(cache.responseTimeMiddleware);

// Load environment variables
const PORT = process.env.PORT || 4000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;

// Initialize OpenAI
const configuration = new Configuration({
  apiKey: OPENAI_API_KEY,
});
const openai = new OpenAIApi(configuration);

// Performance metrics tracking
const metrics = {
  totalRequests: 0,
  cacheHits: 0,
  cacheMisses: 0,
  totalResponseTime: 0,
  cachedResponseTime: 0,
  uncachedResponseTime: 0,
  cachedRequests: 0,
  uncachedRequests: 0,
};

/**
 * GET /
 * Health check endpoint
 */
app.get("/", (req, res) => {
  res.send("LocaInsight Backend is running with caching enabled...");
});

/**
 * GET /api/cache-stats
 * Returns cache statistics and performance metrics
 */
app.get("/api/cache-stats", (req, res) => {
  const avgResponseTime = metrics.totalRequests > 0 
    ? Math.round(metrics.totalResponseTime / metrics.totalRequests) 
    : 0;
  const avgCachedTime = metrics.cachedRequests > 0 
    ? Math.round(metrics.cachedResponseTime / metrics.cachedRequests) 
    : 0;
  const avgUncachedTime = metrics.uncachedRequests > 0 
    ? Math.round(metrics.uncachedResponseTime / metrics.uncachedRequests) 
    : 0;
  
  const improvementPercent = avgUncachedTime > 0 
    ? Math.round(((avgUncachedTime - avgCachedTime) / avgUncachedTime) * 100) 
    : 0;

  res.json({
    cache: cache.getStats(),
    performance: {
      totalRequests: metrics.totalRequests,
      cacheHits: metrics.cacheHits,
      cacheMisses: metrics.cacheMisses,
      hitRate: metrics.totalRequests > 0 
        ? `${Math.round((metrics.cacheHits / metrics.totalRequests) * 100)}%` 
        : "0%",
      avgResponseTime: `${avgResponseTime}ms`,
      avgCachedResponseTime: `${avgCachedTime}ms`,
      avgUncachedResponseTime: `${avgUncachedTime}ms`,
      responseTimeImprovement: `${improvementPercent}%`,
    },
  });
});

/**
 * POST /api/gpt-recommendations
 * Body: { prompt: string }
 * 
 * Generates travel recommendations using GPT-3.5 with caching
 */
app.post("/api/gpt-recommendations", async (req, res) => {
  const requestStart = Date.now();
  metrics.totalRequests++;

  try {
    const { prompt } = req.body;

    // Input validation
    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required." });
    }

    if (typeof prompt !== "string" || prompt.length < 3) {
      return res.status(400).json({ error: "Prompt must be at least 3 characters." });
    }

    if (prompt.length > 500) {
      return res.status(400).json({ error: "Prompt must be less than 500 characters." });
    }

    // Generate cache key
    const cacheKey = cache.generateCacheKey("gpt", { 
      prompt: prompt.toLowerCase().trim() 
    });

    // Check cache first
    const cached = await cache.get(cacheKey);
    
    if (cached.hit) {
      // Cache hit - return cached response
      metrics.cacheHits++;
      req.cacheHit = true;
      req.cacheSource = cached.source;
      
      const responseTime = Date.now() - requestStart;
      metrics.totalResponseTime += responseTime;
      metrics.cachedResponseTime += responseTime;
      metrics.cachedRequests++;

      return res.status(200).json({ 
        recommendations: cached.data,
        cached: true,
        cacheSource: cached.source,
      });
    }

    // Cache miss - call OpenAI API
    metrics.cacheMisses++;
    req.cacheHit = false;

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

    // Cache the response (30 minutes for GPT responses)
    await cache.set(cacheKey, gptMessage, 1800);

    const responseTime = Date.now() - requestStart;
    metrics.totalResponseTime += responseTime;
    metrics.uncachedResponseTime += responseTime;
    metrics.uncachedRequests++;

    return res.status(200).json({ 
      recommendations: gptMessage,
      cached: false,
    });
  } catch (error) {
    console.error("Error in /api/gpt-recommendations:", error.message);
    
    // Specific error handling
    if (error.response?.status === 429) {
      return res.status(429).json({
        error: "Rate limit exceeded. Please try again later.",
      });
    }
    
    if (error.response?.status === 401) {
      return res.status(500).json({
        error: "API configuration error. Please contact support.",
      });
    }

    return res.status(500).json({
      error: "An error occurred while generating GPT recommendations.",
    });
  }
});

/**
 * GET /api/nearby-places
 * Query params: lat, lng, radius, type (optional)
 * 
 * Fetches nearby places from Google Maps API with caching
 */
app.get("/api/nearby-places", async (req, res) => {
  const requestStart = Date.now();
  metrics.totalRequests++;

  try {
    const { lat, lng, radius, type = "restaurant" } = req.query;

    // Input validation
    if (!lat || !lng || !radius) {
      return res.status(400).json({ error: "lat, lng, and radius are required." });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    const radiusNum = parseInt(radius, 10);

    if (isNaN(latitude) || latitude < -90 || latitude > 90) {
      return res.status(400).json({ error: "Invalid latitude. Must be between -90 and 90." });
    }

    if (isNaN(longitude) || longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: "Invalid longitude. Must be between -180 and 180." });
    }

    if (isNaN(radiusNum) || radiusNum < 1 || radiusNum > 50000) {
      return res.status(400).json({ error: "Invalid radius. Must be between 1 and 50000 meters." });
    }

    // Round coordinates to reduce cache fragmentation (5 decimal places ≈ 1.1m precision)
    const roundedLat = latitude.toFixed(4);
    const roundedLng = longitude.toFixed(4);

    // Generate cache key
    const cacheKey = cache.generateCacheKey("places", {
      lat: roundedLat,
      lng: roundedLng,
      radius: radiusNum,
      type,
    });

    // Check cache first
    const cached = await cache.get(cacheKey);

    if (cached.hit) {
      // Cache hit - return cached response
      metrics.cacheHits++;
      req.cacheHit = true;
      req.cacheSource = cached.source;

      const responseTime = Date.now() - requestStart;
      metrics.totalResponseTime += responseTime;
      metrics.cachedResponseTime += responseTime;
      metrics.cachedRequests++;

      return res.status(200).json({
        ...cached.data,
        cached: true,
        cacheSource: cached.source,
      });
    }

    // Cache miss - call Google Maps API
    metrics.cacheMisses++;
    req.cacheHit = false;

    const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?key=${GOOGLE_MAPS_API_KEY}&location=${latitude},${longitude}&radius=${radiusNum}&type=${type}`;

    const response = await axios.get(url, { timeout: 10000 });

    // Cache the response (1 hour for places - they don't change often)
    await cache.set(cacheKey, response.data, 3600);

    const responseTime = Date.now() - requestStart;
    metrics.totalResponseTime += responseTime;
    metrics.uncachedResponseTime += responseTime;
    metrics.uncachedRequests++;

    return res.status(200).json({
      ...response.data,
      cached: false,
    });
  } catch (error) {
    console.error("Error in /api/nearby-places:", error.message);

    // Specific error handling
    if (error.code === "ECONNABORTED") {
      return res.status(504).json({
        error: "Request to Google Maps API timed out. Please try again.",
      });
    }

    if (error.response?.status === 403) {
      return res.status(500).json({
        error: "Google Maps API access denied. Please check API key configuration.",
      });
    }

    return res.status(500).json({ 
      error: "An error occurred while fetching nearby places." 
    });
  }
});

/**
 * POST /api/create-itinerary
 * Body: { destination: string, dates: { start: string, end: string }, interests: string[], budget?: string }
 * 
 * Creates a personalized travel itinerary with validation, combining GPT recommendations
 * and Google Maps places data
 */
app.post("/api/create-itinerary", async (req, res) => {
  const requestStart = Date.now();
  metrics.totalRequests++;

  try {
    const { destination, dates, interests, budget } = req.body;

    // Comprehensive input validation
    if (!destination || typeof destination !== "string" || destination.trim().length < 2) {
      return res.status(400).json({ error: "Valid destination is required (min 2 characters)." });
    }

    if (!dates || !dates.start || !dates.end) {
      return res.status(400).json({ error: "Start and end dates are required." });
    }

    const startDate = new Date(dates.start);
    const endDate = new Date(dates.end);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return res.status(400).json({ error: "Invalid date format. Use YYYY-MM-DD." });
    }

    if (startDate < today) {
      return res.status(400).json({ error: "Start date cannot be in the past." });
    }

    if (endDate <= startDate) {
      return res.status(400).json({ error: "End date must be after start date." });
    }

    const daysDiff = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24));
    if (daysDiff > 30) {
      return res.status(400).json({ error: "Trip duration cannot exceed 30 days." });
    }

    if (!interests || !Array.isArray(interests) || interests.length === 0) {
      return res.status(400).json({ error: "At least one interest is required." });
    }

    if (interests.length > 10) {
      return res.status(400).json({ error: "Maximum 10 interests allowed." });
    }

    // Generate cache key for itinerary
    const cacheKey = cache.generateCacheKey("itinerary", {
      destination: destination.toLowerCase().trim(),
      start: dates.start,
      end: dates.end,
      interests: interests.sort().join(","),
      budget: budget || "none",
    });

    // Check cache first
    const cached = await cache.get(cacheKey);
    
    if (cached.hit) {
      metrics.cacheHits++;
      req.cacheHit = true;
      req.cacheSource = cached.source;
      
      const responseTime = Date.now() - requestStart;
      metrics.totalResponseTime += responseTime;
      metrics.cachedResponseTime += responseTime;
      metrics.cachedRequests++;

      return res.status(200).json({
        ...cached.data,
        cached: true,
        cacheSource: cached.source,
      });
    }

    // Cache miss - generate new itinerary
    metrics.cacheMisses++;
    req.cacheHit = false;

    // Step 1: Get AI-generated itinerary structure
    const itineraryPrompt = `Create a ${daysDiff}-day travel itinerary for ${destination}. 
Interests: ${interests.join(", ")}. ${budget ? `Budget: ${budget}.` : ""}
Provide a structured day-by-day plan with activities, restaurants, and attractions.`;

    const gptResponse = await openai.createChatCompletion({
      model: "gpt-3.5-turbo",
      messages: [
        {
          role: "system",
          content: "You are a professional travel planner. Create detailed, day-by-day itineraries with specific activities, restaurants, and attractions. Format your response as a structured plan.",
        },
        {
          role: "user",
          content: itineraryPrompt,
        },
      ],
      max_tokens: 500,
      temperature: 0.7,
    });

    const itineraryText = gptResponse.data.choices[0].message.content.trim();

    // Step 2: Get nearby places for the destination (using a default location or geocoding)
    // For now, we'll use a placeholder - in production, you'd geocode the destination first
    const defaultLat = 40.758;
    const defaultLng = -73.9855;
    
    let places = [];
    try {
      const placesResponse = await axios.get(
        `https://maps.googleapis.com/maps/api/place/nearbysearch/json?key=${GOOGLE_MAPS_API_KEY}&location=${defaultLat},${defaultLng}&radius=5000&type=tourist_attraction`,
        { timeout: 10000 }
      );
      places = placesResponse.data.results?.slice(0, 10) || [];
    } catch (error) {
      console.log("Could not fetch places for itinerary:", error.message);
      // Continue without places - itinerary text is still valuable
    }

    // Construct structured itinerary
    const itinerary = {
      destination: destination.trim(),
      dates: {
        start: dates.start,
        end: dates.end,
        duration: daysDiff,
      },
      interests,
      budget: budget || "flexible",
      plan: itineraryText,
      places: places.map((place) => ({
        name: place.name,
        address: place.vicinity,
        location: {
          lat: place.geometry.location.lat,
          lng: place.geometry.location.lng,
        },
        rating: place.rating,
        placeId: place.place_id,
      })),
      createdAt: new Date().toISOString(),
    };

    // Cache the itinerary (2 hours - itineraries are personalized)
    await cache.set(cacheKey, itinerary, 7200);

    const responseTime = Date.now() - requestStart;
    metrics.totalResponseTime += responseTime;
    metrics.uncachedResponseTime += responseTime;
    metrics.uncachedRequests++;

    return res.status(200).json({
      ...itinerary,
      cached: false,
    });
  } catch (error) {
    console.error("Error in /api/create-itinerary:", error.message);

    if (error.response?.status === 429) {
      return res.status(429).json({
        error: "Rate limit exceeded. Please try again later.",
      });
    }

    return res.status(500).json({
      error: "An error occurred while creating the itinerary.",
    });
  }
});

/**
 * POST /api/clear-cache
 * Clears the in-memory cache (for testing/debugging)
 */
app.post("/api/clear-cache", (req, res) => {
  cache.clearMemory();
  
  // Reset metrics
  metrics.totalRequests = 0;
  metrics.cacheHits = 0;
  metrics.cacheMisses = 0;
  metrics.totalResponseTime = 0;
  metrics.cachedResponseTime = 0;
  metrics.uncachedResponseTime = 0;
  metrics.cachedRequests = 0;
  metrics.uncachedRequests = 0;

  res.json({ message: "Cache cleared and metrics reset." });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(`[Error] ${err.message}`);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`LocaInsight Backend is running on port ${PORT}`);
  console.log(`Cache mode: ${process.env.USE_DYNAMODB === "true" ? "DynamoDB" : "In-Memory"}`);
  console.log(`View cache stats at: http://localhost:${PORT}/api/cache-stats`);
});
