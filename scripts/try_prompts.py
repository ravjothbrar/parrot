"""Runs the app's prompts (src/ai/prompts.json) on Gemma 4 E2B on the CPU, to judge changes to them.

    pip install litert-lm-api
    python scripts/try_prompts.py path/to/gemma-4-E2B-it.litertlm [cards|tutor]
"""
import json, pathlib, sys, time
from litert_lm import Backend, Engine, SamplerConfig, ThinkingConfig

PROMPTS = json.loads((pathlib.Path(__file__).parent.parent / "src/ai/prompts.json").read_text())
q = lambda question, answer, said: f"Question: {question}\nCorrect answer: {answer}\nStudent said: {said}"
# Notes the app adds after comparing sounds (src/ai/prompts.ts).
SOUNDS = "\n(Note: this sounds like the correct answer.)"
MISSING = lambda parts: f"\n(Note: not heard: {parts}.)"
CASES = {
    "cards": [
        "Okay so um today was photosynthesis. So photosynthesis is basically how plants turn light into chemical energy, and it happens in the chloroplast.",
        "(Already done, for context only: Photosynthesis is how plants turn light into chemical energy, and it happens in the chloroplast.)\n\nThere's two stages, the light dependent reactions and then the Calvin cycle. The light dependent ones happen in the thylakoid membrane, and the Calvin cycle is in the stroma. Oh I need to remember to email Miss Patel about the lab report.",
        "Price elasticity of demand is the percentage change in quantity demanded divided by the percentage change in price. If it's more than one it's elastic. I find this bit so boring honestly.",
        "Mitosis makes two identical daughter cells but my osis makes four genetically different gametes. And crossing over happens in prophase one.",
        "So the Treaty of Versailles was signed in 1919. The big four were Wilson, Lloyd George, Clemenceau and Orlando.",
        "Hmm I don't know where to start. Let me get a coffee first.",
    ],
    "tutor": [
        q("Where does the Calvin cycle happen?", "The stroma", "in the stroller" + SOUNDS),
        q("Which view says only pleasure is good?", "Hedonism", "he don ism" + SOUNDS),
        q("Which neurons carry signals away from the brain?", "Efferent neurons", "afferent neurons" + SOUNDS),
        q("Where does the Calvin cycle happen?", "The stroma", "thylakoid membrane"),
        q("What are the products of photosynthesis?", "Glucose, oxygen", "glucose" + MISSING("oxygen")),
        q("What is the law of demand?", "When price goes up, quantity demanded goes down", "people buy less stuff if it costs more"),
        q("What is the law of demand?", "When price goes up, quantity demanded goes down", "people buy more when it's more expensive"),
        q("What does TCP's third step do?", "The client sends an ACK", "wait what does ack stand for"),
        q("____ is the movement of water across a semipermeable membrane.", "Osmosis", "I have no idea"),
        q("What are the stages of mitosis?", "Prophase, metaphase, anaphase, telophase", "prophase metaphase telophase" + MISSING("anaphase")),
        q("What are the stages of mitosis?", "Prophase, metaphase, anaphase, telophase", "why does it matter what order they are in"),
        q("What are the products of photosynthesis?", "Glucose, oxygen", "glucose\nYou said: Glucose is one of them. Which gas is the other?\nStudent said: oxygen"),
    ],
}

engine = Engine(sys.argv[1], backend=Backend.CPU(), max_num_tokens=2048, cache_dir=".")
for task in sys.argv[2:] or CASES:
    p = PROMPTS[task]
    history = [m for user, model in p["examples"] for m in ({"role": "user", "content": user}, {"role": "assistant", "content": model})]
    for case in CASES[task]:
        chat = engine.create_conversation(
            system_message=p["system"], messages=history, max_output_tokens=p["maxTokens"],
            sampler_config=SamplerConfig(temperature=p["temperature"], top_k=20, top_p=0.9, seed=1),
            thinking_config=ThinkingConfig(enable_thinking=False))
        start = time.time()
        content = chat.send_message(case)["content"]
        text = content if isinstance(content, str) else "".join(c.get("text", "") for c in content)
        print(f"\n--- {case}\n=== {time.time() - start:.1f}s\n{text}", flush=True)
