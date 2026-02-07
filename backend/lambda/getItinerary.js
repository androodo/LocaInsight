/******************************************************
 * getItinerary.js
 * AWS Lambda function for creating personalized itineraries
 * 
 * This function can be deployed to AWS Lambda and called via API Gateway
 * It combines GPT-3.5 recommendations with Google Maps data
 ******************************************************/

const axios = require("axios");
const { Configuration, OpenAIApi } = require("openai");
const cache = require("./cache");

// Initialize OpenAI
let openai = null;
function initOpenAI() {
  if (!openai) {
    const configuration = new Configuration({
      apiKey: process.env.OPENAI_API_KEY,
    });
    openai = new OpenAIApi(configuration);
  }
  return openai;
}

/**
 * Lambda handler for creating personalized itineraries
 * 
 * Expected event structure (from API Gateway):
 * {
 *   "body": "{\"destination\":\"Tokyo\",\"dates\":{\"start\":\"2024-06-01\",\"end\":\"2024-06-05\"},\"interests\":[\"sushi\",\"temples\"]}",
 *   "headers": {...}
 * }
 */
exports.handler = async (event) => {
  const requestStart = Date.now();

  try {
    // Parse request body
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const { destination, dates, interests, budget } = body;

    // Input validation
    if (!destination || typeof destination !== "string" || destination.trim().length < 2) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "Valid destination is required (min 2 characters)." }),
      };
    }

    if (!dates || !dates.start || !dates.end) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "Start and end dates are required." }),
      };
    }

    const startDate = new Date(dates.start);
    const endDate = new Date(dates.end);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "Invalid date format. Use YYYY-MM-DD." }),
      };
    }

    if (endDate <= startDate) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "End date must be after start date." }),
      };
    }

    if (!interests || !Array.isArray(interests) || interests.length === 0) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "At least one interest is required." }),
      };
    }

    const daysDiff = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24));

    // Generate cache key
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
      const responseTime = Date.now() - requestStart;
      return {
        statusCode: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({
          ...cached.data,
          cached: true,
          cacheSource: cached.source,
          responseTime: `${responseTime}ms`,
        }),
      };
    }

    // Generate new itinerary
    initOpenAI();
    const itineraryPrompt = `Create a ${daysDiff}-day travel itinerary for ${destination}. 
Interests: ${interests.join(", ")}. ${budget ? `Budget: ${budget}.` : ""}
Provide a structured day-by-day plan with activities, restaurants, and attractions.`;

    const gptResponse = await openai.createChatCompletion({
      model: "gpt-3.5-turbo",
      messages: [
        {
          role: "system",
          content: "You are a professional travel planner. Create detailed, day-by-day itineraries with specific activities, restaurants, and attractions.",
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

    // Get nearby places (simplified - in production, geocode destination first)
    let places = [];
    try {
      const defaultLat = 40.758;
      const defaultLng = -73.9855;
      const placesResponse = await axios.get(
        `https://maps.googleapis.com/maps/api/place/nearbysearch/json?key=${process.env.GOOGLE_MAPS_API_KEY}&location=${defaultLat},${defaultLng}&radius=5000&type=tourist_attraction`,
        { timeout: 10000 }
      );
      places = placesResponse.data.results?.slice(0, 10) || [];
    } catch (error) {
      console.log("Could not fetch places:", error.message);
    }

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

    // Cache the itinerary
    await cache.set(cacheKey, itinerary, 7200);

    const responseTime = Date.now() - requestStart;

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({
        ...itinerary,
        cached: false,
        responseTime: `${responseTime}ms`,
      }),
    };
  } catch (error) {
    console.error("Lambda error:", error.message);
    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({ error: "An error occurred while creating the itinerary." }),
    };
  }
};

