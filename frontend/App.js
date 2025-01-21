/******************************************************
 * App.js
 * LocaInsight Frontend
 ******************************************************/
import React, { useState } from "react";
import {
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  FlatList,
} from "react-native";
import MapView, { Marker } from "react-native-maps";
import axios from "axios";

export default function App() {
  // State variables
  const [prompt, setPrompt] = useState("");
  const [recommendations, setRecommendations] = useState("");
  const [places, setPlaces] = useState([]);

  // Example location - center of Manhattan
  const [region, setRegion] = useState({
    latitude: 40.7580,
    longitude: -73.9855,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  });

  /**
   * handleGPTQuery()
   * - Sends the user's prompt to the backend
   * - Receives GPT-3.5 recommendations
   */
  const handleGPTQuery = async () => {
    if (!prompt) return;
    try {
      const response = await axios.post("http://10.0.2.2:4000/api/gpt-recommendations", {
        prompt,
      });
      setRecommendations(response.data.recommendations);
    } catch (error) {
      console.error("Error fetching GPT recommendations:", error);
    }
  };

  /**
   * fetchNearbyPlaces()
   * - Uses the region’s coordinates to fetch nearby places from backend
   * - Example: Searching for restaurants within a 1000m radius
   */
  const fetchNearbyPlaces = async () => {
    try {
      const { latitude, longitude } = region;
      const radius = 1000; // in meters

      const response = await axios.get("http://10.0.2.2:4000/api/nearby-places", {
        params: {
          lat: latitude,
          lng: longitude,
          radius,
        },
      });

      // The places come from the Google Places API
      if (response.data.results) {
        setPlaces(response.data.results);
      }
    } catch (error) {
      console.error("Error fetching nearby places:", error);
    }
  };

  const renderItem = ({ item }) => {
    return (
      <View style={styles.placeItem}>
        <Text style={styles.placeName}>{item.name}</Text>
        <Text>{item.vicinity}</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>LocaInsight</Text>

      {/* GPT-3.5 Prompt Section */}
      <View style={styles.promptContainer}>
        <TextInput
          style={styles.input}
          placeholder="Ask for recommendations..."
          value={prompt}
          onChangeText={(text) => setPrompt(text)}
        />
        <TouchableOpacity style={styles.button} onPress={handleGPTQuery}>
          <Text style={styles.buttonText}>Get GPT Suggestions</Text>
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
      <TouchableOpacity style={styles.fetchPlacesButton} onPress={fetchNearbyPlaces}>
        <Text style={styles.fetchPlacesText}>Find Nearby Places</Text>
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
    backgroundColor: "#ffffff",
  },
  title: {
    fontSize: 24,
    fontWeight: "600",
    margin: 16,
    textAlign: "center",
  },
  promptContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
  },
  input: {
    flex: 1,
    borderColor: "#cccccc",
    borderWidth: 1,
    padding: 8,
    marginRight: 8,
    borderRadius: 4,
  },
  button: {
    backgroundColor: "#0077cc",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 4,
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "500",
  },
  recommendationContainer: {
    backgroundColor: "#f7f7f7",
    margin: 16,
    padding: 10,
    borderRadius: 4,
  },
  recommendationTitle: {
    fontWeight: "bold",
    marginBottom: 6,
  },
  recommendationText: {
    fontStyle: "italic",
  },
  map: {
    flex: 1,
    marginVertical: 8,
  },
  fetchPlacesButton: {
    backgroundColor: "#34a853",
    margin: 16,
    padding: 12,
    borderRadius: 4,
    alignItems: "center",
  },
  fetchPlacesText: {
    color: "#ffffff",
    fontWeight: "500",
  },
  placeList: {
    flex: 1,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  placeItem: {
    padding: 8,
    borderBottomColor: "#cccccc",
    borderBottomWidth: 1,
  },
  placeName: {
    fontWeight: "600",
  },
});
