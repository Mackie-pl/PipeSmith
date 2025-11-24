# spacy_service.py
import spacy
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()
nlp = spacy.load("en_core_web_lg")  # Use large model for vectors


class TextRequest(BaseModel):
    text: str


@app.get("/ping")
def ping():
    return {"message": "pong from Python service"}


@app.post("/process")
def process_text(request: TextRequest):
    doc = nlp(request.text)
    return {
        "entities": [(ent.text, ent.label_) for ent in doc.ents],
        "vectors": [ent.vector.tolist() for ent in doc.ents],
        "deps": [(token.text, token.dep_, token.head.text) for token in doc],
    }
