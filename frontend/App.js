/******************************************************
 * App.js
 * LocaInsight Frontend
 * 
 * Features:
 * - GPT-3.5 powered travel recommendations
 * - Google Maps integration with nearby places
 * - Cache status display showing performance gains
 ******************************************************/
import React, { useState, useEffect } from "react";
import {
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  FlatList,
  ActivityIndicator,
  Alert,
} from "react-native";
import MapView, { Marker } from "react-native-maps";
import axios from "axios";

// API base URL - change for production
const API_BASE_URL = "http://10.0.2.2:4000";

export default function App() {
  // State variables
  const [prompt, setPrompt] = useState("");
  const [recommendations, setRecommendations] = useState("");
  const [places, setPlaces] = useState([]);
  const [loading, setLoading] = useState(false);
  const [cacheStats, setCacheStats] = useState(null);
  const [lastResponse, setLastResponse] = useState(null);

  // Example location - center of Manhattan
  const [region, setRegion] = useState({
    latitude: 40.758,
    longitude: -73.9855,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  });

  // Fetch cache stats on mount and periodically
  useEffect(() => {
    fetchCacheStats();
    const interval = setInterval(fetchCacheStats, 10000); // Update every 10s
    return () => clearInterval(interval);
  }, []);

  /**
   * fetchCacheStats()
   * - Retrieves cache performance metrics from the backend
   */
  const fetchCacheStats = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/api/cache-stats`);
      setCacheStats(response.data);
    } catch (error) {
      console.log("Could not fetch cache stats:", error.message);
    }
  };

  /**
   * handleGPTQuery()
   * - Sends the user's prompt to the backend
   * - Receives GPT-3.5 recommendations (possibly cached)
   */
  const handleGPTQuery = async () => {
    if (!prompt || prompt.length < 3) {
      Alert.alert("Invalid Input", "Please enter at least 3 characters.");
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(
        `${API_BASE_URL}/api/gpt-recommendations`,
        { prompt },
        { timeout: 15000 }
      );

      setRecommendations(response.data.recommendations);
      setLastResponse({
        type: "GPT",
        cached: response.data.cached,
        cacheSource: response.data.cacheSource,
        responseTime: response.data._meta?.responseTime,
      });

      // Refresh cache stats after request
      fetchCacheStats();
    } catch (error) {
      console.error("Error fetching GPT recommendations:", error);
      const errorMessage =
        error.response?.data?.error || "Failed to get recommendations.";
      Alert.alert("Error", errorMessage);
    } finally {
      setLoading(false);
    }
  };

  /**
   * fetchNearbyPlaces()
   * - Uses the region's coordinates to fetch nearby places from backend
   * - Results may be cached for faster subsequent requests
   */
  const fetchNearbyPlaces = async () => {
    setLoading(true);
    try {
      const { latitude, longitude } = region;
      const radius = 1000; // in meters

      const response = await axios.get(`${API_BASE_URL}/api/nearby-places`, {
        params: {
          lat: latitude,
          lng: longitude,
          radius,
        },
        timeout: 15000,
      });

      if (response.data.results) {
        setPlaces(response.data.results);
        setLastResponse({
          type: "Places",
          cached: response.data.cached,
          cacheSource: response.data.cacheSource,
          responseTime: response.data._meta?.responseTime,
        });
      }

      // Refresh cache stats after request
      fetchCacheStats();
    } catch (error) {
      console.error("Error fetching nearby places:", error);
      const errorMessage =
        error.response?.data?.error || "Failed to fetch nearby places.";
      Alert.alert("Error", errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const renderItem = ({ item }) => {
    return (
      <View style={styles.placeItem}>
        <Text style={styles.placeName}>{item.name}</Text>
        <Text style={styles.placeVicinity}>{item.vicinity}</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>LocaInsight</Text>

      {/* Cache Performance Banner */}
      {cacheStats && (
        <View style={styles.statsBanner}>
          <Text style={styles.statsTitle}>Cache Performance</Text>
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>
                {cacheStats.performance?.hitRate || "0%"}
              </Text>
              <Text style={styles.statLabel}>Hit Rate</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>
                {cacheStats.performance?.responseTimeImprovement || "0%"}
              </Text>
              <Text style={styles.statLabel}>Time Saved</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>
                {cacheStats.performance?.avgCachedResponseTime || "0ms"}
              </Text>
              <Text style={styles.statLabel}>Cached Avg</Text>
            </View>
          </View>
        </View>
      )}

      {/* Last Response Status */}
      {lastResponse && (
        <View
          style={[
            styles.cacheIndicator,
            lastResponse.cached ? styles.cacheHit : styles.cacheMiss,
          ]}
        >
          <Text style={styles.cacheIndicatorText}>
            {lastResponse.type}: {lastResponse.cached ? "⚡ CACHED" : "🌐 FRESH"}{" "}
            {lastResponse.responseTime && `(${lastResponse.responseTime})`}
          </Text>
        </View>
      )}

      {/* GPT-3.5 Prompt Section */}
      <View style={styles.promptContainer}>
        <TextInput
          style={styles.input}
          placeholder="Ask for recommendations..."
          value={prompt}
          onChangeText={(text) => setPrompt(text)}
          editable={!loading}
        />
        <TouchableOpacity
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={handleGPTQuery}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <Text style={styles.buttonText}>Get Suggestions</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* GPT-3.5 Output */}
      {recommendations ? (
        <View style={styles.recommendationContainer}>
          <Text style={styles.recommendationTitle}>GPT-3.5 Recommendations:</Text>
          <Text style={styles.recommendationText}>{recommendations}</Text>
        </View>
      ) : null}

      {/* Map Section */}
      <MapView
        style={styles.map}
        region={region}
        onRegionChangeComplete={(reg) => setRegion(reg)}
      >
        {places.map((place) => {
          return (
            <Marker
              key={place.place_id}
              coordinate={{
                latitude: place.geometry.location.lat,
                longitude: place.geometry.location.lng,
              }}
              title={place.name}
              description={place.vicinity}
            />
          );
        })}
      </MapView>

      {/* Fetch Places Button */}
      <TouchableOpacity
        style={[styles.fetchPlacesButton, loading && styles.buttonDisabled]}
        onPress={fetchNearbyPlaces}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#ffffff" size="small" />
        ) : (
          <Text style={styles.fetchPlacesText}>Find Nearby Places</Text>
        )}
      </TouchableOpacity>

      {/* List of Nearby Places */}
      {places.length > 0 && (
        <FlatList
          data={places}
          keyExtractor={(item) => item.place_id}
          renderItem={renderItem}
          style={styles.placeList}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8f9fa",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    margin: 16,
    textAlign: "center",
    color: "#1a1a2e",
  },
  statsBanner: {
    backgroundColor: "#1a1a2e",
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 8,
  },
  statsTitle: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
  },
  statItem: {
    alignItems: "center",
  },
  statValue: {
    color: "#4ade80",
    fontSize: 18,
    fontWeight: "700",
  },
  statLabel: {
    color: "#9ca3af",
    fontSize: 10,
    marginTop: 2,
  },
  cacheIndicator: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 8,
    borderRadius: 6,
    alignItems: "center",
  },
  cacheHit: {
    backgroundColor: "#dcfce7",
    borderColor: "#22c55e",
    borderWidth: 1,
  },
  cacheMiss: {
    backgroundColor: "#fef3c7",
    borderColor: "#f59e0b",
    borderWidth: 1,
  },
  cacheIndicatorText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#1a1a2e",
  },
  promptContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    borderColor: "#d1d5db",
    borderWidth: 1,
    padding: 12,
    marginRight: 8,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    fontSize: 14,
  },
  button: {
    backgroundColor: "#3b82f6",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    minWidth: 100,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "600",
    fontSize: 14,
  },
  recommendationContainer: {
    backgroundColor: "#ffffff",
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 8,
    borderColor: "#e5e7eb",
    borderWidth: 1,
  },
  recommendationTitle: {
    fontWeight: "700",
    marginBottom: 6,
    color: "#1a1a2e",
  },
  recommendationText: {
    fontStyle: "italic",
    color: "#4b5563",
    lineHeight: 20,
  },
  map: {
    flex: 1,
    marginVertical: 8,
    marginHorizontal: 16,
    borderRadius: 8,
    overflow: "hidden",
  },
  fetchPlacesButton: {
    backgroundColor: "#22c55e",
    margin: 16,
    padding: 14,
    borderRadius: 8,
    alignItems: "center",
  },
  fetchPlacesText: {
    color: "#ffffff",
    fontWeight: "600",
    fontSize: 14,
  },
  placeList: {
    flex: 1,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  placeItem: {
    padding: 12,
    backgroundColor: "#ffffff",
    borderRadius: 6,
    marginBottom: 8,
    borderColor: "#e5e7eb",
    borderWidth: 1,
  },
  placeName: {
    fontWeight: "600",
    color: "#1a1a2e",
    marginBottom: 2,
  },
  placeVicinity: {
    color: "#6b7280",
    fontSize: 12,
  },
});
