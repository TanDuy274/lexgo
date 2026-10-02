"""
Kho ảnh Unsplash cho Part 1 (docs/api-contracts/ai-generation.md, "Ảnh Part 1").

Điều khoản Unsplash API (help.unsplash.com/en/articles/2511245):
- dùng thẳng URL ảnh trong `photo.urls` (hotlink), không tải về lưu lại;
- khi ảnh được dùng, gọi `photo.links.download_location`;
- ghi công tác giả + Unsplash, link có `utm_source=<app>&utm_medium=referral`.
Bản demo: 50 request / giờ (chỉ tính request tới api.unsplash.com).
"""
from __future__ import annotations

import logging
from urllib.parse import urlencode, urlparse

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

API = "https://api.unsplash.com"


class StockPhotoError(Exception):
    """Lỗi người dùng đọc được (chưa cấu hình key, hết lượt…)."""


def configured() -> bool:
    return bool(settings.unsplash_access_key)


def _headers() -> dict:
    return {"Authorization": f"Client-ID {settings.unsplash_access_key}", "Accept-Version": "v1"}


def _utm(url: str) -> str:
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}{urlencode({'utm_source': settings.unsplash_app_name, 'utm_medium': 'referral'})}"


def search_photos(query: str, page: int = 1, per_page: int = 12) -> dict:
    """Ảnh ngang, lọc nội dung chặt, cho bối cảnh `query` (tiếng Anh cho kết quả tốt nhất)."""
    if not configured():
        raise StockPhotoError("Chưa cấu hình UNSPLASH_ACCESS_KEY trong .env.")
    try:
        r = httpx.get(f"{API}/search/photos", headers=_headers(), timeout=10, params={
            "query": query, "page": page, "per_page": per_page,
            "orientation": "landscape", "content_filter": "high",
        })
    except httpx.HTTPError as exc:
        raise StockPhotoError(f"Không kết nối được Unsplash: {exc}") from exc
    if r.status_code == 401:
        raise StockPhotoError("Unsplash từ chối Access Key (kiểm tra UNSPLASH_ACCESS_KEY).")
    if r.status_code in (403, 429):
        raise StockPhotoError("Hết lượt tìm ảnh Unsplash trong giờ này (bản demo 50 lượt / giờ). Thử lại sau.")
    r.raise_for_status()
    data = r.json()
    return {
        "total": data.get("total", 0),
        "remaining": r.headers.get("X-Ratelimit-Remaining"),
        "results": [{
            "id": p["id"],
            "url": p["urls"]["regular"],
            "thumb": p["urls"]["small"],
            "alt": p.get("alt_description") or p.get("description") or "",
            "download_location": p["links"]["download_location"],
            "credit": {
                "provider": "unsplash",
                "name": p["user"]["name"],
                "profileUrl": _utm(p["user"]["links"]["html"]),
                "sourceUrl": _utm(p["links"]["html"]),
            },
        } for p in data.get("results") or []],
    }


def trigger_download(download_location: str) -> None:
    """Báo Unsplash ảnh đã được dùng. Chỉ gọi tới api.unsplash.com (không gọi URL tùy ý từ request)."""
    if not configured() or urlparse(download_location).hostname != "api.unsplash.com":
        return
    try:
        httpx.get(download_location, headers=_headers(), timeout=10).raise_for_status()
    except Exception as exc:
        logger.warning("Không gọi được download_location của Unsplash: %s", exc)
