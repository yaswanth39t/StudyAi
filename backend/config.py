"""Environment configuration for the StudyAI Flask REST backend."""

from __future__ import annotations

import os
from dataclasses import dataclass, field


@dataclass
class Config:
    GROQ_API_KEY: str = field(default_factory=lambda: os.environ.get("GROQ_API_KEY", "").strip())
    GROQ_MODEL: str = field(
        default_factory=lambda: os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile").strip()
    )
    GROQ_API_URL: str = "https://api.groq.com/openai/v1/chat/completions"
    FIREBASE_PROJECT_ID: str = field(
        default_factory=lambda: os.environ.get("FIREBASE_PROJECT_ID", "").strip()
    )
    ALLOWED_ORIGINS: list[str] = field(
        default_factory=lambda: [
            origin.strip()
            for origin in os.environ.get("ALLOWED_ORIGIN", "http://localhost:3000").split(",")
            if origin.strip()
        ]
    )
    MAX_UPLOAD_BYTES: int = 15 * 1024 * 1024
    ALLOWED_EXTENSIONS: frozenset[str] = frozenset({".pdf", ".docx", ".txt", ".md", ".markdown"})
    CHUNK_CHAR_SIZE: int = 14000
    CHUNK_OVERLAP: int = 800
    WEAK_TOPIC_THRESHOLD: float = 0.6
    STRONG_TOPIC_THRESHOLD: float = 0.8
    DEFAULT_NO_HISTORY_WEIGHT: float = 1.5


config = Config()
