# Púa

Entrenador de guitarra eléctrica en el navegador: las notas bajan hacia el mástil, la canción te espera y te dice qué fallaste.

- **Canciones:** Guitar Pro, MIDI o una grabación tuya (MP3, WAV, M4A). La grabación se separa en guitarra, voz, bajo y batería, se detectan pulso, acordes y notas, y se puede cuadrar una partitura encima.
- **Afinador, bends, cámara y prueba de detección.**

Todo se procesa en tu computadora: ni tu audio ni tu video se suben a ningún lado.

Ábrelo en Chrome: https://soycris1.github.io/pua/

## Créditos

- Separación: HTDemucs de 6 pistas, de Meta (MIT), en la versión ONNX de [kramp/htdemucs-6s-webgpu-onnx](https://huggingface.co/kramp/htdemucs-6s-webgpu-onnx). Se descarga de Hugging Face la primera vez.
- Notas: [Basic Pitch](https://github.com/spotify/basic-pitch), de Spotify (Apache 2.0).
- Guitar Pro y MusicXML: [alphaTab](https://alphatab.net) (MPL 2.0).
- Manos: [MediaPipe Hands](https://github.com/google-ai-edge/mediapipe), de Google (Apache 2.0).
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime), de Microsoft (MIT).
