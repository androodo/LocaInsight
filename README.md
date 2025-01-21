# LocaInsight

---

## How to Run Everything Together

1. **Backend**  
   - Navigate to the `backend` folder and run:
     ```bash
     npm install
     npm start
     ```
   - Ensure the server is running on `http://localhost:4000`.

2. **Frontend**  
   - Navigate to the `frontend` folder and run:
     ```bash
     npm install
     npm run android
     ```
     or
     ```bash
     npm run ios
     ```
     (depending on your platform/emulator setup)

3. **Testing the Integration**  
   - In the **React Native** app, the base URL is set to `http://10.0.2.2:4000` for Android emulators.  
     - For iOS simulators, you may use `http://localhost:4000`. Adjust accordingly if you’re using a physical device or a different setup.  
   - Type a prompt into the text box and tap **“Get GPT Suggestions”**. You should see a GPT-3.5-generated response appear below.  
   - Tap **“Find Nearby Places”** to fetch restaurants (or any point of interest) from the **Google Maps Places** API near the center of the displayed map region.

---

## Final Notes

- This is a **sample reference project** showcasing:
  - **Node.js** + **Express** for the backend
  - **OpenAI GPT-3.5** for generating recommendations
  - **Google Maps Places API** for fetching nearby locations
  - **React Native** + **react-native-maps** for the frontend application
- In production, consider:
  - Securing API keys (never commit them to version control)
  - Implementing robust error handling and validation
  - Optimizing performance and caching for cost efficiency

**Enjoy exploring and extending LocaInsight!**