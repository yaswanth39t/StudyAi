"""Adaptive study planner using w = 1 + 2(1 - a), largest-remainder method, and interleaving."""

from __future__ import annotations

import math
from datetime import date, timedelta
from typing import Any

from config import config


def compute_topic_weight(accuracy: float | None) -> float:
    if accuracy is None:
        return config.DEFAULT_NO_HISTORY_WEIGHT
    clamped = max(0.0, min(1.0, float(accuracy)))
    return round(1.0 + 2.0 * (1.0 - clamped), 4)


def allocate_largest_remainder(weights: list[float], total_sessions: int) -> list[int]:
    if not weights or total_sessions <= 0:
        return [0 for _ in weights]
    safe = [w if w > 0 else 1.0 for w in weights]
    total_w = sum(safe)
    quotas = [(w / total_w) * total_sessions for w in safe]
    floors = [math.floor(q) for q in quotas]
    remainder = total_sessions - sum(floors)
    order = sorted(
        range(len(safe)),
        key=lambda i: (quotas[i] - floors[i], safe[i]),
        reverse=True,
    )
    result = list(floors)
    for i in range(remainder):
        result[order[i % len(order)]] += 1
    return result


def interleave_topics(allocations: list[tuple[str, int]]) -> list[str]:
    remaining = [[topic, count] for topic, count in allocations if count > 0]
    sequence: list[str] = []
    last_topic = ""
    while any(item[1] > 0 for item in remaining):
        remaining.sort(key=lambda item: item[1], reverse=True)
        pick_idx = next(
            (i for i, item in enumerate(remaining) if item[1] > 0 and item[0] != last_topic),
            next(i for i, item in enumerate(remaining) if item[1] > 0),
        )
        chosen = remaining[pick_idx]
        sequence.append(chosen[0])
        chosen[1] -= 1
        last_topic = chosen[0]
    return sequence


def create_study_schedule(
    title: str,
    exam_date_str: str,
    hours_per_day: float,
    topics: list[str],
    topic_accuracies: dict[str, float] | None = None,
    session_duration_minutes: int = 30,
    today_override: date | None = None,
) -> dict[str, Any]:
    cleaned_topics = list(dict.fromkeys(t.strip() for t in topics if t and t.strip()))
    if not cleaned_topics:
        raise ValueError("Provide at least one study topic.")

    today = today_override or date.today()
    exam_date = date.fromisoformat(exam_date_str)
    diff_days = (exam_date - today).days
    if diff_days < 0:
        raise ValueError("Exam date is in the past. Please choose today or a future date.")

    duration = max(15, min(180, int(session_duration_minutes)))
    hours = max(0.5, min(16.0, float(hours_per_day)))
    sessions_per_day = max(1, int((hours * 60) // duration))

    acc_lookup = {k.strip().lower(): v for k, v in (topic_accuracies or {}).items()}
    weights_meta = []
    for topic in cleaned_topics:
        acc = acc_lookup.get(topic.lower())
        weights_meta.append((topic, acc, compute_topic_weight(acc)))

    total_days = min(90, 1 if diff_days == 0 else diff_days)
    study_day_count = max(0, total_days - 1)
    total_study_sessions = study_day_count * sessions_per_day

    warnings: list[str] = []
    if diff_days <= 1:
        warnings.append("Limited time before exam: scheduling dedicated revision day and mock quiz.")
    elif total_study_sessions < len(cleaned_topics):
        warnings.append("Insufficient time to cover every topic equally; weak topics prioritized.")

    allocated = allocate_largest_remainder([w[2] for w in weights_meta], total_study_sessions)
    topic_weights = []
    for (topic, acc, weight), count in zip(weights_meta, allocated):
        status = (
            "neutral"
            if acc is None
            else "weak"
            if acc < config.WEAK_TOPIC_THRESHOLD
            else "strong"
            if acc >= config.STRONG_TOPIC_THRESHOLD
            else "neutral"
        )
        topic_weights.append(
            {
                "topic": topic,
                "accuracy": acc,
                "weight": weight,
                "allocatedSessions": count,
                "allocatedMinutes": count * duration,
                "status": status,
            }
        )

    queue = interleave_topics([(tw["topic"], tw["allocatedSessions"]) for tw in topic_weights])
    days = []
    cursor = 0
    for d in range(study_day_count):
        day_sessions = []
        for s in range(sessions_per_day):
            if cursor >= len(queue):
                break
            topic = queue[cursor]
            cursor += 1
            day_sessions.append(
                {
                    "id": f"d{d + 1}-s{s + 1}",
                    "topic": topic,
                    "durationMinutes": duration,
                    "kind": "study",
                    "label": f"Deep review: {topic}",
                }
            )
        days.append(
            {
                "dayIndex": d + 1,
                "date": (today + timedelta(days=d)).isoformat(),
                "label": f"Day {d + 1}",
                "isRevisionDay": False,
                "totalMinutes": sum(x["durationMinutes"] for x in day_sessions),
                "sessions": day_sessions,
            }
        )

    ordered_topics = [tw["topic"] for tw in sorted(topic_weights, key=lambda x: x["weight"], reverse=True)]
    rev_slots = max(2, sessions_per_day)
    rev_sessions = []
    for s in range(rev_slots - 1):
        topic = ordered_topics[s % len(ordered_topics)]
        rev_sessions.append(
            {
                "id": f"rev-s{s + 1}",
                "topic": topic,
                "durationMinutes": duration,
                "kind": "revision",
                "label": f"Rapid revision: {topic}",
            }
        )
    rev_sessions.append(
        {
            "id": "rev-mock",
            "topic": "All Topics",
            "durationMinutes": max(duration, 45),
            "kind": "mock_quiz",
            "label": "Full Mock Quiz & Mistake Review",
        }
    )
    days.append(
        {
            "dayIndex": study_day_count + 1,
            "date": (today + timedelta(days=study_day_count)).isoformat(),
            "label": "Revision Day",
            "isRevisionDay": True,
            "totalMinutes": sum(x["durationMinutes"] for x in rev_sessions),
            "sessions": rev_sessions,
        }
    )

    return {
        "title": title.strip() or "Adaptive Exam Plan",
        "examDate": exam_date_str,
        "hoursPerDay": hours,
        "sessionDurationMinutes": duration,
        "topics": cleaned_topics,
        "topicWeights": sorted(topic_weights, key=lambda x: x["weight"], reverse=True),
        "days": days,
        "warning": " ".join(warnings) if warnings else None,
        "completedSessionIds": [],
        "totalSessions": sum(len(d["sessions"]) for d in days),
    }
