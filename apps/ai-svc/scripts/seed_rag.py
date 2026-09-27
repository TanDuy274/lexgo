import asyncio
import os
import sys
from pathlib import Path
import httpx
from app.core.llm_client import llm_client

CONTENT_SVC_URL = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")

import json

def load_grammar_rules():
    file_path = Path(__file__).parent / "knowledge_base_data.json"
    with open(file_path, "r", encoding="utf-8") as f:
        return json.load(f)

GRAMMAR_RULES = load_grammar_rules()

async def seed_knowledge_base():
    print("Bắt đầu tạo dữ liệu Knowledge Base (RAG)...")
    
    async with httpx.AsyncClient() as http_client:
        for rule in GRAMMAR_RULES:
            print(f"Đang xử lý: {rule['title']}...")
            
            # Tạo embedding
            try:
                embedding = llm_client.embed(rule["title"] + "\n" + rule["content"])
                
                # Lưu vào content-svc
                payload = {
                    "title": rule["title"],
                    "content": rule["content"],
                    "embedding": embedding
                }
                
                api_url = f"{CONTENT_SVC_URL}/internal/knowledge-base"
                res = await http_client.post(
                    api_url,
                    json=payload,
                    headers={"X-Internal-Secret": os.getenv("INTERNAL_SECRET", "change-me-in-env")},
                    timeout=10.0,
                )
                
                if res.status_code in (200, 201):
                    print(f"✅ Đã lưu thành công: {rule['title']}")
                else:
                    print(f"❌ Lỗi khi lưu {rule['title']}: {res.text}")
                    
            except Exception as e:
                print(f"❌ Exception với {rule['title']}: {str(e)}")

if __name__ == "__main__":
    asyncio.run(seed_knowledge_base())
