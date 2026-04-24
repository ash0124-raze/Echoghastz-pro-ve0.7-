# Echoghastz System Architecture

## Task 1: Bi-Directional Translation Logic

### Input A: Spoken/Text to 3D Avatar
**Logic:**
1. **Linguistic Parsing:** Use Gemini to deconstruct natural language into Semantic Tokens (e.g., "Hello" -> `GREETING_WAVE`).
2. **Coordinate Mapping:** A lookup table (JSON) maps tokens to Keyframe Sequences.
3. **Sequence Interpolation:** Use Linear (LERP) or Spherical (SLERP) interpolation to ensure smooth transitions between hand-coordinate frames (21 landmarks per hand).
4. **Unity Integration:** Stream landmark batches via WebSockets to C# scripts that rotate transform joints of the avatar.

### Input B: Visual Signs to Text/Audio
**Logic:**
1. **Feature Extraction:** MediaPipe captures 21 (hand) + 478 (face mesh) landmarks.
2. **Normalization:** Coordinates are normalized relative to the wrist (hands) and nose (face) to ensure scale-invariance.
3. **Temporal Analysis:** A sliding window of landmark frames is sent to Gemini (Multimodal) to interpret "dynamic meaning" rather than just static poses.
4. **Classification:** Interpret intent and convert to text, which is then passed to Text-to-Speech (TTS).

### Input C: Tactile Decoding
**Morse Logic (Python-based Logic):**
```python
def decode_morse(morse_str):
    # Standard Morse Dictionary
    MORSE_CODE_DICT = {'.-': 'A', '-...': 'B', '-.-.': 'C', ...}
    return ''.join(MORSE_CODE_DICT.get(c, '') for c in morse_str.split(' '))
```
**Braille OCR Logic:**
1. **Preprocessing:** Gray-scaling and Gaussian blur.
2. **Detection:** Use Blob Detection to find "dots" in a 3x2 grid.
3. **Bitmasking:** Map dot positions to binary values (1-6) and translate using the Braille Unicode standard.

---

## Task 3: Google Cloud & Scaling

### GCP Deployment Steps
1. **Compute:** Deploy the translation engine on **Cloud Run** for auto-scaling and cost-efficiency.
2. **Real-time Engine:** Use **Google Cloud Pub/Sub** to handle landmark streaming spikes.
3. **Model Hosting:** Use **Vertex AI Model Registry** to version custom gesture classification models.
4. **Global Reach:** Leverage **Cloud Load Balancing** with Premium Tier networking to ensure ultra-low latency for AR/VR clients.

### Enterprise API Structure
- **Endpoint:** `POST /v1/translation/predict`
- **Auth:** OAuth 2.0 with Project-specific API Keys.
- **Payload:** Multimodal (Landmark JSON + Audio BLOB).
- **Hooks:** Webhook support for asynchronous batch processing (e.g., translating a long recorded lecture from Sign Language to Text).
