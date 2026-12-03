# Voces locales (Piper)

La voz de prueba y de producción sin coste es **Piper** con el modelo `es_MX-claude-high` (licencia Apache-2.0). El modelo
pesa unos 60 MB y no se guarda en el repositorio. Para tenerlo:

```bash
cd videos/klima-reels/voces
curl -L -O https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_MX/claude/high/es_MX-claude-high.onnx
curl -L -O https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_MX/claude/high/es_MX-claude-high.onnx.json
```

Otras voces españolas de la misma fuente (comprobar su licencia antes de usarlas): `es_ES-davefx-medium` (CC0),
`es_ES-sharvard-medium` (CC BY 3.0, pide crédito).

Para la voz definitiva (más natural) basta con generar el MISMO texto (`.voz/<id>/texto.txt`) en ElevenLabs con un plan que
incluya licencia comercial y pasar el audio: `node motor/voz.mjs reels/<id>.json --audio mi-voz.mp3`. Los subtítulos y los
golpes de imagen se recalculan solos con los tiempos de esa voz.
