import asyncio
import os
import sys
from pathlib import Path
import httpx
from app.core.llm_client import llm_client

CONTENT_SVC_URL = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")

# Mẫu tài liệu ngữ pháp (Knowledge Base)
GRAMMAR_RULES = [
    {
        "title": "Câu điều kiện loại 1 (First Conditional)",
        "content": "Câu điều kiện loại 1 dùng để diễn tả một sự việc có thể xảy ra ở hiện tại hoặc tương lai.\nCông thức: If + S + V (hiện tại đơn), S + will/can/may + V (nguyên mẫu).\nVí dụ: If it rains, we will stay at home."
    },
    {
        "title": "Câu điều kiện loại 2 (Second Conditional)",
        "content": "Câu điều kiện loại 2 dùng để diễn tả một sự việc không có thật ở hiện tại.\nCông thức: If + S + V (quá khứ đơn), S + would/could/might + V (nguyên mẫu).\nLưu ý: To be luôn dùng 'were' cho mọi ngôi.\nVí dụ: If I were you, I would study harder."
    },
    {
        "title": "Mệnh đề quan hệ (Relative Clauses) với Who/Whom",
        "content": "Who dùng để thay thế cho danh từ chỉ người làm chủ ngữ. Whom dùng để thay thế cho danh từ chỉ người làm tân ngữ.\nVí dụ: The man who is standing there is my brother. The woman whom you met yesterday is my teacher."
    },
    {
        "title": "Từ loại (Parts of speech) sau giới từ",
        "content": "Sau giới từ (in, on, at, of, with, about...) luôn luôn là một Danh từ (Noun), Cụm danh từ (Noun phrase) hoặc Danh động từ (V-ing).\nVí dụ: He is interested in learning English. The book on the table is mine."
    },
    {
        "title": "Từ loại (Parts of speech) - Tính từ và Trạng từ",
        "content": "Tính từ (Adjective) bổ nghĩa cho Danh từ. Trạng từ (Adverb) bổ nghĩa cho Động từ, Tính từ khác hoặc Trạng từ khác.\nVí dụ: He is a careful driver (careful bổ nghĩa cho driver). He drives carefully (carefully bổ nghĩa cho drives)."
    }
]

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
                res = await http_client.post(api_url, json=payload, timeout=10.0)
                
                if res.status_code in (200, 201):
                    print(f"✅ Đã lưu thành công: {rule['title']}")
                else:
                    print(f"❌ Lỗi khi lưu {rule['title']}: {res.text}")
                    
            except Exception as e:
                print(f"❌ Exception với {rule['title']}: {str(e)}")

if __name__ == "__main__":
    asyncio.run(seed_knowledge_base())
