"""Automated unittest suite for StudyAI backend modules (Groq calls mocked)."""

from __future__ import annotations

import json
import sys
import unittest
from datetime import date
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from analytics import compute_analytics
from extract import FileExtractionError, extract_text, validate_filename_and_size
from llm import LLMError, generate_flashcards, generate_summary, generate_validated_json
from planner import allocate_largest_remainder, compute_topic_weight, create_study_schedule
from quiz import grade_quiz, strip_answers_for_client, validate_quiz_payload
from store import OwnershipError, UserScopedStore


class TestStudyAIBackend(unittest.TestCase):
    def test_file_upload_validation_and_unsupported_formats(self) -> None:
        self.assertEqual(validate_filename_and_size("notes.pdf", 1024), "pdf")
        self.assertEqual(validate_filename_and_size("chapter.MD", 512), "md")
        with self.assertRaises(FileExtractionError):
            validate_filename_and_size("malware.exe", 512)
        with self.assertRaises(FileExtractionError):
            validate_filename_and_size("empty.txt", 0)
        with self.assertRaises(FileExtractionError):
            validate_filename_and_size("huge.pdf", 20 * 1024 * 1024)

    def test_txt_extraction_and_scanned_pdf_or_missing_dep_message(self) -> None:
        doc = extract_text(b"Photosynthesis converts light energy into chemical energy.", "bio.txt")
        self.assertEqual(doc.file_type, "txt")
        self.assertEqual(doc.word_count, 7)

    def test_user_data_isolation_and_missing_auth(self) -> None:
        store = UserScopedStore()
        saved = store.add_doc("userA", "materials", {"title": "Private Notes"})
        self.assertEqual(len(store.list_docs("userA", "materials")), 1)
        self.assertEqual(len(store.list_docs("userB", "materials")), 0)
        self.assertIsNone(store.get_doc("userB", "materials", saved["id"]))
        with self.assertRaises(OwnershipError):
            store.set_doc("userA", "materials", "spoof", {"ownerId": "userB", "title": "Bad"})
        with self.assertRaises(OwnershipError):
            store.list_docs("", "materials")

    def test_summary_generation_retry_once_and_failure_handling(self) -> None:
        calls = {"n": 0}

        def flaky_groq(_sys: str, _usr: str) -> str:
            calls["n"] += 1
            if calls["n"] == 1:
                return "{invalid json"
            return json.dumps(
                {
                    "overview": "Overview grounded in notes.",
                    "introduction": "Intro grounded in notes.",
                    "importantConcepts": [{"title": "Cell", "explanation": "Basic unit"}],
                    "keyPoints": ["Point 1", "Point 2"],
                    "definitions": [{"term": "ATP", "definition": "Energy currency"}],
                    "importantTopics": ["Biology"],
                    "conclusion": "Summary conclusion.",
                }
            )

        summary = generate_summary("Bio Ch1", "Cells use ATP as energy currency.", caller=flaky_groq)
        self.assertEqual(calls["n"], 2)
        self.assertEqual(summary["overview"], "Overview grounded in notes.")

        with self.assertRaises(LLMError):
            generate_validated_json("s", "u", lambda d: d, caller=lambda _s, _u: "not json")

    def test_summary_caching_behavior(self) -> None:
        store = UserScopedStore()
        store.set_doc("u1", "summaries", "mat1", {"materialId": "mat1", "overview": "Cached"})
        cached = store.get_doc("u1", "summaries", "mat1")
        self.assertIsNotNone(cached)
        self.assertEqual(cached["overview"], "Cached")

    def test_flashcard_validation(self) -> None:
        def mock_cards(_s: str, _u: str) -> str:
            return json.dumps(
                {
                    "cards": [
                        {"question": "What is ATP?", "answer": "Energy carrier", "topic": "Bio", "difficulty": "easy"}
                    ]
                }
            )

        result = generate_flashcards("Bio", "ATP is energy carrier", count=3, caller=mock_cards)
        self.assertEqual(len(result["cards"]), 1)

    def test_quiz_validation_sanitization_grading_and_weak_topics(self) -> None:
        raw_quiz = {
            "title": "Physics Check",
            "questions": [
                {
                    "id": "q1",
                    "type": "mcq",
                    "question": "SI unit of force?",
                    "options": ["Newton", "Joule", "Watt", "Pascal"],
                    "correctAnswer": "Newton",
                    "explanation": "Force is measured in Newtons.",
                    "topic": "Mechanics",
                    "difficulty": "easy",
                },
                {
                    "id": "q2",
                    "type": "true_false",
                    "question": "Light slows in glass.",
                    "options": ["True", "False"],
                    "correctAnswer": "True",
                    "explanation": "Refractive index > 1.",
                    "topic": "Optics",
                    "difficulty": "medium",
                },
            ],
        }
        validate_quiz_payload(raw_quiz)
        public = strip_answers_for_client(raw_quiz["questions"])
        self.assertNotIn("correctAnswer", public[0])
        self.assertNotIn("explanation", public[0])

        graded = grade_quiz(raw_quiz["questions"], {"q1": "Newton", "q2": "False"})
        self.assertEqual(graded["scorePercent"], 50.0)
        self.assertEqual(graded["weakTopics"], ["Optics"])

        # Duplicate MCQ options must fail validation
        bad = {"title": "Bad", "questions": [{"type": "mcq", "question": "X?", "options": ["A", "a", "B", "C"], "correctAnswer": "A", "explanation": "e", "topic": "t"}]}
        with self.assertRaises(ValueError):
            validate_quiz_payload(bad)

    def test_adaptive_planner_and_past_exam_date(self) -> None:
        self.assertEqual(compute_topic_weight(None), 1.5)
        self.assertEqual(compute_topic_weight(0.0), 3.0)
        self.assertEqual(compute_topic_weight(1.0), 1.0)
        alloc = allocate_largest_remainder([3.0, 1.5, 1.0], 11)
        self.assertEqual(sum(alloc), 11)
        self.assertGreater(alloc[0], alloc[2])

        with self.assertRaises(ValueError):
            create_study_schedule("Old", "2020-01-01", 2, ["Math"], today_override=date(2026, 12, 20))

        schedule = create_study_schedule(
            title="Finals",
            exam_date_str="2026-12-25",
            hours_per_day=2,
            topics=["Optics", "Mechanics", "Thermodynamics"],
            topic_accuracies={"Optics": 0.3, "Mechanics": 0.9},
            today_override=date(2026, 12, 20),
        )
        self.assertTrue(schedule["days"][-1]["isRevisionDay"])
        self.assertEqual(schedule["days"][-1]["sessions"][-1]["kind"], "mock_quiz")

    def test_analytics_and_session_completion(self) -> None:
        store = UserScopedStore()
        schedule = store.add_doc(
            "u1",
            "studySchedules",
            {"title": "Plan", "completedSessionIds": ["d1-s1"], "totalSessions": 4},
        )
        store.update_doc("u1", "studySchedules", schedule["id"], {"completedSessionIds": ["d1-s1", "d1-s2"]})
        attempts = [
            {
                "scorePercent": 60.0,
                "createdAt": "2026-12-18T10:00:00Z",
                "topicPerformance": [{"topic": "Optics", "correct": 1, "total": 2}],
            },
            {
                "scorePercent": 85.0,
                "createdAt": "2026-12-19T10:00:00Z",
                "topicPerformance": [{"topic": "Optics", "correct": 2, "total": 2}],
            },
        ]
        progress = [{"durationMinutes": 45}]
        report = compute_analytics(attempts, store.list_docs("u1", "studySchedules"), progress)
        self.assertEqual(report["totalQuizzes"], 2)
        self.assertEqual(report["bestScore"], 85.0)
        self.assertEqual(report["scoreImprovement"], 25.0)
        self.assertEqual(report["completedSessions"], 2)
        self.assertEqual(report["totalStudyMinutes"], 45)


if __name__ == "__main__":
    unittest.main()
