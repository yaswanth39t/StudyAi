"""Analytics aggregation from stored attempts, study schedules, and progress logs."""

from __future__ import annotations

from typing import Any

from config import config


def compute_analytics(
    attempts: list[dict[str, Any]],
    schedules: list[dict[str, Any]],
    progress_records: list[dict[str, Any]],
) -> dict[str, Any]:
    ordered = sorted(attempts, key=lambda a: str(a.get("createdAt", "")))
    total_quizzes = len(ordered)
    scores = [float(a.get("scorePercent", 0.0)) for a in ordered]

    average_score = round(sum(scores) / total_quizzes, 1) if total_quizzes else 0.0
    best_score = round(max(scores), 1) if total_quizzes else 0.0
    latest_score = round(scores[-1], 1) if total_quizzes else 0.0
    score_improvement = round(scores[-1] - scores[0], 1) if total_quizzes >= 2 else 0.0

    topic_totals: dict[str, dict[str, int]] = {}
    for attempt in ordered:
        for tp in attempt.get("topicPerformance", []):
            name = str(tp.get("topic", "General")).strip() or "General"
            bucket = topic_totals.setdefault(name, {"correct": 0, "total": 0})
            bucket["correct"] += int(tp.get("correct", 0))
            bucket["total"] += int(tp.get("total", 0))

    topic_accuracy = []
    for topic, stats in topic_totals.items():
        acc = round(stats["correct"] / stats["total"], 4) if stats["total"] > 0 else 0.0
        topic_accuracy.append(
            {
                "topic": topic,
                "correct": stats["correct"],
                "total": stats["total"],
                "accuracy": acc,
                "isWeak": acc < config.WEAK_TOPIC_THRESHOLD,
            }
        )
    topic_accuracy.sort(key=lambda t: t["accuracy"], reverse=True)

    strong_topics = [t for t in topic_accuracy if t["accuracy"] >= config.STRONG_TOPIC_THRESHOLD]
    weak_topics = [t for t in topic_accuracy if t["accuracy"] < config.WEAK_TOPIC_THRESHOLD]

    completed_sessions = sum(len(s.get("completedSessionIds", [])) for s in schedules)
    total_sessions = sum(int(s.get("totalSessions", 0)) for s in schedules)
    study_minutes = sum(int(p.get("durationMinutes", 0)) for p in progress_records)

    return {
        "totalQuizzes": total_quizzes,
        "averageScore": average_score,
        "bestScore": best_score,
        "latestScore": latest_score,
        "scoreImprovement": score_improvement,
        "topicAccuracy": topic_accuracy,
        "strongTopics": strong_topics,
        "weakTopics": weak_topics,
        "completedSessions": completed_sessions,
        "totalPlannedSessions": total_sessions,
        "totalStudyMinutes": study_minutes,
    }
