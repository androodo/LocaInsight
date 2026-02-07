/******************************************************
 * getNearbyPlaces.js
 * AWS Lambda function for fetching nearby places
 * 
 * This function can be deployed to AWS Lambda and called via API Gateway
 ******************************************************/

const axios = require("axios");
const cache = require("./cache");

/**
 * Lambda handler for fetching nearby places
 * 
 * Expected event structure (from API Gateway):
 * {
 *   "queryStringParameters": {
 *     "lat": "40.758",
 *     "lng": "-73.9855",
 *     "radius": "1000",
 *     "type": "restaurant"
 *   }
 * }
 */
exports.handler = async (event) => {
  const requestStart = Date.now();

  try {
    const { lat, lng, radius, type = "restaurant" } = event.queryStringParameters || {};

    // Input validation
    if (!lat || !lng || !radius) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "lat, lng, and radius are required." }),
      };
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    const radiusNum = parseInt(radius, 10);

    if (isNaN(latitude) || latitude < -90 || latitude > 90) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "Invalid latitude. Must be between -90 and 90." }),
      };
    }

    if (isNaN(longitude) || longitude < -180 || longitude > 180) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "Invalid longitude. Must be between -180 and 180." }),
      };
    }

    if (isNaN(radiusNum) || radiusNum < 1 || radiusNum > 50000) {
      return {
        statusCode: 400,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "Invalid radius. Must be between 1 and 50000 meters." }),
      };
    }

    // Round coordinates for cache key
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

    // Cache miss - call Google Maps API
    const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?key=${process.env.GOOGLE_MAPS_API_KEY}&location=${latitude},${longitude}&radius=${radiusNum}&type=${type}`;

    const response = await axios.get(url, { timeout: 10000 });

    // Cache the response
    await cache.set(cacheKey, response.data, 3600);

    const responseTime = Date.now() - requestStart;

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({
        ...response.data,
        cached: false,
        responseTime: `${responseTime}ms`,
      }),
    };
  } catch (error) {
    console.error("Lambda error:", error.message);

    if (error.code === "ECONNABORTED") {
      return {
        statusCode: 504,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
        body: JSON.stringify({ error: "Request to Google Maps API timed out." }),
      };
    }

    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
      body: JSON.stringify({ error: "An error occurred while fetching nearby places." }),
    };
  }
};

