# Generation locale gratuite de la mascotte sur GPU (RTX 4060 Ti).
# Modele open SD-Turbo (Stability AI), 4 etapes, aucun appel externe payant.
import torch
from diffusers import AutoPipelineForText2Image

PROMPT = (
    "pixel art anime chibi fisher mascot, original character, short teal cyan hair, "
    "big amber gold eyes, navy hooded raincoat with gold trim, holding a bamboo fishing rod "
    "with a glowing cyan bobber, crisp 16-bit pixel art, thick dark outline, "
    "limited palette deep navy cyan warm gold, dark background, subtle neon rim light, "
    "full body, centered, vertical portrait"
)

pipe = AutoPipelineForText2Image.from_pretrained(
    "stabilityai/sd-turbo", torch_dtype=torch.float16, variant="fp16"
).to("cuda")

image = pipe(
    prompt=PROMPT,
    num_inference_steps=4,
    guidance_scale=0.0,
    width=512,
    height=768,
).images[0]
image.save("proofs/wow-gamify/mascot-local.png")
print("mascotte generee : proofs/wow-gamify/mascot-local.png")
