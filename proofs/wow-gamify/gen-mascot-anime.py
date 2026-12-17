# Mascotte anime pixel-art : modele anime open (Animagine XL) sur le GPU local,
# puis pixelisation programmatique pour obtenir le rendu 16-bit.
import torch
from diffusers import AutoPipelineForText2Image
from PIL import Image

PROMPT = (
    "masterpiece, best quality, pixel art style, chibi fisher girl mascot, original character, "
    "short teal cyan hair, big amber gold eyes, navy hooded raincoat with gold trim, "
    "holding a fishing rod with a glowing bobber, dark background, neon rim light, "
    "full body, centered, solo"
)
NEGATIVE = "lowres, bad anatomy, text, logo, watermark, signature, blurry"

pipe = AutoPipelineForText2Image.from_pretrained(
    "cagliostrolab/animagine-xl-3.1", torch_dtype=torch.float16
).to("cuda")

image = pipe(
    prompt=PROMPT,
    negative_prompt=NEGATIVE,
    num_inference_steps=20,
    guidance_scale=5.0,
    width=768,
    height=1024,
).images[0]
image.save("proofs/wow-gamify/mascot-anime.png")

# Pixelisation : reduction sur une grille fine avec palette limitee, puis
# agrandissement au plus proche voisin (rendu 16-bit net).
small = image.quantize(colors=24).resize((96, 128), Image.Resampling.NEAREST)
pixel = small.resize((768, 1024), Image.Resampling.NEAREST)
pixel.save("proofs/wow-gamify/mascot-anime-pixel.png")
print("mascottes generees : proofs/wow-gamify/mascot-anime{,-pixel}.png")
