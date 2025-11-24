# NOPE, only for set of rules
import medspacy
from fastapi import FastAPI
from pydantic import BaseModel
from medspacy.ner import TargetRule

app = FastAPI()
nlp = medspacy.load()  # Use large model for vectors
print(nlp.pipe_names)

# target_matcher = nlp.get_pipe("medspacy_target_matcher")

# target_rules = [
#     TargetRule(literal="abdominal pain", category="PROBLEM"),
#     TargetRule("stroke", "PROBLEM"),
#     TargetRule("hemicolectomy", "TREATMENT"),
#     TargetRule("Hydrochlorothiazide", "TREATMENT"),
#     TargetRule("colon cancer", "PROBLEM"),
#     TargetRule("metastasis", "PROBLEM"),
# ]
# target_matcher.add(target_rules)


class TextRequest(BaseModel):
    text: str


@app.post("/process-med")
def process_text(request: TextRequest):
    doc = nlp(request.text)
    return {
        "entities": [(ent.text, ent.label_) for ent in doc.ents],
        "vectors": [ent.vector.tolist() for ent in doc.ents],
        "deps": [(token.text, token.dep_, token.head.text) for token in doc],
    }
