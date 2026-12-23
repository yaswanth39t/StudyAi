"""Flask REST API for StudyAI — Personalised Learning and Assessment Platform.

Run locally with:
    python3 backend/app.py
"""

from __future__ import annotations

import functools
import json
import os
import urllib.request
from typing import Any, Callable

from flask import Flask, g, jsonify, request
from flask_cors import CORS

from analytics import compute_analytics
from config import config
from extract import FileExtractionError, extract_text
from llm import LLMError, generate_flashcards, generate_summary
from planner import create_study_schedule
from quiz import generate_quiz, grade_quiz
from store import OwnershipError, default_store

app = Flask(__name__)
CORS(app, origins=config.ALLOWED_ORIGINS)


def _verify_firebase_token(id_token: str) -> dict[str, Any] | None:
    api_key = os.environ.get("FIREBASE_WEB_API_KEY", "").strip()
    if not id_token or not api_key:
        return None
    req = urllib.request.Request(
        f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?key={api_key}",
        data=json.dumps({"idToken": id_token}).encode("utf-8"),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            users = payload.get("users", [])
            if not users:
                return None
            u = users[0]
            return {
                "uid": u["localId"],
                "email": u.get("email", ""),
                "emailVerified": bool(u.get("emailVerified", False)),
            }
    except Exception:
        return None


def require_auth(fn: Callable[..., Any]) -> Callable[..., Any]:
    @functools.wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Authentication token required."}), 401
        token = auth_header[7:].strip()
        user = _verify_firebase_token(token)
        if not user:
            return jsonify({"error": "Invalid or expired Firebase ID token."}), 401
        g.user = user
        return fn(*args, **kwargs)

    return wrapper


@app.errorhandler(OwnershipError)
def handle_ownership_error(exc: OwnershipError) -> tuple[Any, int]:
    return jsonify({"error": str(exc)}), 403


@app.route("/api/health", methods=["GET"])
def health() -> Any:
    return jsonify({"status": "ok", "groqConfigured": bool(config.GROQ_API_KEY), "model": config.GROQ_MODEL})


@app.route("/api/auth/me", methods=["GET"])
@require_auth
def get_me() -> Any:
    return jsonify({"user": g.user})


@app.route("/api/materials", methods=["GET"])
@require_auth
def list_materials() -> Any:
    return jsonify({"materials": default_store.list_docs(g.user["uid"], "materials")})


@app.route("/api/materials/upload", methods=["POST"])
@require_auth
def upload_material() -> Any:
    if "file" not in request.files:
        return jsonify({"error": "No file attached."}), 400
    f = request.files["file"]
    try:
        extracted = extract_text(f.read(), f.filename or "")
    except FileExtractionError as exc:
        return jsonify({"error": str(exc)}), exc.status_code
    saved = default_store.add_doc(
        g.user["uid"],
        "materials",
        {
            "title": (request.form.get("title") or extracted.file_name).strip()[:200],
            "fileName": extracted.file_name,
            "fileType": extracted.file_type,
            "fileSizeBytes": extracted.file_size_bytes,
            "pageCount": extracted.page_count,
            "wordCount": extracted.word_count,
            "extractedText": extracted.extracted_text,
            "hasSummary": False,
            "flashcardCount": 0,
        },
    )
    return jsonify(saved), 201


@app.route("/api/materials/<material_id>", methods=["DELETE"])
@require_auth
def delete_material(material_id: str) -> Any:
    deleted = default_store.delete_doc(g.user["uid"], "materials", material_id)
    if not deleted:
        return jsonify({"error": "Material not found."}), 404
    return jsonify({"deleted": True})


@app.route("/api/ai/summary", methods=["POST"])
@require_auth
def ai_summary() -> Any:
    body = request.get_json(silent=True) or {}
    material_id = str(body.get("materialId", "")).strip()
    existing = default_store.get_doc(g.user["uid"], "summaries", material_id) if material_id else None
    if existing and not body.get("regenerate"):
        return jsonify({"cached": True, "summary": existing})
    material = default_store.get_doc(g.user["uid"], "materials", material_id) if material_id else None
    if not material:
        return jsonify({"error": "Study material not found."}), 404
    try:
        summary = generate_summary(material["title"], material["extractedText"])
    except LLMError as exc:
        return jsonify({"error": str(exc)}), exc.status_code
    saved = default_store.set_doc(
        g.user["uid"],
        "summaries",
        material_id,
        {"materialId": material_id, "materialTitle": material["title"], **summary},
    )
    default_store.update_doc(g.user["uid"], "materials", material_id, {"hasSummary": True})
    return jsonify({"cached": False, "summary": saved})


@app.route("/api/ai/flashcards", methods=["POST"])
@require_auth
def ai_flashcards() -> Any:
    body = request.get_json(silent=True) or {}
    material_id = str(body.get("materialId", "")).strip()
    material = default_store.get_doc(g.user["uid"], "materials", material_id)
    if not material:
        return jsonify({"error": "Study material not found."}), 404
    try:
        result = generate_flashcards(material["title"], material["extractedText"], int(body.get("count", 10)))
    except LLMError as exc:
        return jsonify({"error": str(exc)}), exc.status_code
    saved_cards = []
    for card in result["cards"]:
        saved_cards.append(
            default_store.add_doc(
                g.user["uid"],
                "flashcards",
                {
                    "materialId": material_id,
                    "materialTitle": material["title"],
                    "status": "new",
                    "reviewCount": 0,
                    **card,
                },
            )
        )
    default_store.update_doc(
        g.user["uid"],
        "materials",
        material_id,
        {"flashcardCount": material.get("flashcardCount", 0) + len(saved_cards)},
    )
    return jsonify({"cards": saved_cards}), 201


@app.route("/api/quiz/generate", methods=["POST"])
@require_auth
def quiz_generate() -> Any:
    body = request.get_json(silent=True) or {}
    material_id = str(body.get("materialId", "")).strip()
    material = default_store.get_doc(g.user["uid"], "materials", material_id)
    if not material:
        return jsonify({"error": "Study material not found."}), 404
    try:
        generated = generate_quiz(
            material["title"],
            material["extractedText"],
            int(body.get("questionCount", 8)),
            str(body.get("difficulty", "medium")),
        )
    except LLMError as exc:
        return jsonify({"error": str(exc)}), exc.status_code
    saved = default_store.add_doc(
        g.user["uid"],
        "quizzes",
        {
            "materialId": material_id,
            "title": generated["title"],
            "difficulty": str(body.get("difficulty", "medium")),
            "questionCount": len(generated["fullQuestions"]),
            "fullQuestions": generated["fullQuestions"],
            "status": "ready",
        },
    )
    return jsonify(
        {
            "id": saved["id"],
            "title": saved["title"],
            "questions": generated["publicQuestions"],
            "status": "ready",
        }
    ), 201


@app.route("/api/quiz/<quiz_id>/submit", methods=["POST"])
@require_auth
def quiz_submit(quiz_id: str) -> Any:
    quiz = default_store.get_doc(g.user["uid"], "quizzes", quiz_id)
    if not quiz:
        return jsonify({"error": "Quiz not found."}), 404
    body = request.get_json(silent=True) or {}
    graded = grade_quiz(quiz["fullQuestions"], body.get("answers", {}))
    attempt = default_store.add_doc(
        g.user["uid"],
        "attempts",
        {"quizId": quiz_id, "quizTitle": quiz["title"], **graded},
    )
    default_store.update_doc(g.user["uid"], "quizzes", quiz_id, {"status": "completed"})
    return jsonify(attempt)


@app.route("/api/planner", methods=["POST", "GET"])
@require_auth
def planner_endpoint() -> Any:
    if request.method == "GET":
        return jsonify({"schedules": default_store.list_docs(g.user["uid"], "studySchedules")})
    body = request.get_json(silent=True) or {}
    try:
        schedule = create_study_schedule(
            title=str(body.get("title", "Adaptive Exam Plan")),
            exam_date_str=str(body.get("examDate", "")),
            hours_per_day=float(body.get("hoursPerDay", 2)),
            topics=list(body.get("topics", [])),
            topic_accuracies=body.get("topicAccuracies"),
            session_duration_minutes=int(body.get("sessionDurationMinutes", 30)),
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    saved = default_store.add_doc(g.user["uid"], "studySchedules", schedule)
    return jsonify(saved), 201


@app.route("/api/planner/<schedule_id>/sessions/<session_id>", methods=["PATCH"])
@require_auth
def toggle_session(schedule_id: str, session_id: str) -> Any:
    schedule = default_store.get_doc(g.user["uid"], "studySchedules", schedule_id)
    if not schedule:
        return jsonify({"error": "Study schedule not found."}), 404
    completed = set(schedule.get("completedSessionIds", []))
    body = request.get_json(silent=True) or {}
    if body.get("completed", True):
        completed.add(session_id)
    else:
        completed.discard(session_id)
    updated = default_store.update_doc(
        g.user["uid"], "studySchedules", schedule_id, {"completedSessionIds": sorted(completed)}
    )
    return jsonify(updated)


@app.route("/api/analytics", methods=["GET"])
@require_auth
def analytics_endpoint() -> Any:
    uid = g.user["uid"]
    result = compute_analytics(
        default_store.list_docs(uid, "attempts"),
        default_store.list_docs(uid, "studySchedules"),
        default_store.list_docs(uid, "progress"),
    )
    return jsonify(result)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("FLASK_PORT", 5000)), debug=False)
