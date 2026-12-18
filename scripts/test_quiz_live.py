"""
Final real-data verification for Quiz Mode.
Uses only stdlib (urllib) — no extra dependencies.
"""
import json
import sys
import urllib.request
import urllib.error

BASE = "http://127.0.0.1:8000/api"

def api_get(path):
    req = urllib.request.Request(f"{BASE}{path}")
    with urllib.request.urlopen(req) as r:
        return r.getcode(), json.loads(r.read().decode())

def api_post(path, body):
    data = json.dumps(body).encode()
    req = urllib.request.Request(
        f"{BASE}{path}",
        data=data,
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req) as r:
            return r.getcode(), json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())

# ── 0. Health ────────────────────────────────────
print("=== Health check ===")
code, body = api_get("/health")
print(f"  status: {code}  body: {body}")
assert code == 200, "Server not healthy"

# ── 1. POST /api/subjects/big-data/quizzes ───────────
print("\n=== 1. POST /api/subjects/big-data/quizzes ===")
code, quiz = api_post("/subjects/big-data/quizzes", {"num_questions": 5})
print(f"  status: {code}")
print(f"  response keys: {list(quiz.keys())}")
print(f"  quiz id: {quiz.get('id')}")
print(f"  subject_id: {quiz.get('subject_id')}")
print(f"  num_questions: {quiz.get('num_questions')}")
print(f"  status field: {quiz.get('status')}")
questions = quiz.get("questions", [])
print(f"  questions returned: {len(questions)}")

for i, q in enumerate(questions):
    opts = q.get("options", {})
    print(f"\n  Q{i+1}: {q.get('question_text', '')[:120]}")
    print(f"       A: {opts.get('A','')[:80]}")
    print(f"       B: {opts.get('B','')[:80]}")
    print(f"       C: {opts.get('C','')[:80]}")
    print(f"       D: {opts.get('D','')[:80]}")
    print(f"       has correct_option: {'correct_option' in q}")
    print(f"       has explanation:    {'explanation' in q}")

assert code == 201, f"Expected 201, got {code}"
assert len(questions) == 5, f"Expected 5 questions, got {len(questions)}"
for q in questions:
    assert set(q["options"].keys()) == {"A","B","C","D"}, "Missing option keys"
    assert "correct_option" not in q, "correct_option LEAKED in POST"
    assert "explanation" not in q, "explanation LEAKED in POST"
print("\n  ✓ All POST checks passed")

quiz_id = quiz["id"]

# ── 2. GET /api/quizzes/{quiz_id} ────────────────────
print(f"\n=== 2. GET /api/quizzes/{quiz_id} ===")
code, get_data = api_get(f"/quizzes/{quiz_id}")
print(f"  status: {code}")
get_qs = get_data.get("questions", [])
print(f"  questions returned: {len(get_qs)}")

assert code == 200
assert len(get_qs) == 5
for q in get_qs:
    assert "correct_option" not in q, "correct_option LEAKED in GET"
    assert "explanation" not in q, "explanation LEAKED in GET"
print("  ✓ All GET checks passed (answers hidden)")

# ── 3. POST /api/quizzes/{quiz_id}/submit ────────────
print(f"\n=== 3. POST /api/quizzes/{quiz_id}/submit ===")
answers = [{"question_id": q["id"], "selected_option": "A"} for q in questions]
code, submit = api_post(f"/quizzes/{quiz_id}/submit", {"answers": answers})
print(f"  status: {code}")
print(f"  score: {submit.get('score')} / {submit.get('total')}")
print(f"  percentage: {submit.get('percentage')}%")
results = submit.get("results", [])
print(f"  results count: {len(results)}")

for i, r in enumerate(results):
    print(f"  R{i+1}: submitted={r.get('submitted_option')}  correct={r.get('correct_option')}  is_correct={r.get('is_correct')}  explanation={str(r.get('explanation',''))[:80]}")

assert code == 200
assert submit["total"] == 5
assert isinstance(submit["score"], int)
assert isinstance(submit["percentage"], (int, float))
assert len(results) == 5
for r in results:
    assert "correct_option" in r, "correct_option missing after submit"
    assert "explanation" in r, "explanation missing after submit"
    assert "is_correct" in r
print("  ✓ All submit checks passed")

# ── 4. Duplicate submission ──────────────────────
print(f"\n=== 4. Duplicate submit /api/quizzes/{quiz_id}/submit ===")
code, dup = api_post(f"/quizzes/{quiz_id}/submit", {"answers": answers})
print(f"  status: {code}")
print(f"  detail: {dup.get('detail')}")
assert code == 400, f"Expected 400 for duplicate, got {code}"
print("  ✓ Duplicate submission correctly rejected")

print("\n========================================")
print("  ALL REAL-DATA CHECKS PASSED")
print("========================================")
