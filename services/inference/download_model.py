"""
Script to download the DistilBERT model from HuggingFace
Run this once to cache the model locally
"""

from transformers import AutoTokenizer, AutoModelForSequenceClassification
import os

MODEL_NAME = "distilbert/distilbert-base-uncased-finetuned-sst-2-english"
LOCAL_PATH = "./distilbert-base-uncased-finetuned-sst-2-english"

def download_model():
    """Download and cache the model"""
    print(f"Downloading model: {MODEL_NAME}")
    print(f"Saving to: {LOCAL_PATH}")

    # Create directory if it doesn't exist
    os.makedirs(LOCAL_PATH, exist_ok=True)

    # Download tokenizer
    print("Downloading tokenizer...")
    tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
    tokenizer.save_pretrained(LOCAL_PATH)

    # Download model
    print("Downloading model...")
    model = AutoModelForSequenceClassification.from_pretrained(MODEL_NAME)
    model.save_pretrained(LOCAL_PATH)

    print(f"Model downloaded successfully to {LOCAL_PATH}")

if __name__ == "__main__":
    download_model()
