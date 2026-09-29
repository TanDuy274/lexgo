"""
HTTP client nội bộ gọi content-svc để:
1. Lấy few-shot examples (câu hỏi approved cùng part) để đưa vào prompt
2. Batch insert câu hỏi AI sinh xong vào ngân hàng câu hỏi (pending)

Gọi trực tiếp qua URL nội bộ Docker (content-svc:3001) không qua api-gateway,
kèm header X-Internal-Secret để content-svc phân biệt với request từ ngoài.
"""
from __future__ import annotations

import logging
from typing import Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class ContentServiceClient:
    """Wrapper httpx gọi content-svc REST API."""

    def __init__(self):
        self._base_url = settings.content_svc_url
        self._headers = {
            "X-Internal-Secret": settings.internal_secret,
            "Content-Type": "application/json",
        }
        # Simple in-process cache dùng cho 1 request — reset khi restart service
        # Không cần Redis vì taxonomy ít thay đổi, OK để load một lần rồi cache
        self._grammar_topic_map: dict[str, int] | None = None
        self._vocab_topic_map: dict[str, int] | None = None
        self._question_format_map: dict[str, int] | None = None

    # ------------------------------------------------------------------
    # Few-shot retrieval: lấy câu hỏi approved để làm ví dụ cho LLM
    # ------------------------------------------------------------------

    async def get_few_shot_questions(
        self,
        part_id: int,
        difficulty: Optional[str] = None,
        limit: int = 3,
    ) -> list[dict]:
        """
        Lấy tối đa `limit` câu hỏi đã approved cùng part_id để làm few-shot examples.
        Trả về list dict thô (content, choices, explanation).
        """
        params: dict = {
            "partId": part_id,
            "reviewStatus": "approved",
            "limit": limit,
        }
        if difficulty:
            params["difficulty"] = difficulty

        try:
            async with httpx.AsyncClient(timeout=10) as client:
                resp = await client.get(
                    f"{self._base_url}/questions",
                    params=params,
                    headers=self._headers,
                )
                resp.raise_for_status()
                data = resp.json()
                # data có thể là {items: [...], total: n} hoặc list trực tiếp
                items = data.get("items", data) if isinstance(data, dict) else data
                return items[:limit]
        except Exception as exc:
            logger.warning("Không lấy được few-shot từ content-svc: %s", exc)
            return []

    # ------------------------------------------------------------------
    # Taxonomy resolve (code → ID) — load tất cả 1 lần, cache trong process
    # ------------------------------------------------------------------

    async def _load_grammar_topic_map(self) -> dict[str, int]:
        """Nạp toàn bộ grammar_topics và build map code → id."""
        if self._grammar_topic_map is not None:
            return self._grammar_topic_map
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                resp = await client.get(
                    f"{self._base_url}/taxonomy/grammar-topics",
                    headers=self._headers,
                )
                resp.raise_for_status()
                items = resp.json()
                self._grammar_topic_map = {t["code"]: t["id"] for t in items}
        except Exception as exc:
            logger.warning("Không load grammar_topics: %s", exc)
            self._grammar_topic_map = {}
        return self._grammar_topic_map

    async def _load_vocab_topic_map(self) -> dict[str, int]:
        """Nạp toàn bộ vocab_topics và build map code → id."""
        if self._vocab_topic_map is not None:
            return self._vocab_topic_map
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                resp = await client.get(
                    f"{self._base_url}/taxonomy/vocab-topics",
                    headers=self._headers,
                )
                resp.raise_for_status()
                items = resp.json()
                self._vocab_topic_map = {t["code"]: t["id"] for t in items}
        except Exception as exc:
            logger.warning("Không load vocab_topics: %s", exc)
            self._vocab_topic_map = {}
        return self._vocab_topic_map

    async def _load_question_format_map(self) -> dict[str, int]:
        """Nạp toàn bộ question_formats và build map code → id."""
        if self._question_format_map is not None:
            return self._question_format_map
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                resp = await client.get(
                    f"{self._base_url}/taxonomy/question-formats",
                    headers=self._headers,
                )
                resp.raise_for_status()
                items = resp.json()
                self._question_format_map = {t["code"]: t["id"] for t in items}
        except Exception as exc:
            logger.warning("Không load question_formats: %s", exc)
            self._question_format_map = {}
        return self._question_format_map

    async def get_grammar_topic_id_by_code(self, code: str) -> Optional[int]:
        m = await self._load_grammar_topic_map()
        return m.get(code)

    async def get_vocab_topic_id_by_code(self, code: str) -> Optional[int]:
        m = await self._load_vocab_topic_map()
        return m.get(code)

    async def get_question_format_id_by_code(self, code: str) -> Optional[int]:
        m = await self._load_question_format_map()
        return m.get(code)

    # ------------------------------------------------------------------
    # Batch insert câu hỏi vào content-svc (pending, is_ai_generated=true)
    # ------------------------------------------------------------------

    async def batch_create_questions(self, payload: dict) -> list[str]:
        """
        Gửi payload (JSON bọc GenerateQuestionRequest và list passage/questions)
        tới content-svc /questions/batch (Internal API).
        """
        try:
            async with httpx.AsyncClient(timeout=60) as client:
                resp = await client.post(
                    f"{self._base_url}/questions/batch",
                    json=payload,
                    headers=self._headers,
                )
                resp.raise_for_status()
                # content-svc trả {created: [{id}], failed: [{index, error}], total}
                data = resp.json()
                failed = data.get("failed") or []
                if failed:
                    logger.warning("content-svc từ chối %d/%s câu: %s", len(failed), data.get("total"), failed[:3])
                return [q["id"] for q in data.get("created") or [] if q.get("id")]
        except httpx.HTTPStatusError as e:
            logger.error("Lỗi HTTP từ content-svc: %s %s", e.response.status_code, e.response.text)
            raise RuntimeError(f"HTTPStatusError: {e.response.text}")
        except Exception as exc:
            logger.error("Không batch_create_questions được: %s", exc)
            raise

    async def update_test_audio(self, test_id: str, passages: list[dict]) -> None:
        """
        Gọi content-svc webhook để cập nhật kết quả ghép audio của đề thi.
        """
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                resp = await client.patch(
                    f"{self._base_url}/tests/{test_id}/audio-webhook",
                    json={"passages": passages},
                    headers=self._headers,
                )
                resp.raise_for_status()
        except Exception as exc:
            logger.error(f"Failed to update test audio for test {test_id}: {exc}")
            raise

    async def get_existing_words(self, topic_id: Optional[int] = None) -> list[str]:
        """
        Lấy danh sách các từ vựng đã có trong DB (theo topic_id nếu có) để chống trùng.
        """
        params = {}
        if topic_id:
            params["topicId"] = topic_id

        try:
            async with httpx.AsyncClient(timeout=15) as client:
                resp = await client.get(
                    f"{self._base_url}/vocabulary/internal/existing-words",
                    params=params,
                    headers=self._headers,
                )
                resp.raise_for_status()
                return resp.json()
        except Exception as exc:
            logger.warning("Không lấy được existing-words từ content-svc: %s", exc)
            return []

    async def get_test(self, test_id: str) -> Optional[dict]:
        """
        Lấy thông tin đề thi và các câu hỏi, đoạn văn từ content-svc.
        """
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                resp = await client.get(
                    f"{self._base_url}/tests/{test_id}",
                    headers=self._headers,
                )
                resp.raise_for_status()
                return resp.json()
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 404:
                return None
            logger.error("Lỗi HTTP từ content-svc khi get_test: %s %s", e.response.status_code, e.response.text)
            raise
        except Exception as exc:
            logger.error("Không lấy được thông tin đề thi %s: %s", test_id, exc)
            raise

    async def update_vocabulary_audio(self, vocab_id: str, audio_url: str) -> None:
        """
        Cập nhật audio_url cho từ vựng trong content-svc (qua Internal API).
        """
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                resp = await client.patch(
                    f"{self._base_url}/vocabulary/internal/{vocab_id}/audio",
                    json={"audioUrl": audio_url},
                    headers=self._headers,
                )
                resp.raise_for_status()
        except Exception as exc:
            logger.error(f"Failed to update audio for vocab {vocab_id}: {exc}")
            raise


# Singleton — dùng chung toàn app
content_client = ContentServiceClient()
