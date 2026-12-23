"""Quiz validation, public sanitization, server-side grading, and weak-topic detection."""

from __future__ import annotations

import random
import re
from typing import Any, Callable

from config import config
from llm import call_groq_chat, generate_validated_json


def _normalize(text: str) -> str:
    cleaned = re.sub(r"[^\w\s.+-]", "", text.strip().lower())
    return re.sub(r"\s+", " ", cleaned)


def is_answer_correct(qtype: str, user_answer: str, correct_answer: str) -> bool:
    u = _normalize(user_answer)
    c = _normalize(correct_answer)
    if not u:
        return False
    if u == c:
        return True
    if qtype == "true_false":
        trues = {"true", "t", "yes", "1"}
        falses = {"false", "f", "no", "0"}
        return (u in trues and c in trues) or (u in falses and c in falses)
    if qtype == "fill_blank":
        strip_art = lambda s: re.sub(r"^(the|a|an)\s+", "", s)
        return strip_art(u) == strip_art(c)
    return False


def validate_quiz_payload(data: dict[str, Any]) -> dict[str, Any]:
    questions = data.get("questions")
    if not isinstance(questions, list) or not questions:
        raise ValueError("Quiz must contain a non-empty 'questions' list.")
    for idx, q in enumerate(questions):
        qtype = q.get("type")
        if qtype not in {"mcq", "true_false", "fill_blank"}:
            raise ValueError(f"Question {idx} has invalid type '{qtype}'.")
        for key in ("question", "correctAnswer", "explanation", "topic"):
            if not isinstance(q.get(key), str) or not q[key].strip():
                raise ValueError(f"Question {idx} missing '{key}'.")
        if qtype == "mcq":
            opts = q.get("options")
            if not isinstance(opts, list) or len(opts) != 4:
                raise ValueError(f"MCQ {idx} must have exactly 4 options.")
            unique = {str(o).strip().lower() for o in opts if str(o).strip()}
            if len(unique) != 4:
                raise ValueError(f"MCQ {idx} options must be 4 distinct strings.")
            if q["correctAnswer"].strip().lower() not in unique:
                raise ValueError(f"MCQ {idx} correctAnswer must match one option.")
    return data


def strip_answers_for_client(questions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    public = []
    for q in questions:
        public.append(
            {
                "id": q["id"],
                "type": q["type"],
                "question": q["question"],
                "options": q.get("options"),
                "topic": q["topic"],
                "difficulty": q.get("difficulty", "medium"),
            }
        )
    return public


def generate_quiz(
    title: str,
    text: str,
    question_count: int = 8,
    difficulty: str = "medium",
    caller: Callable[[str, str], str] = call_groq_chat,
) -> dict[str, Any]:
    safe_count = max(3, min(20, question_count))
    validated = generate_validated_json(
        "Create grounded quizzes with mcq (4 distinct options), true_false, and fill_blank questions.",
        f"Create {safe_count} {difficulty} questions from '{title}'.\n\n{text[:24000]}",
        validate_quiz_payload,
        caller=caller,
    )
    items = list(validated["questions"][:safe_count])
    random.shuffle(items)
    full_questions = []
    for idx, q in enumerate(items, start=1):
        full_q = dict(q)
        full_q["id"] = f"q_{idx}"
        full_questions.append(full_q)
    return {
        "title": validated.get("title") or f"{title} Quiz",
        "fullQuestions": full_questions,
        "publicQuestions": strip_answers_for_client(full_questions),
    }


def grade_quiz(
    full_questions: list[dict[str, Any]],
    submitted_answers: dict[str, str],
) -> dict[str, Any]:
    topic_stats: dict[str, dict[str, int]] = {}
    results: list[dict[str, Any]] = []
    correct_count = 0

    for q in full_questions:
        qid = q["id"]
        user_ans = str(submitted_answers.get(qid, ""))
        correct = is_answer_correct(q["type"], user_ans, q["correctAnswer"])
        if correct:
            correct_count += 1
        topic = q.get("topic", "General").strip() or "General"
        bucket = topic_stats.setdefault(topic, {"correct": 0, "total": 0})
        bucket["total"] += 1
        if correct:
            bucket["correct"] += 1

        results.append(
            {
                "questionId": qid,
                "type": q["type"],
                "question": q["question"],
                "topic": topic,
                "userAnswer": user_ans,
                "correctAnswer": q["correctAnswer"],
                "isCorrect": correct,
                "explanation": q.get("explanation", ""),
            }
        )

    topic_performance = []
    for topic, stats in topic_stats.items():
        acc = round(stats["correct"] / stats["total"], 4) if stats["total"] > 0 else 0.0
        topic_performance.append(
            {
                "topic": topic,
                "correct": stats["correct"],
                "total": stats["total"],
                "accuracy": acc,
                "isWeak": acc < config.WEAK_TOPIC_THRESHOLD,
            }
        )
    topic_performance.sort(key=lambda item: item["accuracy"])
    weak_topics = [tp["topic"] for tp in topic_performance if tp["isWeak"]]
    total_q = len(full_questions)
    score_percent = round((correct_count / total_q) * 100.0, 1) if total_q else 0.0

    return {
        "scorePercent": score_percent,
        "correctCount": correct_count,
        "totalQuestions": total_q,
        "topicPerformance": topic_performance,
        "weakTopics": weak_topics,
        "results": results,
    }
