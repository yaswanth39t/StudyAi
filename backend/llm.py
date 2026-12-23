"""Groq LLM client with chunk-based summarization, JSON validation, and retry-once logic."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any, Callable

from config import config


class LLMError(RuntimeError):
    """Raised when Groq API fails or returns invalid structured JSON after retry."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def split_chunks(text: str, max_chars: int | None = None, overlap: int | None = None) -> list[str]:
    size = max_chars or config.CHUNK_CHAR_SIZE
    ov = overlap if overlap is not None else config.CHUNK_OVERLAP
    cleaned = text.strip()
    if len(cleaned) <= size:
        return [cleaned] if cleaned else []

    chunks: list[str] = []
    start = 0
    while start < len(cleaned):
        end = min(start + size, len(cleaned))
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(cleaned):
            break
        start = max(start + 1, end - ov)
    return chunks


def _strip_code_fences(raw: str) -> str:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return text


def call_groq_chat(system_prompt: str, user_prompt: str) -> str:
    if not config.GROQ_API_KEY:
        raise LLMError("GROQ_API_KEY is not configured on the server.", 503)

    body = json.dumps(
        {
            "model": config.GROQ_MODEL,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": f"{system_prompt}\nRespond strictly with valid JSON."},
                {"role": "user", "content": user_prompt},
            ],
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        config.GROQ_API_URL,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {config.GROQ_API_KEY}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            return str(payload["choices"][0]["message"]["content"])
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            raise LLMError("Groq API rate limit exceeded. Retry shortly.", 429) from exc
        raise LLMError(f"Groq API returned HTTP {exc.code}.", 502) from exc
    except Exception as exc:
        raise LLMError(f"Groq API request failed: {exc}", 502) from exc


def generate_validated_json(
    system_prompt: str,
    user_prompt: str,
    validator: Callable[[dict[str, Any]], dict[str, Any]],
    caller: Callable[[str, str], str] = call_groq_chat,
) -> dict[str, Any]:
    """Call Groq API and retry invalid JSON responses exactly once."""
    last_error = ""
    for attempt in range(2):
        prompt = (
            user_prompt
            if attempt == 0
            else f"{user_prompt}\n\nFix this validation error and return valid JSON only: {last_error}"
        )
        raw = caller(system_prompt, prompt)
        try:
            parsed = json.loads(_strip_code_fences(raw))
            if not isinstance(parsed, dict):
                raise ValueError("Expected a JSON object.")
            return validator(parsed)
        except Exception as exc:
            last_error = str(exc)
    raise LLMError(f"Invalid AI response after retry: {last_error}", 502)


def validate_summary_payload(data: dict[str, Any]) -> dict[str, Any]:
    required_str = ("overview", "introduction", "conclusion")
    required_list = ("importantConcepts", "keyPoints", "definitions", "importantTopics")
    for field in required_str:
        if not isinstance(data.get(field), str) or not data[field].strip():
            raise ValueError(f"Missing non-empty string field '{field}'.")
    for field in required_list:
        if not isinstance(data.get(field), list):
            raise ValueError(f"Field '{field}' must be a list.")
    return data


def validate_flashcards_payload(data: dict[str, Any]) -> dict[str, Any]:
    cards = data.get("cards")
    if not isinstance(cards, list) or not cards:
        raise ValueError("Flashcards payload must contain a non-empty 'cards' list.")
    for idx, card in enumerate(cards):
        if not isinstance(card, dict):
            raise ValueError(f"Card {idx} must be an object.")
        for key in ("question", "answer", "topic"):
            if not isinstance(card.get(key), str) or not card[key].strip():
                raise ValueError(f"Card {idx} missing '{key}'.")
        if card.get("difficulty") not in {"easy", "medium", "hard"}:
            raise ValueError(f"Card {idx} invalid difficulty.")
    return data


def generate_summary(
    title: str,
    text: str,
    caller: Callable[[str, str], str] = call_groq_chat,
) -> dict[str, Any]:
    chunks = split_chunks(text)
    system_prompt = (
        "Summarize ONLY facts explicitly present in the provided material. "
        "Do not invent facts or omit later sections."
    )
    if len(chunks) == 1:
        return generate_validated_json(
            system_prompt,
            f"Title: {title}\nReturn JSON with overview, introduction, importantConcepts, keyPoints, definitions, importantTopics, conclusion.\n\n{chunks[0]}",
            validate_summary_payload,
            caller=caller,
        )

    partials = []
    for idx, chunk in enumerate(chunks):
        note = generate_validated_json(
            system_prompt,
            f"Extract notes for section {idx + 1}/{len(chunks)} of '{title}'.\n\n{chunk}",
            lambda d: d,
            caller=caller,
        )
        partials.append(note)

    return generate_validated_json(
        system_prompt,
        f"Merge ALL section notes for '{title}' into unified summary JSON (overview, introduction, importantConcepts, keyPoints, definitions, importantTopics, conclusion):\n{json.dumps(partials)}",
        validate_summary_payload,
        caller=caller,
    )


def generate_flashcards(
    title: str,
    text: str,
    count: int = 10,
    caller: Callable[[str, str], str] = call_groq_chat,
) -> dict[str, Any]:
    safe_count = max(3, min(25, count))
    return generate_validated_json(
        "Create grounded study flashcards strictly from the provided text.",
        f"Create {safe_count} flashcards for '{title}'. Each item: question, answer, topic, difficulty.\n\n{text[:24000]}",
        validate_flashcards_payload,
        caller=caller,
    )
